import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express, { type NextFunction, type Request, type Response } from 'express'
import multer from 'multer'
import { createServer as createViteServer } from 'vite'
import {
  branchAndBoundColoring,
  bronKerboschPivot,
  dsatur,
  preprocessInstance,
  welshPowell,
} from './server/coloring.js'
import {
  checkProofStatus,
  createDemoSession,
  createGoogleSession,
  extractBearerToken,
  getAllowedTeacherDomains,
  getProofFileForPreview,
  getReviewerEmail,
  getTeacherSession,
  isSmtpConfigured,
  isValidTeacherToken,
  listProofRequests,
  listVerifiedTeachers,
  maskEmail,
  requestTeacherOtp,
  requireTeacherAuth,
  reviewProofByToken,
  reviewProofInApp,
  revokeTeacherToken,
  revokeVerifiedTeacher,
  submitTeacherProof,
  TeacherAuthError,
  verifyTeacherOtp,
  type ProofKind,
} from './server/teacherAuth.js'
import { allocateRoomsForInstance, assignInvigilators } from './server/flow.js'
import { generateSmallDemo, generateVjuSynthetic } from './server/generator.js'
import {
  computeTorontoPenalty,
  countConsecutiveConflicts,
  solveMppReschedule,
  solveSaKempeFast,
} from './server/metaheuristic.js'
import type {
  ColoringAlgorithm,
  ColoringResponse,
  FlowDiagramResponse,
  ProblemInstance,
  RoomFlowLink,
  RoomLayoutConfig,
  RoomLayoutView,
  SeatOccupant,
  SeatOverrideKind,
} from './server/models.js'
import {
  anonymizeIdentifier,
  buildDefaultRooms,
  detectUploadedFormat,
  orderTorontoPairFiles,
  ParserError,
  parseEnrollmentsCsv,
  parseExcelWorkbook,
  parseItc2007Text,
  parseProblemInstanceJson,
  parseRoomsCsv,
  parseSimpleExamFile,
  parseTorontoTexts,
} from './server/parsers.js'
import { exportSchedulePdf, exportScheduleXlsx } from './server/reporting.js'
import { runStore, type RunRecord } from './server/runStore.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT ?? 3000)
const IS_PROD = process.env.NODE_ENV === 'production'

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
})

function wrapSimpleColoring(
  graph: ReturnType<typeof preprocessInstance>['graph'],
  colors: number[],
  cliqueLb: number,
  elapsedMs: number,
): ColoringResponse {
  const slotsUsed = new Set(colors).size
  const isOpt = cliqueLb > 0 && slotsUsed === cliqueLb
  const gap =
    isOpt || cliqueLb === 0
      ? 0.0
      : Math.max(0.0, (slotsUsed - cliqueLb) / Math.max(1e-9, slotsUsed))
  const pen = computeTorontoPenalty(graph, colors)
  const assignment: Record<string, number> = {}
  for (let i = 0; i < graph.numVertices; i++) assignment[graph.examIds[i]] = colors[i]
  return {
    num_slots_used: slotsUsed,
    assignment,
    clique_lower_bound: cliqueLb,
    fractional_lower_bound: null,
    is_proven_optimal: isOpt,
    toronto_penalty: pen,
    consecutive_conflicts: countConsecutiveConflicts(graph, colors),
    solve_time_ms: elapsedMs,
    gap,
    convergence_history: [[0, Number(pen.toFixed(6))]],
  }
}

function annotateMaxSlots(result: ColoringResponse, maxSlotsRequested: number): ColoringResponse {
  const exceeded = result.num_slots_used > maxSlotsRequested
  return {
    ...result,
    max_slots_requested: maxSlotsRequested,
    exceeded_max_slots: exceeded,
    warning_message: exceeded
      ? `Cần tối thiểu ${result.num_slots_used} ca thi để không bị trùng sinh viên (vượt giới hạn ${maxSlotsRequested} ca bạn đặt). Hãy tăng "Số ca tối đa" hoặc kiểm tra lại nhóm môn đụng độ nhiều nhất.`
      : null,
  }
}

const roomLayoutOverrides = new Map<string, RoomLayoutConfig>()
let publicActiveRunId: string | null = null

function defaultLayoutForRoom(room: ProblemInstance['rooms'][number]): RoomLayoutConfig {
  const cap = Math.max(6, room.capacity)
  const seatsPerDesk = cap >= 36 ? 2 : cap >= 18 ? 2 : 1
  const totalDesks = Math.ceil(cap / seatsPerDesk)
  const cols = totalDesks <= 8 ? 4 : totalDesks <= 18 ? 6 : 8
  const rows = Math.min(12, Math.max(2, Math.ceil(totalDesks / cols)))
  const aisleAfterCols = cols >= 6 ? [Math.floor(cols / 2) - 1] : cols >= 4 ? [1] : []
  return {
    room_id: room.room_id,
    room_name: room.name || room.room_id,
    building: room.building || 'Khu A',
    capacity: room.capacity,
    is_accessible: room.is_accessible,
    rows,
    cols,
    seats_per_desk: seatsPerDesk,
    aisle_after_cols: aisleAfterCols,
    seat_overrides: {},
  }
}

function buildSeatCode(rowIdx: number, deskColIdx: number, seatPos: number, seatsPerDesk: number): string {
  const rowLetter = String.fromCharCode(65 + (rowIdx % 26))
  const seatNum = deskColIdx * seatsPerDesk + seatPos + 1
  return `${rowLetter}${String(seatNum).padStart(2, '0')}`
}

function getRoomLayoutViews(record: RunRecord, requestedSlot?: number | null): RoomLayoutView[] {
  const rooms = record.instance.rooms
  const examById = new Map(record.instance.exams.map((ex) => [ex.exam_id, ex]))
  const allocsByRoom = new Map<string, Array<{ slot_id: number; exam_id: string; assigned_students: number }>>()
  if (record.roomAllocation) {
    for (const a of record.roomAllocation.allocations) {
      const list = allocsByRoom.get(a.room_id) ?? []
      list.push({ slot_id: a.slot_id, exam_id: a.exam_id, assigned_students: a.assigned_students })
      allocsByRoom.set(a.room_id, list)
    }
  }

  // Precompute student offset per (exam_id, room_id) so SBD matches /lookup
  const examRoomOffset = new Map<string, { start: number; count: number }>()
  if (record.roomAllocation) {
    const cursorByExam = new Map<string, number>()
    for (const a of record.roomAllocation.allocations) {
      const start = cursorByExam.get(a.exam_id) ?? 0
      examRoomOffset.set(`${a.exam_id}::${a.room_id}`, { start, count: a.assigned_students })
      cursorByExam.set(a.exam_id, start + a.assigned_students)
    }
  }

  return rooms.map((room) => {
    const overrideKey = `${record.runId}::${room.room_id}`
    const config = roomLayoutOverrides.get(overrideKey) ?? defaultLayoutForRoom(room)
    const roomAllocs = allocsByRoom.get(room.room_id) ?? []
    const slotSet = new Set(roomAllocs.map((a) => a.slot_id))
    const availableSlots = Array.from(slotSet).sort((a, b) => a - b)
    const activeSlot =
      requestedSlot !== undefined && requestedSlot !== null && slotSet.has(requestedSlot)
        ? requestedSlot
        : availableSlots[0] ?? null

    const assignedStudentsQueue: Array<{
      student_id: string
      seat_number: string
      exam_id: string
      course_code: string
      slot_id: number
    }> = []

    if (activeSlot !== null) {
      const slotAllocs = roomAllocs.filter((a) => a.slot_id === activeSlot)
      for (const sa of slotAllocs) {
        const exam = examById.get(sa.exam_id)
        const offsetInfo = examRoomOffset.get(`${sa.exam_id}::${room.room_id}`)
        if (!exam || !offsetInfo) continue
        const slice = exam.student_ids.slice(offsetInfo.start, offsetInfo.start + offsetInfo.count)
        slice.forEach((sid, idx) => {
          assignedStudentsQueue.push({
            student_id: sid,
            seat_number: `SBD-${String(idx + 1).padStart(3, '0')}`,
            exam_id: exam.exam_id,
            course_code: exam.course_code,
            slot_id: activeSlot,
          })
        })
      }
    }

    const totalSeats = config.rows * config.cols * config.seats_per_desk
    const occupants: SeatOccupant[] = []
    let qIdx = 0

    for (let s = 0; s < totalSeats; s++) {
      const perRow = config.cols * config.seats_per_desk
      const rowIdx = Math.floor(s / perRow)
      const inRow = s % perRow
      const colIdx = Math.floor(inRow / config.seats_per_desk)
      const seatPos = inRow % config.seats_per_desk
      const seatCode = buildSeatCode(rowIdx, colIdx, seatPos, config.seats_per_desk)
      const ov = config.seat_overrides[seatCode]

      if (ov === 'blocked') {
        occupants.push({
          seat_index: s,
          seat_code: seatCode,
          student_id: null,
          seat_number: null,
          exam_id: null,
          course_code: null,
          slot_id: activeSlot,
          status: 'blocked',
        })
        continue
      }

      if (qIdx < assignedStudentsQueue.length) {
        const st = assignedStudentsQueue[qIdx++]
        occupants.push({
          seat_index: s,
          seat_code: seatCode,
          student_id: st.student_id,
          seat_number: st.seat_number,
          exam_id: st.exam_id,
          course_code: st.course_code,
          slot_id: st.slot_id,
          status: ov === 'priority' ? 'priority' : 'assigned',
        })
      } else {
        occupants.push({
          seat_index: s,
          seat_code: seatCode,
          student_id: null,
          seat_number: null,
          exam_id: null,
          course_code: null,
          slot_id: activeSlot,
          status: ov === 'priority' ? 'priority' : 'empty',
        })
      }
    }

    return {
      config,
      available_slots: availableSlots,
      active_slot: activeSlot,
      occupants,
    }
  })
}

function buildFlowDiagrams(record: RunRecord): FlowDiagramResponse {
  const g = record.graph
  const assignment = record.coloring?.assignment ?? {}
  const slotsPerDay = record.instance.slots_per_day
  const examById = new Map(record.instance.exams.map((ex) => [ex.exam_id, ex]))

  const pairs: FlowDiagramResponse['student_flows'] = []
  for (let u = 0; u < g.numVertices; u++) {
    for (const [v, w] of g.adj[u].entries()) {
      if (u >= v) continue
      const exA = examById.get(g.examIds[u])
      const exB = examById.get(g.examIds[v])
      const sA = assignment[g.examIds[u]] ?? null
      const sB = assignment[g.examIds[v]] ?? null
      pairs.push({
        source_exam_id: g.examIds[u],
        source_code: exA?.course_code ?? g.examIds[u],
        target_exam_id: g.examIds[v],
        target_code: exB?.course_code ?? g.examIds[v],
        shared_students: w,
        source_slot: sA,
        target_slot: sB,
        resolved: sA === null || sB === null || sA !== sB,
      })
    }
  }
  pairs.sort((a, b) => Number(a.resolved) - Number(b.resolved) || b.shared_students - a.shared_students)
  const studentFlowsTotal = pairs.length
  const studentConflictsTotal = pairs.filter((p) => !p.resolved).length
  const studentFlows = pairs.slice(0, 14)

  const invById = new Map(record.instance.invigilators.map((iv) => [iv.invigilator_id, iv]))
  const dutiesByInv = new Map<string, FlowDiagramResponse['invigilator_flows'][number]['day_pairs']>()
  if (record.invigilators) {
    for (const a of record.invigilators.assignments) {
      const ex = examById.get(a.exam_id)
      const list = dutiesByInv.get(a.invigilator_id) ?? []
      list.push({
        slot_id: a.slot_id,
        day: Math.floor(a.slot_id / slotsPerDay) + 1,
        slot_in_day: (a.slot_id % slotsPerDay) + 1,
        room_id: a.room_id,
        exam_id: a.exam_id,
        course_code: ex?.course_code ?? a.exam_id,
      })
      dutiesByInv.set(a.invigilator_id, list)
    }
  }

  const invigilatorFlows: FlowDiagramResponse['invigilator_flows'] = []
  for (const [invId, list] of dutiesByInv.entries()) {
    list.sort((a, b) => a.slot_id - b.slot_id)
    const invMeta = invById.get(invId)
    let hasConflict = false
    let conflictNote = 'An toàn — không trùng ca trực'

    const seenSlotRoom = new Map<number, string>()
    for (const item of list) {
      const prevRoom = seenSlotRoom.get(item.slot_id)
      if (prevRoom !== undefined && prevRoom !== item.room_id) {
        hasConflict = true
        conflictNote = `Trùng 2 phòng (${prevRoom} & ${item.room_id}) trong Ngày ${item.day} · Ca ${item.slot_in_day}`
        break
      }
      if (invMeta?.unavailable_slots.has(item.slot_id)) {
        hasConflict = true
        conflictNote = `Xung đột ca bận Ngày ${item.day} · Ca ${item.slot_in_day}`
        break
      }
      if (invMeta?.taught_exam_ids.has(item.exam_id)) {
        hasConflict = true
        conflictNote = `Gác đúng môn mình dạy (${item.course_code})`
        break
      }
      seenSlotRoom.set(item.slot_id, item.room_id)
    }

    invigilatorFlows.push({
      invigilator_id: invId,
      name: invMeta?.name ?? invId,
      shift_count: list.length,
      day_pairs: list,
      has_conflict: hasConflict,
      conflict_note: conflictNote,
    })
  }
  invigilatorFlows.sort(
    (a, b) => Number(b.has_conflict) - Number(a.has_conflict) || b.shift_count - a.shift_count,
  )

  const totalRoomCapacity = record.instance.rooms.reduce((sum, r) => sum + r.capacity, 0)
  const slotDemand = new Map<number, { demand: number; exams: Set<string>; rooms: Set<string> }>()
  if (record.roomAllocation) {
    for (const a of record.roomAllocation.allocations) {
      const entry = slotDemand.get(a.slot_id) ?? { demand: 0, exams: new Set(), rooms: new Set() }
      entry.demand += a.assigned_students
      entry.exams.add(examById.get(a.exam_id)?.course_code ?? a.exam_id)
      entry.rooms.add(a.room_id)
      slotDemand.set(a.slot_id, entry)
    }
  }

  const diagBySlot = new Map(
    (record.roomAllocation?.min_cut_diagnostics ?? []).map((d) => [d.slot_id, d]),
  )

  const roomBottlenecks: FlowDiagramResponse['room_bottlenecks'] = []
  const allSlots = Array.from(new Set([...slotDemand.keys(), ...diagBySlot.keys()])).sort((a, b) => a - b)
  for (const slotId of allSlots) {
    const diag = diagBySlot.get(slotId)
    const info = slotDemand.get(slotId)
    const demand = diag?.total_demand ?? info?.demand ?? 0
    const maxFlow = diag?.max_flow_value ?? demand
    const deficit = diag?.seat_deficit ?? 0
    const status: 'ok' | 'tight' | 'deficit' =
      deficit > 0 ? 'deficit' : totalRoomCapacity > 0 && demand >= totalRoomCapacity * 0.85 ? 'tight' : 'ok'
    roomBottlenecks.push({
      slot_id: slotId,
      day: Math.floor(slotId / slotsPerDay) + 1,
      slot_in_day: (slotId % slotsPerDay) + 1,
      total_demand: demand,
      max_flow_value: maxFlow,
      seat_deficit: deficit,
      contending_exams: diag
        ? diag.contending_exam_ids.map((eid) => examById.get(eid)?.course_code ?? eid)
        : Array.from(info?.exams ?? []),
      saturated_rooms: diag?.saturated_room_ids ?? Array.from(info?.rooms ?? []).slice(0, 6),
      status,
    })
  }
  roomBottlenecks.sort((a, b) => b.seat_deficit - a.seat_deficit || b.total_demand - a.total_demand)

  const roomById = new Map(record.instance.rooms.map((r) => [r.room_id, r]))
  const flowLinkMap = new Map<string, RoomFlowLink>()
  if (record.roomAllocation) {
    for (const a of record.roomAllocation.allocations) {
      const key = `${a.slot_id}::${a.room_id}`
      const rm = roomById.get(a.room_id)
      const code = examById.get(a.exam_id)?.course_code ?? a.exam_id
      const existing = flowLinkMap.get(key)
      if (existing) {
        existing.assigned_students += a.assigned_students
        if (!existing.exam_codes.includes(code)) existing.exam_codes.push(code)
      } else {
        flowLinkMap.set(key, {
          slot_id: a.slot_id,
          day: Math.floor(a.slot_id / slotsPerDay) + 1,
          slot_in_day: (a.slot_id % slotsPerDay) + 1,
          room_id: a.room_id,
          room_name: rm?.name ?? a.room_id,
          room_capacity: rm?.capacity ?? a.assigned_students,
          assigned_students: a.assigned_students,
          exam_codes: [code],
        })
      }
    }
  }
  const roomFlowLinks = Array.from(flowLinkMap.values()).sort(
    (a, b) => a.slot_id - b.slot_id || b.assigned_students - a.assigned_students,
  )

  return {
    run_id: record.runId,
    slots_per_day: slotsPerDay,
    total_capacity: totalRoomCapacity,
    student_flows: studentFlows,
    student_flows_total: studentFlowsTotal,
    student_conflicts_total: studentConflictsTotal,
    invigilator_flows: invigilatorFlows.slice(0, 12),
    room_bottlenecks: roomBottlenecks,
    room_flow_links: roomFlowLinks,
  }
}

function seedPublicActiveRun(): RunRecord {
  const inst = generateSmallDemo(42)
  const record = runStore.create(inst)
  const model = preprocessInstance(inst)
  const g = model.graph
  const { bestClique } = bronKerboschPivot(g, 500, 64)
  const initColors = dsatur(g, model.preassigned)
  const maxInit = initColors.length > 0 ? Math.max(...initColors) + 1 : 1
  const requestedSlots = Math.max(18, maxInit)
  const coloring = solveSaKempeFast(g, initColors, {
    numSlots: requestedSlots,
    fixedNodes: model.fixedNodes,
    cliqueLowerBound: bestClique.length,
    seed: 42,
    maxIterations: 4000,
    sameDayForbidden: model.sameDayForbidden.size > 0 ? model.sameDayForbidden : null,
    slotsPerDay: inst.slots_per_day,
  })
  record.coloring = annotateMaxSlots(coloring, requestedSlots)
  record.roomAllocation = allocateRoomsForInstance(
    inst,
    coloring.assignment,
    model.separateRoomCounts.size > 0 ? model.separateRoomCounts : null,
  )
  record.invigilators = assignInvigilators(record.roomAllocation.allocations, inst.invigilators)
  record.status = 'completed'
  runStore.save(record)
  publicActiveRunId = record.runId
  return record
}

async function startServer(): Promise<void> {
  const app = express()
  app.use(express.json({ limit: '25mb' }))

  seedPublicActiveRun()

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ready: true, seed: 42, summary: 'CoreStatus(ready=True, seed=42)' })
  })

  // Public active run summary for Students (strictly hides global stats, coloring, room load & invigilators)
  app.get('/api/v1/public/active-run', (req: Request, res: Response) => {
    const record = (publicActiveRunId && runStore.get(publicActiveRunId)) || seedPublicActiveRun()
    const isTeacher = isValidTeacherToken(extractBearerToken(req))
    if (isTeacher) {
      res.json(record.toStatusResponse())
      return
    }
    const isDemo = record.instance.name.toLowerCase().includes('rand_') || record.instance.name.toLowerCase().includes('demo')
    res.json({
      run_id: record.runId,
      dataset_name: record.instance.name,
      status: record.status,
      error_message: null,
      slots_per_day: record.instance.slots_per_day,
      has_schedule: Boolean(record.coloring),
      has_rooms: Boolean(record.roomAllocation),
      is_demo: isDemo,
      graph_stats: { num_exams: 0, num_students: 0, num_edges: 0, max_degree: 0, density: 0 },
      coloring: null,
      room_allocation: null,
      invigilators: null,
    })
  })

  // Teacher Verification & Auth routes (Demo open entry + Google Sign-In + ID Card / Other Proof + optional Email OTP)
  app.get('/api/v1/teacher/auth/status', (_req: Request, res: Response) => {
    res.json({
      allowed_domains: getAllowedTeacherDomains(),
      smtp_configured: isSmtpConfigured(),
      reviewer_email_configured: Boolean(getReviewerEmail()),
      gmail_oauth_ready: true,
      demo_mode_enabled: true,
    })
  })

  app.post('/api/v1/teacher/auth/demo-enter', (_req: Request, res: Response) => {
    res.json(createDemoSession())
  })

  app.post('/api/v1/teacher/auth/google-enter', (req: Request, res: Response) => {
    try {
      const body = (req.body as { email?: unknown; display_name?: unknown } | undefined) ?? {}
      const result = createGoogleSession(String(body.email ?? ''), String(body.display_name ?? ''))
      res.json(result)
    } catch (err) {
      if (err instanceof TeacherAuthError) {
        res.status(err.status).json({ detail: err.message })
        return
      }
      res.status(400).json({ detail: 'Không thể tạo phiên đăng nhập Google.' })
    }
  })

  app.get('/api/v1/teacher/auth/me', (req: Request, res: Response) => {
    const sess = getTeacherSession(extractBearerToken(req))
    res.json({
      authenticated: Boolean(sess),
      email_masked: sess ? maskEmail(sess.email) : null,
      display_name: sess ? sess.displayName : null,
      method: sess ? sess.method : null,
    })
  })

  app.post('/api/v1/teacher/auth/request-otp', async (req: Request, res: Response) => {
    try {
      const body = (req.body as { email?: unknown; gmail_token?: unknown } | undefined) ?? {}
      const email = String(body.email ?? '')
      const gmailToken =
        (typeof body.gmail_token === 'string' && body.gmail_token.trim()) ||
        extractBearerToken(req)
      const result = await requestTeacherOtp(email, gmailToken)
      res.json(result)
    } catch (err) {
      if (err instanceof TeacherAuthError) {
        res.status(err.status).json({ detail: err.message })
        return
      }
      res.status(500).json({ detail: err instanceof Error ? err.message : 'Không thể gửi mã OTP.' })
    }
  })

  app.post('/api/v1/teacher/auth/verify-otp', (req: Request, res: Response) => {
    try {
      const body = (req.body as { email?: unknown; code?: unknown } | undefined) ?? {}
      const result = verifyTeacherOtp(String(body.email ?? ''), String(body.code ?? ''))
      res.json(result)
    } catch (err) {
      if (err instanceof TeacherAuthError) {
        res.status(err.status).json({ detail: err.message })
        return
      }
      res.status(500).json({ detail: 'Lỗi xác minh mã OTP.' })
    }
  })

  const proofUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
  })

  app.post(
    '/api/v1/teacher/auth/submit-proof',
    proofUpload.single('proof_file'),
    async (req: Request, res: Response) => {
      try {
        const file = req.file
        if (!file) {
          res.status(422).json({ detail: 'Vui lòng đính kèm ảnh hoặc PDF minh chứng.' })
          return
        }
        const rawKind = String(req.body.proof_kind ?? 'id_card')
        const proofKind: ProofKind = rawKind === 'other_proof' ? 'other_proof' : 'id_card'
        const gmailToken =
          (typeof req.body.gmail_token === 'string' && req.body.gmail_token.trim()) ||
          extractBearerToken(req)
        const forwardedProto = String(req.headers['x-forwarded-proto'] ?? req.protocol ?? 'http')
        const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? `localhost:${PORT}`)
        const appOrigin = `${forwardedProto.split(',')[0].trim()}://${host.split(',')[0].trim()}`

        const result = await submitTeacherProof({
          fullName: String(req.body.full_name ?? ''),
          email: String(req.body.email ?? ''),
          department: String(req.body.department ?? ''),
          proofKind,
          note: String(req.body.note ?? ''),
          fileBuffer: file.buffer,
          originalFilename: file.originalname,
          declaredMime: file.mimetype,
          appOrigin,
          gmailBearerToken: gmailToken,
        })
        res.json(result)
      } catch (err) {
        if (err instanceof TeacherAuthError) {
          res.status(err.status).json({ detail: err.message })
          return
        }
        res.status(422).json({
          detail: err instanceof Error ? err.message : 'Không thể tiếp nhận hồ sơ minh chứng.',
        })
      }
    },
  )

  app.get('/api/v1/teacher/auth/proof-status', (req: Request, res: Response) => {
    try {
      const requestId = String(req.query.request_id ?? '')
      const trackingToken = String(req.query.tracking_token ?? '')
      res.json(checkProofStatus(requestId, trackingToken))
    } catch (err) {
      if (err instanceof TeacherAuthError) {
        res.status(err.status).json({ detail: err.message })
        return
      }
      res.status(500).json({ detail: 'Không kiểm tra được trạng thái hồ sơ.' })
    }
  })

  app.get('/api/v1/teacher/proof-review/:requestId', (req: Request, res: Response) => {
    const requestId = String(req.params.requestId)
    const action = req.query.action === 'reject' ? 'reject' : 'approve'
    const token = String(req.query.token ?? '')
    try {
      const result = reviewProofByToken(requestId, action, token)
      const safeName = result.fullName.replace(/[&<>"']/g, '')
      const msg =
        result.status === 'approved'
          ? `Đã phê duyệt quyền Giáo viên cho ${safeName} (${result.requestId}).`
          : `Đã từ chối hồ sơ minh chứng ${result.requestId}.`
      res
        .status(200)
        .type('html')
        .send(
          `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>ExamSched — Xử lý hồ sơ</title></head><body style="font-family:system-ui,sans-serif;background:#191311;color:#f5eee8;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px"><div style="max-width:440px;border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:24px;background:#221a17"><h1 style="margin:0 0 8px;font-size:18px">ExamSched</h1><p style="margin:0;line-height:1.6;color:#d6c8bd">${msg}</p></div></body></html>`,
        )
    } catch (err) {
      const text = (err instanceof Error ? err.message : 'Yêu cầu không hợp lệ.').replace(/[&<>"']/g, '')
      res
        .status(err instanceof TeacherAuthError ? err.status : 400)
        .type('html')
        .send(
          `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>ExamSched</title></head><body style="font-family:system-ui,sans-serif;background:#191311;color:#f5eee8;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px"><div style="max-width:440px;border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:24px;background:#221a17"><h1 style="margin:0 0 8px;font-size:18px">Không thể xử lý</h1><p style="margin:0;line-height:1.6;color:#f0a899">${text}</p></div></body></html>`,
        )
    }
  })

  app.get('/api/v1/teacher/proofs', requireTeacherAuth, (_req: Request, res: Response) => {
    const requests = listProofRequests()
    const verified = listVerifiedTeachers()
    const pendingCount = requests.filter((r) => r.status === 'pending').length
    res.json({
      requests,
      verified_teachers: verified,
      pending_count: pendingCount,
    })
  })

  app.get(
    '/api/v1/teacher/proofs/:requestId/file',
    requireTeacherAuth,
    (req: Request, res: Response) => {
      try {
        const info = getProofFileForPreview(String(req.params.requestId))
        const safeHeaderName = info.filename.replace(/["\r\n]/g, '_')
        res.setHeader('Content-Type', info.mimeType)
        res.setHeader('Content-Disposition', `inline; filename="${safeHeaderName}"`)
        res.setHeader('X-Content-Type-Options', 'nosniff')
        res.setHeader('Cache-Control', 'no-store')
        res.sendFile(info.resolvedPath)
      } catch (err) {
        if (err instanceof TeacherAuthError) {
          res.status(err.status).json({ detail: err.message })
          return
        }
        res.status(500).json({ detail: 'Không thể tải tệp minh chứng.' })
      }
    },
  )

  app.post(
    '/api/v1/teacher/proofs/:requestId/review',
    requireTeacherAuth,
    (req: Request, res: Response) => {
      try {
        const body = (req.body as { action?: unknown } | undefined) ?? {}
        const action = body.action === 'reject' ? 'reject' : 'approve'
        const sess = getTeacherSession(extractBearerToken(req))
        const reviewerLabel = sess ? `${sess.displayName} (Cài đặt)` : 'Cài đặt ứng dụng'
        const result = reviewProofInApp(String(req.params.requestId), action, reviewerLabel)
        res.json(result)
      } catch (err) {
        if (err instanceof TeacherAuthError) {
          res.status(err.status).json({ detail: err.message })
          return
        }
        res.status(400).json({ detail: 'Không thể cập nhật trạng thái hồ sơ.' })
      }
    },
  )

  app.delete(
    '/api/v1/teacher/verified/:id',
    requireTeacherAuth,
    (req: Request, res: Response) => {
      const ok = revokeVerifiedTeacher(String(req.params.id))
      if (!ok) {
        res.status(404).json({ detail: 'Không tìm thấy giáo viên cần thu hồi quyền.' })
        return
      }
      res.json({ ok: true })
    },
  )

  app.post('/api/v1/teacher/auth/logout', (req: Request, res: Response) => {
    revokeTeacherToken(extractBearerToken(req))
    res.json({ ok: true })
  })

  // One-Step File Upload -> Auto Schedule & Room Allocation (Teacher only)
  app.post(
    '/api/v1/runs/auto-allocate',
    requireTeacherAuth,
    upload.fields([
      { name: 'primary_file', maxCount: 1 },
      { name: 'secondary_file', maxCount: 1 },
    ]),
    (req: Request, res: Response) => {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined
      const primary = files?.primary_file?.[0]
      const secondary = files?.secondary_file?.[0]
      if (!primary) {
        res.status(422).json({ detail: 'Vui lòng chọn tệp lịch thi (.xlsx hoặc .csv).' })
        return
      }

      const rawMode = String(req.body.format ?? 'auto').toLowerCase()
      const rawName = String(req.body.name ?? '').trim() || primary.originalname.replace(/\.[^.]+$/, '') || 'lich_thi'
      const defaultRoomCount = Number.parseInt(String(req.body.room_count ?? '5'), 10) || 5
      const defaultRoomCapacity = Number.parseInt(String(req.body.room_capacity ?? '40'), 10) || 40
      const slotsPerDay = Math.min(6, Math.max(1, Number.parseInt(String(req.body.slots_per_day ?? '3'), 10) || 3))
      const maxDays = Math.min(30, Math.max(1, Number.parseInt(String(req.body.max_days ?? '7'), 10) || 7))
      const maxSlots = Math.max(3, maxDays * slotsPerDay)
      const anonymize = String(req.body.anonymize ?? 'true').toLowerCase() !== 'false'
      const publishNow = String(req.body.publish ?? 'false').toLowerCase() === 'true'
      const augmentRooms = String(req.body.augment_rooms ?? 'false').toLowerCase() === 'true'

      try {
        const primaryHead = primary.buffer.subarray(0, 4096).toString('utf8')
        const detectedFormat = detectUploadedFormat(primary.originalname, secondary?.originalname, primaryHead)
        const mode = rawMode === 'auto' ? detectedFormat : rawMode

        let inst: ProblemInstance
        let parseMode: 'counts' | 'enrollments' | 'toronto' | 'itc2007' | 'json' = 'counts'
        let usedDefaultRooms = false
        let augmentedRooms = false
        const notes: string[] = []

        if (mode === 'toronto') {
          if (!secondary) {
            res.status(422).json({
              detail: 'Định dạng Toronto cần đủ cả 2 tệp (.crs và .stu). Vui lòng chọn thêm tệp còn lại.',
            })
            return
          }
          const ordered = orderTorontoPairFiles(
            { originalname: primary.originalname, text: primary.buffer.toString('utf8') },
            { originalname: secondary.originalname, text: secondary.buffer.toString('utf8') },
          )
          if (ordered.swapped) {
            notes.push('Hệ thống đã tự sắp lại đúng thứ tự tệp .crs và .stu.')
          }
          inst = parseTorontoTexts(rawName, ordered.crs.text, ordered.stu.text, maxSlots, 42, { anonymize })
          inst.slots_per_day = slotsPerDay
          if (inst.rooms.length === 0) {
            inst.rooms = buildDefaultRooms(defaultRoomCount, defaultRoomCapacity)
            usedDefaultRooms = true
            notes.push(
              `Bộ Toronto không chứa danh sách phòng nên đã dùng ${inst.rooms.length} phòng mặc định × ${defaultRoomCapacity} chỗ.`,
            )
          }
          parseMode = 'toronto'
        } else if (mode === 'itc2007') {
          inst = parseItc2007Text(rawName, primary.buffer.toString('utf8'), 42, false, {
            slotsPerDay,
            anonymize,
          })
          if (inst.rooms.length === 0) {
            inst.rooms = buildDefaultRooms(defaultRoomCount, defaultRoomCapacity)
            usedDefaultRooms = true
            notes.push(`Tệp ITC 2007 không có [Rooms] nên đã dùng ${inst.rooms.length} phòng mặc định.`)
          } else if (augmentRooms) {
            const backup = buildDefaultRooms(defaultRoomCount, defaultRoomCapacity, 'DP', 'Dự phòng')
            inst.rooms = [...inst.rooms, ...backup]
            augmentedRooms = true
            notes.push(`Đã giữ nguyên [Rooms] gốc và bổ sung thêm ${backup.length} phòng dự phòng (${defaultRoomCapacity} chỗ/phòng).`)
          }
          parseMode = 'itc2007'
        } else if (mode === 'json') {
          let parsedJson: unknown
          try {
            parsedJson = JSON.parse(primary.buffer.toString('utf8'))
          } catch {
            res.status(422).json({ detail: 'Tệp JSON không hợp lệ hoặc bị hỏng cấu trúc.' })
            return
          }
          inst = parseProblemInstanceJson(parsedJson, rawName, anonymize)
          inst.slots_per_day = slotsPerDay
          if (inst.rooms.length === 0) {
            inst.rooms = buildDefaultRooms(defaultRoomCount, defaultRoomCapacity)
            usedDefaultRooms = true
            notes.push(`Tệp JSON chưa có danh sách phòng nên đã dùng ${inst.rooms.length} phòng mặc định.`)
          } else if (augmentRooms) {
            const backup = buildDefaultRooms(defaultRoomCount, defaultRoomCapacity, 'DP', 'Dự phòng')
            inst.rooms = [...inst.rooms, ...backup]
            augmentedRooms = true
            notes.push(`Đã bổ sung thêm ${backup.length} phòng dự phòng.`)
          }
          parseMode = 'json'
        } else {
          const parsed = parseSimpleExamFile(primary.buffer, primary.originalname, {
            name: rawName,
            defaultRoomCount,
            defaultRoomCapacity,
            slotsPerDay,
            maxSlots,
            anonymize,
          })
          inst = parsed.instance
          parseMode = parsed.mode
        }

        const record = runStore.create(inst)
        const model = preprocessInstance(inst)
        const g = model.graph
        const { bestClique } = bronKerboschPivot(g, 400, 64)
        const initColors = dsatur(g, model.preassigned)
        const maxInit = initColors.length > 0 ? Math.max(...initColors) + 1 : 1
        const requestedSlots = Math.max(inst.num_slots, maxInit)

        let coloring: ColoringResponse
        if (g.numEdges === 0) {
          // Simple count list with fixed slots or no student-overlap graph: pack exams respecting fixed slots & capacity
          const totalCap = inst.rooms.reduce((s, r) => s + r.capacity, 0) || defaultRoomCount * defaultRoomCapacity
          const slotUsed = new Map<number, number>()
          const assignment: Record<string, number> = {}
          // First honor fixed slots
          for (const ex of inst.exams) {
            if (ex.fixed_slot !== null) {
              assignment[ex.exam_id] = ex.fixed_slot
              slotUsed.set(ex.fixed_slot, (slotUsed.get(ex.fixed_slot) ?? 0) + ex.student_ids.length)
            }
          }
          // Then place remaining exams largest-first into the earliest slot that fits capacity (otherwise lightest slot)
          const unfixed = inst.exams
            .filter((ex) => ex.fixed_slot === null)
            .sort((a, b) => b.student_ids.length - a.student_ids.length)
          for (const ex of unfixed) {
            const need = ex.student_ids.length
            let chosen = -1
            for (let s = 0; s < requestedSlots; s++) {
              if ((slotUsed.get(s) ?? 0) + need <= totalCap) {
                chosen = s
                break
              }
            }
            if (chosen === -1) {
              let bestLoad = Number.POSITIVE_INFINITY
              chosen = 0
              for (let s = 0; s < requestedSlots; s++) {
                const load = slotUsed.get(s) ?? 0
                if (load < bestLoad) {
                  bestLoad = load
                  chosen = s
                }
              }
            }
            assignment[ex.exam_id] = chosen
            slotUsed.set(chosen, (slotUsed.get(chosen) ?? 0) + need)
          }
          const slotsUsedCount = new Set(Object.values(assignment)).size
          coloring = annotateMaxSlots(
            {
              num_slots_used: Math.max(1, slotsUsedCount),
              assignment,
              clique_lower_bound: 1,
              fractional_lower_bound: null,
              is_proven_optimal: true,
              toronto_penalty: 0,
              consecutive_conflicts: 0,
              solve_time_ms: 1,
              gap: 0,
              convergence_history: [[0, 0]],
            },
            requestedSlots,
          )
        } else {
          coloring = annotateMaxSlots(
            solveSaKempeFast(g, initColors, {
              numSlots: requestedSlots,
              fixedNodes: model.fixedNodes,
              cliqueLowerBound: bestClique.length,
              seed: 42,
              maxIterations: 3500,
              sameDayForbidden: model.sameDayForbidden.size > 0 ? model.sameDayForbidden : null,
              slotsPerDay: inst.slots_per_day,
            }),
            requestedSlots,
          )
        }

        record.coloring = coloring
        record.roomAllocation = allocateRoomsForInstance(
          inst,
          coloring.assignment,
          model.separateRoomCounts.size > 0 ? model.separateRoomCounts : null,
        )
        if (inst.invigilators.length > 0) {
          record.invigilators = assignInvigilators(record.roomAllocation.allocations, inst.invigilators)
        }
        record.status = 'completed'
        runStore.save(record)
        if (publishNow) {
          publicActiveRunId = record.runId
        }

        res.json({
          run: record.toStatusResponse(),
          flow_diagrams: buildFlowDiagrams(record),
          parse_mode: parseMode,
          published: publishNow,
          room_count: inst.rooms.length,
          total_capacity: inst.rooms.reduce((s, r) => s + r.capacity, 0),
          used_default_rooms: usedDefaultRooms,
          augmented_rooms: augmentedRooms,
          detected_format: mode as 'simple' | 'toronto' | 'itc2007' | 'json',
          notes,
        })
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Không xử lý được tệp lịch thi.'
        res.status(422).json({ detail: msg })
      }
    },
  )

  app.post('/api/v1/runs/:runId/publish', requireTeacherAuth, (req: Request, res: Response) => {
    const runId = String(req.params.runId)
    const record = runStore.get(runId)
    if (!record) {
      res.status(404).json({ detail: `Run '${runId}' not found` })
      return
    }
    publicActiveRunId = record.runId
    res.json({ ok: true, run_id: record.runId, dataset_name: record.instance.name })
  })

  app.post('/api/v1/runs/demo', requireTeacherAuth, (req: Request, res: Response) => {
    const preset = req.query.preset === 'vju' ? 'vju' : 'small'
    const seed = Number.parseInt(String(req.query.seed ?? '42'), 10) || 42
    const inst =
      preset === 'vju' ? generateVjuSynthetic(450, 12000, seed) : generateSmallDemo(seed)
    const record = runStore.create(inst)
    publicActiveRunId = record.runId
    res.json(record.toStatusResponse())
  })

  app.post('/api/v1/runs/upload-json', requireTeacherAuth, (req: Request, res: Response) => {
    try {
      const payload = req.body as {
        name?: string
        exams?: Array<{
          exam_id: string
          course_code: string
          course_name: string
          duration_minutes: number
          student_ids: string[]
          fixed_slot?: number | null
          lecturer_ids?: string[]
          requires_accessible_room?: boolean
          room_exclusive?: boolean
        }>
        rooms?: Array<{
          room_id: string
          name: string
          capacity: number
          is_accessible?: boolean
          building?: string
        }>
        special_needs?: Array<{
          student_id: string
          needs_separate_room?: boolean
          extra_time_ratio?: number
          no_two_exams_same_day?: boolean
        }>
        invigilators?: Array<{
          invigilator_id: string
          name: string
          unavailable_slots?: number[]
          taught_exam_ids?: string[]
          min_shifts?: number
          max_shifts?: number
        }>
        num_slots?: number
        slots_per_day?: number
        seed?: number
        anonymize?: boolean
      }
      if (!payload?.name || !Array.isArray(payload.exams) || payload.exams.length === 0) {
        res.status(422).json({ detail: 'name and non-empty exams list are required' })
        return
      }
      const anonymize = Boolean(payload.anonymize)
      const inst: ProblemInstance = {
        name: payload.name,
        num_slots: payload.num_slots ?? 30,
        slots_per_day: payload.slots_per_day ?? 3,
        seed: payload.seed ?? 42,
        exams: payload.exams.map((e) => ({
          exam_id: e.exam_id,
          course_code: e.course_code,
          course_name: e.course_name,
          duration_minutes: e.duration_minutes,
          student_ids: e.student_ids.map((s) => (anonymize ? anonymizeIdentifier(s) : s)),
          fixed_slot: e.fixed_slot ?? null,
          lecturer_ids: (e.lecturer_ids ?? []).map((l) => (anonymize ? anonymizeIdentifier(l) : l)),
          requires_accessible_room: Boolean(e.requires_accessible_room),
          room_exclusive: Boolean(e.room_exclusive),
        })),
        rooms: (payload.rooms ?? []).map((r) => ({
          room_id: r.room_id,
          name: r.name,
          capacity: r.capacity,
          is_accessible: Boolean(r.is_accessible),
          building: r.building ?? '',
        })),
        special_needs: (payload.special_needs ?? []).map((sn) => ({
          student_id: anonymize ? anonymizeIdentifier(sn.student_id) : sn.student_id,
          needs_separate_room: Boolean(sn.needs_separate_room),
          extra_time_ratio: sn.extra_time_ratio ?? 0.0,
          no_two_exams_same_day: Boolean(sn.no_two_exams_same_day),
        })),
        invigilators: (payload.invigilators ?? []).map((inv) => ({
          invigilator_id: anonymize ? anonymizeIdentifier(inv.invigilator_id) : inv.invigilator_id,
          name: anonymize ? 'Anonymous' : inv.name,
          unavailable_slots: new Set(inv.unavailable_slots ?? []),
          taught_exam_ids: new Set(inv.taught_exam_ids ?? []),
          min_shifts: inv.min_shifts ?? 0,
          max_shifts: inv.max_shifts ?? 10,
        })),
        hard_constraints: [],
      }
      const record = runStore.create(inst)
      res.json(record.toStatusResponse())
    } catch (err) {
      res.status(422).json({ detail: err instanceof Error ? err.message : 'Invalid JSON upload' })
    }
  })

  app.post(
    '/api/v1/runs/upload-files',
    requireTeacherAuth,
    upload.fields([
      { name: 'primary_file', maxCount: 1 },
      { name: 'secondary_file', maxCount: 1 },
    ]),
    (req: Request, res: Response) => {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined
      const primary = files?.primary_file?.[0]
      const secondary = files?.secondary_file?.[0]
      if (!primary) {
        res.status(422).json({ detail: 'primary_file is required' })
        return
      }

      const format = String(req.body.format ?? 'csv')
      const name = String(req.body.name ?? 'uploaded_dataset')
      const numSlots = Number.parseInt(String(req.body.num_slots ?? '30'), 10)
      const slotsPerDay = Number.parseInt(String(req.body.slots_per_day ?? '3'), 10)
      const anonymize = String(req.body.anonymize ?? 'true').toLowerCase() !== 'false'

      if (!Number.isFinite(numSlots) || numSlots <= 0 || !Number.isFinite(slotsPerDay) || slotsPerDay <= 0) {
        res.status(422).json({ detail: 'num_slots and slots_per_day must be > 0' })
        return
      }

      try {
        let inst: ProblemInstance
        if (format === 'toronto') {
          if (!secondary) {
            res.status(422).json({ detail: 'Định dạng Toronto cần đủ cả 2 tệp .crs và .stu.' })
            return
          }
          const ordered = orderTorontoPairFiles(
            { originalname: primary.originalname, text: primary.buffer.toString('utf8') },
            { originalname: secondary.originalname, text: secondary.buffer.toString('utf8') },
          )
          inst = parseTorontoTexts(name, ordered.crs.text, ordered.stu.text, numSlots, 42, { anonymize })
          inst.slots_per_day = slotsPerDay
          if (inst.rooms.length === 0) {
            inst.rooms = buildDefaultRooms(5, 40)
          }
        } else if (format === 'itc2007') {
          inst = parseItc2007Text(name, primary.buffer.toString('utf8'), 42, false, {
            slotsPerDay,
            anonymize,
          })
        } else if (format === 'csv') {
          const exams = parseEnrollmentsCsv(primary.buffer.toString('utf8'), anonymize)
          const rooms = secondary ? parseRoomsCsv(secondary.buffer.toString('utf8')) : []
          inst = {
            name,
            exams,
            rooms,
            num_slots: numSlots,
            slots_per_day: slotsPerDay,
            special_needs: [],
            invigilators: [],
            hard_constraints: [],
            seed: 42,
          }
        } else if (format === 'xlsx') {
          inst = parseExcelWorkbook(primary.buffer, name, anonymize)
        } else {
          res.status(422).json({ detail: `Unsupported upload format: ${format}` })
          return
        }
        const record = runStore.create(inst)
        publicActiveRunId = record.runId
        res.json(record.toStatusResponse())
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Invalid file input'
        res.status(422).json({ detail: msg })
      }
    },
  )

  app.get('/api/v1/runs/:runId', requireTeacherAuth, (req: Request, res: Response) => {
    const runId = String(req.params.runId)
    const record = runStore.get(runId)
    if (!record) {
      res.status(404).json({ detail: `Run '${runId}' not found` })
      return
    }
    res.json(record.toStatusResponse())
  })

  app.get('/api/v1/runs/:runId/graph', requireTeacherAuth, (req: Request, res: Response) => {
    const runId = String(req.params.runId)
    const record = runStore.get(runId)
    if (!record) {
      res.status(404).json({ detail: `Run '${runId}' not found` })
      return
    }
    const maxNodes = Math.min(300, Math.max(1, Number.parseInt(String(req.query.max_nodes ?? '60'), 10) || 60))
    const minWeight = Math.max(1, Number.parseInt(String(req.query.min_weight ?? '1'), 10) || 1)

    const g = record.graph
    const { bestClique } = bronKerboschPivot(g, 300, 16)
    const cliqueSet = new Set(bestClique)
    const topIndices = Array.from({ length: g.numVertices }, (_, i) => i)
      .sort((a, b) => {
        const ac = cliqueSet.has(a) ? 1 : 0
        const bc = cliqueSet.has(b) ? 1 : 0
        if (bc !== ac) return bc - ac
        return g.degree(b) - g.degree(a)
      })
      .slice(0, maxNodes)
    const selectedSet = new Set(topIndices)
    const assignment = record.coloring?.assignment ?? {}

    const nodes = topIndices.map((i) => ({
      exam_id: g.examIds[i],
      course_code: record.instance.exams[i].course_code,
      student_count: record.instance.exams[i].student_ids.length,
      degree: g.degree(i),
      in_clique: cliqueSet.has(i),
      slot: assignment[g.examIds[i]] ?? null,
      fixed_slot: record.instance.exams[i].fixed_slot,
    }))

    const edges: Array<{ source: string; target: string; weight: number }> = []
    for (const u of topIndices) {
      for (const [v, w] of g.adj[u].entries()) {
        if (u < v && selectedSet.has(v) && w >= minWeight) {
          edges.push({ source: g.examIds[u], target: g.examIds[v], weight: w })
        }
      }
    }

    res.json({
      nodes,
      edges,
      clique_exam_ids: bestClique.map((i) => g.examIds[i]),
    })
  })

  app.get('/api/v1/runs/:runId/rooms-layout', (req: Request, res: Response) => {
    const runId = String(req.params.runId)
    const record = runStore.get(runId)
    if (!record) {
      res.status(404).json({ detail: `Run '${runId}' not found` })
      return
    }
    const rawSlot = req.query.slot_id
    const parsedSlot =
      rawSlot !== undefined && rawSlot !== '' && Number.isFinite(Number(rawSlot))
        ? Number.parseInt(String(rawSlot), 10)
        : null
    const isTeacher = isValidTeacherToken(extractBearerToken(req))
    const rawStudentCode = typeof req.query.student_code === 'string' ? req.query.student_code.trim() : ''
    const anonStudentCode = rawStudentCode ? anonymizeIdentifier(rawStudentCode) : ''
    const views = getRoomLayoutViews(record, parsedSlot)

    if (isTeacher) {
      res.json({ run_id: record.runId, rooms: views })
      return
    }

    // Strict student privacy: auto-resolve the student's own exam slot if not specified,
    // and hide all peer students' IDs, seat numbers, and exam info.
    if (!rawStudentCode) {
      res.json({ run_id: record.runId, rooms: [] })
      return
    }

    let targetSlot = parsedSlot
    if (targetSlot === null && record.roomAllocation && record.coloring) {
      for (const alloc of record.roomAllocation.allocations) {
        const exam = record.instance.exams.find((e) => e.exam_id === alloc.exam_id)
        if (!exam) continue
        if (exam.student_ids.includes(rawStudentCode) || exam.student_ids.includes(anonStudentCode)) {
          targetSlot = alloc.slot_id
          break
        }
      }
    }

    const studentViews = targetSlot !== parsedSlot ? getRoomLayoutViews(record, targetSlot) : views
    const filteredRooms = studentViews
      .filter((rv) =>
        rv.occupants.some(
          (occ) => occ.student_id === rawStudentCode || occ.student_id === anonStudentCode,
        ),
      )
      .map((rv) => ({
        ...rv,
        available_slots: rv.active_slot !== null ? [rv.active_slot] : [],
        occupants: rv.occupants.map((occ) => {
          const isSelf =
            occ.student_id === rawStudentCode || occ.student_id === anonStudentCode
          if (isSelf) {
            return { ...occ, is_self: true }
          }
          if (occ.status === 'assigned' || (occ.status === 'priority' && occ.student_id !== null)) {
            return {
              ...occ,
              student_id: null,
              seat_number: null,
              exam_id: null,
              course_code: null,
              is_self: false,
            }
          }
          return { ...occ, is_self: false }
        }),
      }))

    res.json({ run_id: record.runId, rooms: filteredRooms })
  })

  app.put('/api/v1/runs/:runId/rooms-layout/:roomId', requireTeacherAuth, (req: Request, res: Response) => {
    const runId = String(req.params.runId)
    const roomId = String(req.params.roomId)
    const record = runStore.get(runId)
    if (!record) {
      res.status(404).json({ detail: `Run '${runId}' not found` })
      return
    }
    const room = record.instance.rooms.find((r) => r.room_id === roomId)
    if (!room) {
      res.status(404).json({ detail: `Room '${roomId}' not found` })
      return
    }
    const body = (req.body ?? {}) as {
      rows?: number
      cols?: number
      seats_per_desk?: number
      aisle_after_cols?: number[]
      seat_overrides?: Record<string, SeatOverrideKind>
    }
    const rows = Math.min(12, Math.max(2, Number(body.rows ?? 4) || 4))
    const cols = Math.min(10, Math.max(2, Number(body.cols ?? 4) || 4))
    const seatsPerDesk = Math.min(4, Math.max(1, Number(body.seats_per_desk ?? 2) || 2))
    const aisles = Array.isArray(body.aisle_after_cols)
      ? body.aisle_after_cols
          .map((n) => Number(n))
          .filter((n) => Number.isInteger(n) && n >= 0 && n < cols - 1)
      : []
    const overrides: Record<string, SeatOverrideKind> = {}
    if (body.seat_overrides && typeof body.seat_overrides === 'object') {
      for (const [k, v] of Object.entries(body.seat_overrides)) {
        if (v === 'priority' || v === 'blocked') overrides[k.slice(0, 12)] = v
      }
    }
    roomLayoutOverrides.set(`${record.runId}::${room.room_id}`, {
      room_id: room.room_id,
      room_name: room.name || room.room_id,
      building: room.building || 'Khu A',
      capacity: rows * cols * seatsPerDesk,
      is_accessible: room.is_accessible,
      rows,
      cols,
      seats_per_desk: seatsPerDesk,
      aisle_after_cols: aisles,
      seat_overrides: overrides,
    })
    const views = getRoomLayoutViews(record)
    const updated = views.find((v) => v.config.room_id === room.room_id)
    res.json(updated ?? { ok: true })
  })

  app.get('/api/v1/runs/:runId/flow-diagrams', requireTeacherAuth, (req: Request, res: Response) => {
    const runId = String(req.params.runId)
    const record = runStore.get(runId)
    if (!record) {
      res.status(404).json({ detail: `Run '${runId}' not found` })
      return
    }
    res.json(buildFlowDiagrams(record))
  })

  app.post('/api/v1/runs/:runId/schedule', requireTeacherAuth, (req: Request, res: Response) => {
    const runId = String(req.params.runId)
    const record = runStore.get(runId)
    if (!record) {
      res.status(404).json({ detail: `Run '${runId}' not found` })
      return
    }
    const body = (req.body ?? {}) as {
      algorithm?: ColoringAlgorithm
      max_slots?: number
      slots_per_day?: number
      seed?: number
      preassigned_slots?: Record<string, number>
    }
    const algorithm: ColoringAlgorithm = body.algorithm ?? 'sa_kempe'
    const maxSlots = body.max_slots ?? 30
    const slotsPerDay = body.slots_per_day ?? 3
    const seed = body.seed ?? 42
    const preassignedSlots = body.preassigned_slots ?? {}

    try {
      const t0 = performance.now()
      const model = preprocessInstance(
        record.instance,
        Object.keys(preassignedSlots).length > 0 ? preassignedSlots : null,
      )
      const g = model.graph
      const { bestClique } = bronKerboschPivot(g, 500, 64)
      const cliqueLb = bestClique.length

      let result: ColoringResponse
      if (algorithm === 'welsh_powell') {
        const colors = welshPowell(g, model.preassigned)
        result = wrapSimpleColoring(g, colors, cliqueLb, performance.now() - t0)
      } else if (algorithm === 'dsatur') {
        const colors = dsatur(g, model.preassigned)
        result = wrapSimpleColoring(g, colors, cliqueLb, performance.now() - t0)
      } else if (algorithm === 'exact_bnb') {
        const bnb = branchAndBoundColoring(g, model.preassigned, 5000)
        const elapsedMs = performance.now() - t0
        const gap =
          bnb.isOptimal || cliqueLb === 0
            ? 0.0
            : Math.max(0.0, (bnb.numSlotsUsed - cliqueLb) / Math.max(1e-9, bnb.numSlotsUsed))
        const pen = computeTorontoPenalty(g, bnb.colors)
        const assignment: Record<string, number> = {}
        for (let i = 0; i < g.numVertices; i++) assignment[g.examIds[i]] = bnb.colors[i]
        result = {
          num_slots_used: bnb.numSlotsUsed,
          assignment,
          clique_lower_bound: cliqueLb,
          fractional_lower_bound: null,
          is_proven_optimal: bnb.isOptimal,
          toronto_penalty: pen,
          consecutive_conflicts: countConsecutiveConflicts(g, bnb.colors),
          solve_time_ms: elapsedMs,
          gap,
          convergence_history: [[0, Number(pen.toFixed(6))]],
        }
      } else {
        const initColors = dsatur(g, model.preassigned)
        const maxInit = initColors.length > 0 ? Math.max(...initColors) + 1 : 1
        result = solveSaKempeFast(g, initColors, {
          numSlots: Math.max(maxSlots, maxInit),
          fixedNodes: model.fixedNodes,
          cliqueLowerBound: cliqueLb,
          seed,
          maxIterations: 8000,
          sameDayForbidden: model.sameDayForbidden.size > 0 ? model.sameDayForbidden : null,
          slotsPerDay,
        })
      }

      record.coloring = annotateMaxSlots(result, maxSlots)
      record.status = 'completed'
      record.errorMessage = null
      runStore.save(record)
      publicActiveRunId = record.runId
      res.json(record.toStatusResponse())
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scheduling failed'
      record.status = 'failed'
      record.errorMessage = msg
      runStore.save(record)
      res.status(422).json({ detail: msg })
    }
  })

  app.post('/api/v1/runs/:runId/reschedule-mpp', requireTeacherAuth, (req: Request, res: Response) => {
    const runId = String(req.params.runId)
    const record = runStore.get(runId)
    if (!record) {
      res.status(404).json({ detail: `Run '${runId}' not found` })
      return
    }
    if (!record.coloring) {
      res.status(422).json({ detail: 'Run must be scheduled before MPP rescheduling' })
      return
    }
    const body = (req.body ?? {}) as {
      disrupted_exam_ids?: string[]
      blocked_slots?: number[]
      seed?: number
    }
    try {
      const model = preprocessInstance(record.instance)
      const out = solveMppReschedule(
        model.graph,
        record.coloring.assignment,
        record.instance.exams,
        body.disrupted_exam_ids ?? [],
        body.blocked_slots ?? [],
        model.fixedNodes,
        record.instance.num_slots,
        body.seed ?? 42,
      )
      out.new_coloring = annotateMaxSlots(out.new_coloring, record.instance.num_slots)
      record.coloring = out.new_coloring
      runStore.save(record)
      res.json(out)
    } catch (err) {
      res.status(422).json({ detail: err instanceof Error ? err.message : 'MPP failed' })
    }
  })

  app.post('/api/v1/runs/:runId/rooms', requireTeacherAuth, (req: Request, res: Response) => {
    const runId = String(req.params.runId)
    const record = runStore.get(runId)
    if (!record) {
      res.status(404).json({ detail: `Run '${runId}' not found` })
      return
    }
    if (!record.coloring) {
      res.status(422).json({ detail: 'Run must be scheduled before room allocation' })
      return
    }
    const model = preprocessInstance(record.instance)
    const result = allocateRoomsForInstance(
      record.instance,
      record.coloring.assignment,
      model.separateRoomCounts.size > 0 ? model.separateRoomCounts : null,
    )
    record.roomAllocation = result
    runStore.save(record)
    res.json(result)
  })

  app.post('/api/v1/runs/:runId/invigilators', requireTeacherAuth, (req: Request, res: Response) => {
    const runId = String(req.params.runId)
    const record = runStore.get(runId)
    if (!record) {
      res.status(404).json({ detail: `Run '${runId}' not found` })
      return
    }
    if (!record.roomAllocation) {
      res.status(422).json({ detail: 'Room allocation must run before invigilator assignment' })
      return
    }
    const result = assignInvigilators(record.roomAllocation.allocations, record.instance.invigilators)
    record.invigilators = result
    runStore.save(record)
    res.json(result)
  })

  const formatSlotTimeWindow = (slotId: number, slotsPerDay: number, durationMinutes: number): string => {
    const startMinsByShift = [7 * 60 + 30, 10 * 60, 13 * 60 + 30, 16 * 60]
    const shiftIdx = slotId % Math.max(1, slotsPerDay)
    const baseStart = startMinsByShift[shiftIdx] ?? 7 * 60 + 30 + shiftIdx * 150
    const dur = durationMinutes > 0 ? durationMinutes : 90
    const endTotal = baseStart + dur
    const fmt = (mins: number) => {
      const h = Math.floor(mins / 60) % 24
      const m = mins % 60
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
    }
    return `${fmt(baseStart)} – ${fmt(endTotal)}`
  }

  app.get('/api/v1/runs/:runId/lookup', (req: Request, res: Response) => {
    const runId = String(req.params.runId)
    const record = runStore.get(runId)
    if (!record) {
      res.status(404).json({ detail: `Run '${runId}' not found` })
      return
    }
    const rawCode = String(req.query.code ?? '').trim()
    if (!rawCode) {
      res.status(422).json({ detail: 'code query parameter is required' })
      return
    }
    const anonCode = anonymizeIdentifier(rawCode)
    const assignment = record.coloring?.assignment ?? {}
    const slotsPerDay = record.instance.slots_per_day

    const examById = new Map(record.instance.exams.map((ex) => [ex.exam_id, ex]))

    const roomsByExam = new Map<string, Array<{ room_id: string; assigned_students: number }>>()
    if (record.roomAllocation) {
      for (const alloc of record.roomAllocation.allocations) {
        let list = roomsByExam.get(alloc.exam_id)
        if (!list) {
          list = []
          roomsByExam.set(alloc.exam_id, list)
        }
        list.push({ room_id: alloc.room_id, assigned_students: alloc.assigned_students })
      }
    }

    const studentExams = []
    for (const exam of record.instance.exams) {
      let studentIdx = exam.student_ids.indexOf(rawCode)
      if (studentIdx === -1) {
        studentIdx = exam.student_ids.indexOf(anonCode)
      }
      if (studentIdx !== -1) {
        const slot = assignment[exam.exam_id] ?? null
        const examRooms = roomsByExam.get(exam.exam_id) ?? []
        let assignedRoom: string | null = examRooms[0]?.room_id ?? null
        let seatInRoom = studentIdx + 1
        let cumulative = 0
        for (const rm of examRooms) {
          if (studentIdx < cumulative + rm.assigned_students) {
            assignedRoom = rm.room_id
            seatInRoom = studentIdx - cumulative + 1
            break
          }
          cumulative += rm.assigned_students
        }
        const hasRooms = examRooms.length > 0
        studentExams.push({
          exam_id: exam.exam_id,
          course_code: exam.course_code,
          course_name: exam.course_name,
          duration_minutes: exam.duration_minutes,
          slot_id: slot,
          day: slot !== null ? Math.floor(slot / slotsPerDay) + 1 : null,
          slot_in_day: slot !== null ? (slot % slotsPerDay) + 1 : null,
          time_window: slot !== null ? formatSlotTimeWindow(slot, slotsPerDay, exam.duration_minutes) : null,
          seat_number: hasRooms ? `SBD-${String(seatInRoom).padStart(3, '0')}` : null,
          assigned_room: assignedRoom,
          rooms: examRooms,
        })
      }
    }

    const isTeacher = isValidTeacherToken(extractBearerToken(req))
    const invigilatorDuties = []
    if (isTeacher && record.invigilators) {
      for (const duty of record.invigilators.assignments) {
        if (duty.invigilator_id === rawCode || duty.invigilator_id === anonCode) {
          const exam = examById.get(duty.exam_id)
          const duration = exam?.duration_minutes ?? 90
          invigilatorDuties.push({
            slot_id: duty.slot_id,
            day: Math.floor(duty.slot_id / slotsPerDay) + 1,
            slot_in_day: (duty.slot_id % slotsPerDay) + 1,
            time_window: formatSlotTimeWindow(duty.slot_id, slotsPerDay, duration),
            room_id: duty.room_id,
            exam_id: duty.exam_id,
            course_code: exam?.course_code ?? duty.exam_id,
            course_name: exam?.course_name ?? '',
            duration_minutes: duration,
          })
        }
      }
    }

    invigilatorDuties.sort((a, b) => a.slot_id - b.slot_id)

    res.json({
      run_id: record.runId,
      query: rawCode,
      student_exams: studentExams,
      invigilator_duties: invigilatorDuties,
    })
  })

  app.get('/api/v1/runs/:runId/export', async (req: Request, res: Response) => {
    const runId = String(req.params.runId)
    const record = runStore.get(runId)
    if (!record) {
      res.status(404).json({ detail: `Run '${runId}' not found` })
      return
    }
    const format = req.query.format === 'pdf' ? 'pdf' : 'xlsx'
    const studentId = typeof req.query.student_id === 'string' && req.query.student_id.trim()
      ? req.query.student_id.trim()
      : null

    // Full schedule exports (xlsx or master pdf) require verified Teacher authentication
    if (format === 'xlsx' || !studentId) {
      if (!isValidTeacherToken(extractBearerToken(req))) {
        res.status(401).json({
          detail: 'Xuất toàn bộ lịch thi chỉ dành cho Giáo viên đã xác thực.',
        })
        return
      }
    }

    if (format === 'xlsx') {
      const buf = exportScheduleXlsx(record)
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      )
      res.setHeader('Content-Disposition', `attachment; filename="examsched_${record.runId}.xlsx"`)
      res.send(buf)
      return
    }

    const pdfBuf = await exportSchedulePdf(record, studentId)
    const suffix = studentId ? `_${studentId}` : ''
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="examsched_${record.runId}${suffix}.pdf"`,
    )
    res.send(pdfBuf)
  })

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ParserError) {
      res.status(422).json({ detail: err.message })
      return
    }
    const msg = err instanceof Error ? err.message : 'Internal server error'
    res.status(500).json({ detail: msg })
  })

  const frontendDir = path.resolve(__dirname, 'frontend')
  const distDir = path.resolve(frontendDir, 'dist')

  if (!IS_PROD) {
    const vite = await createViteServer({
      configFile: path.resolve(frontendDir, 'vite.config.ts'),
      root: frontendDir,
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir))
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'))
    })
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ExamSched server listening on http://0.0.0.0:${PORT}`)
  })
}

void startServer()
