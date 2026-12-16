"""Edmonds-Karp Max-Flow and residual Min-Cut diagnostics self-implemented (T2, F3, R1)."""

from __future__ import annotations

import time
from collections import deque
from collections.abc import Sequence
from dataclasses import dataclass

from core.models.domain import Exam, ProblemInstance, Room
from core.models.solution import (
    MinCutDiagnostic,
    RoomAllocationResult,
    RoomAssignmentItem,
)


@dataclass(slots=True)
class FlowEdge:
    """Directed residual graph edge."""

    to: int
    rev: int
    cap: int
    flow: int = 0


class FlowNetwork:
    """Adjacency-list directed flow network with Edmonds-Karp solver."""

    def __init__(self, num_nodes: int) -> None:
        if num_nodes < 0:
            raise ValueError(f"num_nodes must be >= 0, got {num_nodes}")
        self.num_nodes = num_nodes
        self.adj: list[list[FlowEdge]] = [[] for _ in range(num_nodes)]

    def add_edge(self, u: int, v: int, cap: int) -> FlowEdge:
        """Add directed edge u -> v with capacity cap >= 0 and return forward edge."""
        if cap < 0:
            raise ValueError(f"Edge capacity must be >= 0, got {cap}")
        fwd = FlowEdge(to=v, rev=len(self.adj[v]), cap=cap, flow=0)
        bwd = FlowEdge(to=u, rev=len(self.adj[u]), cap=0, flow=0)
        self.adj[u].append(fwd)
        self.adj[v].append(bwd)
        return fwd

    def edmonds_karp(self, source: int, sink: int) -> tuple[int, set[int]]:
        """Run Edmonds-Karp BFS shortest-augmenting-path max-flow.

        Returns (max_flow_value, reachable_from_source_S_star).
        """
        if source == sink:
            return 0, {source}

        total_flow = 0
        n = self.num_nodes
        while True:
            parent_node = [-1] * n
            parent_edge: list[FlowEdge | None] = [None] * n
            parent_node[source] = source
            queue: deque[int] = deque([source])

            while queue and parent_node[sink] == -1:
                u = queue.popleft()
                for edge in self.adj[u]:
                    if parent_node[edge.to] == -1 and edge.cap - edge.flow > 0:
                        parent_node[edge.to] = u
                        parent_edge[edge.to] = edge
                        queue.append(edge.to)
                        if edge.to == sink:
                            break

            if parent_node[sink] == -1:
                break

            # Find bottleneck residual capacity along shortest augmenting path.
            bottleneck = 10**18
            v = sink
            while v != source:
                pe = parent_edge[v]
                if pe is None:
                    raise RuntimeError("Missing augmenting path parent edge")
                rem = pe.cap - pe.flow
                if rem < bottleneck:
                    bottleneck = rem
                v = parent_node[v]

            # Augment flow along path.
            v = sink
            while v != source:
                pe = parent_edge[v]
                if pe is None:
                    raise RuntimeError("Missing augmenting path parent edge")
                pe.flow += bottleneck
                self.adj[pe.to][pe.rev].flow -= bottleneck
                v = parent_node[v]

            total_flow += bottleneck

        # BFS on final residual graph G_{f*} from source to extract Min-Cut S*.
        reachable: set[int] = {source}
        q: deque[int] = deque([source])
        while q:
            u = q.popleft()
            for edge in self.adj[u]:
                if edge.to not in reachable and edge.cap - edge.flow > 0:
                    reachable.add(edge.to)
                    q.append(edge.to)

        return total_flow, reachable


@dataclass(slots=True, frozen=True)
class RoomDemandNode:
    """Internal demand unit for room allocation (supports F6 accessible-room splits)."""

    exam_id: str
    demand: int
    requires_accessible_room: bool


def _build_demands_for_slot(
    slot_exams: Sequence[Exam],
    separate_counts: dict[str, int] | None,
) -> list[RoomDemandNode]:
    demands: list[RoomDemandNode] = []
    for exam in slot_exams:
        total = exam.student_count
        if total == 0:
            continue
        sep_cnt = min(total, (separate_counts or {}).get(exam.exam_id, 0))
        if exam.requires_accessible_room:
            demands.append(
                RoomDemandNode(
                    exam_id=exam.exam_id,
                    demand=total,
                    requires_accessible_room=True,
                )
            )
        else:
            if sep_cnt > 0:
                demands.append(
                    RoomDemandNode(
                        exam_id=exam.exam_id,
                        demand=sep_cnt,
                        requires_accessible_room=True,
                    )
                )
            reg_cnt = total - sep_cnt
            if reg_cnt > 0:
                demands.append(
                    RoomDemandNode(
                        exam_id=exam.exam_id,
                        demand=reg_cnt,
                        requires_accessible_room=False,
                    )
                )
    return demands


def _is_room_compatible(demand: RoomDemandNode, room: Room) -> bool:
    return (not demand.requires_accessible_room) or room.is_accessible


def allocate_rooms_for_slot(
    slot_id: int,
    slot_exams: Sequence[Exam],
    rooms: Sequence[Room],
    separate_counts: dict[str, int] | None = None,
) -> tuple[list[RoomAssignmentItem], MinCutDiagnostic | None]:
    """Allocate students in a single slot using Edmonds-Karp + Min-Cut diagnostics."""
    demands = _build_demands_for_slot(slot_exams, separate_counts)
    total_demand = sum(d.demand for d in demands)
    if total_demand == 0:
        return [], None

    if not rooms:
        return [], MinCutDiagnostic(
            slot_id=slot_id,
            total_demand=total_demand,
            max_flow_value=0,
            seat_deficit=total_demand,
            contending_exam_ids=sorted({d.exam_id for d in demands}),
            saturated_room_ids=[],
        )

    num_d = len(demands)
    num_r = len(rooms)
    source = 0
    sink = 1 + num_d + num_r
    net = FlowNetwork(sink + 1)

    for di, dem in enumerate(demands):
        net.add_edge(source, 1 + di, dem.demand)

    exam_room_edges: list[tuple[int, int, FlowEdge]] = []
    for di, dem in enumerate(demands):
        d_node = 1 + di
        for ri, room in enumerate(rooms):
            if _is_room_compatible(dem, room):
                r_node = 1 + num_d + ri
                edge = net.add_edge(d_node, r_node, room.capacity)
                exam_room_edges.append((di, ri, edge))

    room_sink_edges: list[tuple[int, FlowEdge]] = []
    for ri, room in enumerate(rooms):
        edge = net.add_edge(1 + num_d + ri, sink, room.capacity)
        room_sink_edges.append((ri, edge))

    max_flow, s_star = net.edmonds_karp(source, sink)

    # Aggregate assigned students per (exam_id, room_id).
    grouped: dict[tuple[str, str], int] = {}
    for di, ri, edge in exam_room_edges:
        if edge.flow > 0:
            key = (demands[di].exam_id, rooms[ri].room_id)
            grouped[key] = grouped.get(key, 0) + edge.flow

    allocations = [
        RoomAssignmentItem(
            slot_id=slot_id,
            exam_id=eid,
            room_id=rid,
            assigned_students=cnt,
        )
        for (eid, rid), cnt in sorted(grouped.items())
    ]

    if max_flow == total_demand:
        return allocations, None

    contending_exams = sorted(
        {demands[di].exam_id for di in range(num_d) if (1 + di) in s_star}
    )
    saturated_rooms = sorted(
        {
            rooms[ri].room_id
            for ri, edge in room_sink_edges
            if (1 + num_d + ri) in s_star
            or (
                edge.flow == edge.cap
                and any(
                    (1 + di) in s_star and _is_room_compatible(demands[di], rooms[ri])
                    for di in range(num_d)
                )
            )
        }
    )
    diagnostic = MinCutDiagnostic(
        slot_id=slot_id,
        total_demand=total_demand,
        max_flow_value=max_flow,
        seat_deficit=total_demand - max_flow,
        contending_exam_ids=contending_exams,
        saturated_room_ids=saturated_rooms,
    )
    return allocations, diagnostic


def allocate_rooms_for_instance(
    instance: ProblemInstance,
    assignment: dict[str, int],
    separate_counts: dict[str, int] | None = None,
) -> RoomAllocationResult:
    """Allocate rooms across all scheduled slots via Edmonds-Karp (T2, F3, F6)."""
    t0 = time.perf_counter()
    exams_by_slot: dict[int, list[Exam]] = {}
    for exam in instance.exams:
        slot = assignment.get(exam.exam_id)
        if slot is not None:
            exams_by_slot.setdefault(slot, []).append(exam)

    all_allocations: list[RoomAssignmentItem] = []
    all_diagnostics: list[MinCutDiagnostic] = []
    for slot_id in sorted(exams_by_slot):
        allocs, diag = allocate_rooms_for_slot(
            slot_id=slot_id,
            slot_exams=exams_by_slot[slot_id],
            rooms=instance.rooms,
            separate_counts=separate_counts,
        )
        all_allocations.extend(allocs)
        if diag is not None:
            all_diagnostics.append(diag)

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return RoomAllocationResult(
        is_feasible=len(all_diagnostics) == 0,
        allocations=all_allocations,
        min_cut_diagnostics=all_diagnostics,
        solve_time_ms=elapsed_ms,
    )
