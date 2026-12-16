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
import { allocateRoomsForInstance, assignInvigilators } from './server/flow.js'
import { generateSmallDemo, generateVjuSynthetic } from './server/generator.js'
import {
  computeTorontoPenalty,
  countConsecutiveConflicts,
  solveMppReschedule,
  solveSaKempeFast,
} from './server/metaheuristic.js'
import type { ColoringAlgorithm, ColoringResponse, ProblemInstance } from './server/models.js'
import {
  anonymizeIdentifier,
  ParserError,
  parseEnrollmentsCsv,
  parseExcelWorkbook,
  parseItc2007Text,
  parseRoomsCsv,
  parseTorontoTexts,
} from './server/parsers.js'
import { exportSchedulePdf, exportScheduleXlsx } from './server/reporting.js'
import { runStore } from './server/runStore.js'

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

async function startServer(): Promise<void> {
  const app = express()
  app.use(express.json({ limit: '25mb' }))

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ready: true, seed: 42, summary: 'CoreStatus(ready=True, seed=42)' })
  })

  app.post('/api/v1/runs/demo', (req: Request, res: Response) => {
    const preset = req.query.preset === 'vju' ? 'vju' : 'small'
    const seed = Number.parseInt(String(req.query.seed ?? '42'), 10) || 42
    const inst =
      preset === 'vju' ? generateVjuSynthetic(450, 12000, seed) : generateSmallDemo(seed)
    const record = runStore.create(inst)
    res.json(record.toStatusResponse())
  })

  app.post('/api/v1/runs/upload-json', (req: Request, res: Response) => {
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
            res.status(422).json({ detail: 'Toronto format requires both .crs and .stu files' })
            return
          }
          inst = parseTorontoTexts(
            name,
            primary.buffer.toString('utf8'),
            secondary.buffer.toString('utf8'),
            numSlots,
          )
        } else if (format === 'itc2007') {
          inst = parseItc2007Text(name, primary.buffer.toString('utf8'))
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
        res.json(record.toStatusResponse())
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Invalid file input'
        res.status(422).json({ detail: msg })
      }
    },
  )

  app.get('/api/v1/runs/:runId', (req: Request, res: Response) => {
    const runId = String(req.params.runId)
    const record = runStore.get(runId)
    if (!record) {
      res.status(404).json({ detail: `Run '${runId}' not found` })
      return
    }
    res.json(record.toStatusResponse())
  })

  app.get('/api/v1/runs/:runId/graph', (req: Request, res: Response) => {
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

  app.post('/api/v1/runs/:runId/schedule', (req: Request, res: Response) => {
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

      record.coloring = result
      record.status = 'completed'
      record.errorMessage = null
      runStore.save(record)
      res.json(record.toStatusResponse())
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Scheduling failed'
      record.status = 'failed'
      record.errorMessage = msg
      runStore.save(record)
      res.status(422).json({ detail: msg })
    }
  })

  app.post('/api/v1/runs/:runId/reschedule-mpp', (req: Request, res: Response) => {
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
      record.coloring = out.new_coloring
      runStore.save(record)
      res.json(out)
    } catch (err) {
      res.status(422).json({ detail: err instanceof Error ? err.message : 'MPP failed' })
    }
  })

  app.post('/api/v1/runs/:runId/rooms', (req: Request, res: Response) => {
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

  app.post('/api/v1/runs/:runId/invigilators', (req: Request, res: Response) => {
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
        studentExams.push({
          exam_id: exam.exam_id,
          course_code: exam.course_code,
          course_name: exam.course_name,
          duration_minutes: exam.duration_minutes,
          slot_id: slot,
          day: slot !== null ? Math.floor(slot / slotsPerDay) + 1 : null,
          slot_in_day: slot !== null ? (slot % slotsPerDay) + 1 : null,
          time_window: slot !== null ? formatSlotTimeWindow(slot, slotsPerDay, exam.duration_minutes) : null,
          seat_number: `SBD-${String(seatInRoom).padStart(3, '0')}`,
          assigned_room: assignedRoom,
          rooms: examRooms,
        })
      }
    }

    const invigilatorDuties = []
    if (record.invigilators) {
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
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'))
    })
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ExamSched server listening on http://0.0.0.0:${PORT}`)
  })
}

void startServer()
