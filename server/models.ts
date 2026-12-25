export type RunStatus = 'uploaded' | 'running' | 'completed' | 'failed'
export type ColoringAlgorithm = 'sa_kempe' | 'dsatur' | 'welsh_powell' | 'exact_bnb'
export type HardConstraintKind = 'AFTER' | 'EXCLUSION' | 'COINCIDENCE' | 'ROOM_EXCLUSIVE'

export interface Exam {
  exam_id: string
  course_code: string
  course_name: string
  duration_minutes: number
  student_ids: string[]
  fixed_slot: number | null
  lecturer_ids: string[]
  requires_accessible_room: boolean
  room_exclusive: boolean
}

export interface Room {
  room_id: string
  name: string
  capacity: number
  is_accessible: boolean
  building: string
}

export interface StudentSpecialNeed {
  student_id: string
  needs_separate_room: boolean
  extra_time_ratio: number
  no_two_exams_same_day: boolean
}

export interface Invigilator {
  invigilator_id: string
  name: string
  unavailable_slots: Set<number>
  taught_exam_ids: Set<string>
  min_shifts: number
  max_shifts: number
}

export interface HardConstraint {
  kind: HardConstraintKind
  exam_a: string
  exam_b: string | null
}

export interface ProblemInstance {
  name: string
  exams: Exam[]
  rooms: Room[]
  num_slots: number
  slots_per_day: number
  special_needs: StudentSpecialNeed[]
  invigilators: Invigilator[]
  hard_constraints: HardConstraint[]
  seed: number
}

export interface GraphStatsResponse {
  num_exams: number
  num_students: number
  num_edges: number
  max_degree: number
  density: number
}

export interface ColoringResponse {
  num_slots_used: number
  assignment: Record<string, number>
  clique_lower_bound: number
  fractional_lower_bound: number | null
  is_proven_optimal: boolean
  toronto_penalty: number
  consecutive_conflicts: number
  solve_time_ms: number
  gap: number
  convergence_history: Array<[number, number]>
  max_slots_requested?: number
  exceeded_max_slots?: boolean
  warning_message?: string | null
}

export interface RoomAssignmentSchema {
  slot_id: number
  exam_id: string
  room_id: string
  assigned_students: number
}

export interface MinCutDiagnosticSchema {
  slot_id: number
  total_demand: number
  max_flow_value: number
  seat_deficit: number
  contending_exam_ids: string[]
  saturated_room_ids: string[]
}

export interface RoomAllocationResponse {
  is_feasible: boolean
  allocations: RoomAssignmentSchema[]
  min_cut_diagnostics: MinCutDiagnosticSchema[]
  solve_time_ms: number
}

export interface InvigilatorAssignmentSchema {
  slot_id: number
  room_id: string
  exam_id: string
  invigilator_id: string
}

export interface InvigilatorResponse {
  is_feasible: boolean
  assignments: InvigilatorAssignmentSchema[]
  load_per_invigilator: Record<string, number>
  min_load: number
  max_load: number
  solve_time_ms: number
}

export interface RunStatusResponse {
  run_id: string
  dataset_name: string
  status: RunStatus
  error_message: string | null
  graph_stats: GraphStatsResponse
  coloring: ColoringResponse | null
  room_allocation: RoomAllocationResponse | null
  invigilators: InvigilatorResponse | null
}

export interface PerturbationResponse {
  affected_students: number
  changed_exams: string[]
  new_coloring: ColoringResponse
}

export type SeatOverrideKind = 'priority' | 'blocked'

export interface RoomLayoutConfig {
  room_id: string
  room_name: string
  building: string
  capacity: number
  is_accessible: boolean
  rows: number
  cols: number
  seats_per_desk: number
  aisle_after_cols: number[]
  seat_overrides: Record<string, SeatOverrideKind>
}

export interface SeatOccupant {
  seat_index: number
  seat_code: string
  student_id: string | null
  seat_number: string | null
  exam_id: string | null
  course_code: string | null
  slot_id: number | null
  status: 'assigned' | 'empty' | 'priority' | 'blocked'
  is_self?: boolean
}

export interface RoomLayoutView {
  config: RoomLayoutConfig
  available_slots: number[]
  active_slot: number | null
  occupants: SeatOccupant[]
}

export interface RoomFlowLink {
  slot_id: number
  day: number
  slot_in_day: number
  room_id: string
  room_name: string
  room_capacity: number
  assigned_students: number
  exam_codes: string[]
}

export interface FlowDiagramResponse {
  run_id: string
  slots_per_day: number
  total_capacity?: number
  student_flows_total?: number
  student_conflicts_total?: number
  student_flows: Array<{
    source_exam_id: string
    source_code: string
    target_exam_id: string
    target_code: string
    shared_students: number
    source_slot: number | null
    target_slot: number | null
    resolved: boolean
  }>
  invigilator_flows: Array<{
    invigilator_id: string
    name: string
    shift_count: number
    day_pairs: Array<{
      slot_id: number
      day: number
      slot_in_day: number
      room_id: string
      exam_id: string
      course_code: string
    }>
    has_conflict: boolean
    conflict_note: string
  }>
  room_bottlenecks: Array<{
    slot_id: number
    day: number
    slot_in_day: number
    total_demand: number
    max_flow_value: number
    seat_deficit: number
    contending_exams: string[]
    saturated_rooms: string[]
    status: 'ok' | 'tight' | 'deficit'
  }>
  room_flow_links?: RoomFlowLink[]
}

