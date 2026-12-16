"""Vector PDF administrative report & personal exam card exporter via ReportLab (F5)."""

from __future__ import annotations

import io

from reportlab.lib import colors  # type: ignore[import-untyped]
from reportlab.lib.pagesizes import A4  # type: ignore[import-untyped]
from reportlab.lib.styles import getSampleStyleSheet  # type: ignore[import-untyped]
from reportlab.platypus import (  # type: ignore[import-untyped]
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from backend.app.services.run_store import RunRecord


def export_schedule_pdf(record: RunRecord, student_id: str | None = None) -> bytes:
    """Export master exam schedule or personal exam card as vector PDF bytes."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4)
    styles = getSampleStyleSheet()
    elements = []

    title = (
        f"ExamSched Personal Exam Card — {student_id}"
        if student_id
        else f"ExamSched Master Schedule — {record.instance.name}"
    )
    elements.append(Paragraph(title, styles["Title"]))
    elements.append(
        Paragraph(
            f"Run ID: {record.run_id} | Exams: {record.graph.num_vertices} | "
            f"Students: {record.graph.total_students}",
            styles["Normal"],
        )
    )
    elements.append(Spacer(1, 12))

    assignment = record.coloring.assignment if record.coloring else {}
    rooms_by_exam_slot: dict[tuple[str, int], list[str]] = {}
    if record.room_allocation:
        for alloc in record.room_allocation.allocations:
            rooms_by_exam_slot.setdefault((alloc.exam_id, alloc.slot_id), []).append(
                f"{alloc.room_id} ({alloc.assigned_students})"
            )

    rows: list[list[str]] = [["Exam ID", "Course", "Slot", "Day", "Rooms"]]
    slots_per_day = record.instance.slots_per_day
    for exam in record.instance.exams:
        if student_id is not None and student_id not in exam.student_ids:
            continue
        slot = assignment.get(exam.exam_id)
        slot_str = f"Ca {slot + 1}" if slot is not None else "N/A"
        day_str = f"Day {(slot // slots_per_day) + 1}" if slot is not None else "-"
        room_list = (
            ", ".join(rooms_by_exam_slot.get((exam.exam_id, slot), []))
            if slot is not None
            else ""
        )
        rows.append(
            [
                exam.exam_id,
                exam.course_code,
                slot_str,
                day_str,
                room_list or "Pending",
            ]
        )
        if len(rows) > 120:
            rows.append(["...", "Truncated (>120 rows)", "", "", ""])
            break

    table = Table(rows, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#171717")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#d4d4d4")),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elements.append(table)
    doc.build(elements)
    return buf.getvalue()
