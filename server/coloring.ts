import { ConflictGraph } from './graph.js'
import type { ProblemInstance } from './models.js'

export interface PreprocessedModel {
  graph: ConflictGraph
  preassigned: Map<number, number>
  fixedNodes: Set<number>
  separateRoomCounts: Map<string, number>
  effectiveDurations: Map<string, number>
  sameDayForbidden: Map<number, Set<number>>
  afterPairs: Array<[number, number]>
  coincidencePairs: Array<[number, number]>
}

export function validatePreassigned(
  graph: ConflictGraph,
  preassigned?: Map<number, number> | null,
): number[] {
  const n = graph.numVertices
  const colors = new Array<number>(n).fill(-1)
  if (!preassigned || preassigned.size === 0) return colors

  for (const [idx, slot] of preassigned.entries()) {
    if (idx < 0 || idx >= n) {
      throw new Error(`Preassigned vertex index out of range: ${idx}`)
    }
    if (slot < 0) {
      throw new Error(`Preassigned slot must be >= 0, got ${slot} for vertex ${idx}`)
    }
    colors[idx] = slot
  }

  for (const [u, slotU] of preassigned.entries()) {
    for (const v of graph.adj[u].keys()) {
      if (colors[v] === slotU) {
        throw new Error(
          `Preassigned conflict between ${graph.examIds[u]} and ${graph.examIds[v]} on slot ${slotU}`,
        )
      }
    }
  }
  return colors
}

function smallestAvailableSlot(used: Set<number>): number {
  let slot = 0
  while (used.has(slot)) slot++
  return slot
}

export function welshPowell(
  graph: ConflictGraph,
  preassigned?: Map<number, number> | null,
): number[] {
  const colors = validatePreassigned(graph, preassigned)
  const order: number[] = []
  for (let v = 0; v < graph.numVertices; v++) {
    if (colors[v] === -1) order.push(v)
  }
  order.sort((a, b) => {
    const da = graph.degree(a)
    const db = graph.degree(b)
    return db !== da ? db - da : a - b
  })

  for (const v of order) {
    const neighborSlots = new Set<number>()
    for (const nb of graph.adj[v].keys()) {
      if (colors[nb] !== -1) neighborSlots.add(colors[nb])
    }
    colors[v] = smallestAvailableSlot(neighborSlots)
  }
  return colors
}

export function dsatur(
  graph: ConflictGraph,
  preassigned?: Map<number, number> | null,
): number[] {
  const colors = validatePreassigned(graph, preassigned)
  const n = graph.numVertices
  const neighborColors: Array<Set<number>> = Array.from({ length: n }, () => new Set<number>())
  const uncoloredDeg = new Int32Array(n)
  const uncolored = new Set<number>()

  for (let v = 0; v < n; v++) {
    uncoloredDeg[v] = graph.degree(v)
    if (colors[v] === -1) uncolored.add(v)
  }

  for (let u = 0; u < n; u++) {
    const cu = colors[u]
    if (cu !== -1) {
      for (const nb of graph.adj[u].keys()) {
        if (colors[nb] === -1) {
          neighborColors[nb].add(cu)
          uncoloredDeg[nb]--
        }
      }
    }
  }

  while (uncolored.size > 0) {
    let chosen = -1
    let bestSat = -1
    let bestDeg = -1
    for (const v of uncolored) {
      const sat = neighborColors[v].size
      const deg = uncoloredDeg[v]
      if (sat > bestSat || (sat === bestSat && (deg > bestDeg || (deg === bestDeg && v < chosen)))) {
        chosen = v
        bestSat = sat
        bestDeg = deg
      }
    }
    const slot = smallestAvailableSlot(neighborColors[chosen])
    colors[chosen] = slot
    uncolored.delete(chosen)
    for (const nb of graph.adj[chosen].keys()) {
      if (uncolored.has(nb)) {
        neighborColors[nb].add(slot)
        uncoloredDeg[nb]--
      }
    }
  }
  return colors
}

function greedyClique(graph: ConflictGraph): number[] {
  const n = graph.numVertices
  if (n === 0) return []
  let start = 0
  let bestDeg = -1
  for (let v = 0; v < n; v++) {
    const d = graph.degree(v)
    if (d > bestDeg) {
      bestDeg = d
      start = v
    }
  }
  const clique = [start]
  let candidates = new Set<number>(graph.adj[start].keys())

  while (candidates.size > 0) {
    let bestV = -1
    let bestScore = -1
    for (const v of candidates) {
      let score = 0
      for (const c of candidates) {
        if (graph.adj[v].has(c)) score++
      }
      if (score > bestScore) {
        bestScore = score
        bestV = v
      }
    }
    if (bestV === -1) break
    clique.push(bestV)
    const nextCandidates = new Set<number>()
    for (const c of candidates) {
      if (graph.adj[bestV].has(c)) nextCandidates.add(c)
    }
    candidates = nextCandidates
  }
  return clique
}

export function bronKerboschPivot(
  graph: ConflictGraph,
  timeLimitMs = 500,
  maxCliques = 64,
): { bestClique: number[]; maximalCliques: number[][]; exhaustive: boolean } {
  const n = graph.numVertices
  if (n === 0) {
    return { bestClique: [], maximalCliques: [], exhaustive: true }
  }

  let bestClique = greedyClique(graph)
  const maximalCliques: number[][] = [bestClique]

  // For larger graphs (> 120 vertices) greedy maximal clique + bounded pivoting keeps latency tight.
  if (n > 120) {
    // Try multiple high-degree starts to improve lower bound quickly.
    const topStarts = Array.from({ length: n }, (_, i) => i)
      .sort((a, b) => graph.degree(b) - graph.degree(a))
      .slice(0, 12)
    for (const start of topStarts) {
      const clique = [start]
      let candidates = new Set<number>(graph.adj[start].keys())
      while (candidates.size > 0) {
        let bestV = -1
        let bestScore = -1
        for (const v of candidates) {
          let score = 0
          for (const c of candidates) {
            if (graph.adj[v].has(c)) score++
          }
          if (score > bestScore) {
            bestScore = score
            bestV = v
          }
        }
        if (bestV === -1) break
        clique.push(bestV)
        const nextCandidates = new Set<number>()
        for (const c of candidates) {
          if (graph.adj[bestV].has(c)) nextCandidates.add(c)
        }
        candidates = nextCandidates
      }
      if (clique.length > bestClique.length) {
        bestClique = clique
        maximalCliques.push(clique)
      }
    }
    return { bestClique, maximalCliques, exhaustive: false }
  }

  const adjMasks: bigint[] = new Array<bigint>(n).fill(0n)
  for (let u = 0; u < n; u++) {
    let m = 0n
    for (const v of graph.adj[u].keys()) {
      m |= 1n << BigInt(v)
    }
    adjMasks[u] = m
  }

  const seenMasks = new Set<bigint>()
  let initMask = 0n
  for (const v of bestClique) initMask |= 1n << BigInt(v)
  seenMasks.add(initMask)

  const deadline = performance.now() + timeLimitMs
  let timedOut = false

  function popCount(mask: bigint): number {
    let count = 0
    let m = mask
    while (m > 0n) {
      m &= m - 1n
      count++
    }
    return count
  }

  function bitmaskToList(mask: bigint): number[] {
    const nodes: number[] = []
    let idx = 0
    let m = mask
    while (m > 0n) {
      if ((m & 1n) === 1n) nodes.push(idx)
      m >>= 1n
      idx++
    }
    return nodes
  }

  function expand(rMask: bigint, pMask: bigint, xMask: bigint): void {
    if (timedOut) return
    if (performance.now() >= deadline) {
      timedOut = true
      return
    }
    if (pMask === 0n && xMask === 0n) {
      if (!seenMasks.has(rMask)) {
        const nodes = bitmaskToList(rMask)
        if (nodes.length > bestClique.length) bestClique = nodes
        if (maximalCliques.length < maxCliques) {
          maximalCliques.push(nodes)
          seenMasks.add(rMask)
        }
      }
      return
    }
    if (maximalCliques.length >= maxCliques && popCount(rMask) + popCount(pMask) <= bestClique.length) {
      return
    }

    const px = pMask | xMask
    let pivotAdj = 0n
    let bestDeg = -1
    const pCount = popCount(pMask)
    let tmp = px
    let u = 0
    while (tmp > 0n) {
      if ((tmp & 1n) === 1n) {
        const deg = popCount(pMask & adjMasks[u])
        if (deg > bestDeg) {
          bestDeg = deg
          pivotAdj = adjMasks[u]
          if (bestDeg === pCount) break
        }
      }
      tmp >>= 1n
      u++
    }

    let candidates = pMask & ~pivotAdj
    let pCur = pMask
    let xCur = xMask
    let v = 0
    while (candidates > 0n) {
      if ((candidates & 1n) === 1n) {
        const vBit = 1n << BigInt(v)
        expand(rMask | vBit, pCur & adjMasks[v], xCur & adjMasks[v])
        pCur &= ~vBit
        xCur |= vBit
        if (timedOut) return
      }
      candidates >>= 1n
      v++
    }
  }

  const allNodes = (1n << BigInt(n)) - 1n
  expand(0n, allNodes, 0n)
  return { bestClique, maximalCliques, exhaustive: !timedOut }
}

export function branchAndBoundColoring(
  graph: ConflictGraph,
  preassigned?: Map<number, number> | null,
  timeLimitMs = 5000,
): { colors: number[]; numSlotsUsed: number; cliqueLb: number; isOptimal: boolean } {
  const n = graph.numVertices
  if (n === 0) return { colors: [], numSlotsUsed: 0, cliqueLb: 0, isOptimal: true }

  let bestColors = dsatur(graph, preassigned)
  let bestNumSlots = new Set(bestColors).size

  const { bestClique } = bronKerboschPivot(graph, Math.min(1000, timeLimitMs * 0.2), 64)
  const cliqueLb = bestClique.length
  if (bestNumSlots === cliqueLb) {
    return { colors: bestColors, numSlotsUsed: bestNumSlots, cliqueLb, isOptimal: true }
  }

  const colors = validatePreassigned(graph, preassigned)
  if (!preassigned || preassigned.size === 0) {
    for (let slotIdx = 0; slotIdx < bestClique.length; slotIdx++) {
      colors[bestClique[slotIdx]] = slotIdx
    }
  }

  const usedCounts = new Map<number, number>()
  for (const c of colors) {
    if (c !== -1) usedCounts.set(c, (usedCounts.get(c) ?? 0) + 1)
  }

  const uncolored: number[] = []
  for (let v = 0; v < n; v++) {
    if (colors[v] === -1) uncolored.push(v)
  }
  const deadline = performance.now() + timeLimitMs
  let timedOut = false

  function nextFreshSlot(): number {
    let s = 0
    while (usedCounts.has(s)) s++
    return s
  }

  function search(remainingCount: number): void {
    if (timedOut || bestNumSlots === cliqueLb) return
    if (performance.now() >= deadline) {
      timedOut = true
      return
    }
    if (remainingCount === 0) {
      const numUsed = usedCounts.size
      if (numUsed < bestNumSlots) {
        bestNumSlots = numUsed
        bestColors = [...colors]
      }
      return
    }
    if (usedCounts.size >= bestNumSlots) return

    let bestV = -1
    let bestSat = -1
    let bestDeg = -1
    let bestForbidden = new Set<number>()
    for (const v of uncolored) {
      if (colors[v] !== -1) continue
      const forbidden = new Set<number>()
      for (const nb of graph.adj[v].keys()) {
        if (colors[nb] !== -1) forbidden.add(colors[nb])
      }
      const sat = forbidden.size
      const deg = graph.degree(v)
      if (sat > bestSat || (sat === bestSat && deg > bestDeg)) {
        bestV = v
        bestSat = sat
        bestDeg = deg
        bestForbidden = forbidden
      }
    }

    const candidateSlots = Array.from(usedCounts.keys())
      .filter((s) => !bestForbidden.has(s))
      .sort((a, b) => a - b)

    for (const slot of candidateSlots) {
      colors[bestV] = slot
      usedCounts.set(slot, (usedCounts.get(slot) ?? 0) + 1)
      search(remainingCount - 1)
      const rem = (usedCounts.get(slot) ?? 1) - 1
      if (rem === 0) usedCounts.delete(slot)
      else usedCounts.set(slot, rem)
      colors[bestV] = -1
      if (timedOut || bestNumSlots === cliqueLb) return
    }

    if (usedCounts.size + 1 < bestNumSlots) {
      const fresh = nextFreshSlot()
      colors[bestV] = fresh
      usedCounts.set(fresh, 1)
      search(remainingCount - 1)
      usedCounts.delete(fresh)
      colors[bestV] = -1
    }
  }

  search(uncolored.length)
  const isOptimal = !timedOut || bestNumSlots === cliqueLb
  return { colors: bestColors, numSlotsUsed: bestNumSlots, cliqueLb, isOptimal }
}

export function preprocessInstance(
  instance: ProblemInstance,
  extraPreassigned?: Record<string, number> | null,
): PreprocessedModel {
  const graph = ConflictGraph.fromExams(instance.exams)
  const preassigned = new Map<number, number>()

  for (let idx = 0; idx < instance.exams.length; idx++) {
    const exam = instance.exams[idx]
    if (exam.fixed_slot !== null) {
      if (exam.fixed_slot >= instance.num_slots) {
        throw new Error(
          `Exam ${exam.exam_id} fixed_slot=${exam.fixed_slot} exceeds num_slots=${instance.num_slots}`,
        )
      }
      preassigned.set(idx, exam.fixed_slot)
    }
  }

  if (extraPreassigned) {
    for (const [eid, slot] of Object.entries(extraPreassigned)) {
      const idx = graph.idToIdx.get(eid)
      if (idx === undefined) {
        throw new Error(`Unknown exam_id in preassigned_slots: ${eid}`)
      }
      if (slot < 0 || slot >= instance.num_slots) {
        throw new Error(`Preassigned slot ${slot} for ${eid} out of [0, ${instance.num_slots})`)
      }
      preassigned.set(idx, slot)
    }
  }

  const afterPairs: Array<[number, number]> = []
  const coincidencePairs: Array<[number, number]> = []
  for (const hc of instance.hard_constraints) {
    const idxA = graph.idToIdx.get(hc.exam_a)
    if (idxA === undefined || hc.exam_b === null) continue
    const idxB = graph.idToIdx.get(hc.exam_b)
    if (idxB === undefined) continue
    if (hc.kind === 'EXCLUSION') {
      graph.addEdge(idxA, idxB, 1)
    } else if (hc.kind === 'AFTER') {
      graph.addEdge(idxA, idxB, 1)
      afterPairs.push([idxA, idxB])
    } else if (hc.kind === 'COINCIDENCE') {
      coincidencePairs.push([idxA, idxB])
    }
  }

  validatePreassigned(graph, preassigned)

  const needsBySid = new Map(instance.special_needs.map((sn) => [sn.student_id, sn]))
  const separateRoomCounts = new Map<string, number>()
  const effectiveDurations = new Map<string, number>()
  const sameDayMap = new Map<number, Set<number>>()
  const noSameDayStudentExams = new Map<string, number[]>()

  for (let idx = 0; idx < instance.exams.length; idx++) {
    const exam = instance.exams[idx]
    let maxExtra = 0.0
    let sepCount = 0
    const seenSids = new Set<string>()
    for (const sid of exam.student_ids) {
      if (seenSids.has(sid)) continue
      seenSids.add(sid)
      const sn = needsBySid.get(sid)
      if (!sn) continue
      if (sn.needs_separate_room) sepCount++
      if (sn.extra_time_ratio > maxExtra) maxExtra = sn.extra_time_ratio
      if (sn.no_two_exams_same_day) {
        let list = noSameDayStudentExams.get(sid)
        if (!list) {
          list = []
          noSameDayStudentExams.set(sid, list)
        }
        list.push(idx)
      }
    }
    if (sepCount > 0) separateRoomCounts.set(exam.exam_id, sepCount)
    effectiveDurations.set(exam.exam_id, Math.ceil(exam.duration_minutes * (1.0 + maxExtra)))
  }

  for (const eids of noSameDayStudentExams.values()) {
    for (let i = 0; i < eids.length; i++) {
      const u = eids[i]
      for (let j = i + 1; j < eids.length; j++) {
        const v = eids[j]
        if (!sameDayMap.has(u)) sameDayMap.set(u, new Set())
        if (!sameDayMap.has(v)) sameDayMap.set(v, new Set())
        sameDayMap.get(u)!.add(v)
        sameDayMap.get(v)!.add(u)
        if (!graph.adj[u].has(v)) {
          graph.addEdge(u, v, 1)
        }
      }
    }
  }

  return {
    graph,
    preassigned,
    fixedNodes: new Set(preassigned.keys()),
    separateRoomCounts,
    effectiveDurations,
    sameDayForbidden: sameDayMap,
    afterPairs,
    coincidencePairs,
  }
}
