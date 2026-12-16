"""Deterministic synthetic & edge-case dataset generator (R4, R5, N4)."""

from __future__ import annotations

import random
from typing import Literal

from core.models.domain import (
    Exam,
    Invigilator,
    ProblemInstance,
    Room,
    StudentSpecialNeed,
)

EdgeCaseKind = Literal["empty", "complete", "disconnected", "zero_students"]


def generate_edge_case(kind: EdgeCaseKind, n: int = 6, seed: int = 42) -> ProblemInstance:
    """Generate deterministic edge-case graphs for unit & property tests."""
    if kind == "empty":
        return ProblemInstance(name="edge_empty", exams=(), rooms=(), num_slots=1, seed=seed)

    if kind == "zero_students":
        exams = tuple(
            Exam(
                exam_id=f"E{i}",
                course_code=f"ZERO{i}",
                course_name=f"Zero Student Exam {i}",
                duration_minutes=90,
                student_ids=(),
            )
            for i in range(n)
        )
        return ProblemInstance(name="edge_zero_students", exams=exams, num_slots=n, seed=seed)

    if kind == "complete":
        # One shared student across all n exams creates K_n.
        exams = tuple(
            Exam(
                exam_id=f"E{i}",
                course_code=f"KN{i}",
                course_name=f"Clique Exam {i}",
                duration_minutes=90,
                student_ids=("S_ALL",),
            )
            for i in range(n)
        )
        return ProblemInstance(name="edge_complete", exams=exams, num_slots=n, seed=seed)

    # disconnected: pairs of conflicting exams (0-1), (2-3), ...
    exams_disc: list[Exam] = []
    for i in range(n):
        pair_sid = f"S_PAIR_{i // 2}"
        exams_disc.append(
            Exam(
                exam_id=f"E{i}",
                course_code=f"DISC{i}",
                course_name=f"Disconnected Exam {i}",
                duration_minutes=90,
                student_ids=(pair_sid,),
            )
        )
    return ProblemInstance(
        name="edge_disconnected",
        exams=tuple(exams_disc),
        num_slots=max(2, n),
        seed=seed,
    )


def generate_random_instance(
    num_exams: int,
    num_students: int,
    exams_per_student: int = 4,
    num_rooms: int = 10,
    room_capacity: int = 60,
    num_slots: int = 24,
    seed: int = 42,
) -> ProblemInstance:
    """Generate a reproducible random exam timetabling instance with fixed seed."""
    rng = random.Random(seed)
    exam_students: list[list[str]] = [[] for _ in range(num_exams)]
    k = min(exams_per_student, num_exams)
    for s_idx in range(num_students):
        sid = f"S{s_idx:06d}"
        for e_idx in rng.sample(range(num_exams), k):
            exam_students[e_idx].append(sid)

    exams = tuple(
        Exam(
            exam_id=f"EX{i:04d}",
            course_code=f"CS{100 + i}",
            course_name=f"Course {i}",
            duration_minutes=rng.choice((60, 90, 120)),
            student_ids=tuple(exam_students[i]),
            lecturer_ids=(f"LEC{i % max(1, num_exams // 3):03d}",),
        )
        for i in range(num_exams)
    )
    rooms = tuple(
        Room(
            room_id=f"R{r:03d}",
            name=f"Room {r:03d}",
            capacity=room_capacity,
            is_accessible=(r == 0),
            building=f"B{(r % 3) + 1}",
        )
        for r in range(num_rooms)
    )
    return ProblemInstance(
        name=f"rand_{num_exams}e_{num_students}s_seed{seed}",
        exams=exams,
        rooms=rooms,
        num_slots=num_slots,
        slots_per_day=3,
        seed=seed,
    )


def generate_vju_synthetic(
    num_exams: int = 450,
    num_students: int = 12000,
    seed: int = 42,
) -> ProblemInstance:
    """Generate VJU-scale anonymized synthetic dataset (N4: 12,000 students, 450 exams)."""
    rng = random.Random(seed)
    # Cluster students into cohorts/programs so chromatic number stays ~20-24 slots.
    num_cohorts = 22
    exams_per_cohort = max(1, num_exams // num_cohorts)
    exam_students: list[list[str]] = [[] for _ in range(num_exams)]

    for s_idx in range(num_students):
        sid = f"VJU_ANON_{s_idx:06d}"
        cohort = s_idx % num_cohorts
        cohort_start = cohort * exams_per_cohort
        cohort_pool = list(range(cohort_start, min(num_exams, cohort_start + exams_per_cohort)))
        chosen = rng.sample(cohort_pool, min(4, len(cohort_pool)))
        # Add 1 shared faculty-level elective so cohorts remain loosely coupled.
        faculty_base = (cohort // 4) * exams_per_cohort
        faculty_exam = (faculty_base + rng.randrange(0, min(5, exams_per_cohort))) % num_exams
        if faculty_exam not in chosen:
            chosen.append(faculty_exam)
        for e_idx in chosen:
            exam_students[e_idx].append(sid)

    num_lecturers = 120
    exams: list[Exam] = []
    for i in range(num_exams):
        lec_id = f"LEC_{i % num_lecturers:03d}"
        fixed_slot = i if i < 3 else None  # Pre-assign 3 university-wide exams (F2).
        exams.append(
            Exam(
                exam_id=f"VJU_EX{i:04d}",
                course_code=f"VJU{1000 + i}",
                course_name=f"VJU Subject {i}",
                duration_minutes=rng.choice((60, 90, 120)),
                student_ids=tuple(exam_students[i]),
                fixed_slot=fixed_slot,
                lecturer_ids=(lec_id,),
                requires_accessible_room=False,
            )
        )

    # 40 rooms totaling ~3,400 seats per slot so all 22-28 slots comfortably fit 12,000 students.
    rooms = tuple(
        Room(
            room_id=f"VJU_R{r:02d}",
            name=f"Hall {r + 1}",
            capacity=50 + (r % 5) * 20,
            is_accessible=(r < 6),
            building=f"Building {(r % 4) + 1}",
        )
        for r in range(40)
    )

    special_needs = tuple(
        StudentSpecialNeed(
            student_id=f"VJU_ANON_{s:06d}",
            needs_separate_room=(s % 3 == 0),
            extra_time_ratio=0.5 if s % 2 == 0 else 0.0,
            no_two_exams_same_day=(s % 5 == 0),
        )
        for s in range(0, min(num_students, 600), 20)
    )

    invigilators = tuple(
        Invigilator(
            invigilator_id=f"LEC_{l_idx:03d}",
            name=f"Lecturer {l_idx:03d}",
            unavailable_slots=frozenset({(l_idx * 3) % 24}),
            taught_exam_ids=frozenset(
                f"VJU_EX{e:04d}" for e in range(l_idx, num_exams, num_lecturers)
            ),
            min_shifts=2,
            max_shifts=12,
        )
        for l_idx in range(num_lecturers)
    )

    return ProblemInstance(
        name=f"vju_synthetic_{num_exams}e_{num_students}s",
        exams=tuple(exams),
        rooms=rooms,
        num_slots=28,
        slots_per_day=3,
        special_needs=special_needs,
        invigilators=invigilators,
        seed=seed,
    )
