import type { RunStatusResponse } from '../types/api'

export const MOCK_RUN: RunStatusResponse = {
  run_id: 'mock-vju-sprint1',
  dataset_name: 'Bộ dữ liệu mẫu VJU (450 môn · 12.000 SV)',
  status: 'completed',
  error_message: null,
  graph_stats: {
    num_exams: 450,
    num_students: 12000,
    num_edges: 8420,
    max_degree: 64,
    density: 0.083,
  },
  coloring: {
    num_slots_used: 22,
    assignment: {
      VJU_EX0000: 0,
      VJU_EX0001: 1,
      VJU_EX0002: 2,
      VJU_EX0003: 0,
      VJU_EX0004: 3,
      VJU_EX0005: 4,
    },
    clique_lower_bound: 21,
    fractional_lower_bound: 22,
    is_proven_optimal: true,
    toronto_penalty: 4.18,
    consecutive_conflicts: 14,
    solve_time_ms: 1420.5,
    gap: 0.0,
    convergence_history: [
      [0, 12.4],
      [250, 8.9],
      [500, 6.1],
      [750, 4.7],
      [1000, 4.18],
    ],
  },
  room_allocation: {
    is_feasible: false,
    allocations: [
      { slot_id: 0, exam_id: 'VJU_EX0000', room_id: 'VJU_R00', assigned_students: 120 },
      { slot_id: 0, exam_id: 'VJU_EX0003', room_id: 'VJU_R01', assigned_students: 80 },
      { slot_id: 1, exam_id: 'VJU_EX0001', room_id: 'VJU_R02', assigned_students: 100 },
    ],
    min_cut_diagnostics: [
      {
        slot_id: 2,
        total_demand: 520,
        max_flow_value: 460,
        seat_deficit: 60,
        contending_exam_ids: ['VJU_EX0002', 'VJU_EX0018', 'VJU_EX0044'],
        saturated_room_ids: ['VJU_R00', 'VJU_R01', 'VJU_R02'],
      },
    ],
    solve_time_ms: 312.4,
  },
  invigilators: {
    is_feasible: true,
    assignments: [
      { slot_id: 0, room_id: 'VJU_R00', exam_id: 'VJU_EX0000', invigilator_id: 'LEC_004' },
      { slot_id: 0, room_id: 'VJU_R01', exam_id: 'VJU_EX0003', invigilator_id: 'LEC_007' },
      { slot_id: 1, room_id: 'VJU_R02', exam_id: 'VJU_EX0001', invigilator_id: 'LEC_011' },
    ],
    load_per_invigilator: {
      LEC_004: 4,
      LEC_007: 4,
      LEC_011: 3,
      LEC_015: 4,
    },
    min_load: 3,
    max_load: 4,
    solve_time_ms: 42.1,
  },
}
