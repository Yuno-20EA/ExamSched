import crypto from 'node:crypto'
import * as XLSX from 'xlsx'
import type { Exam, HardConstraint, HardConstraintKind, ProblemInstance, Room } from './models.js'

export class ParserError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ParserError'
  }
}

export function anonymizeIdentifier(rawId: string, salt = 'vju-examsched-2026'): string {
  const digest = crypto.createHash('sha256').update(`${salt}:${rawId.trim()}`).digest('hex')
  return `ANON_${digest.slice(0, 12)}`
}

function parseIntStrict(value: string, fieldName: string, rowNum: number): number {
  const trimmed = value.trim()
  if (!/^-?\d+$/.test(trimmed)) {
    throw new ParserError(`Row ${rowNum}: invalid integer for ${fieldName}: ${JSON.stringify(value)}`)
  }
  return Number.parseInt(trimmed, 10)
}

function parseCsvRows(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  const clean = text.replace(/^\uFEFF/, '')

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (ch === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((cell) => cell.trim().length > 0))
}

export function parseTorontoTexts(
  name: string,
  crsText: string,
  stuText: string,
  numSlots = 45,
  seed = 42,
): ProblemInstance {
  const courseCounts = new Map<string, number>()
  const crsLines = crsText.split(/\r?\n/)
  for (let i = 0; i < crsLines.length; i++) {
    const line = crsLines[i].trim()
    if (!line) continue
    const parts = line.split(/\s+/)
    if (parts.length < 2) {
      throw new ParserError(`.crs line ${i + 1}: expected '<exam_id> <count>', got ${JSON.stringify(line)}`)
    }
    const examId = parts[0]
    if (!/^-?\d+$/.test(parts[1])) {
      throw new ParserError(`.crs line ${i + 1}: invalid student count ${JSON.stringify(parts[1])}`)
    }
    const count = Number.parseInt(parts[1], 10)
    if (count < 0) throw new ParserError(`.crs line ${i + 1}: negative student count ${count}`)
    if (courseCounts.has(examId)) {
      throw new ParserError(`.crs line ${i + 1}: duplicate exam_id ${JSON.stringify(examId)}`)
    }
    courseCounts.set(examId, count)
  }

  if (courseCounts.size === 0) {
    throw new ParserError('.crs input contains no courses')
  }

  const examStudents = new Map<string, string[]>()
  for (const eid of courseCounts.keys()) examStudents.set(eid, [])

  const stuLines = stuText.split(/\r?\n/)
  for (let i = 0; i < stuLines.length; i++) {
    const line = stuLines[i].trim()
    if (!line) continue
    const sid = `S${String(i + 1).padStart(6, '0')}`
    for (const eid of line.split(/\s+/)) {
      const list = examStudents.get(eid)
      if (!list) {
        throw new ParserError(`.stu line ${i + 1}: unknown exam_id ${JSON.stringify(eid)}`)
      }
      list.push(sid)
    }
  }

  const exams: Exam[] = Array.from(courseCounts.keys()).map((eid) => ({
    exam_id: eid,
    course_code: eid,
    course_name: `Course ${eid}`,
    duration_minutes: 120,
    student_ids: examStudents.get(eid) ?? [],
    fixed_slot: null,
    lecturer_ids: [],
    requires_accessible_room: false,
    room_exclusive: false,
  }))

  return {
    name,
    exams,
    rooms: [],
    num_slots: numSlots,
    slots_per_day: 2,
    special_needs: [],
    invigilators: [],
    hard_constraints: [],
    seed,
  }
}

const BINARY_CONSTRAINT_MAP: Record<string, HardConstraintKind> = {
  AFTER: 'AFTER',
  EXCLUSION: 'EXCLUSION',
  COINCIDENCE: 'COINCIDENCE',
  EXAM_COINCIDENCE: 'COINCIDENCE',
}

export function parseItc2007Text(
  name: string,
  text: string,
  seed = 42,
  allowZeroDuration = false,
): ProblemInstance {
  let section: string | null = null
  const examDurations: number[] = []
  const examStudents: string[][] = []
  const rooms: Room[] = []
  let numPeriods = 0
  const hardConstraints: HardConstraint[] = []

  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    const lineNo = i + 1
    if (!line) continue
    if (line.startsWith('[') && line.endsWith(']')) {
      const header = line.slice(1, -1)
      const colonIdx = header.indexOf(':')
      const secName = colonIdx === -1 ? header : header.slice(0, colonIdx)
      section = secName.trim().toUpperCase()
      continue
    }

    if (section === 'EXAMS') {
      const parts = line
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p.length > 0)
      if (parts.length === 0) continue
      if (!/^-?\d+$/.test(parts[0])) {
        throw new ParserError(`ITC line ${lineNo}: invalid duration ${JSON.stringify(parts[0])}`)
      }
      const duration = Number.parseInt(parts[0], 10)
      if (duration < 0 || (duration === 0 && !allowZeroDuration)) {
        throw new ParserError(`ITC line ${lineNo}: duration must be > 0, got ${duration}`)
      }
      examDurations.push(duration > 0 ? duration : 1)
      examStudents.push(parts.slice(1).map((sid) => `S${sid}`))
    } else if (section === 'PERIODS') {
      numPeriods++
    } else if (section === 'ROOMS') {
      const parts = line.split(',').map((p) => p.trim())
      if (parts.length < 2) {
        throw new ParserError(`ITC line ${lineNo}: expected '<capacity>, <penalty>'`)
      }
      if (!/^-?\d+$/.test(parts[0])) {
        throw new ParserError(`ITC line ${lineNo}: invalid capacity ${JSON.stringify(parts[0])}`)
      }
      const cap = Number.parseInt(parts[0], 10)
      if (cap <= 0) {
        throw new ParserError(`ITC line ${lineNo}: room capacity must be > 0, got ${cap}`)
      }
      const rid = `R${rooms.length}`
      rooms.push({ room_id: rid, name: `Room ${rid}`, capacity: cap, is_accessible: false, building: '' })
    } else if (section === 'PERIODHARDCONSTRAINTS') {
      const parts = line.split(',').map((p) => p.trim())
      if (parts.length < 3) {
        throw new ParserError(`ITC line ${lineNo}: invalid period hard constraint ${JSON.stringify(line)}`)
      }
      const [e1, kindRaw, e2] = [parts[0], parts[1].toUpperCase(), parts[2]]
      const mappedKind = BINARY_CONSTRAINT_MAP[kindRaw]
      if (!mappedKind) {
        throw new ParserError(`ITC line ${lineNo}: unknown constraint ${JSON.stringify(kindRaw)}`)
      }
      hardConstraints.push({ kind: mappedKind, exam_a: `E${e1}`, exam_b: `E${e2}` })
    } else if (section === 'ROOMHARDCONSTRAINTS') {
      const parts = line.split(',').map((p) => p.trim())
      if (parts.length < 2) {
        throw new ParserError(`ITC line ${lineNo}: invalid room hard constraint ${JSON.stringify(line)}`)
      }
      const kindRaw = parts[1].toUpperCase()
      if (kindRaw !== 'ROOM_EXCLUSIVE') {
        throw new ParserError(`ITC line ${lineNo}: unknown room constraint ${JSON.stringify(kindRaw)}`)
      }
      hardConstraints.push({ kind: 'ROOM_EXCLUSIVE', exam_a: `E${parts[0]}`, exam_b: null })
    }
  }

  if (examDurations.length === 0) {
    throw new ParserError('ITC 2007 input contains no [Exams] entries')
  }

  const roomExclusiveIds = new Set(
    hardConstraints.filter((hc) => hc.kind === 'ROOM_EXCLUSIVE').map((hc) => hc.exam_a),
  )
  const exams: Exam[] = examDurations.map((dur, idx) => ({
    exam_id: `E${idx}`,
    course_code: `E${idx}`,
    course_name: `ITC Exam ${idx}`,
    duration_minutes: dur,
    student_ids: examStudents[idx],
    fixed_slot: null,
    lecturer_ids: [],
    requires_accessible_room: false,
    room_exclusive: roomExclusiveIds.has(`E${idx}`),
  }))

  return {
    name,
    exams,
    rooms,
    num_slots: Math.max(numPeriods, 1),
    slots_per_day: 3,
    special_needs: [],
    invigilators: [],
    hard_constraints: hardConstraints,
    seed,
  }
}

export function parseEnrollmentsCsv(
  csvText: string,
  anonymize = false,
  salt = 'vju-examsched-2026',
): Exam[] {
  const rows = parseCsvRows(csvText)
  if (rows.length === 0) {
    throw new ParserError('Enrollment CSV is empty or missing header row')
  }
  const headers = rows[0].map((h) => h.trim())
  const colIdx = new Map<string, number>()
  headers.forEach((h, idx) => {
    if (h) colIdx.set(h, idx)
  })
  const missing = ['exam_id', 'student_id'].filter((c) => !colIdx.has(c))
  if (missing.length > 0) {
    throw new ParserError(`Enrollment CSV missing required columns: ${missing.join(', ')}`)
  }

  const examMeta = new Map<string, { code: string; cname: string; duration: number; fixedSlot: number | null }>()
  const examStudents = new Map<string, string[]>()

  const getVal = (r: string[], col: string): string => {
    const idx = colIdx.get(col)
    return idx !== undefined ? (r[idx] ?? '').trim() : ''
  }

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]
    const rowNum = i + 1
    const eid = getVal(row, 'exam_id')
    let sid = getVal(row, 'student_id')
    if (!eid || !sid) {
      throw new ParserError(`Row ${rowNum}: exam_id and student_id must not be empty`)
    }
    if (anonymize) sid = anonymizeIdentifier(sid, salt)

    if (!examMeta.has(eid)) {
      const code = getVal(row, 'course_code') || eid
      const cname = getVal(row, 'course_name') || `Course ${code}`
      const durRaw = getVal(row, 'duration_minutes') || '90'
      const duration = parseIntStrict(durRaw, 'duration_minutes', rowNum)
      if (duration <= 0) {
        throw new ParserError(`Row ${rowNum}: duration_minutes must be > 0, got ${duration}`)
      }
      const fixedRaw = getVal(row, 'fixed_slot')
      let fixedSlot: number | null = null
      if (fixedRaw) {
        fixedSlot = parseIntStrict(fixedRaw, 'fixed_slot', rowNum)
        if (fixedSlot < 0) {
          throw new ParserError(`Row ${rowNum}: fixed_slot must be >= 0, got ${fixedSlot}`)
        }
      }
      examMeta.set(eid, { code, cname, duration, fixedSlot })
      examStudents.set(eid, [])
    }
    examStudents.get(eid)!.push(sid)
  }

  if (examMeta.size === 0) {
    throw new ParserError('Enrollment CSV contains no data rows')
  }

  return Array.from(examMeta.entries()).map(([eid, meta]) => ({
    exam_id: eid,
    course_code: meta.code,
    course_name: meta.cname,
    duration_minutes: meta.duration,
    student_ids: Array.from(new Set(examStudents.get(eid) ?? [])),
    fixed_slot: meta.fixedSlot,
    lecturer_ids: [],
    requires_accessible_room: false,
    room_exclusive: false,
  }))
}

export function parseRoomsCsv(csvText: string): Room[] {
  const rows = parseCsvRows(csvText)
  if (rows.length === 0) {
    throw new ParserError('Rooms CSV is empty or missing header row')
  }
  const headers = rows[0].map((h) => h.trim())
  const colIdx = new Map<string, number>()
  headers.forEach((h, idx) => {
    if (h) colIdx.set(h, idx)
  })
  const missing = ['room_id', 'capacity'].filter((c) => !colIdx.has(c))
  if (missing.length > 0) {
    throw new ParserError(`Rooms CSV missing required columns: ${missing.join(', ')}`)
  }

  const getVal = (r: string[], col: string): string => {
    const idx = colIdx.get(col)
    return idx !== undefined ? (r[idx] ?? '').trim() : ''
  }

  const rooms: Room[] = []
  const seenIds = new Set<string>()
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]
    const rowNum = i + 1
    const rid = getVal(row, 'room_id')
    if (!rid) throw new ParserError(`Row ${rowNum}: room_id must not be empty`)
    if (seenIds.has(rid)) throw new ParserError(`Row ${rowNum}: duplicate room_id ${JSON.stringify(rid)}`)
    seenIds.add(rid)
    const cap = parseIntStrict(getVal(row, 'capacity'), 'capacity', rowNum)
    if (cap <= 0) throw new ParserError(`Row ${rowNum}: room capacity must be > 0, got ${cap}`)
    const accRaw = (getVal(row, 'is_accessible') || 'false').toLowerCase()
    rooms.push({
      room_id: rid,
      name: getVal(row, 'name') || rid,
      capacity: cap,
      is_accessible: accRaw === '1' || accRaw === 'true' || accRaw === 'yes',
      building: getVal(row, 'building'),
    })
  }

  if (rooms.length === 0) {
    throw new ParserError('Rooms CSV contains no data rows')
  }
  return rooms
}

export function parseExcelWorkbook(
  buffer: Buffer,
  name: string,
  anonymize = false,
  salt = 'vju-examsched-2026',
): ProblemInstance {
  let wb: XLSX.WorkBook
  try {
    wb = XLSX.read(buffer, { type: 'buffer' })
  } catch (err) {
    throw new ParserError(`Failed to read Excel workbook: ${err instanceof Error ? err.message : String(err)}`)
  }
  const sheetMap = new Map<string, string>()
  for (const sname of wb.SheetNames) {
    sheetMap.set(sname.toLowerCase(), sname)
  }
  const enrollmentsSheet = sheetMap.get('enrollments')
  if (!enrollmentsSheet) {
    throw new ParserError("Excel workbook must contain an 'enrollments' sheet")
  }
  const enrollCsv = XLSX.utils.sheet_to_csv(wb.Sheets[enrollmentsSheet])
  const exams = parseEnrollmentsCsv(enrollCsv, anonymize, salt)

  let rooms: Room[] = []
  const roomsSheet = sheetMap.get('rooms')
  if (roomsSheet) {
    const roomsCsv = XLSX.utils.sheet_to_csv(wb.Sheets[roomsSheet])
    rooms = parseRoomsCsv(roomsCsv)
  }

  return {
    name,
    exams,
    rooms,
    num_slots: 30,
    slots_per_day: 3,
    special_needs: [],
    invigilators: [],
    hard_constraints: [],
    seed: 42,
  }
}

function normalizeHeaderKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

function pickColIndex(headers: string[], candidates: string[]): number {
  const normHeaders = headers.map((h) => normalizeHeaderKey(h))
  for (const cand of candidates) {
    const idx = normHeaders.indexOf(cand)
    if (idx !== -1) return idx
  }
  return -1
}

export function buildDefaultRooms(count: number, capacity: number): Room[] {
  const safeCount = Math.min(50, Math.max(1, Math.round(count) || 5))
  const safeCap = Math.min(500, Math.max(10, Math.round(capacity) || 40))
  const rooms: Room[] = []
  for (let i = 0; i < safeCount; i++) {
    const floor = Math.floor(i / 5) + 1
    const num = (i % 5) + 1
    const id = `P.${floor}0${num}`
    rooms.push({
      room_id: id,
      name: `Phòng ${id}`,
      capacity: safeCap,
      is_accessible: i === 0,
      building: `Khu A`,
    })
  }
  return rooms
}

export interface SimpleUploadOptions {
  name: string
  defaultRoomCount?: number
  defaultRoomCapacity?: number
  slotsPerDay?: number
  maxSlots?: number
  anonymize?: boolean
}

export function parseSimpleExamFile(
  buffer: Buffer,
  filename: string,
  options: SimpleUploadOptions,
): { instance: ProblemInstance; mode: 'enrollments' | 'counts' } {
  const ext = filename.toLowerCase().endsWith('.csv') ? 'csv' : 'xlsx'
  const slotsPerDay = Math.min(6, Math.max(1, Math.round(options.slotsPerDay ?? 3) || 3))
  const maxSlots = Math.min(90, Math.max(3, Math.round(options.maxSlots ?? 21) || 21))
  const defaultRooms = buildDefaultRooms(options.defaultRoomCount ?? 5, options.defaultRoomCapacity ?? 40)

  let rows: string[][] = []
  let roomsFromFile: Room[] = []

  if (ext === 'csv') {
    rows = parseCsvRows(buffer.toString('utf8'))
  } else {
    let wb: XLSX.WorkBook
    try {
      wb = XLSX.read(buffer, { type: 'buffer' })
    } catch (err) {
      throw new ParserError(
        `Không đọc được tệp bảng tính: ${err instanceof Error ? err.message : String(err)}`,
      )
    }
    if (wb.SheetNames.length === 0) {
      throw new ParserError('Tệp Excel không có sheet dữ liệu nào.')
    }
    const lowerMap = new Map(wb.SheetNames.map((n) => [normalizeHeaderKey(n), n]))

    // If standard multi-sheet enrollment workbook, delegate smoothly
    const enrollSheetName = lowerMap.get('enrollments') || lowerMap.get('dang_ky')
    const roomsSheetName = lowerMap.get('rooms') || lowerMap.get('phong') || lowerMap.get('phong_thi')
    if (roomsSheetName) {
      try {
        const roomRows = parseCsvRows(XLSX.utils.sheet_to_csv(wb.Sheets[roomsSheetName]))
        if (roomRows.length >= 2) {
          const rHeaders = roomRows[0]
          const rIdIdx = pickColIndex(rHeaders, ['room_id', 'ma_phong', 'phong', 'ten_phong', 'room', 'name'])
          const rCapIdx = pickColIndex(rHeaders, ['capacity', 'suc_chua', 'so_cho', 'cho_ngoi', 'seats'])
          if (rIdIdx !== -1 && rCapIdx !== -1) {
            const seen = new Set<string>()
            for (let i = 1; i < roomRows.length && roomsFromFile.length < 100; i++) {
              const rr = roomRows[i]
              const rid = (rr[rIdIdx] ?? '').trim()
              const capRaw = Number.parseInt((rr[rCapIdx] ?? '').replace(/[^\d]/g, ''), 10)
              if (rid && Number.isFinite(capRaw) && capRaw > 0 && !seen.has(rid)) {
                seen.add(rid)
                roomsFromFile.push({
                  room_id: rid,
                  name: rid,
                  capacity: capRaw,
                  is_accessible: roomsFromFile.length === 0,
                  building: 'Khu A',
                })
              }
            }
          }
        }
      } catch {
        roomsFromFile = []
      }
    }

    if (enrollSheetName) {
      const enrollCsv = XLSX.utils.sheet_to_csv(wb.Sheets[enrollSheetName])
      const exams = parseEnrollmentsCsv(enrollCsv, options.anonymize ?? true)
      return {
        mode: 'enrollments',
        instance: {
          name: options.name,
          exams,
          rooms: roomsFromFile.length > 0 ? roomsFromFile : defaultRooms,
          num_slots: maxSlots,
          slots_per_day: slotsPerDay,
          special_needs: [],
          invigilators: [],
          hard_constraints: [],
          seed: 42,
        },
      }
    }

    const firstSheet = wb.Sheets[wb.SheetNames[0]]
    rows = parseCsvRows(XLSX.utils.sheet_to_csv(firstSheet))
  }

  if (rows.length < 2) {
    throw new ParserError('Tệp cần có ít nhất 1 dòng tiêu đề và 1 dòng dữ liệu môn thi.')
  }
  if (rows.length > 5001) {
    throw new ParserError('Tệp vượt quá giới hạn 5.000 dòng. Vui lòng tách nhỏ dữ liệu.')
  }

  const headers = rows[0]
  const studentIdCol = pickColIndex(headers, ['student_id', 'ma_sinh_vien', 'mssv', 'ma_sv', 'student'])
  const examCol = pickColIndex(headers, [
    'exam_id',
    'course_code',
    'ma_mon',
    'ma_hoc_phan',
    'ma_mh',
    'subject_code',
    'code',
    'mon',
  ])

  // Auto-detect detailed enrollment list when student_id column exists
  if (studentIdCol !== -1 && examCol !== -1) {
    const cnameCol = pickColIndex(headers, ['course_name', 'ten_mon', 'ten_hoc_phan', 'subject_name', 'name'])
    const durCol = pickColIndex(headers, ['duration_minutes', 'duration', 'thoi_luong', 'phut'])
    const slotCol = pickColIndex(headers, ['fixed_slot', 'slot', 'ca_thi', 'ca'])
    const examMeta = new Map<string, { code: string; name: string; duration: number; fixedSlot: number | null }>()
    const examStudents = new Map<string, string[]>()
    for (let i = 1; i < rows.length; i++) {
      const r = rows[i]
      const eid = (r[examCol] ?? '').trim()
      let sid = (r[studentIdCol] ?? '').trim()
      if (!eid || !sid) continue
      if (options.anonymize ?? true) sid = anonymizeIdentifier(sid)
      if (!examMeta.has(eid)) {
        const dur = durCol !== -1 ? Number.parseInt((r[durCol] ?? '').replace(/[^\d]/g, ''), 10) : 90
        const fixedRaw = slotCol !== -1 ? (r[slotCol] ?? '').trim() : ''
        const fixedSlot = /^\d+$/.test(fixedRaw) ? Math.max(0, Number.parseInt(fixedRaw, 10) - 1) : null
        examMeta.set(eid, {
          code: eid,
          name: (cnameCol !== -1 ? (r[cnameCol] ?? '').trim() : '') || eid,
          duration: Number.isFinite(dur) && dur > 0 ? dur : 90,
          fixedSlot,
        })
        examStudents.set(eid, [])
      }
      examStudents.get(eid)!.push(sid)
    }
    const exams: Exam[] = Array.from(examMeta.entries()).map(([eid, meta]) => ({
      exam_id: eid,
      course_code: meta.code,
      course_name: meta.name,
      duration_minutes: meta.duration,
      student_ids: Array.from(new Set(examStudents.get(eid) ?? [])),
      fixed_slot: meta.fixedSlot,
      lecturer_ids: [],
      requires_accessible_room: false,
      room_exclusive: false,
    }))
    if (exams.length === 0) {
      throw new ParserError('Không tìm thấy dòng đăng ký môn thi hợp lệ nào trong tệp.')
    }
    return {
      mode: 'enrollments',
      instance: {
        name: options.name,
        exams,
        rooms: roomsFromFile.length > 0 ? roomsFromFile : defaultRooms,
        num_slots: maxSlots,
        slots_per_day: slotsPerDay,
        special_needs: [],
        invigilators: [],
        hard_constraints: [],
        seed: 42,
      },
    }
  }

  // Simple mode: just exam code + student count (and optional name/duration/day/shift)
  const countCol = pickColIndex(headers, [
    'student_count',
    'num_students',
    'so_sinh_vien',
    'si_so',
    'so_sv',
    'so_luong',
    'so_luong_sv',
    'count',
    'students',
  ])
  if (examCol === -1 || countCol === -1) {
    throw new ParserError(
      'Chưa nhận diện được cột bắt buộc. Vui lòng đảm bảo tệp có cột "Mã môn" (ma_mon / course_code) và "Số sinh viên" (so_sinh_vien / student_count).',
    )
  }

  const nameCol = pickColIndex(headers, ['course_name', 'ten_mon', 'ten_hoc_phan', 'subject_name', 'name'])
  const durCol = pickColIndex(headers, ['duration_minutes', 'duration', 'thoi_luong', 'phut'])
  const dayCol = pickColIndex(headers, ['day', 'ngay', 'ngay_thi'])
  const shiftCol = pickColIndex(headers, ['shift', 'slot', 'fixed_slot', 'ca', 'ca_thi'])

  const exams: Exam[] = []
  const seenExamIds = new Set<string>()
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i]
    const code = (r[examCol] ?? '').trim()
    if (!code) continue
    const rawCount = (r[countCol] ?? '').replace(/[^\d]/g, '')
    const studentCount = Number.parseInt(rawCount, 10)
    if (!Number.isFinite(studentCount) || studentCount <= 0) {
      throw new ParserError(`Dòng ${i + 1}: số sinh viên của môn "${code}" phải lớn hơn 0.`)
    }
    if (studentCount > 2000) {
      throw new ParserError(`Dòng ${i + 1}: số sinh viên của môn "${code}" vượt quá giới hạn 2.000.`)
    }

    let examId = code
    if (seenExamIds.has(examId)) {
      examId = `${code}_${i}`
    }
    seenExamIds.add(examId)

    const cname = (nameCol !== -1 ? (r[nameCol] ?? '').trim() : '') || code
    const durParsed = durCol !== -1 ? Number.parseInt((r[durCol] ?? '').replace(/[^\d]/g, ''), 10) : 90
    const duration = Number.isFinite(durParsed) && durParsed > 0 ? Math.min(240, durParsed) : 90

    let fixedSlot: number | null = null
    if (shiftCol !== -1 || dayCol !== -1) {
      const shiftNum = shiftCol !== -1 ? Number.parseInt((r[shiftCol] ?? '').replace(/[^\d]/g, ''), 10) : NaN
      const dayNum = dayCol !== -1 ? Number.parseInt((r[dayCol] ?? '').replace(/[^\d]/g, ''), 10) : NaN
      if (Number.isFinite(dayNum) && dayNum >= 1 && Number.isFinite(shiftNum) && shiftNum >= 1) {
        fixedSlot = (dayNum - 1) * slotsPerDay + Math.min(slotsPerDay, shiftNum) - 1
      } else if (Number.isFinite(shiftNum) && shiftNum >= 1) {
        fixedSlot = shiftNum - 1
      }
    }

    // Generate deterministic synthetic seat IDs solely for capacity/room-splitting calculations
    const studentIds: string[] = []
    for (let s = 1; s <= studentCount; s++) {
      studentIds.push(`${examId}_SV${String(s).padStart(3, '0')}`)
    }

    exams.push({
      exam_id: examId,
      course_code: code,
      course_name: cname,
      duration_minutes: duration,
      student_ids: studentIds,
      fixed_slot: fixedSlot,
      lecturer_ids: [],
      requires_accessible_room: false,
      room_exclusive: false,
    })

    if (exams.length >= 300) break
  }

  if (exams.length === 0) {
    throw new ParserError('Không tìm thấy môn thi hợp lệ nào trong tệp tải lên.')
  }

  const maxFixed = exams.reduce((m, e) => (e.fixed_slot !== null && e.fixed_slot > m ? e.fixed_slot : m), 0)
  return {
    mode: 'counts',
    instance: {
      name: options.name,
      exams,
      rooms: roomsFromFile.length > 0 ? roomsFromFile : defaultRooms,
      num_slots: Math.max(maxSlots, maxFixed + 1),
      slots_per_day: slotsPerDay,
      special_needs: [],
      invigilators: [],
      hard_constraints: [],
      seed: 42,
    },
  }
}
