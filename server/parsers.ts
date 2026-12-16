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

const VALID_BINARY_CONSTRAINTS = new Set<string>(['AFTER', 'EXCLUSION', 'COINCIDENCE'])

export function parseItc2007Text(name: string, text: string, seed = 42): ProblemInstance {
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
      if (duration <= 0) {
        throw new ParserError(`ITC line ${lineNo}: duration must be > 0, got ${duration}`)
      }
      examDurations.push(duration)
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
      if (!VALID_BINARY_CONSTRAINTS.has(kindRaw)) {
        throw new ParserError(`ITC line ${lineNo}: unknown constraint ${JSON.stringify(kindRaw)}`)
      }
      hardConstraints.push({ kind: kindRaw as HardConstraintKind, exam_a: `E${e1}`, exam_b: `E${e2}` })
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
