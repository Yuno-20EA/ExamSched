"""Unit tests for Edmonds-Karp Min-Cut (T2) and Hopcroft-Karp / Circulation (T3)."""

from __future__ import annotations

import pytest

from core.matching import CirculationSolver, assign_invigilators, hopcroft_karp
from core.models import Exam, Invigilator, ProblemInstance, Room, RoomAssignmentItem
from core.network_flow import FlowNetwork, allocate_rooms_for_instance


def test_flow_network_validation_and_min_cut() -> None:
    with pytest.raises(ValueError):
        FlowNetwork(-1)
    net = FlowNetwork(4)
    with pytest.raises(ValueError):
        net.add_edge(0, 1, -5)
    assert net.edmonds_karp(0, 0) == (0, {0})

    # s=0 -> a=1 (cap 4), s=0 -> b=2 (cap 3), a -> t=3 (cap 2), b -> t=3 (cap 5), a -> b (cap 1)
    net.add_edge(0, 1, 4)
    net.add_edge(0, 2, 3)
    net.add_edge(1, 3, 2)
    net.add_edge(2, 3, 5)
    net.add_edge(1, 2, 1)
    max_flow, s_star = net.edmonds_karp(0, 3)
    # Max flow = 2 (a->t) + 1 (a->b->t) + 3 (b->t) = 6; min-cut = s->b(3)+a->t(2)+a->b(1)=6.
    assert max_flow == 6
    assert 0 in s_star and 3 not in s_star


def test_room_allocation_feasible_and_min_cut_deficit() -> None:
    exams = (
        Exam("E1", "C1", "Big", 90, tuple(f"S{i}" for i in range(60))),
        Exam("E2", "C2", "Small", 90, tuple(f"S{100 + i}" for i in range(30))),
        Exam("E3", "C3", "Empty", 90, ()),
    )
    rooms = (
        Room("R1", "Accessible", 40, is_accessible=True),
        Room("R2", "Regular", 50, is_accessible=False),
    )
    inst = ProblemInstance("room_test", exams=exams, rooms=rooms)

    # All 90 students fit across R1(40) + R2(50).
    res_ok = allocate_rooms_for_instance(
        inst,
        {"E1": 0, "E2": 0, "E3": 0},
        separate_counts={"E1": 5},
    )
    assert res_ok.is_feasible is True
    assert sum(a.assigned_students for a in res_ok.allocations) == 90

    # Accessible-only demand 45 > R1(40) -> Min-Cut deficit = 5 even though R2 has 50 seats!
    res_acc_fail = allocate_rooms_for_instance(
        inst,
        {"E1": 0, "E2": 1},
        separate_counts={"E1": 45},
    )
    assert res_acc_fail.is_feasible is False
    diag = res_acc_fail.min_cut_diagnostics[0]
    assert diag.seat_deficit == 5
    assert "E1" in diag.contending_exam_ids
    assert diag.saturated_room_ids == ["R1"]

    # No rooms available -> deficit equals total demand.
    no_room_inst = ProblemInstance("no_rooms", exams=(exams[0],), rooms=())
    res_none = allocate_rooms_for_instance(no_room_inst, {"E1": 0})
    assert not res_none.is_feasible
    assert res_none.min_cut_diagnostics[0].seat_deficit == 60

    # Single-student regular exam with only a non-accessible room stays feasible.
    single_inst = ProblemInstance(
        "single",
        exams=(Exam("ES", "CS", "Solo", 60, ("S1",)),),
        rooms=(Room("REG", "Regular Only", 10, is_accessible=False),),
    )
    res_single = allocate_rooms_for_instance(single_inst, {"ES": 0})
    assert res_single.is_feasible is True
    assert len(res_single.allocations) == 1
    assert res_single.allocations[0].assigned_students == 1

    # Exam requiring accessible room with only regular room fails with deficit == demand.
    acc_only_inst = ProblemInstance(
        "acc_only",
        exams=(Exam("EA", "CA", "AccExam", 60, ("S1", "S2"), requires_accessible_room=True),),
        rooms=(Room("REG", "Regular Only", 10, is_accessible=False),),
    )
    res_acc_only = allocate_rooms_for_instance(acc_only_inst, {"EA": 0})
    assert res_acc_only.is_feasible is False
    assert res_acc_only.min_cut_diagnostics[0].seat_deficit == 2
    assert res_acc_only.min_cut_diagnostics[0].contending_exam_ids == ["EA"]
    assert res_acc_only.min_cut_diagnostics[0].saturated_room_ids == []


def test_hopcroft_karp_and_invigilator_circulation() -> None:
    assert hopcroft_karp(0, 3, []) == {}
    assert hopcroft_karp(2, 0, [[], []]) == {}
    with pytest.raises(ValueError):
        hopcroft_karp(2, 2, [[]])

    # 3 left, 3 right with augmenting path required.
    match = hopcroft_karp(3, 3, [[0], [0, 1], [1, 2]])
    assert len(match) == 3

    with pytest.raises(ValueError):
        CirculationSolver(2).add_edge(0, 1, 5, 2)

    # 4 duties across 2 slots, 2 invigilators -> balanced load 2 each!
    allocs = [
        RoomAssignmentItem(0, "E0", "R1", 30),
        RoomAssignmentItem(0, "E1", "R2", 30),
        RoomAssignmentItem(1, "E2", "R1", 30),
        RoomAssignmentItem(1, "E3", "R2", 30),
    ]
    invs = (
        Invigilator("L1", "Lec 1", taught_exam_ids=frozenset({"E0"}), min_shifts=0, max_shifts=4),
        Invigilator("L2", "Lec 2", unavailable_slots=frozenset(), min_shifts=0, max_shifts=4),
    )
    res = assign_invigilators(allocs, invs)
    assert res.is_feasible is True
    assert res.min_load == 2 and res.max_load == 2
    # L1 must never proctor E0.
    assert all(
        not (a.invigilator_id == "L1" and a.exam_id == "E0") for a in res.assignments
    )
    # Neither invigilator can proctor 2 rooms in the same slot.
    seen_inv_slot = {(a.invigilator_id, a.slot_id) for a in res.assignments}
    assert len(seen_inv_slot) == len(res.assignments)

    # Empty duties & empty invigilators edge cases.
    empty_res = assign_invigilators([], invs)
    assert empty_res.is_feasible and empty_res.min_load == 0
    no_inv_res = assign_invigilators(allocs, ())
    assert not no_inv_res.is_feasible

    # Infeasible when all invigilators teach or are unavailable.
    blocked_invs = (
        Invigilator("L1", "Lec 1", unavailable_slots=frozenset({0, 1})),
    )
    assert not assign_invigilators(allocs, blocked_invs).is_feasible
