import { ConflictGraph } from './graph.js'
import type { ColoringResponse, Exam, PerturbationResponse } from './models.js'

function torontoPi(delta: number): number {
  if (delta >= 1 && delta <= 5) return 1 << (5 - delta)
  return 0
}

export function computeTorontoPenalty(graph: ConflictGraph, colors: number[]): number {
  if (graph.numVertices === 0 || graph.numEdges === 0) return 0.0
  let totalPenalty = 0
  for (let u = 0; u < graph.numVertices; u++) {
    const cu = colors[u]
    for (const [v, w] of graph.adj[u].entries()) {
      if (u < v) {
        const delta = Math.abs(cu - colors[v])
        if (delta >= 1 && delta <= 5) {
          totalPenalty += w * (1 << (5 - delta))
        }
      }
    }
  }
  return totalPenalty / Math.max(1, graph.totalStudents)
}

export function countConsecutiveConflicts(graph: ConflictGraph, colors: number[]): number {
  let count = 0
  for (let u = 0; u < graph.numVertices; u++) {
    const cu = colors[u]
    for (const [v, w] of graph.adj[u].entries()) {
      if (u < v && Math.abs(cu - colors[v]) === 1) count += w
    }
  }
  return count
}

function makeRng(seed: number): () => number {
  let a = (seed >>> 0) || 42
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function solveSaKempeFast(
  graph: ConflictGraph,
  initialColors: number[],
  options: {
    numSlots?: number
    fixedNodes?: Set<number>
    cliqueLowerBound?: number
    fractionalLowerBound?: number | null
    seed?: number
    maxIterations?: number
    initialTemp?: number
    minTemp?: number
    coolingRate?: number
    reheatPatience?: number
    sameDayForbidden?: Map<number, Set<number>> | null
    slotsPerDay?: number
  } = {},
): ColoringResponse {
  const t0 = performance.now()
  const n = graph.numVertices
  const fractionalLb = options.fractionalLowerBound ?? null
  if (n === 0) {
    return {
      num_slots_used: 0,
      assignment: {},
      clique_lower_bound: 0,
      fractional_lower_bound: fractionalLb,
      is_proven_optimal: true,
      toronto_penalty: 0.0,
      consecutive_conflicts: 0,
      solve_time_ms: 0.0,
      gap: 0.0,
      convergence_history: [[0, 0.0]],
    }
  }

  const fixedNodes = options.fixedNodes ?? new Set<number>()
  const cliqueLb = options.cliqueLowerBound ?? 0
  const seed = options.seed ?? 42
  const maxIterations = options.maxIterations ?? 8000
  const initialTemp = options.initialTemp ?? 2.0
  const minTemp = options.minTemp ?? 1e-4
  const coolingRate = options.coolingRate ?? 0.9985
  const reheatPatience = options.reheatPatience ?? 1000
  const slotsPerDay = options.slotsPerDay ?? 3

  const colors = Int32Array.from(initialColors)
  let maxInit = 0
  for (let i = 0; i < n; i++) {
    if (colors[i] > maxInit) maxInit = colors[i]
  }
  const slotPoolSize = Math.max(options.numSlots ?? 1, maxInit + 1, 1)

  const fixedMask = new Uint8Array(n)
  for (const fn of fixedNodes) fixedMask[fn] = 1

  const mutableList: number[] = []
  for (let v = 0; v < n; v++) {
    if (!fixedNodes.has(v)) mutableList.push(v)
  }
  const mutableNodes = Int32Array.from(mutableList)

  const { indptr, indices, weights } = graph.toCsr()

  let sdIndptr: Int32Array
  let sdIndices: Int32Array
  if (options.sameDayForbidden && options.sameDayForbidden.size > 0) {
    const ptrs = [0]
    const idxs: number[] = []
    for (let u = 0; u < n; u++) {
      const s = options.sameDayForbidden.get(u)
      if (s) {
        for (const v of Array.from(s).sort((a, b) => a - b)) idxs.push(v)
      }
      ptrs.push(idxs.length)
    }
    sdIndptr = Int32Array.from(ptrs)
    sdIndices = Int32Array.from(idxs)
  } else {
    sdIndptr = new Int32Array(1)
    sdIndices = new Int32Array(0)
  }

  let bestColors = new Int32Array(colors)
  const history: Array<[number, number]> = []

  if (mutableNodes.length === 0 || slotPoolSize < 2 || maxIterations <= 0) {
    const pen = computeTorontoPenalty(graph, Array.from(colors))
    history.push([0, Number(pen.toFixed(6))])
  } else {
    let rawPen = 0
    for (let u = 0; u < n; u++) {
      const cu = colors[u]
      for (let e = indptr[u]; e < indptr[u + 1]; e++) {
        const v = indices[e]
        if (u < v) {
          rawPen += weights[e] * torontoPi(Math.abs(cu - colors[v]))
        }
      }
    }
    const denom = Math.max(1, graph.totalStudents)
    let currPenalty = rawPen / denom
    let bestPenalty = currPenalty
    const sampleEvery = Math.max(1, Math.floor(maxIterations / 40))
    history.push([0, Number(bestPenalty.toFixed(6))])

    const visitedStamp = new Int32Array(n)
    const inChainStamp = new Int32Array(n)
    const queue = new Int32Array(n)
    const chain = new Int32Array(n)
    let stamp = 0
    const rand = makeRng(seed)
    let temp = initialTemp
    let noImprove = 0

    for (let it = 1; it <= maxIterations; it++) {
      const u = mutableNodes[Math.floor(rand() * mutableNodes.length)]
      const colorA = colors[u]
      let colorB = Math.floor(rand() * slotPoolSize)
      if (colorB === colorA) colorB = (colorA + 1) % slotPoolSize

      stamp++
      let qHead = 0
      let qTail = 1
      let cLen = 0
      queue[0] = u
      visitedStamp[u] = stamp
      let aborted = false

      while (qHead < qTail) {
        const curr = queue[qHead++]
        chain[cLen++] = curr
        inChainStamp[curr] = stamp
        const targetC = colors[curr] === colorA ? colorB : colorA
        for (let e = indptr[curr]; e < indptr[curr + 1]; e++) {
          const nb = indices[e]
          if (visitedStamp[nb] !== stamp && colors[nb] === targetC) {
            if (fixedMask[nb] !== 0) {
              aborted = true
              break
            }
            visitedStamp[nb] = stamp
            queue[qTail++] = nb
          }
        }
        if (aborted) break
      }

      if (!aborted && sdIndptr.length > 1) {
        for (let ci = 0; ci < cLen; ci++) {
          const cuNode = chain[ci]
          const newCu = colors[cuNode] === colorA ? colorB : colorA
          const newDay = Math.floor(newCu / slotsPerDay)
          for (let se = sdIndptr[cuNode]; se < sdIndptr[cuNode + 1]; se++) {
            const sdNb = sdIndices[se]
            const sameDay = Math.floor(colors[sdNb] / slotsPerDay) === newDay
            if (inChainStamp[sdNb] !== stamp && sameDay) {
              aborted = true
              break
            }
          }
          if (aborted) break
        }
      }

      if (!aborted) {
        let deltaRaw = 0
        for (let ci = 0; ci < cLen; ci++) {
          const cuNode = chain[ci]
          const oldCu = colors[cuNode]
          const newCu = oldCu === colorA ? colorB : colorA
          for (let e = indptr[cuNode]; e < indptr[cuNode + 1]; e++) {
            const nb = indices[e]
            if (inChainStamp[nb] === stamp) continue
            const cv = colors[nb]
            deltaRaw += weights[e] * (torontoPi(Math.abs(newCu - cv)) - torontoPi(Math.abs(oldCu - cv)))
          }
        }
        const delta = deltaRaw / denom
        const accept = delta <= 0.0 || (temp > 1e-12 && rand() < Math.exp(-delta / temp))
        if (accept) {
          for (let ci = 0; ci < cLen; ci++) {
            const cuNode = chain[ci]
            colors[cuNode] = colors[cuNode] === colorA ? colorB : colorA
          }
          currPenalty += delta
          if (currPenalty < bestPenalty - 1e-9) {
            bestPenalty = Math.max(0.0, currPenalty)
            bestColors = new Int32Array(colors)
            noImprove = 0
          } else {
            noImprove++
          }
        } else {
          noImprove++
        }
      } else {
        noImprove++
      }

      temp = Math.max(minTemp, temp * coolingRate)
      if (noImprove >= reheatPatience) {
        temp = Math.max(temp, initialTemp * 0.5)
        noImprove = 0
      }

      if (it % sampleEvery === 0 || it === maxIterations) {
        history.push([it, Number(bestPenalty.toFixed(6))])
      }
    }
  }

  const bestList = Array.from(bestColors)
  const finalPenalty = computeTorontoPenalty(graph, bestList)
  const consecutive = countConsecutiveConflicts(graph, bestList)
  const slotsUsed = new Set(bestList).size
  const effectiveLb = Math.max(cliqueLb, fractionalLb ?? 0)
  const isOptimal = effectiveLb > 0 && slotsUsed === effectiveLb
  const gap =
    isOptimal || effectiveLb === 0
      ? 0.0
      : Math.max(0.0, (slotsUsed - effectiveLb) / Math.max(1e-9, slotsUsed))
  const elapsedMs = performance.now() - t0

  const assignment: Record<string, number> = {}
  for (let i = 0; i < n; i++) assignment[graph.examIds[i]] = bestList[i]

  return {
    num_slots_used: slotsUsed,
    assignment,
    clique_lower_bound: cliqueLb,
    fractional_lower_bound: fractionalLb,
    is_proven_optimal: isOptimal,
    toronto_penalty: finalPenalty,
    consecutive_conflicts: consecutive,
    solve_time_ms: elapsedMs,
    gap,
    convergence_history: history,
  }
}

function findKempeChain(
  graph: ConflictGraph,
  colors: number[],
  startIdx: number,
  colorA: number,
  colorB: number,
  fixedNodes: Set<number>,
): number[] | null {
  if (colorA === colorB || colors[startIdx] !== colorA || fixedNodes.has(startIdx)) return null
  const chain = [startIdx]
  const visited = new Set<number>([startIdx])
  const queue = [startIdx]
  let head = 0
  while (head < queue.length) {
    const u = queue[head++]
    const target = colors[u] === colorA ? colorB : colorA
    for (const v of graph.adj[u].keys()) {
      if (!visited.has(v) && colors[v] === target) {
        if (fixedNodes.has(v)) return null
        visited.add(v)
        chain.push(v)
        queue.push(v)
      }
    }
  }
  return chain
}

function computeDeltaPenalty(
  graph: ConflictGraph,
  colors: number[],
  chain: number[],
  colorA: number,
  colorB: number,
): number {
  if (chain.length === 0 || colorA === colorB) return 0.0
  const chainSet = new Set(chain)
  let deltaSum = 0
  for (const u of chain) {
    const oldCu = colors[u]
    const newCu = oldCu === colorA ? colorB : colorA
    for (const [v, w] of graph.adj[u].entries()) {
      if (chainSet.has(v)) continue
      const cv = colors[v]
      deltaSum += w * (torontoPi(Math.abs(newCu - cv)) - torontoPi(Math.abs(oldCu - cv)))
    }
  }
  return deltaSum / Math.max(1, graph.totalStudents)
}

function applyKempeSwap(colors: number[], chain: number[], colorA: number, colorB: number): void {
  for (const u of chain) {
    colors[u] = colors[u] === colorA ? colorB : colorA
  }
}

export function solveMppReschedule(
  graph: ConflictGraph,
  oldAssignment: Record<string, number>,
  exams: Exam[],
  disruptedExamIds: string[],
  blockedSlots: number[],
  fixedNodes: Set<number>,
  numSlots?: number,
  seed = 42,
  maxIterations = 1500,
): PerturbationResponse {
  const t0 = performance.now()
  const n = graph.numVertices
  if (n === 0) {
    return {
      affected_students: 0,
      changed_exams: [],
      new_coloring: {
        num_slots_used: 0,
        assignment: {},
        clique_lower_bound: 0,
        fractional_lower_bound: null,
        is_proven_optimal: true,
        toronto_penalty: 0.0,
        consecutive_conflicts: 0,
        solve_time_ms: 0.0,
        gap: 0.0,
        convergence_history: [[0, 0.0]],
      },
    }
  }

  const oldColors = graph.examIds.map((eid) => oldAssignment[eid])
  const blockedSet = new Set(blockedSlots)
  const disruptedSet = new Set<number>()
  for (const eid of disruptedExamIds) {
    const idx = graph.idToIdx.get(eid)
    if (idx !== undefined) disruptedSet.add(idx)
  }
  for (let i = 0; i < oldColors.length; i++) {
    if (blockedSet.has(oldColors[i])) disruptedSet.add(i)
  }

  for (const fn of fixedNodes) {
    if (blockedSet.has(oldColors[fn])) {
      throw new Error(`Fixed exam ${graph.examIds[fn]} sits on blocked slot ${oldColors[fn]}`)
    }
  }

  const maxOldSlot = Math.max(...oldColors)
  let slotPool = Math.max(numSlots ?? maxOldSlot + 2, maxOldSlot + 2)
  const allowedSlots: number[] = []
  for (let s = 0; s < slotPool; s++) {
    if (!blockedSet.has(s)) allowedSlots.push(s)
  }
  if (allowedSlots.length === 0) {
    throw new Error('All slots are blocked; no feasible rescheduling slot remains')
  }

  const colors = [...oldColors]
  const disruptedOrder = Array.from(disruptedSet).sort((a, b) => {
    const da = graph.degree(a)
    const db = graph.degree(b)
    return db !== da ? db - da : a - b
  })

  for (const u of disruptedOrder) {
    if (fixedNodes.has(u)) continue
    const neighborSlots = new Set<number>()
    for (const nb of graph.adj[u].keys()) {
      if (!disruptedSet.has(nb) || nb < u) neighborSlots.add(colors[nb])
    }
    const validChoices = allowedSlots.filter((s) => !neighborSlots.has(s))
    if (validChoices.length > 0) {
      if (validChoices.includes(oldColors[u])) {
        colors[u] = oldColors[u]
      } else {
        let bestS = validChoices[0]
        let bestPen = Infinity
        for (const s of validChoices) {
          let pen = 0
          for (const [nb, w] of graph.adj[u].entries()) {
            const d = Math.abs(s - colors[nb])
            if (d >= 1 && d <= 5) pen += w * (1 << (5 - d))
          }
          if (pen < bestPen || (pen === bestPen && s < bestS)) {
            bestPen = pen
            bestS = s
          }
        }
        colors[u] = bestS
      }
    } else {
      let newSlot = Math.max(slotPool, Math.max(...colors) + 1)
      while (blockedSet.has(newSlot)) newSlot++
      allowedSlots.push(newSlot)
      slotPool = Math.max(slotPool, newSlot + 1)
      colors[u] = newSlot
    }
    disruptedSet.delete(u)
  }

  const studentExams = new Map<string, number[]>()
  for (let idx = 0; idx < exams.length; idx++) {
    const seen = new Set<string>()
    for (const sid of exams[idx].student_ids) {
      if (seen.has(sid)) continue
      seen.add(sid)
      let list = studentExams.get(sid)
      if (!list) {
        list = []
        studentExams.set(sid, list)
      }
      list.push(idx)
    }
  }

  const countAffected = (newC: number[]): number => {
    if (studentExams.size === 0) {
      let diff = 0
      for (let i = 0; i < n; i++) if (oldColors[i] !== newC[i]) diff++
      return diff
    }
    let affected = 0
    for (const eids of studentExams.values()) {
      if (eids.some((i) => oldColors[i] !== newC[i])) affected++
    }
    return affected
  }

  let bestColors = [...colors]
  let bestAffected = countAffected(bestColors)
  let bestPenalty = computeTorontoPenalty(graph, bestColors)
  let bestScore = bestAffected * 1000.0 + bestPenalty
  let currPenalty = bestPenalty
  let currScore = bestScore

  const mutableNodes: number[] = []
  for (let v = 0; v < n; v++) {
    if (!fixedNodes.has(v)) mutableNodes.push(v)
  }
  const rand = makeRng(seed)
  let temp = 50.0
  const history: Array<[number, number]> = [[0, Number(bestPenalty.toFixed(6))]]

  if (allowedSlots.length >= 2 && mutableNodes.length > 0 && maxIterations > 0) {
    const sampleStep = Math.max(1, Math.floor(maxIterations / 25))
    for (let it = 1; it <= maxIterations; it++) {
      const u = mutableNodes[Math.floor(rand() * mutableNodes.length)]
      const ca = colors[u]
      const cb = allowedSlots[Math.floor(rand() * allowedSlots.length)]
      if (cb !== ca) {
        const chain = findKempeChain(graph, colors, u, ca, cb, fixedNodes)
        if (chain !== null) {
          const deltaPen = computeDeltaPenalty(graph, colors, chain, ca, cb)
          applyKempeSwap(colors, chain, ca, cb)
          const newAffected = countAffected(colors)
          const newPenalty = Math.max(0.0, currPenalty + deltaPen)
          const newScore = newAffected * 1000.0 + newPenalty
          const deltaScore = newScore - currScore

          if (deltaScore <= 0.0 || rand() < Math.exp(-deltaScore / Math.max(1e-6, temp))) {
            currPenalty = newPenalty
            currScore = newScore
            if (newScore < bestScore - 1e-9) {
              bestScore = newScore
              bestAffected = newAffected
              bestPenalty = newPenalty
              bestColors = [...colors]
            }
          } else {
            applyKempeSwap(colors, chain, cb, ca)
          }
        }
      }
      temp = Math.max(0.05, temp * 0.996)
      if (it % sampleStep === 0) history.push([it, Number(bestPenalty.toFixed(6))])
    }
  }

  const finalPenalty = computeTorontoPenalty(graph, bestColors)
  const changedExams: string[] = []
  const assignment: Record<string, number> = {}
  for (let i = 0; i < n; i++) {
    assignment[graph.examIds[i]] = bestColors[i]
    if (bestColors[i] !== oldColors[i]) changedExams.push(graph.examIds[i])
  }

  return {
    affected_students: bestAffected,
    changed_exams: changedExams,
    new_coloring: {
      num_slots_used: new Set(bestColors).size,
      assignment,
      clique_lower_bound: 0,
      fractional_lower_bound: null,
      is_proven_optimal: false,
      toronto_penalty: finalPenalty,
      consecutive_conflicts: countConsecutiveConflicts(graph, bestColors),
      solve_time_ms: performance.now() - t0,
      gap: 0.0,
      convergence_history: history,
    },
  }
}
