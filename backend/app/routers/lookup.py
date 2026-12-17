"""Personal timetable lookup and Excel/PDF export endpoints (F5)."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response

from backend.app.services.run_store import run_store
from backend.reporting import export_schedule_pdf, export_schedule_xlsx
from core.parsers import anonymize_identifier

router = APIRouter(prefix="/api/v1/runs", tags=["lookup"])


def _format_slot_time_window(slot_id: int, slots_per_day: int, duration_minutes: int) -> str:
    start_mins_by_shift = (7 * 60 + 30, 10 * 60, 13 * 60 + 30, 16 * 60)
    shift_idx = slot_id % max(1, slots_per_day)
    base_start = (
        start_mins_by_shift[shift_idx]
        if shift_idx < len(start_mins_by_shift)
        else 7 * 60 + 30 + shift_idx * 150
    )
    dur = duration_minutes if duration_minutes > 0 else 90
    end_total = base_start + dur

    def _fmt(mins: int) -> str:
        return f"{(mins // 60) % 24:02d}:{mins % 60:02d}"

    return f"{_fmt(base_start)} – {_fmt(end_total)}"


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
    exam_by_id = {ex.exam_id: ex for ex in record.instance.exams}

    rooms_by_exam: dict[str, list[dict[str, Any]]] = {}
    if record.room_allocation:
        for alloc in record.room_allocation.allocations:
            rooms_by_exam.setdefault(alloc.exam_id, []).append(
                {"room_id": alloc.room_id, "assigned_students": alloc.assigned_students}
            )

    student_exams: list[dict[str, Any]] = []
    for exam in record.instance.exams:
        student_idx = -1
        if raw_code in exam.student_ids:
            student_idx = exam.student_ids.index(raw_code)
        elif anon_code in exam.student_ids:
            student_idx = exam.student_ids.index(anon_code)

        if student_idx != -1:
            slot = assignment.get(exam.exam_id)
            exam_rooms = rooms_by_exam.get(exam.exam_id, [])
            assigned_room: str | None = exam_rooms[0]["room_id"] if exam_rooms else None
            seat_in_room = student_idx + 1
            cumulative = 0
            for rm in exam_rooms:
                cap = int(rm["assigned_students"])
                if student_idx < cumulative + cap:
                    assigned_room = str(rm["room_id"])
                    seat_in_room = student_idx - cumulative + 1
                    break
                cumulative += cap

            student_exams.append(
                {
                    "exam_id": exam.exam_id,
                    "course_code": exam.course_code,
                    "course_name": exam.course_name,
                    "duration_minutes": exam.duration_minutes,
                    "slot_id": slot,
                    "day": (slot // slots_per_day) + 1 if slot is not None else None,
                    "slot_in_day": (slot % slots_per_day) + 1 if slot is not None else None,
                    "time_window": (
                        _format_slot_time_window(slot, slots_per_day, exam.duration_minutes)
                        if slot is not None
                        else None
                    ),
                    "seat_number": f"SBD-{seat_in_room:03d}",
                    "assigned_room": assigned_room,
                    "rooms": exam_rooms,
                }
            )

    invigilator_duties: list[dict[str, Any]] = []
    if record.invigilators:
        for duty in record.invigilators.assignments:
            if duty.invigilator_id in (raw_code, anon_code):
                ex = exam_by_id.get(duty.exam_id)
                dur = ex.duration_minutes if ex is not None else 90
                invigilator_duties.append(
                    {
                        "slot_id": duty.slot_id,
                        "day": (duty.slot_id // slots_per_day) + 1,
                        "slot_in_day": (duty.slot_id % slots_per_day) + 1,
                        "time_window": _format_slot_time_window(
                            duty.slot_id, slots_per_day, dur
                        ),
                        "room_id": duty.room_id,
                        "exam_id": duty.exam_id,
                        "course_code": ex.course_code if ex is not None else duty.exam_id,
                        "course_name": ex.course_name if ex is not None else "",
                        "duration_minutes": dur,
                    }
                )

    invigilator_duties.sort(key=lambda d: int(d["slot_id"]))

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
