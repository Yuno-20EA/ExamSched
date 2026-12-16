"""Parser for Toronto benchmark format (.crs and .stu) (Carter et al., 1996)."""

from __future__ import annotations

from pathlib import Path

from core.models.domain import Exam, ProblemInstance


class ParserError(ValueError):
    """Raised when an input dataset violates expected format or constraints (R6)."""


def parse_toronto_texts(
    name: str,
    crs_text: str,
    stu_text: str,
    num_slots: int = 45,
    seed: int = 42,
) -> ProblemInstance:
    """Parse Toronto .crs and .stu text contents into a ProblemInstance."""
    course_counts: dict[str, int] = {}
    for line_no, raw_line in enumerate(crs_text.splitlines(), start=1):
        line = raw_line.strip()
        if not line:
            continue
        parts = line.split()
        if len(parts) < 2:
            raise ParserError(f".crs line {line_no}: expected '<exam_id> <count>', got {line!r}")
        exam_id = parts[0]
        try:
            count = int(parts[1])
        except ValueError as exc:
            raise ParserError(
                f".crs line {line_no}: invalid student count {parts[1]!r}"
            ) from exc
        if count < 0:
            raise ParserError(f".crs line {line_no}: negative student count {count}")
        if exam_id in course_counts:
            raise ParserError(f".crs line {line_no}: duplicate exam_id {exam_id!r}")
        course_counts[exam_id] = count

    if not course_counts:
        raise ParserError(".crs input contains no courses")

    exam_students: dict[str, list[str]] = {eid: [] for eid in course_counts}
    for stu_idx, raw_line in enumerate(stu_text.splitlines(), start=1):
        line = raw_line.strip()
        if not line:
            continue
        sid = f"S{stu_idx:06d}"
        for eid in line.split():
            if eid not in exam_students:
                raise ParserError(f".stu line {stu_idx}: unknown exam_id {eid!r}")
            exam_students[eid].append(sid)

    exams = tuple(
        Exam(
            exam_id=eid,
            course_code=eid,
            course_name=f"Course {eid}",
            duration_minutes=120,
            student_ids=tuple(exam_students[eid]),
        )
        for eid in course_counts
    )
    return ProblemInstance(
        name=name,
        exams=exams,
        num_slots=num_slots,
        slots_per_day=2,
        seed=seed,
    )


def parse_toronto_files(
    crs_path: Path,
    stu_path: Path,
    name: str | None = None,
    num_slots: int = 45,
    seed: int = 42,
) -> ProblemInstance:
    """Load Toronto .crs and .stu files from disk."""
    if not crs_path.is_file():
        raise ParserError(f"Missing .crs file: {crs_path}")
    if not stu_path.is_file():
        raise ParserError(f"Missing .stu file: {stu_path}")
    dataset_name = name or crs_path.stem
    return parse_toronto_texts(
        name=dataset_name,
        crs_text=crs_path.read_text(encoding="utf-8"),
        stu_text=stu_path.read_text(encoding="utf-8"),
        num_slots=num_slots,
        seed=seed,
    )
