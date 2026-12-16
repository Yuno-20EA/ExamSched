"""Unit tests for F2/F6 constraint preprocessing and MPP dynamic rescheduling."""

from __future__ import annotations

import pytest

from core.coloring import dsatur, is_proper_coloring
from core.constraints import count_hard_constraint_violations, preprocess_instance
from core.metaheuristic import solve_mpp_reschedule
from core.models import (
    ConflictGraph,
    Exam,
    HardConstraint,
    ProblemInstance,
    Room,
    StudentSpecialNeed,
)


def test_preprocess_f2_f6_and_itc_constraints() -> None:
    exams = (
        Exam("E0", "C0", "Math", 90, ("S1", "S2"), fixed_slot=0),
        Exam("E1", "C1", "Phys", 90, ("S1", "S3")),
        Exam("E2", "C2", "Chem", 100, ("S2", "S4")),
    )
    needs = (
        StudentSpecialNeed(
            "S1", needs_separate_room=True, extra_time_ratio=0.5, no_two_exams_same_day=True
        ),
    )
    hcs = (
        HardConstraint("EXCLUSION", "E1", "E2"),
        HardConstraint("AFTER", "E2", "E0"),
        HardConstraint("COINCIDENCE", "E1", "E1"),
    )
    inst = ProblemInstance(
        name="f6_test",
        exams=exams,
        rooms=(Room("R1", "Accessible", 30, is_accessible=True),),
        num_slots=6,
        slots_per_day=2,
        special_needs=needs,
        hard_constraints=hcs,
    )
    model = preprocess_instance(inst)
    assert model.preassigned == {0: 0}
    assert model.separate_room_counts == {"E0": 1, "E1": 1}
    assert model.effective_durations["E0"] == 135  # 90 * 1.5
    assert model.effective_durations["E2"] == 100
    assert 1 in model.same_day_forbidden[0]
    assert 2 in model.graph.adj[1]  # ITC EXCLUSION edge added

    # Valid schedule: E0 at 0 (day 0), E1 at 2 (day 1), E2 at 3 (day 1, > E0).
    assert count_hard_constraint_violations(model, [0, 2, 3], slots_per_day=2) == 0
    # Violations: E0 at 1 (wrong fixed slot), E1 at 0 (same day as E0), E2 at 0 (not > E0).
    assert count_hard_constraint_violations(model, [1, 0, 0], slots_per_day=2) > 0

    with pytest.raises(ValueError):
        preprocess_instance(inst, extra_preassigned={"MISSING": 0})
    with pytest.raises(ValueError):
        preprocess_instance(inst, extra_preassigned={"E1": 99})
    bad_fixed = ProblemInstance(
        "bad",
        exams=(Exam("E0", "C0", "M", 90, ("S1",), fixed_slot=10),),
        num_slots=5,
    )
    with pytest.raises(ValueError):
        preprocess_instance(bad_fixed)


def test_mpp_dynamic_rescheduling() -> None:
    empty = ConflictGraph.from_exams(())
    r_empty = solve_mpp_reschedule(empty, {})
    assert r_empty.affected_students == 0 and r_empty.changed_exams == []

    exams = (
        Exam("E0", "C0", "M0", 90, ("S1", "S2")),
        Exam("E1", "C1", "M1", 90, ("S2", "S3")),
        Exam("E2", "C2", "M2", 90, ("S4",)),
        Exam("E3", "C3", "M3", 90, ("S5",)),
    )
    g = ConflictGraph.from_exams(exams)
    init_colors = dsatur(g)
    old_assignment = {g.exam_ids[i]: init_colors[i] for i in range(4)}

    # Block slot 0 -> exams on slot 0 move, unaffected exams stay put.
    res = solve_mpp_reschedule(
        g,
        old_assignment,
        exams=exams,
        blocked_slots=[0],
        num_slots=4,
        seed=42,
        max_iterations=300,
    )
    new_colors = [res.new_coloring.assignment[eid] for eid in g.exam_ids]
    assert is_proper_coloring(g, new_colors)
    assert all(c != 0 for c in new_colors)
    assert res.affected_students >= 1
    assert len(res.changed_exams) >= 1

    # Fixed exam sitting on blocked slot raises ValueError.
    with pytest.raises(ValueError):
        solve_mpp_reschedule(
            g,
            {"E0": 0, "E1": 1, "E2": 0, "E3": 1},
            blocked_slots=[0],
            fixed_nodes=frozenset({0}),
        )
    # Blocking all slots raises ValueError.
    with pytest.raises(ValueError):
        solve_mpp_reschedule(
            g,
            {"E0": 0, "E1": 1, "E2": 0, "E3": 1},
            blocked_slots=[0, 1, 2],
            num_slots=3,
        )
