import crypto from 'node:crypto'
import { ConflictGraph } from './graph.js'
import type {
  ColoringResponse,
  InvigilatorResponse,
  ProblemInstance,
  RoomAllocationResponse,
  RunStatus,
  RunStatusResponse,
} from './models.js'

export class RunRecord {
  runId: string
  instance: ProblemInstance
  graph: ConflictGraph
  status: RunStatus = 'uploaded'
  errorMessage: string | null = null
  coloring: ColoringResponse | null = null
  roomAllocation: RoomAllocationResponse | null = null
  invigilators: InvigilatorResponse | null = null

  constructor(runId: string, instance: ProblemInstance, graph: ConflictGraph) {
    this.runId = runId
    this.instance = instance
    this.graph = graph
  }

  toStatusResponse(): RunStatusResponse {
    return {
      run_id: this.runId,
      dataset_name: this.instance.name,
      status: this.status,
      error_message: this.errorMessage,
      graph_stats: {
        num_exams: this.graph.numVertices,
        num_students: this.graph.totalStudents,
        num_edges: this.graph.numEdges,
        max_degree: this.graph.maxDegree(),
        density: this.graph.density(),
      },
      coloring: this.coloring,
      room_allocation: this.roomAllocation,
      invigilators: this.invigilators,
    }
  }
}

class RunStore {
  private records = new Map<string, RunRecord>()

  create(instance: ProblemInstance): RunRecord {
    const runId = crypto.randomBytes(6).toString('hex')
    const graph = ConflictGraph.fromExams(instance.exams)
    const record = new RunRecord(runId, instance, graph)
    this.records.set(runId, record)
    return record
  }

  get(runId: string): RunRecord | undefined {
    return this.records.get(runId)
  }

  save(record: RunRecord): void {
    this.records.set(record.runId, record)
  }
}

export const runStore = new RunStore()
