"""Domain entities for ExamSched (M1, F1-F6)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal


@dataclass(slots=True, frozen=True)
class Exam:
    """Represents a single exam subject to be scheduled."""

    exam_id: str
    course_code: str
    course_name: str
    duration_minutes: int
    student_ids: tuple[str, ...]
    fixed_slot: int | None = None
    lecturer_ids: tuple[str, ...] = ()
    requires_accessible_room: bool = False
    room_exclusive: bool = False

    def __post_init__(self) -> None:
        if not self.exam_id:
            raise ValueError("exam_id must not be empty")
        if self.duration_minutes <= 0:
            raise ValueError(f"duration_minutes must be > 0, got {self.duration_minutes}")
        if self.fixed_slot is not None and self.fixed_slot < 0:
            raise ValueError(f"fixed_slot must be >= 0, got {self.fixed_slot}")

    @property
    def student_count(self) -> int:
        """Number of enrolled students S(m)."""
        return len(self.student_ids)


@dataclass(slots=True, frozen=True)
class Room:
    """Represents a physical exam room with capacity K(r)."""

    room_id: str
    name: str
    capacity: int
    is_accessible: bool = False
    building: str = ""

    def __post_init__(self) -> None:
        if not self.room_id:
            raise ValueError("room_id must not be empty")
        if self.capacity <= 0:
            raise ValueError(f"room capacity must be > 0, got {self.capacity}")


@dataclass(slots=True, frozen=True)
class StudentSpecialNeed:
    """Special accommodation requirements integrated directly into math models (F6)."""

    student_id: str
    needs_separate_room: bool = False
    extra_time_ratio: float = 0.0
    no_two_exams_same_day: bool = False

    def __post_init__(self) -> None:
        if not self.student_id:
            raise ValueError("student_id must not be empty")
        if self.extra_time_ratio < 0.0:
            raise ValueError(f"extra_time_ratio must be >= 0, got {self.extra_time_ratio}")


@dataclass(slots=True, frozen=True)
class Invigilator:
    """Represents an invigilator/proctor with availability and load bounds (F4)."""

    invigilator_id: str
    name: str
    unavailable_slots: frozenset[int] = field(default_factory=frozenset)
    taught_exam_ids: frozenset[str] = field(default_factory=frozenset)
    min_shifts: int = 0
    max_shifts: int = 10

    def __post_init__(self) -> None:
        if not self.invigilator_id:
            raise ValueError("invigilator_id must not be empty")
        if self.min_shifts < 0 or self.max_shifts < self.min_shifts:
            raise ValueError(
                f"invalid shift bounds [{self.min_shifts}, {self.max_shifts}]"
            )


HardConstraintKind = Literal["AFTER", "EXCLUSION", "COINCIDENCE", "ROOM_EXCLUSIVE"]


@dataclass(slots=True, frozen=True)
class HardConstraint:
    """Binary or unary hard constraint (ITC 2007 H1-H5)."""

    kind: HardConstraintKind
    exam_a: str
    exam_b: str | None = None


@dataclass(slots=True, frozen=True)
class ProblemInstance:
    """Complete input bundle for an ExamSched optimization run."""

    name: str
    exams: tuple[Exam, ...]
    rooms: tuple[Room, ...] = ()
    num_slots: int = 30
    slots_per_day: int = 3
    special_needs: tuple[StudentSpecialNeed, ...] = ()
    invigilators: tuple[Invigilator, ...] = ()
    hard_constraints: tuple[HardConstraint, ...] = ()
    seed: int = 42

    def __post_init__(self) -> None:
        if self.num_slots <= 0:
            raise ValueError(f"num_slots must be > 0, got {self.num_slots}")
        if self.slots_per_day <= 0:
            raise ValueError(f"slots_per_day must be > 0, got {self.slots_per_day}")

    @property
    def total_students(self) -> int:
        """Distinct student count N_S across all exams."""
        students: set[str] = set()
        for exam in self.exams:
            students.update(exam.student_ids)
        return len(students)
