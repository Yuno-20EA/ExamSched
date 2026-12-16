"""Pydantic v2 JSON contract shared 1-to-1 between Core, FastAPI, and React UI."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

RunStatus = Literal["uploaded", "running", "completed", "failed"]


class ExamInput(BaseModel):
    """Input schema for an exam subject."""

    exam_id: str = Field(min_length=1)
    course_code: str = Field(min_length=1)
    course_name: str = Field(min_length=1)
    duration_minutes: int = Field(gt=0)
    student_ids: list[str]
    fixed_slot: int | None = Field(default=None, ge=0)
    lecturer_ids: list[str] = Field(default_factory=list)
    requires_accessible_room: bool = False
    room_exclusive: bool = False


class RoomInput(BaseModel):
    """Input schema for an exam room."""

    room_id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    capacity: int = Field(gt=0)
    is_accessible: bool = False
    building: str = ""


class StudentSpecialNeedInput(BaseModel):
    """Input schema for F6 special accommodation requirements."""

    student_id: str = Field(min_length=1)
    needs_separate_room: bool = False
    extra_time_ratio: float = Field(default=0.0, ge=0.0)
    no_two_exams_same_day: bool = False


class InvigilatorInput(BaseModel):
    """Input schema for F4 invigilator availability & load bounds."""

    invigilator_id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    unavailable_slots: list[int] = Field(default_factory=list)
    taught_exam_ids: list[str] = Field(default_factory=list)
    min_shifts: int = Field(default=0, ge=0)
    max_shifts: int = Field(default=10, ge=0)


class GraphStatsResponse(BaseModel):
    """Conflict graph summary metrics (F1)."""

    num_exams: int
    num_students: int
    num_edges: int
    max_degree: int
    density: float


class ColoringResponse(BaseModel):
    """Output schema for graph coloring + Kempe/SA optimization (T1, T4, M4)."""

    num_slots_used: int
    assignment: dict[str, int]
    clique_lower_bound: int
    fractional_lower_bound: int | None = None
    is_proven_optimal: bool
    toronto_penalty: float
    consecutive_conflicts: int
    solve_time_ms: float
    gap: float = 0.0
    convergence_history: list[tuple[int, float]] = Field(default_factory=list)


class RoomAssignmentSchema(BaseModel):
    """Single exam-to-room student allocation in a slot."""

    slot_id: int
    exam_id: str
    room_id: str
    assigned_students: int


class MinCutDiagnosticSchema(BaseModel):
    """Min-Cut residual graph diagnostic for capacity deficit (T2, F3)."""

    slot_id: int
    total_demand: int
    max_flow_value: int
    seat_deficit: int
    contending_exam_ids: list[str]
    saturated_room_ids: list[str]


class RoomAllocationResponse(BaseModel):
    """Output schema for Edmonds-Karp room allocation (T2, F3)."""

    is_feasible: bool
    allocations: list[RoomAssignmentSchema]
    min_cut_diagnostics: list[MinCutDiagnosticSchema]
    solve_time_ms: float


class InvigilatorAssignmentSchema(BaseModel):
    """Single invigilator duty assignment."""

    slot_id: int
    room_id: str
    exam_id: str
    invigilator_id: str


class InvigilatorResponse(BaseModel):
    """Output schema for load-balanced invigilator assignment (T3, F4)."""

    is_feasible: bool
    assignments: list[InvigilatorAssignmentSchema]
    load_per_invigilator: dict[str, int]
    min_load: int
    max_load: int
    solve_time_ms: float


class ScheduleRequest(BaseModel):
    """Request parameters for running exam timetabling."""

    algorithm: Literal["dsatur", "welsh_powell", "sa_kempe", "exact_bnb"] = "sa_kempe"
    max_slots: int = Field(default=30, gt=0)
    slots_per_day: int = Field(default=3, gt=0)
    seed: int = 42
    preassigned_slots: dict[str, int] = Field(default_factory=dict)


class RescheduleMPPRequest(BaseModel):
    """Request for Minimum Perturbation Problem dynamic rescheduling."""

    disrupted_exam_ids: list[str] = Field(default_factory=list)
    unavailable_room_ids: list[str] = Field(default_factory=list)
    blocked_slots: list[int] = Field(default_factory=list)
    seed: int = 42


class PerturbationResponse(BaseModel):
    """Output schema for MPP dynamic rescheduling."""

    affected_students: int
    changed_exams: list[str]
    new_coloring: ColoringResponse


class RunStatusResponse(BaseModel):
    """Session run status & artifacts summary."""

    run_id: str
    dataset_name: str
    status: RunStatus
    error_message: str | None = None
    graph_stats: GraphStatsResponse
    coloring: ColoringResponse | None = None
    room_allocation: RoomAllocationResponse | None = None
    invigilators: InvigilatorResponse | None = None
