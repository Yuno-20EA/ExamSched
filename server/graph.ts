import type { Exam } from './models.js'

export class ConflictGraph {
  examIds: string[]
  idToIdx: Map<string, number>
  adj: Array<Map<number, number>>
  totalStudents: number

  constructor(
    examIds: string[],
    idToIdx: Map<string, number>,
    adj: Array<Map<number, number>>,
    totalStudents: number,
  ) {
    this.examIds = examIds
    this.idToIdx = idToIdx
    this.adj = adj
    this.totalStudents = totalStudents
  }

  static fromExams(exams: Exam[]): ConflictGraph {
    const examIds = exams.map((e) => e.exam_id)
    const idToIdx = new Map<string, number>()
    for (let i = 0; i < examIds.length; i++) {
      if (idToIdx.has(examIds[i])) {
        throw new Error(`Duplicate exam_id detected in exams: ${examIds[i]}`)
      }
      idToIdx.set(examIds[i], i)
    }

    const adj: Array<Map<number, number>> = examIds.map(() => new Map<number, number>())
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

    for (const enrolled of studentExams.values()) {
      const k = enrolled.length
      for (let i = 0; i < k; i++) {
        const u = enrolled[i]
        const adjU = adj[u]
        for (let j = i + 1; j < k; j++) {
          const v = enrolled[j]
          adjU.set(v, (adjU.get(v) ?? 0) + 1)
          adj[v].set(u, (adj[v].get(u) ?? 0) + 1)
        }
      }
    }

    return new ConflictGraph(examIds, idToIdx, adj, studentExams.size)
  }

  get numVertices(): number {
    return this.examIds.length
  }

  get numEdges(): number {
    let sum = 0
    for (const neighbors of this.adj) {
      sum += neighbors.size
    }
    return Math.floor(sum / 2)
  }

  degree(idx: number): number {
    return this.adj[idx].size
  }

  maxDegree(): number {
    let maxDeg = 0
    for (const neighbors of this.adj) {
      if (neighbors.size > maxDeg) maxDeg = neighbors.size
    }
    return maxDeg
  }

  density(): number {
    const n = this.numVertices
    if (n < 2) return 0.0
    return (2.0 * this.numEdges) / (n * (n - 1))
  }

  addEdge(u: number, v: number, weight = 1): void {
    if (u === v) return
    this.adj[u].set(v, (this.adj[u].get(v) ?? 0) + weight)
    this.adj[v].set(u, (this.adj[v].get(u) ?? 0) + weight)
  }

  toCsr(): { indptr: Int32Array; indices: Int32Array; weights: Int32Array } {
    const n = this.numVertices
    const indptr = new Int32Array(n + 1)
    let totalEdges = 0
    for (let u = 0; u < n; u++) {
      totalEdges += this.adj[u].size
    }
    const indices = new Int32Array(totalEdges)
    const weights = new Int32Array(totalEdges)

    let offset = 0
    for (let u = 0; u < n; u++) {
      indptr[u] = offset
      const sorted = Array.from(this.adj[u].entries()).sort((a, b) => a[0] - b[0])
      for (const [v, w] of sorted) {
        indices[offset] = v
        weights[offset] = w
        offset++
      }
    }
    indptr[n] = offset
    return { indptr, indices, weights }
  }
}
