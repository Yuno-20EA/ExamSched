"""Room allocation & Min-Cut diagnostic endpoints (F3, F6, T2)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from backend.app.schemas import RoomAllocationResponse
from backend.app.services.run_store import room_result_to_schema, run_store
from core.constraints import preprocess_instance
from core.network_flow import allocate_rooms_for_instance

router = APIRouter(prefix="/api/v1/runs", tags=["rooms"])


@router.post("/{run_id}/rooms", response_model=RoomAllocationResponse)
def allocate_rooms(run_id: str) -> RoomAllocationResponse:
    """Allocate rooms per slot via Edmonds-Karp and return Min-Cut diagnostics if deficient."""
    record = run_store.get(run_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found")
    if record.coloring is None:
        raise HTTPException(
            status_code=422, detail="Run must be scheduled before room allocation"
        )

    model = preprocess_instance(record.instance)
    res = allocate_rooms_for_instance(
        instance=record.instance,
        assignment=record.coloring.assignment,
        separate_counts=model.separate_room_counts or None,
    )
    schema = room_result_to_schema(res)
    record.room_allocation = schema
    run_store.save(record)
    return schema
