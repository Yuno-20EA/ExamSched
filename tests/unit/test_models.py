"""Unit tests for core.models (domain, graph, solution)."""

from __future__ import annotations

import pytest

from core.models import (
    ColoringResult,
    ConflictGraph,
    Exam,
    Invigilator,
    ProblemInstance,
    Room,
    StudentSpecialNeed,
)


def test_domain_validation_errors() -> None:
    with pytest.raises(ValueError):
        Exam(exam_id="", course_code="C1", course_name="N", duration_minutes=60, student_ids=())
    with pytest.raises(ValueError):
        Exam(exam_id="E1", course_code="C1", course_name="N", duration_minutes=0, student_ids=())
    with pytest.raises(ValueError):
        Exam(
            exam_id="E1",
            course_code="C1",
            course_name="N",
            duration_minutes=60,
            student_ids=(),
            fixed_slot=-1,
        )
    with pytest.raises(ValueError):
        Room(room_id="", name="R1", capacity=50)
    with pytest.raises(ValueError):
        Room(room_id="R1", name="R1", capacity=0)
    with pytest.raises(ValueError):
        StudentSpecialNeed(student_id="")
    with pytest.raises(ValueError):
        StudentSpecialNeed(student_id="S1", extra_time_ratio=-0.1)
    with pytest.raises(ValueError):
        Invigilator(invigilator_id="", name="L1")
    with pytest.raises(ValueError):
        Invigilator(invigilator_id="L1", name="L1", min_shifts=5, max_shifts=2)
    with pytest.raises(ValueError):
        ProblemInstance(name="bad", exams=(), num_slots=0)
    with pytest.raises(ValueError):
        ProblemInstance(name="bad", exams=(), slots_per_day=0)


def test_conflict_graph_and_csr() -> None:
    e1 = Exam(
        exam_id="E1",
        course_code="CS1",
        course_name="Algo",
        duration_minutes=90,
        student_ids=("S1", "S2", "S3"),
    )
    e2 = Exam(
        exam_id="E2",
        course_code="CS2",
        course_name="Math",
        duration_minutes=90,
        student_ids=("S2", "S3", "S4"),
    )
    e3 = Exam(
        exam_id="E3",
        course_code="CS3",
        course_name="Net",
        duration_minutes=90,
        student_ids=("S5",),
    )
    assert e1.student_count == 3

    inst = ProblemInstance(name="demo", exams=(e1, e2, e3))
    assert inst.total_students == 5

    g = ConflictGraph.from_exams(inst.exams)
    assert g.num_vertices == 3
    assert g.num_edges == 1
    assert g.degree(0) == 1
    assert g.adj[0][1] == 2
    assert g.max_degree() == 1
    assert g.density() == pytest.approx(1.0 / 3.0)

    g.add_edge(0, 0, weight=5)  # self-loop ignored
    assert g.num_edges == 1
    g.add_edge(1, 2, weight=1)
    assert g.num_edges == 2

    indptr, indices, weights = g.to_csr()
    assert indptr == [0, 1, 3, 4]
    assert indices == [1, 0, 2, 1]
    assert weights == [2, 2, 1, 1]


def test_empty_conflict_graph_and_duplicate_id() -> None:
    empty = ConflictGraph.from_exams(())
    assert empty.num_vertices == 0
    assert empty.max_degree() == 0
    assert empty.density() == 0.0

    dup = Exam(exam_id="E1", course_code="C1", course_name="N", duration_minutes=60, student_ids=())
    with pytest.raises(ValueError, match="Duplicate"):
        ConflictGraph.from_exams((dup, dup))


def test_solution_dataclasses() -> None:
    res = ColoringResult(
        num_slots_used=2,
        assignment={"E1": 0, "E2": 1},
        clique_lower_bound=2,
        fractional_lower_bound=2,
        is_proven_optimal=True,
        toronto_penalty=1.5,
        consecutive_conflicts=1,
        solve_time_ms=10.0,
    )
    assert res.is_proven_optimal
    assert res.gap == 0.0
