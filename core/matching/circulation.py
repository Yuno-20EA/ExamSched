"""Load-balanced invigilator assignment via Circulation with Lower Bounds (T3, F4, R1)."""

from __future__ import annotations

import math
import time
from collections.abc import Sequence
from dataclasses import dataclass

from core.models.domain import Invigilator
from core.models.solution import (
    InvigilatorAssignmentItem,
    InvigilatorAssignmentResult,
    RoomAssignmentItem,
)
from core.network_flow.edmonds_karp import FlowEdge, FlowNetwork


@dataclass(slots=True)
class BoundedEdgeSpec:
    """Directed edge u -> v with capacity interval [lower, upper]."""

    u: int
    v: int
    lower: int
    upper: int
    edge: FlowEdge | None = None

    @property
    def actual_flow(self) -> int:
        if self.edge is None:
            raise RuntimeError("Circulation edge has not been solved yet")
        return self.lower + self.edge.flow


class CirculationSolver:
    """Reduces s-t flow with lower/upper bounds [l, u] to Edmonds-Karp Max-Flow."""

    def __init__(self, num_nodes: int) -> None:
        self.num_nodes = num_nodes
        self.specs: list[BoundedEdgeSpec] = []

    def add_edge(self, u: int, v: int, lower: int, upper: int) -> BoundedEdgeSpec:
        """Add edge u -> v constrained to lower <= flow <= upper."""
        if lower < 0 or upper < lower:
            raise ValueError(f"Invalid bounds [{lower}, {upper}] for edge ({u}, {v})")
        spec = BoundedEdgeSpec(u=u, v=v, lower=lower, upper=upper)
        self.specs.append(spec)
        return spec

    def solve(self, source: int, sink: int) -> bool:
        """Return True iff a feasible circulation exists, populating edge flows."""
        n = self.num_nodes
        ss = n
        tt = n + 1
        net = FlowNetwork(n + 2)
        balance = [0] * n
        total_cap = 0

        for spec in self.specs:
            diff = spec.upper - spec.lower
            spec.edge = net.add_edge(spec.u, spec.v, diff)
            balance[spec.u] -= spec.lower
            balance[spec.v] += spec.lower
            total_cap += spec.upper

        # Back edge sink -> source turns s-t flow into circulation.
        net.add_edge(sink, source, max(1, total_cap))

        required = 0
        for node, bal in enumerate(balance):
            if bal > 0:
                net.add_edge(ss, node, bal)
                required += bal
            elif bal < 0:
                net.add_edge(node, tt, -bal)

        flow, _ = net.edmonds_karp(ss, tt)
        return flow == required


@dataclass(slots=True, frozen=True)
class DutyUnit:
    """Unique (slot_id, room_id) proctoring duty covering one or more exams."""

    slot_id: int
    room_id: str
    exam_ids: tuple[str, ...]


def _try_circulation_assignment(
    duties: Sequence[DutyUnit],
    invigilators: Sequence[Invigilator],
    lower_caps: Sequence[int],
    upper_caps: Sequence[int],
) -> dict[int, int] | None:
    """Solve feasibility for given [lower_caps, upper_caps] and return duty -> invigilator idx."""
    num_d = len(duties)
    num_inv = len(invigilators)
    if num_d == 0:
        return {}
    if num_inv == 0:
        return None

    unique_slots = sorted({d.slot_id for d in duties})
    slot_to_local = {s: idx for idx, s in enumerate(unique_slots)}
    num_s = len(unique_slots)

    source = 0
    duty_offset = 1
    inv_slot_offset = duty_offset + num_d
    inv_offset = inv_slot_offset + num_inv * num_s
    sink = inv_offset + num_inv

    circ = CirculationSolver(sink + 1)

    for di in range(num_d):
        circ.add_edge(source, duty_offset + di, 1, 1)

    duty_edges: list[tuple[int, int, BoundedEdgeSpec]] = []
    for di, duty in enumerate(duties):
        s_local = slot_to_local[duty.slot_id]
        duty_exams = set(duty.exam_ids)
        for yi, inv in enumerate(invigilators):
            if duty.slot_id in inv.unavailable_slots:
                continue
            if not inv.taught_exam_ids.isdisjoint(duty_exams):
                continue
            inv_slot_node = inv_slot_offset + yi * num_s + s_local
            spec = circ.add_edge(duty_offset + di, inv_slot_node, 0, 1)
            duty_edges.append((di, yi, spec))

    # Each invigilator can proctor at most 1 room per slot.
    for yi in range(num_inv):
        inv_node = inv_offset + yi
        for s_local in range(num_s):
            inv_slot_node = inv_slot_offset + yi * num_s + s_local
            circ.add_edge(inv_slot_node, inv_node, 0, 1)
        circ.add_edge(inv_node, sink, lower_caps[yi], upper_caps[yi])

    if not circ.solve(source, sink):
        return None

    matched: dict[int, int] = {}
    for di, yi, spec in duty_edges:
        if spec.actual_flow == 1:
            matched[di] = yi
    return matched


def assign_invigilators(
    room_allocations: Sequence[RoomAssignmentItem],
    invigilators: Sequence[Invigilator],
) -> InvigilatorAssignmentResult:
    """Assign invigilators to (slot, room) duties with load balancing (T3, F4)."""
    t0 = time.perf_counter()

    grouped: dict[tuple[int, str], list[str]] = {}
    for item in room_allocations:
        if item.assigned_students > 0:
            grouped.setdefault((item.slot_id, item.room_id), []).append(item.exam_id)

    duties = [
        DutyUnit(slot_id=slot_id, room_id=room_id, exam_ids=tuple(sorted(set(eids))))
        for (slot_id, room_id), eids in sorted(grouped.items())
    ]

    if not duties:
        loads = {inv.invigilator_id: 0 for inv in invigilators}
        return InvigilatorAssignmentResult(
            is_feasible=True,
            assignments=[],
            load_per_invigilator=loads,
            min_load=0,
            max_load=0,
            solve_time_ms=(time.perf_counter() - t0) * 1000.0,
        )

    if not invigilators:
        return InvigilatorAssignmentResult(
            is_feasible=False,
            assignments=[],
            load_per_invigilator={},
            min_load=0,
            max_load=0,
            solve_time_ms=(time.perf_counter() - t0) * 1000.0,
        )

    base_lo = [inv.min_shifts for inv in invigilators]
    base_hi = [inv.max_shifts for inv in invigilators]
    best_match = _try_circulation_assignment(duties, invigilators, base_lo, base_hi)
    if best_match is None:
        return InvigilatorAssignmentResult(
            is_feasible=False,
            assignments=[],
            load_per_invigilator={inv.invigilator_id: 0 for inv in invigilators},
            min_load=0,
            max_load=0,
            solve_time_ms=(time.perf_counter() - t0) * 1000.0,
        )

    # Tighten upper load bound via binary search to minimize max_load.
    avg_ceil = int(math.ceil(len(duties) / len(invigilators)))
    lo_hi = max(avg_ceil, max(base_lo))
    hi_hi = max(base_hi)
    best_hi_cap = hi_hi

    if lo_hi <= hi_hi:
        left, right = lo_hi, hi_hi
        while left <= right:
            mid = (left + right) // 2
            caps = [max(base_lo[i], min(base_hi[i], mid)) for i in range(len(invigilators))]
            cand = _try_circulation_assignment(duties, invigilators, base_lo, caps)
            if cand is not None:
                best_match = cand
                best_hi_cap = mid
                right = mid - 1
            else:
                left = mid + 1

    # Tighten lower load bound via binary search to maximize min_load.
    capped_hi = [max(base_lo[i], min(base_hi[i], best_hi_cap)) for i in range(len(invigilators))]
    avg_floor = len(duties) // len(invigilators)
    lo_lo = min(base_lo)
    hi_lo = min(avg_floor, min(capped_hi))
    if lo_lo <= hi_lo:
        left, right = lo_lo, hi_lo
        while left <= right:
            mid = (left + right) // 2
            l_caps = [min(capped_hi[i], max(base_lo[i], mid)) for i in range(len(invigilators))]
            cand = _try_circulation_assignment(duties, invigilators, l_caps, capped_hi)
            if cand is not None:
                best_match = cand
                left = mid + 1
            else:
                right = mid - 1

    final_loads: dict[str, int] = {inv.invigilator_id: 0 for inv in invigilators}
    items: list[InvigilatorAssignmentItem] = []
    for di, yi in sorted(best_match.items()):
        duty = duties[di]
        inv_id = invigilators[yi].invigilator_id
        final_loads[inv_id] += 1
        for eid in duty.exam_ids:
            items.append(
                InvigilatorAssignmentItem(
                    slot_id=duty.slot_id,
                    room_id=duty.room_id,
                    exam_id=eid,
                    invigilator_id=inv_id,
                )
            )

    load_vals = list(final_loads.values())
    return InvigilatorAssignmentResult(
        is_feasible=True,
        assignments=items,
        load_per_invigilator=final_loads,
        min_load=min(load_vals) if load_vals else 0,
        max_load=max(load_vals) if load_vals else 0,
        solve_time_ms=(time.perf_counter() - t0) * 1000.0,
    )
