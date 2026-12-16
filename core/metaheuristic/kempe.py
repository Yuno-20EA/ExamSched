"""Kempe chain neighborhood operator and incremental Delta Pi evaluation (T4, R1)."""

from __future__ import annotations

from collections import deque
from collections.abc import Sequence

from core.models.graph import ConflictGraph


def toronto_weight_penalty(delta: int) -> int:
    """Carter et al. (1996) proximity weight pi(delta) = 2^(5-delta) for 1 <= delta <= 5."""
    if 1 <= delta <= 5:
        return 1 << (5 - delta)
    return 0


def compute_toronto_penalty(graph: ConflictGraph, colors: Sequence[int]) -> float:
    """Compute full Toronto neighborhood penalty Pi(c) across all edges."""
    if graph.num_vertices == 0 or graph.num_edges == 0:
        return 0.0
    total_penalty = 0
    for u in range(graph.num_vertices):
        cu = colors[u]
        for v, w in graph.adj[u].items():
            if u < v:
                delta = abs(cu - colors[v])
                if 1 <= delta <= 5:
                    total_penalty += w * (1 << (5 - delta))
    return total_penalty / max(1, graph.total_students)


def count_consecutive_conflicts(graph: ConflictGraph, colors: Sequence[int]) -> int:
    """Count total student-exam pairs scheduled in consecutive slots (|c(u)-c(v)| == 1)."""
    count = 0
    for u in range(graph.num_vertices):
        cu = colors[u]
        for v, w in graph.adj[u].items():
            if u < v and abs(cu - colors[v]) == 1:
                count += w
    return count


def find_kempe_chain(
    graph: ConflictGraph,
    colors: Sequence[int],
    start_idx: int,
    color_a: int,
    color_b: int,
    fixed_nodes: frozenset[int] = frozenset(),
) -> list[int] | None:
    """Find connected component H containing start_idx in G[V_a U V_b].

    Returns None if start_idx doesn't have color_a, color_a == color_b, or H touches fixed_nodes.
    """
    if color_a == color_b or colors[start_idx] != color_a:
        return None
    if start_idx in fixed_nodes:
        return None

    chain: list[int] = [start_idx]
    visited: set[int] = {start_idx}
    queue: deque[int] = deque([start_idx])

    while queue:
        u = queue.popleft()
        target_color = color_b if colors[u] == color_a else color_a
        for v in graph.adj[u]:
            if v not in visited and colors[v] == target_color:
                if v in fixed_nodes:
                    return None
                visited.add(v)
                chain.append(v)
                queue.append(v)
    return chain


def compute_delta_penalty(
    graph: ConflictGraph,
    colors: Sequence[int],
    chain: Sequence[int],
    color_a: int,
    color_b: int,
) -> float:
    """Compute incremental Delta Pi in O(|H| * deg_max) without scanning full graph.

    Internal edges (u, v in H) preserve |c'(u)-c'(v)| == |c(u)-c(v)| and cancel out identically.
    """
    if not chain or color_a == color_b:
        return 0.0
    chain_set = set(chain)
    delta_sum = 0
    for u in chain:
        old_cu = colors[u]
        new_cu = color_b if old_cu == color_a else color_a
        for v, w in graph.adj[u].items():
            if v in chain_set:
                continue
            cv = colors[v]
            old_pen = toronto_weight_penalty(abs(old_cu - cv))
            new_pen = toronto_weight_penalty(abs(new_cu - cv))
            delta_sum += w * (new_pen - old_pen)
    return delta_sum / max(1, graph.total_students)


def apply_kempe_swap(
    colors: list[int],
    chain: Sequence[int],
    color_a: int,
    color_b: int,
) -> None:
    """Swap color_a <-> color_b on all vertices in Kempe chain H."""
    for u in chain:
        colors[u] = color_b if colors[u] == color_a else color_a
