"""Parser for ITC 2007 Track 1 (.exam) benchmark format."""

from __future__ import annotations

from pathlib import Path

from core.models.domain import Exam, HardConstraint, HardConstraintKind, ProblemInstance, Room
from core.parsers.toronto import ParserError

_BINARY_CONSTRAINT_MAP: dict[str, HardConstraintKind] = {
    "AFTER": "AFTER",
    "EXCLUSION": "EXCLUSION",
    "COINCIDENCE": "COINCIDENCE",
    "EXAM_COINCIDENCE": "COINCIDENCE",
}


def parse_itc2007_text(
    name: str,
    text: str,
    seed: int = 42,
    *,
    allow_zero_duration: bool = False,
) -> ProblemInstance:
    """Parse ITC 2007 Track 1 .exam text into a ProblemInstance."""
    section: str | None = None
    exam_durations: list[int] = []
    exam_students: list[list[str]] = []
    rooms: list[Room] = []
    num_periods = 0
    hard_constraints: list[HardConstraint] = []

    for line_no, raw_line in enumerate(text.splitlines(), start=1):
        line = raw_line.strip()
        if not line:
            continue
        if line.startswith("[") and line.endswith("]"):
            header = line[1:-1]
            sec_name = header.split(":", 1)[0]
            section = sec_name.strip().upper()
            continue

        if section == "EXAMS":
            parts = [p.strip() for p in line.split(",") if p.strip()]
            if not parts:
                continue
            try:
                duration = int(parts[0])
            except ValueError as exc:
                raise ParserError(f"ITC line {line_no}: invalid duration {parts[0]!r}") from exc
            if duration < 0 or (duration == 0 and not allow_zero_duration):
                raise ParserError(f"ITC line {line_no}: duration must be > 0, got {duration}")
            exam_durations.append(duration if duration > 0 else 1)
            exam_students.append([f"S{sid}" for sid in parts[1:]])

        elif section == "PERIODS":
            num_periods += 1

        elif section == "ROOMS":
            parts = [p.strip() for p in line.split(",")]
            if len(parts) < 2:
                raise ParserError(f"ITC line {line_no}: expected '<capacity>, <penalty>'")
            try:
                cap = int(parts[0])
            except ValueError as exc:
                raise ParserError(f"ITC line {line_no}: invalid capacity {parts[0]!r}") from exc
            if cap <= 0:
                raise ParserError(f"ITC line {line_no}: room capacity must be > 0, got {cap}")
            rid = f"R{len(rooms)}"
            rooms.append(Room(room_id=rid, name=f"Room {rid}", capacity=cap))

        elif section == "PERIODHARDCONSTRAINTS":
            parts = [p.strip() for p in line.split(",")]
            if len(parts) < 3:
                raise ParserError(f"ITC line {line_no}: invalid period hard constraint {line!r}")
            e1, kind_raw, e2 = parts[0], parts[1].upper(), parts[2]
            if kind_raw not in _BINARY_CONSTRAINT_MAP:
                raise ParserError(f"ITC line {line_no}: unknown constraint {kind_raw!r}")
            kind = _BINARY_CONSTRAINT_MAP[kind_raw]
            hard_constraints.append(HardConstraint(kind=kind, exam_a=f"E{e1}", exam_b=f"E{e2}"))

        elif section == "ROOMHARDCONSTRAINTS":
            parts = [p.strip() for p in line.split(",")]
            if len(parts) < 2:
                raise ParserError(f"ITC line {line_no}: invalid room hard constraint {line!r}")
            e1, kind_raw = parts[0], parts[1].upper()
            if kind_raw != "ROOM_EXCLUSIVE":
                raise ParserError(f"ITC line {line_no}: unknown room constraint {kind_raw!r}")
            hard_constraints.append(HardConstraint(kind="ROOM_EXCLUSIVE", exam_a=f"E{e1}"))

    if not exam_durations:
        raise ParserError("ITC 2007 input contains no [Exams] entries")

    room_exclusive_ids = {hc.exam_a for hc in hard_constraints if hc.kind == "ROOM_EXCLUSIVE"}
    exams = tuple(
        Exam(
            exam_id=f"E{idx}",
            course_code=f"E{idx}",
            course_name=f"ITC Exam {idx}",
            duration_minutes=dur,
            student_ids=tuple(studs),
            room_exclusive=(f"E{idx}" in room_exclusive_ids),
        )
        for idx, (dur, studs) in enumerate(zip(exam_durations, exam_students, strict=True))
    )
    return ProblemInstance(
        name=name,
        exams=exams,
        rooms=tuple(rooms),
        num_slots=max(num_periods, 1),
        slots_per_day=3,
        hard_constraints=tuple(hard_constraints),
        seed=seed,
    )


def parse_itc2007_file(
    path: Path,
    name: str | None = None,
    seed: int = 42,
    *,
    allow_zero_duration: bool = False,
) -> ProblemInstance:
    """Load an ITC 2007 .exam file from disk."""
    if not path.is_file():
        raise ParserError(f"Missing .exam file: {path}")
    return parse_itc2007_text(
        name=name or path.stem,
        text=path.read_text(encoding="utf-8"),
        seed=seed,
        allow_zero_duration=allow_zero_duration,
    )
