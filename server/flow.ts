import type {
  Exam,
  Invigilator,
  InvigilatorAssignmentSchema,
  InvigilatorResponse,
  MinCutDiagnosticSchema,
  ProblemInstance,
  Room,
  RoomAllocationResponse,
  RoomAssignmentSchema,
} from './models.js'

interface FlowEdge {
  to: number
  rev: number
  cap: number
  flow: number
}

export class FlowNetwork {
  numNodes: number
  adj: FlowEdge[][]

  constructor(numNodes: number) {
    this.numNodes = numNodes
    this.adj = Array.from({ length: numNodes }, () => [])
  }

  addEdge(u: number, v: number, cap: number): FlowEdge {
    if (cap < 0) throw new Error(`Edge capacity must be >= 0, got ${cap}`)
    const fwd: FlowEdge = { to: v, rev: this.adj[v].length, cap, flow: 0 }
    const bwd: FlowEdge = { to: u, rev: this.adj[u].length, cap: 0, flow: 0 }
    this.adj[u].push(fwd)
    this.adj[v].push(bwd)
    return fwd
  }

  edmondsKarp(source: number, sink: number): { maxFlow: number; reachable: Set<number> } {
    if (source === sink) return { maxFlow: 0, reachable: new Set([source]) }
    let totalFlow = 0
    const n = this.numNodes

    while (true) {
      const parentNode = new Int32Array(n).fill(-1)
      const parentEdge: Array<FlowEdge | null> = new Array(n).fill(null)
      parentNode[source] = source
      const queue = [source]
      let head = 0

      while (head < queue.length && parentNode[sink] === -1) {
        const u = queue[head++]
        for (const edge of this.adj[u]) {
          if (parentNode[edge.to] === -1 && edge.cap - edge.flow > 0) {
            parentNode[edge.to] = u
            parentEdge[edge.to] = edge
            queue.push(edge.to)
            if (edge.to === sink) break
          }
        }
      }

      if (parentNode[sink] === -1) break

      let bottleneck = Number.MAX_SAFE_INTEGER
      let v = sink
      while (v !== source) {
        const pe = parentEdge[v]!
        const rem = pe.cap - pe.flow
        if (rem < bottleneck) bottleneck = rem
        v = parentNode[v]
      }

      v = sink
      while (v !== source) {
        const pe = parentEdge[v]!
        pe.flow += bottleneck
        this.adj[pe.to][pe.rev].flow -= bottleneck
        v = parentNode[v]
      }

      totalFlow += bottleneck
    }

    const reachable = new Set<number>([source])
    const q = [source]
    let head = 0
    while (head < q.length) {
      const u = q[head++]
      for (const edge of this.adj[u]) {
        if (!reachable.has(edge.to) && edge.cap - edge.flow > 0) {
          reachable.add(edge.to)
          q.push(edge.to)
        }
      }
    }

    return { maxFlow: totalFlow, reachable }
  }
}

interface RoomDemandNode {
  examId: string
  demand: number
  requiresAccessibleRoom: boolean
}

function buildDemandsForSlot(
  slotExams: Exam[],
  separateCounts?: Map<string, number> | null,
): RoomDemandNode[] {
  const demands: RoomDemandNode[] = []
  for (const exam of slotExams) {
    const total = exam.student_ids.length
    if (total === 0) continue
    const sepCnt = Math.min(total, separateCounts?.get(exam.exam_id) ?? 0)
    if (exam.requires_accessible_room) {
      demands.push({ examId: exam.exam_id, demand: total, requiresAccessibleRoom: true })
    } else {
      if (sepCnt > 0) {
        demands.push({ examId: exam.exam_id, demand: sepCnt, requiresAccessibleRoom: true })
      }
      const regCnt = total - sepCnt
      if (regCnt > 0) {
        demands.push({ examId: exam.exam_id, demand: regCnt, requiresAccessibleRoom: false })
      }
    }
  }
  return demands
}

function isRoomCompatible(dem: RoomDemandNode, room: Room): boolean {
  return !dem.requiresAccessibleRoom || room.is_accessible
}

export function allocateRoomsForSlot(
  slotId: number,
  slotExams: Exam[],
  rooms: Room[],
  separateCounts?: Map<string, number> | null,
): { allocations: RoomAssignmentSchema[]; diagnostic: MinCutDiagnosticSchema | null } {
  const demands = buildDemandsForSlot(slotExams, separateCounts)
  const totalDemand = demands.reduce((s, d) => s + d.demand, 0)
  if (totalDemand === 0) return { allocations: [], diagnostic: null }

  if (rooms.length === 0) {
    return {
      allocations: [],
      diagnostic: {
        slot_id: slotId,
        total_demand: totalDemand,
        max_flow_value: 0,
        seat_deficit: totalDemand,
        contending_exam_ids: Array.from(new Set(demands.map((d) => d.examId))).sort(),
        saturated_room_ids: [],
      },
    }
  }

  const numD = demands.length
  const numR = rooms.length
  const source = 0
  const sink = 1 + numD + numR
  const net = new FlowNetwork(sink + 1)

  for (let di = 0; di < numD; di++) {
    net.addEdge(source, 1 + di, demands[di].demand)
  }

  const examRoomEdges: Array<{ di: number; ri: number; edge: FlowEdge }> = []
  for (let di = 0; di < numD; di++) {
    const dNode = 1 + di
    for (let ri = 0; ri < numR; ri++) {
      if (isRoomCompatible(demands[di], rooms[ri])) {
        const rNode = 1 + numD + ri
        examRoomEdges.push({ di, ri, edge: net.addEdge(dNode, rNode, rooms[ri].capacity) })
      }
    }
  }

  const roomSinkEdges: Array<{ ri: number; edge: FlowEdge }> = []
  for (let ri = 0; ri < numR; ri++) {
    roomSinkEdges.push({ ri, edge: net.addEdge(1 + numD + ri, sink, rooms[ri].capacity) })
  }

  const { maxFlow, reachable } = net.edmondsKarp(source, sink)
  const grouped = new Map<string, RoomAssignmentSchema>()
  for (const { di, ri, edge } of examRoomEdges) {
    if (edge.flow > 0) {
      const eid = demands[di].examId
      const rid = rooms[ri].room_id
      const key = `${eid}\0${rid}`
      const existing = grouped.get(key)
      if (existing) existing.assigned_students += edge.flow
      else grouped.set(key, { slot_id: slotId, exam_id: eid, room_id: rid, assigned_students: edge.flow })
    }
  }

  const allocations = Array.from(grouped.values()).sort((a, b) =>
    a.exam_id !== b.exam_id ? a.exam_id.localeCompare(b.exam_id) : a.room_id.localeCompare(b.room_id),
  )

  if (maxFlow === totalDemand) return { allocations, diagnostic: null }

  const contendingSet = new Set<string>()
  for (let di = 0; di < numD; di++) {
    if (reachable.has(1 + di)) contendingSet.add(demands[di].examId)
  }

  const saturatedSet = new Set<string>()
  for (const { ri, edge } of roomSinkEdges) {
    if (
      reachable.has(1 + numD + ri) ||
      (edge.flow === edge.cap &&
        demands.some((d, di) => reachable.has(1 + di) && isRoomCompatible(d, rooms[ri])))
    ) {
      saturatedSet.add(rooms[ri].room_id)
    }
  }

  return {
    allocations,
    diagnostic: {
      slot_id: slotId,
      total_demand: totalDemand,
      max_flow_value: maxFlow,
      seat_deficit: totalDemand - maxFlow,
      contending_exam_ids: Array.from(contendingSet).sort(),
      saturated_room_ids: Array.from(saturatedSet).sort(),
    },
  }
}

export function allocateRoomsForInstance(
  instance: ProblemInstance,
  assignment: Record<string, number>,
  separateCounts?: Map<string, number> | null,
): RoomAllocationResponse {
  const t0 = performance.now()
  const examsBySlot = new Map<number, Exam[]>()
  for (const exam of instance.exams) {
    const slot = assignment[exam.exam_id]
    if (slot !== undefined) {
      let list = examsBySlot.get(slot)
      if (!list) {
        list = []
        examsBySlot.set(slot, list)
      }
      list.push(exam)
    }
  }

  const allocations: RoomAssignmentSchema[] = []
  const minCutDiagnostics: MinCutDiagnosticSchema[] = []
  for (const slotId of Array.from(examsBySlot.keys()).sort((a, b) => a - b)) {
    const res = allocateRoomsForSlot(slotId, examsBySlot.get(slotId)!, instance.rooms, separateCounts)
    allocations.push(...res.allocations)
    if (res.diagnostic) minCutDiagnostics.push(res.diagnostic)
  }

  return {
    is_feasible: minCutDiagnostics.length === 0,
    allocations,
    min_cut_diagnostics: minCutDiagnostics,
    solve_time_ms: performance.now() - t0,
  }
}

interface BoundedEdgeSpec {
  u: number
  v: number
  lower: number
  upper: number
  edge: FlowEdge | null
}

class CirculationSolver {
  numNodes: number
  specs: BoundedEdgeSpec[] = []

  constructor(numNodes: number) {
    this.numNodes = numNodes
  }

  addEdge(u: number, v: number, lower: number, upper: number): BoundedEdgeSpec {
    if (lower < 0 || upper < lower) {
      throw new Error(`Invalid bounds [${lower}, ${upper}] for edge (${u}, ${v})`)
    }
    const spec: BoundedEdgeSpec = { u, v, lower, upper, edge: null }
    this.specs.push(spec)
    return spec
  }

  solve(source: number, sink: number): boolean {
    const n = this.numNodes
    const ss = n
    const tt = n + 1
    const net = new FlowNetwork(n + 2)
    const balance = new Int32Array(n)
    let totalCap = 0

    for (const spec of this.specs) {
      spec.edge = net.addEdge(spec.u, spec.v, spec.upper - spec.lower)
      balance[spec.u] -= spec.lower
      balance[spec.v] += spec.lower
      totalCap += spec.upper
    }

    net.addEdge(sink, source, Math.max(1, totalCap))

    let required = 0
    for (let node = 0; node < n; node++) {
      const bal = balance[node]
      if (bal > 0) {
        net.addEdge(ss, node, bal)
        required += bal
      } else if (bal < 0) {
        net.addEdge(node, tt, -bal)
      }
    }

    const { maxFlow } = net.edmondsKarp(ss, tt)
    return maxFlow === required
  }
}

interface DutyUnit {
  slotId: number
  roomId: string
  examIds: string[]
}

function tryCirculationAssignment(
  duties: DutyUnit[],
  invigilators: Invigilator[],
  lowerCaps: number[],
  upperCaps: number[],
): Map<number, number> | null {
  const numD = duties.length
  const numInv = invigilators.length
  if (numD === 0) return new Map()
  if (numInv === 0) return null

  const uniqueSlots = Array.from(new Set(duties.map((d) => d.slotId))).sort((a, b) => a - b)
  const slotToLocal = new Map<number, number>()
  uniqueSlots.forEach((s, idx) => slotToLocal.set(s, idx))
  const numS = uniqueSlots.length

  const source = 0
  const dutyOffset = 1
  const invSlotOffset = dutyOffset + numD
  const invOffset = invSlotOffset + numInv * numS
  const sink = invOffset + numInv

  const circ = new CirculationSolver(sink + 1)
  for (let di = 0; di < numD; di++) {
    circ.addEdge(source, dutyOffset + di, 1, 1)
  }

  const dutyEdges: Array<{ di: number; yi: number; spec: BoundedEdgeSpec }> = []
  for (let di = 0; di < numD; di++) {
    const duty = duties[di]
    const sLocal = slotToLocal.get(duty.slotId)!
    for (let yi = 0; yi < numInv; yi++) {
      const inv = invigilators[yi]
      if (inv.unavailable_slots.has(duty.slotId)) continue
      if (duty.examIds.some((eid) => inv.taught_exam_ids.has(eid))) continue
      const invSlotNode = invSlotOffset + yi * numS + sLocal
      const spec = circ.addEdge(dutyOffset + di, invSlotNode, 0, 1)
      dutyEdges.push({ di, yi, spec })
    }
  }

  for (let yi = 0; yi < numInv; yi++) {
    const invNode = invOffset + yi
    for (let sLocal = 0; sLocal < numS; sLocal++) {
      circ.addEdge(invSlotOffset + yi * numS + sLocal, invNode, 0, 1)
    }
    circ.addEdge(invNode, sink, lowerCaps[yi], upperCaps[yi])
  }

  if (!circ.solve(source, sink)) return null

  const matched = new Map<number, number>()
  for (const { di, yi, spec } of dutyEdges) {
    if (spec.edge && spec.lower + spec.edge.flow === 1) {
      matched.set(di, yi)
    }
  }
  return matched
}

export function assignInvigilators(
  roomAllocations: RoomAssignmentSchema[],
  invigilators: Invigilator[],
): InvigilatorResponse {
  const t0 = performance.now()
  const grouped = new Map<string, { slotId: number; roomId: string; examIds: Set<string> }>()

  for (const item of roomAllocations) {
    if (item.assigned_students <= 0) continue
    const key = `${item.slot_id}\0${item.room_id}`
    let entry = grouped.get(key)
    if (!entry) {
      entry = { slotId: item.slot_id, roomId: item.room_id, examIds: new Set() }
      grouped.set(key, entry)
    }
    entry.examIds.add(item.exam_id)
  }

  const duties: DutyUnit[] = Array.from(grouped.values())
    .sort((a, b) => (a.slotId !== b.slotId ? a.slotId - b.slotId : a.roomId.localeCompare(b.roomId)))
    .map((e) => ({ slotId: e.slotId, roomId: e.roomId, examIds: Array.from(e.examIds).sort() }))

  if (duties.length === 0) {
    const loads: Record<string, number> = {}
    for (const inv of invigilators) loads[inv.invigilator_id] = 0
    return {
      is_feasible: true,
      assignments: [],
      load_per_invigilator: loads,
      min_load: 0,
      max_load: 0,
      solve_time_ms: performance.now() - t0,
    }
  }

  if (invigilators.length === 0) {
    return {
      is_feasible: false,
      assignments: [],
      load_per_invigilator: {},
      min_load: 0,
      max_load: 0,
      solve_time_ms: performance.now() - t0,
    }
  }

  const baseLo = invigilators.map((i) => i.min_shifts)
  const baseHi = invigilators.map((i) => i.max_shifts)
  let bestMatch = tryCirculationAssignment(duties, invigilators, baseLo, baseHi)

  if (!bestMatch) {
    const loads: Record<string, number> = {}
    for (const inv of invigilators) loads[inv.invigilator_id] = 0
    return {
      is_feasible: false,
      assignments: [],
      load_per_invigilator: loads,
      min_load: 0,
      max_load: 0,
      solve_time_ms: performance.now() - t0,
    }
  }

  const avgCeil = Math.ceil(duties.length / invigilators.length)
  const loHi = Math.max(avgCeil, ...baseLo)
  const hiHi = Math.max(...baseHi)
  let bestHiCap = hiHi

  if (loHi <= hiHi) {
    let left = loHi
    let right = hiHi
    while (left <= right) {
      const mid = Math.floor((left + right) / 2)
      const caps = invigilators.map((_, i) => Math.max(baseLo[i], Math.min(baseHi[i], mid)))
      const cand = tryCirculationAssignment(duties, invigilators, baseLo, caps)
      if (cand) {
        bestMatch = cand
        bestHiCap = mid
        right = mid - 1
      } else {
        left = mid + 1
      }
    }
  }

  const cappedHi = invigilators.map((_, i) => Math.max(baseLo[i], Math.min(baseHi[i], bestHiCap)))
  const avgFloor = Math.floor(duties.length / invigilators.length)
  const loLo = Math.min(...baseLo)
  const hiLo = Math.min(avgFloor, ...cappedHi)
  if (loLo <= hiLo) {
    let left = loLo
    let right = hiLo
    while (left <= right) {
      const mid = Math.floor((left + right) / 2)
      const lCaps = invigilators.map((_, i) => Math.min(cappedHi[i], Math.max(baseLo[i], mid)))
      const cand = tryCirculationAssignment(duties, invigilators, lCaps, cappedHi)
      if (cand) {
        bestMatch = cand
        left = mid + 1
      } else {
        right = mid - 1
      }
    }
  }

  const finalLoads: Record<string, number> = {}
  for (const inv of invigilators) finalLoads[inv.invigilator_id] = 0

  const items: InvigilatorAssignmentSchema[] = []
  for (const [di, yi] of Array.from(bestMatch.entries()).sort((a, b) => a[0] - b[0])) {
    const duty = duties[di]
    const invId = invigilators[yi].invigilator_id
    finalLoads[invId] += 1
    for (const eid of duty.examIds) {
      items.push({
        slot_id: duty.slotId,
        room_id: duty.roomId,
        exam_id: eid,
        invigilator_id: invId,
      })
    }
  }

  const vals = Object.values(finalLoads)
  return {
    is_feasible: true,
    assignments: items,
    load_per_invigilator: finalLoads,
    min_load: vals.length > 0 ? Math.min(...vals) : 0,
    max_load: vals.length > 0 ? Math.max(...vals) : 0,
    solve_time_ms: performance.now() - t0,
  }
}
