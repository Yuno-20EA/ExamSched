"""Excel (.xlsx) administrative report exporter using OpenPyXL (F5)."""

from __future__ import annotations

import io

from openpyxl import Workbook  # type: ignore[import-untyped]
from openpyxl.styles import Font  # type: ignore[import-untyped]

from backend.app.services.run_store import RunRecord


def export_schedule_xlsx(record: RunRecord) -> bytes:
    """Export master timetable, room rosters, and invigilator duties to .xlsx bytes."""
    wb = Workbook()
    bold = Font(bold=True)

    # Sheet 1: Master Exam Timetable
    ws_sched = wb.active
    if ws_sched is None:
        ws_sched = wb.create_sheet("Master_Schedule")
    ws_sched.title = "Master_Schedule"
    ws_sched.append(
        ["Exam ID", "Course Code", "Course Name", "Students", "Duration (min)", "Slot", "Day"]
    )
    for cell in ws_sched[1]:
        cell.font = bold

    assignment = record.coloring.assignment if record.coloring else {}
    slots_per_day = record.instance.slots_per_day
    for exam in record.instance.exams:
        slot = assignment.get(exam.exam_id)
        day = (slot // slots_per_day) + 1 if slot is not None else None
        ws_sched.append(
            [
                exam.exam_id,
                exam.course_code,
                exam.course_name,
                exam.student_count,
                exam.duration_minutes,
                slot + 1 if slot is not None else "Unassigned",
                day if day is not None else "-",
            ]
        )

    # Sheet 2: Room Allocations & Min-Cut Diagnostics
    ws_rooms = wb.create_sheet("Room_Allocations")
    ws_rooms.append(["Slot", "Exam ID", "Room ID", "Assigned Students"])
    for cell in ws_rooms[1]:
        cell.font = bold
    if record.room_allocation:
        for item in record.room_allocation.allocations:
            ws_rooms.append(
                [item.slot_id + 1, item.exam_id, item.room_id, item.assigned_students]
            )

    # Sheet 3: Invigilator Duties
    ws_inv = wb.create_sheet("Invigilators")
    ws_inv.append(["Slot", "Room ID", "Exam ID", "Invigilator ID"])
    for cell in ws_inv[1]:
        cell.font = bold
    if record.invigilators:
        for duty in record.invigilators.assignments:
            ws_inv.append([duty.slot_id + 1, duty.room_id, duty.exam_id, duty.invigilator_id])

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
