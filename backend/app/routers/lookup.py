"""Personal timetable lookup and Excel/PDF export endpoints (F5)."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response

from backend.app.services.run_store import run_store
from backend.reporting import export_schedule_pdf, export_schedule_xlsx
from core.parsers import anonymize_identifier

router = APIRouter(prefix="/api/v1/runs", tags=["lookup"])


@router.get("/{run_id}/lookup")
def lookup_personal_schedule(
    run_id: str,
    code: str = Query(..., min_length=1),
) -> dict[str, Any]:
    """Lookup exam or proctoring schedule by student ID or invigilator ID (F5)."""
    record = run_store.get(run_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found")

    raw_code = code.strip()
    anon_code = anonymize_identifier(raw_code)
    assignment = record.coloring.assignment if record.coloring else {}
    slots_per_day = record.instance.slots_per_day

    rooms_by_exam: dict[str, list[dict[str, Any]]] = {}
    if record.room_allocation:
        for alloc in record.room_allocation.allocations:
            rooms_by_exam.setdefault(alloc.exam_id, []).append(
                {"room_id": alloc.room_id, "assigned_students": alloc.assigned_students}
            )

    student_exams: list[dict[str, Any]] = []
    for exam in record.instance.exams:
        if raw_code in exam.student_ids or anon_code in exam.student_ids:
            slot = assignment.get(exam.exam_id)
            student_exams.append(
                {
                    "exam_id": exam.exam_id,
                    "course_code": exam.course_code,
                    "course_name": exam.course_name,
                    "duration_minutes": exam.duration_minutes,
                    "slot_id": slot,
                    "day": (slot // slots_per_day) + 1 if slot is not None else None,
                    "rooms": rooms_by_exam.get(exam.exam_id, []),
                }
            )

    invigilator_duties: list[dict[str, Any]] = []
    if record.invigilators:
        for duty in record.invigilators.assignments:
            if duty.invigilator_id in (raw_code, anon_code):
                invigilator_duties.append(
                    {
                        "slot_id": duty.slot_id,
                        "day": (duty.slot_id // slots_per_day) + 1,
                        "room_id": duty.room_id,
                        "exam_id": duty.exam_id,
                    }
                )

    return {
        "run_id": run_id,
        "query": raw_code,
        "student_exams": student_exams,
        "invigilator_duties": invigilator_duties,
    }


@router.get("/{run_id}/export")
def export_report(
    run_id: str,
    format: Literal["xlsx", "pdf"] = Query(default="xlsx"),
    student_id: str | None = Query(default=None),
) -> Response:
    """Export schedule, room lists, or personal exam card in .xlsx or .pdf (F5)."""
    record = run_store.get(run_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found")

    if format == "xlsx":
        data = export_schedule_xlsx(record)
        return Response(
            content=data,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="examsched_{run_id}.xlsx"'},
        )

    data = export_schedule_pdf(record, student_id=student_id)
    suffix = f"_{student_id}" if student_id else ""
    return Response(
        content=data,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="examsched_{run_id}{suffix}.pdf"'},
    )
