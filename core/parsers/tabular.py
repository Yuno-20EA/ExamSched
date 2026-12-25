"""Tabular CSV/Excel parser with PII anonymization (F1, R5, R6)."""

from __future__ import annotations

import csv
import hashlib
import io
from pathlib import Path

from core.models.domain import Exam, ProblemInstance, Room
from core.parsers.toronto import ParserError

_REQUIRED_ENROLLMENT_COLS = frozenset({"exam_id", "student_id"})
_REQUIRED_ROOM_COLS = frozenset({"room_id", "capacity"})


def anonymize_identifier(raw_id: str, salt: str = "vju-examsched-2026") -> str:
    """One-way SHA-256 hash prefix for student/lecturer PII anonymization (R5)."""
    digest = hashlib.sha256(f"{salt}:{raw_id.strip()}".encode()).hexdigest()
    return f"ANON_{digest[:12]}"


def _parse_int(value: str, field_name: str, row_num: int) -> int:
    try:
        return int(value)
    except ValueError as exc:
        raise ParserError(f"Row {row_num}: invalid integer for {field_name}: {value!r}") from exc


def parse_enrollments_csv(
    csv_text: str,
    anonymize: bool = False,
    salt: str = "vju-examsched-2026",
) -> tuple[Exam, ...]:
    """Parse enrollment CSV (exam_id, student_id, optional code, duration, fixed_slot)."""
    reader = csv.DictReader(io.StringIO(csv_text))
    if reader.fieldnames is None:
        raise ParserError("Enrollment CSV is empty or missing header row")
    headers = {h.strip() for h in reader.fieldnames if h}
    missing = _REQUIRED_ENROLLMENT_COLS - headers
    if missing:
        raise ParserError(f"Enrollment CSV missing required columns: {sorted(missing)}")

    exam_meta: dict[str, tuple[str, str, int, int | None]] = {}
    exam_students: dict[str, list[str]] = {}

    for row_num, row in enumerate(reader, start=2):
        eid = (row.get("exam_id") or "").strip()
        sid = (row.get("student_id") or "").strip()
        if not eid or not sid:
            raise ParserError(f"Row {row_num}: exam_id and student_id must not be empty")
        if anonymize:
            sid = anonymize_identifier(sid, salt=salt)

        if eid not in exam_meta:
            code = (row.get("course_code") or eid).strip() or eid
            cname = (row.get("course_name") or f"Course {code}").strip()
            dur_raw = (row.get("duration_minutes") or "90").strip()
            duration = _parse_int(dur_raw, "duration_minutes", row_num)
            if duration <= 0:
                raise ParserError(f"Row {row_num}: duration_minutes must be > 0, got {duration}")
            fixed_raw = (row.get("fixed_slot") or "").strip()
            fixed_slot: int | None = None
            if fixed_raw:
                fixed_slot = _parse_int(fixed_raw, "fixed_slot", row_num)
                if fixed_slot < 0:
                    raise ParserError(f"Row {row_num}: fixed_slot must be >= 0, got {fixed_slot}")
            exam_meta[eid] = (code, cname, duration, fixed_slot)
            exam_students[eid] = []

        exam_students[eid].append(sid)

    if not exam_meta:
        raise ParserError("Enrollment CSV contains no data rows")

    return tuple(
        Exam(
            exam_id=eid,
            course_code=meta[0],
            course_name=meta[1],
            duration_minutes=meta[2],
            student_ids=tuple(dict.fromkeys(exam_students[eid])),
            fixed_slot=meta[3],
        )
        for eid, meta in exam_meta.items()
    )


def parse_rooms_csv(csv_text: str) -> tuple[Room, ...]:
    """Parse room definitions CSV (room_id, capacity, optional name, is_accessible, building)."""
    reader = csv.DictReader(io.StringIO(csv_text))
    if reader.fieldnames is None:
        raise ParserError("Rooms CSV is empty or missing header row")
    headers = {h.strip() for h in reader.fieldnames if h}
    missing = _REQUIRED_ROOM_COLS - headers
    if missing:
        raise ParserError(f"Rooms CSV missing required columns: {sorted(missing)}")

    rooms: list[Room] = []
    seen_ids: set[str] = set()
    for row_num, row in enumerate(reader, start=2):
        rid = (row.get("room_id") or "").strip()
        if not rid:
            raise ParserError(f"Row {row_num}: room_id must not be empty")
        if rid in seen_ids:
            raise ParserError(f"Row {row_num}: duplicate room_id {rid!r}")
        seen_ids.add(rid)
        cap = _parse_int((row.get("capacity") or "").strip(), "capacity", row_num)
        if cap <= 0:
            raise ParserError(f"Row {row_num}: room capacity must be > 0, got {cap}")
        acc_raw = (row.get("is_accessible") or "false").strip().lower()
        is_acc = acc_raw in {"1", "true", "yes"}
        rooms.append(
            Room(
                room_id=rid,
                name=(row.get("name") or rid).strip() or rid,
                capacity=cap,
                is_accessible=is_acc,
                building=(row.get("building") or "").strip(),
            )
        )

    if not rooms:
        raise ParserError("Rooms CSV contains no data rows")
    return tuple(rooms)


def parse_excel_workbook(
    path: Path,
    anonymize: bool = False,
    salt: str = "vju-examsched-2026",
) -> ProblemInstance:
    """Parse an .xlsx workbook with 'enrollments' and optional 'rooms' sheets."""
    if not path.is_file():
        raise ParserError(f"Missing Excel file: {path}")
    try:
        from openpyxl import load_workbook  # type: ignore[import-untyped]
    except ImportError as exc:
        raise ParserError(
            "Missing optional dependency 'openpyxl' required for .xlsx files"
        ) from exc
    wb = load_workbook(filename=path, read_only=True, data_only=True)
    try:
        sheet_map = {name.lower(): name for name in wb.sheetnames}
        if "enrollments" not in sheet_map:
            raise ParserError("Excel workbook must contain an 'enrollments' sheet")

        def _sheet_to_csv(sheet_name: str) -> str:
            ws = wb[sheet_name]
            buf = io.StringIO()
            writer = csv.writer(buf)
            for row in ws.iter_rows(values_only=True):
                if any(cell is not None for cell in row):
                    writer.writerow(["" if cell is None else str(cell) for cell in row])
            return buf.getvalue()

        exams = parse_enrollments_csv(
            _sheet_to_csv(sheet_map["enrollments"]),
            anonymize=anonymize,
            salt=salt,
        )
        rooms: tuple[Room, ...] = ()
        if "rooms" in sheet_map:
            rooms = parse_rooms_csv(_sheet_to_csv(sheet_map["rooms"]))

        return ProblemInstance(name=path.stem, exams=exams, rooms=rooms)
    finally:
        wb.close()
