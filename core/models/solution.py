"""Locked output contracts for core algorithms (shared with backend/schemas & frontend)."""

from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(slots=True)
class GraphStats:
    """Summary statistics of the conflict graph G = (M, E) (F1)."""

    num_exams: int
    num_students: int
    num_edges: int
    max_degree: int
    density: float


@dataclass(slots=True)
class ColoringResult:
    """Output of graph coloring + Kempe/SA optimization (T1, T4, T6, M4)."""

    num_slots_used: int
    assignment: dict[str, int]  # exam_id -> slot_id
    clique_lower_bound: int
    fractional_lower_bound: int | None
    is_proven_optimal: bool
    toronto_penalty: float
    consecutive_conflicts: int
    solve_time_ms: float
    gap: float = 0.0
    convergence_history: list[tuple[int, float]] = field(default_factory=list)


@dataclass(slots=True)
class RoomAssignmentItem:
    """Students of a single exam assigned to a specific room in a slot."""

    slot_id: int
    exam_id: str
    room_id: str
    assigned_students: int


@dataclass(slots=True)
class MinCutDiagnostic:
    """Min-Cut residual graph diagnostic when room capacity is insufficient (T2, F3)."""

    slot_id: int
    total_demand: int
    max_flow_value: int
    seat_deficit: int
    contending_exam_ids: list[str]
    saturated_room_ids: list[str]


@dataclass(slots=True)
class RoomAllocationResult:
    """Output of Edmonds-Karp room allocation across all slots (T2, F3)."""

    is_feasible: bool
    allocations: list[RoomAssignmentItem]
    min_cut_diagnostics: list[MinCutDiagnostic]
    solve_time_ms: float


@dataclass(slots=True)
class InvigilatorAssignmentItem:
    """Assignment of an invigilator to a (slot_id, room_id, exam_id) duty."""

    slot_id: int
    room_id: str
    exam_id: str
    invigilator_id: str


@dataclass(slots=True)
class InvigilatorAssignmentResult:
    """Output of load-balanced invigilator assignment (T3, F4)."""

    is_feasible: bool
    assignments: list[InvigilatorAssignmentItem]
    load_per_invigilator: dict[str, int]
    min_load: int
    max_load: int
    solve_time_ms: float


@dataclass(slots=True)
class PerturbationResult:
    """Output of Minimum Perturbation Problem dynamic rescheduling (Extension 2)."""

    affected_students: int
    changed_exams: list[str]
    new_coloring: ColoringResult
