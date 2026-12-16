"""In-memory + JSON disk snapshot session store for ExamSched runs (R5, R6)."""

from __future__ import annotations

import json
import threading
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from backend.app.schemas import (
    ColoringResponse,
    GraphStatsResponse,
    InvigilatorAssignmentSchema,
    InvigilatorResponse,
    MinCutDiagnosticSchema,
    RoomAllocationResponse,
    RoomAssignmentSchema,
    RunStatus,
    RunStatusResponse,
)
from core.models.domain import (
    Exam,
    HardConstraint,
    Invigilator,
    ProblemInstance,
    Room,
    StudentSpecialNeed,
)
from core.models.graph import ConflictGraph
from core.models.solution import (
    ColoringResult,
    InvigilatorAssignmentResult,
    RoomAllocationResult,
)

DEFAULT_RUNS_DIR = Path("data/runs")


@dataclass
class RunRecord:
    """Mutable state for a single ExamSched run session."""

    run_id: str
    instance: ProblemInstance
    graph: ConflictGraph
    status: RunStatus = "uploaded"
    error_message: str | None = None
    coloring: ColoringResponse | None = None
    room_allocation: RoomAllocationResponse | None = None
    invigilators: InvigilatorResponse | None = None

    def to_status_response(self) -> RunStatusResponse:
        """Convert internal record to locked Pydantic RunStatusResponse."""
        return RunStatusResponse(
            run_id=self.run_id,
            dataset_name=self.instance.name,
            status=self.status,
            error_message=self.error_message,
            graph_stats=GraphStatsResponse(
                num_exams=self.graph.num_vertices,
                num_students=self.graph.total_students,
                num_edges=self.graph.num_edges,
                max_degree=self.graph.max_degree(),
                density=self.graph.density(),
            ),
            coloring=self.coloring,
            room_allocation=self.room_allocation,
            invigilators=self.invigilators,
        )


def coloring_result_to_schema(res: ColoringResult) -> ColoringResponse:
    """Map core ColoringResult dataclass to Pydantic ColoringResponse."""
    return ColoringResponse(
        num_slots_used=res.num_slots_used,
        assignment=res.assignment,
        clique_lower_bound=res.clique_lower_bound,
        fractional_lower_bound=res.fractional_lower_bound,
        is_proven_optimal=res.is_proven_optimal,
        toronto_penalty=res.toronto_penalty,
        consecutive_conflicts=res.consecutive_conflicts,
        solve_time_ms=res.solve_time_ms,
        gap=res.gap,
        convergence_history=res.convergence_history,
    )


def room_result_to_schema(res: RoomAllocationResult) -> RoomAllocationResponse:
    """Map core RoomAllocationResult dataclass to Pydantic RoomAllocationResponse."""
    return RoomAllocationResponse(
        is_feasible=res.is_feasible,
        allocations=[
            RoomAssignmentSchema(
                slot_id=a.slot_id,
                exam_id=a.exam_id,
                room_id=a.room_id,
                assigned_students=a.assigned_students,
            )
            for a in res.allocations
        ],
        min_cut_diagnostics=[
            MinCutDiagnosticSchema(
                slot_id=d.slot_id,
                total_demand=d.total_demand,
                max_flow_value=d.max_flow_value,
                seat_deficit=d.seat_deficit,
                contending_exam_ids=d.contending_exam_ids,
                saturated_room_ids=d.saturated_room_ids,
            )
            for d in res.min_cut_diagnostics
        ],
        solve_time_ms=res.solve_time_ms,
    )


def invigilator_result_to_schema(res: InvigilatorAssignmentResult) -> InvigilatorResponse:
    """Map core InvigilatorAssignmentResult dataclass to Pydantic InvigilatorResponse."""
    return InvigilatorResponse(
        is_feasible=res.is_feasible,
        assignments=[
            InvigilatorAssignmentSchema(
                slot_id=a.slot_id,
                room_id=a.room_id,
                exam_id=a.exam_id,
                invigilator_id=a.invigilator_id,
            )
            for a in res.assignments
        ],
        load_per_invigilator=res.load_per_invigilator,
        min_load=res.min_load,
        max_load=res.max_load,
        solve_time_ms=res.solve_time_ms,
    )


def _serialize_instance(inst: ProblemInstance) -> dict[str, Any]:
    return {
        "name": inst.name,
        "num_slots": inst.num_slots,
        "slots_per_day": inst.slots_per_day,
        "seed": inst.seed,
        "exams": [
            {
                "exam_id": e.exam_id,
                "course_code": e.course_code,
                "course_name": e.course_name,
                "duration_minutes": e.duration_minutes,
                "student_ids": list(e.student_ids),
                "fixed_slot": e.fixed_slot,
                "lecturer_ids": list(e.lecturer_ids),
                "requires_accessible_room": e.requires_accessible_room,
                "room_exclusive": e.room_exclusive,
            }
            for e in inst.exams
        ],
        "rooms": [
            {
                "room_id": r.room_id,
                "name": r.name,
                "capacity": r.capacity,
                "is_accessible": r.is_accessible,
                "building": r.building,
            }
            for r in inst.rooms
        ],
        "special_needs": [
            {
                "student_id": sn.student_id,
                "needs_separate_room": sn.needs_separate_room,
                "extra_time_ratio": sn.extra_time_ratio,
                "no_two_exams_same_day": sn.no_two_exams_same_day,
            }
            for sn in inst.special_needs
        ],
        "invigilators": [
            {
                "invigilator_id": inv.invigilator_id,
                "name": inv.name,
                "unavailable_slots": sorted(inv.unavailable_slots),
                "taught_exam_ids": sorted(inv.taught_exam_ids),
                "min_shifts": inv.min_shifts,
                "max_shifts": inv.max_shifts,
            }
            for inv in inst.invigilators
        ],
        "hard_constraints": [
            {"kind": hc.kind, "exam_a": hc.exam_a, "exam_b": hc.exam_b}
            for hc in inst.hard_constraints
        ],
    }


def _deserialize_instance(payload: dict[str, Any]) -> ProblemInstance:
    return ProblemInstance(
        name=str(payload["name"]),
        num_slots=int(payload["num_slots"]),
        slots_per_day=int(payload["slots_per_day"]),
        seed=int(payload["seed"]),
        exams=tuple(
            Exam(
                exam_id=str(e["exam_id"]),
                course_code=str(e["course_code"]),
                course_name=str(e["course_name"]),
                duration_minutes=int(e["duration_minutes"]),
                student_ids=tuple(str(s) for s in e["student_ids"]),
                fixed_slot=e["fixed_slot"],
                lecturer_ids=tuple(str(lid) for lid in e.get("lecturer_ids", [])),
                requires_accessible_room=bool(e.get("requires_accessible_room", False)),
                room_exclusive=bool(e.get("room_exclusive", False)),
            )
            for e in payload["exams"]
        ),
        rooms=tuple(
            Room(
                room_id=str(r["room_id"]),
                name=str(r["name"]),
                capacity=int(r["capacity"]),
                is_accessible=bool(r.get("is_accessible", False)),
                building=str(r.get("building", "")),
            )
            for r in payload.get("rooms", [])
        ),
        special_needs=tuple(
            StudentSpecialNeed(
                student_id=str(sn["student_id"]),
                needs_separate_room=bool(sn.get("needs_separate_room", False)),
                extra_time_ratio=float(sn.get("extra_time_ratio", 0.0)),
                no_two_exams_same_day=bool(sn.get("no_two_exams_same_day", False)),
            )
            for sn in payload.get("special_needs", [])
        ),
        invigilators=tuple(
            Invigilator(
                invigilator_id=str(inv["invigilator_id"]),
                name=str(inv["name"]),
                unavailable_slots=frozenset(int(s) for s in inv.get("unavailable_slots", [])),
                taught_exam_ids=frozenset(str(eid) for eid in inv.get("taught_exam_ids", [])),
                min_shifts=int(inv.get("min_shifts", 0)),
                max_shifts=int(inv.get("max_shifts", 10)),
            )
            for inv in payload.get("invigilators", [])
        ),
        hard_constraints=tuple(
            HardConstraint(
                kind=hc["kind"],
                exam_a=str(hc["exam_a"]),
                exam_b=str(hc["exam_b"]) if hc.get("exam_b") is not None else None,
            )
            for hc in payload.get("hard_constraints", [])
        ),
    )


class RunStore:
    """Thread-safe in-memory run registry with JSON snapshot persistence."""

    def __init__(self, runs_dir: Path = DEFAULT_RUNS_DIR) -> None:
        self._runs_dir = runs_dir
        self._lock = threading.RLock()
        self._records: dict[str, RunRecord] = {}

    def create(self, instance: ProblemInstance) -> RunRecord:
        """Create and persist a new RunRecord from a ProblemInstance."""
        run_id = uuid.uuid4().hex[:12]
        graph = ConflictGraph.from_exams(instance.exams)
        record = RunRecord(run_id=run_id, instance=instance, graph=graph)
        with self._lock:
            self._records[run_id] = record
            self._save_snapshot(record)
        return record

    def get(self, run_id: str) -> RunRecord | None:
        """Fetch a RunRecord from memory or disk snapshot."""
        with self._lock:
            if run_id in self._records:
                return self._records[run_id]
            snapshot_path = self._runs_dir / f"{run_id}.json"
            if not snapshot_path.is_file():
                return None
            raw = json.loads(snapshot_path.read_text(encoding="utf-8"))
            inst = _deserialize_instance(raw["instance"])
            graph = ConflictGraph.from_exams(inst.exams)
            record = RunRecord(
                run_id=run_id,
                instance=inst,
                graph=graph,
                status=raw["status"],
                error_message=raw.get("error_message"),
                coloring=ColoringResponse.model_validate(raw["coloring"])
                if raw.get("coloring") is not None
                else None,
                room_allocation=RoomAllocationResponse.model_validate(raw["room_allocation"])
                if raw.get("room_allocation") is not None
                else None,
                invigilators=InvigilatorResponse.model_validate(raw["invigilators"])
                if raw.get("invigilators") is not None
                else None,
            )
            self._records[run_id] = record
            return record

    def save(self, record: RunRecord) -> None:
        """Persist updated RunRecord snapshot to disk."""
        with self._lock:
            self._records[record.run_id] = record
            self._save_snapshot(record)

    def _save_snapshot(self, record: RunRecord) -> None:
        self._runs_dir.mkdir(parents=True, exist_ok=True)
        payload = {
            "run_id": record.run_id,
            "status": record.status,
            "error_message": record.error_message,
            "instance": _serialize_instance(record.instance),
            "coloring": record.coloring.model_dump() if record.coloring else None,
            "room_allocation": record.room_allocation.model_dump()
            if record.room_allocation
            else None,
            "invigilators": record.invigilators.model_dump() if record.invigilators else None,
        }
        target = self._runs_dir / f"{record.run_id}.json"
        target.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")


run_store = RunStore()
