"""Invigilator load-balanced assignment endpoints (F4, T3)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from backend.app.schemas import InvigilatorResponse
from backend.app.services.run_store import invigilator_result_to_schema, run_store
from core.matching import assign_invigilators

router = APIRouter(prefix="/api/v1/runs", tags=["invigilators"])


@router.post("/{run_id}/invigilators", response_model=InvigilatorResponse)
def assign_run_invigilators(run_id: str) -> InvigilatorResponse:
    """Assign invigilators via Circulation with Lower Bounds preserving load balance."""
    record = run_store.get(run_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found")
    if record.room_allocation is None:
        raise HTTPException(
            status_code=422, detail="Room allocation must run before invigilator assignment"
        )

    from core.models.solution import RoomAssignmentItem

    items = [
        RoomAssignmentItem(
            slot_id=a.slot_id,
            exam_id=a.exam_id,
            room_id=a.room_id,
            assigned_students=a.assigned_students,
        )
        for a in record.room_allocation.allocations
    ]
    res = assign_invigilators(items, record.instance.invigilators)
    schema = invigilator_result_to_schema(res)
    record.invigilators = schema
    run_store.save(record)
    return schema
