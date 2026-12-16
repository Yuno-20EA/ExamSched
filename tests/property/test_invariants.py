"""Property-based tests with Hypothesis verifying M2 mathematical invariants (R3, TASK-21)."""

from __future__ import annotations

import math

from hypothesis import given, settings
from hypothesis import strategies as st

from core.coloring import bron_kerbosch_pivot, dsatur, is_proper_coloring, welsh_powell
from core.matching import assign_invigilators, hopcroft_karp
from core.metaheuristic import (
    apply_kempe_swap,
    compute_delta_penalty,
    compute_toronto_penalty,
    find_kempe_chain,
)
from core.models import ConflictGraph, Exam, Invigilator, ProblemInstance, Room
from core.network_flow import FlowNetwork, allocate_rooms_for_instance


@st.composite
def conflict_graphs(draw: st.DrawFn) -> ConflictGraph:
    n = draw(st.integers(min_value=2, max_value=14))
    num_students = draw(st.integers(min_value=1, max_value=20))
    student_exams: list[list[str]] = [[] for _ in range(n)]
    for s in range(num_students):
        mask = draw(st.integers(min_value=0, max_value=(1 << n) - 1))
        for i in range(n):
            if (mask >> i) & 1:
                student_exams[i].append(f"S{s}")
    exams = [
        Exam(f"E{i}", f"C{i}", f"N{i}", 90, tuple(student_exams[i]))
        for i in range(n)
    ]
    return ConflictGraph.from_exams(exams)


@given(graph=conflict_graphs())
@settings(max_examples=100, deadline=None)
def test_property_coloring_and_kempe_invariants(graph: ConflictGraph) -> None:
    """Proper coloring & Kempe chain preservation + exact incremental Delta Pi."""
    wp = welsh_powell(graph)
    ds = dsatur(graph)
    assert is_proper_coloring(graph, wp)
    assert is_proper_coloring(graph, ds)

    clique, _, _ = bron_kerbosch_pivot(graph, time_limit_s=0.5)
    assert len(set(ds)) >= len(clique)

    # Test Kempe swap from vertex 0 to another color.
    ca = ds[0]
    cb = (ca + 1) % max(2, max(ds) + 1)
    chain = find_kempe_chain(graph, ds, 0, ca, cb)
    if chain is not None:
        delta = compute_delta_penalty(graph, ds, chain, ca, cb)
        before = compute_toronto_penalty(graph, ds)
        swapped = list(ds)
        apply_kempe_swap(swapped, chain, ca, cb)
        assert is_proper_coloring(graph, swapped)
        after = compute_toronto_penalty(graph, swapped)
        assert math.isclose(delta, after - before, abs_tol=1e-9)


@given(
    edges=st.lists(
        st.tuples(
            st.integers(min_value=0, max_value=6),
            st.integers(min_value=0, max_value=6),
            st.integers(min_value=0, max_value=20),
        ),
        min_size=1,
        max_size=25,
    )
)
@settings(max_examples=100, deadline=None)
def test_property_max_flow_equals_min_cut(edges: list[tuple[int, int, int]]) -> None:
    """Verify Max-Flow == Min-Cut capacity theorem (M2, T2) on arbitrary networks."""
    n = 7
    source, sink = 0, 6
    net = FlowNetwork(n)
    raw_edges: list[tuple[int, int, int]] = []
    for u, v, cap in edges:
        if u != v:
            net.add_edge(u, v, cap)
            raw_edges.append((u, v, cap))

    max_flow, s_star = net.edmonds_karp(source, sink)
    min_cut_cap = sum(cap for u, v, cap in raw_edges if u in s_star and v not in s_star)
    assert max_flow == min_cut_cap


@given(
    student_counts=st.lists(st.integers(min_value=1, max_value=40), min_size=1, max_size=5),
    room_caps=st.lists(st.integers(min_value=10, max_value=50), min_size=1, max_size=5),
)
@settings(max_examples=80, deadline=None)
def test_property_room_allocation_capacity_and_invigilators(
    student_counts: list[int],
    room_caps: list[int],
) -> None:
    """Room capacities never exceeded; invigilators never teach-proctor or double-book."""
    exams = tuple(
        Exam(
            exam_id=f"E{i}",
            course_code=f"C{i}",
            course_name=f"N{i}",
            duration_minutes=90,
            student_ids=tuple(f"S_{i}_{k}" for k in range(cnt)),
        )
        for i, cnt in enumerate(student_counts)
    )
    rooms = tuple(
        Room(room_id=f"R{r}", name=f"Room {r}", capacity=cap, is_accessible=(r == 0))
        for r, cap in enumerate(room_caps)
    )
    inst = ProblemInstance("prop", exams=exams, rooms=rooms)
    assignment = {e.exam_id: i % 2 for i, e in enumerate(exams)}
    res = allocate_rooms_for_instance(inst, assignment)

    # Check per-(slot, room) capacity invariant.
    used_cap: dict[tuple[int, str], int] = {}
    cap_lookup = {r.room_id: r.capacity for r in rooms}
    for alloc in res.allocations:
        key = (alloc.slot_id, alloc.room_id)
        used_cap[key] = used_cap.get(key, 0) + alloc.assigned_students
        assert used_cap[key] <= cap_lookup[alloc.room_id]

    if res.is_feasible:
        # Run invigilator assignment with plenty of invigilators and check hard rules.
        invs = tuple(
            Invigilator(
                invigilator_id=f"L{k}",
                name=f"Lec {k}",
                taught_exam_ids=frozenset({f"E{k % len(exams)}"}),
                min_shifts=0,
                max_shifts=20,
            )
            for k in range(len(res.allocations) + 2)
        )
        inv_res = assign_invigilators(res.allocations, invs)
        if inv_res.is_feasible:
            taught_map = {inv.invigilator_id: inv.taught_exam_ids for inv in invs}
            seen_slot_inv: set[tuple[str, int]] = set()
            seen_room_slot: set[tuple[int, str, str]] = set()
            for item in inv_res.assignments:
                assert item.exam_id not in taught_map[item.invigilator_id]
                key_rs = (item.slot_id, item.room_id, item.invigilator_id)
                if key_rs not in seen_room_slot:
                    seen_room_slot.add(key_rs)
                    assert (item.invigilator_id, item.slot_id) not in seen_slot_inv
                    seen_slot_inv.add((item.invigilator_id, item.slot_id))


@given(
    edges=st.lists(
        st.tuples(
            st.integers(min_value=0, max_value=5),
            st.integers(min_value=0, max_value=5),
        ),
        max_size=20,
    )
)
@settings(max_examples=80, deadline=None)
def test_property_hopcroft_karp_valid_matching(edges: list[tuple[int, int]]) -> None:
    adj: list[list[int]] = [[] for _ in range(6)]
    for u, v in edges:
        if v not in adj[u]:
            adj[u].append(v)
    match = hopcroft_karp(6, 6, adj)
    assert len(set(match.values())) == len(match)
    for u, v in match.items():
        assert v in adj[u]
