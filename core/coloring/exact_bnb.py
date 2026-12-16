"""Exact Branch-and-Bound graph coloring with clique lower-bound certification (T1)."""

from __future__ import annotations

import time

from core.coloring.clique import bron_kerbosch_pivot
from core.coloring.greedy import dsatur, validate_preassigned
from core.models.graph import ConflictGraph


def branch_and_bound_coloring(
    graph: ConflictGraph,
    preassigned: dict[int, int] | None = None,
    time_limit_s: float = 10.0,
) -> tuple[list[int], int, int, bool]:
    """Find minimum-slot coloring via Branch & Bound.

    Returns (best_colors, best_num_slots, clique_lower_bound, is_proven_optimal).
    """
    n = graph.num_vertices
    if n == 0:
        return [], 0, 0, True

    init_colors = dsatur(graph, preassigned=preassigned)
    best_colors = list(init_colors)
    best_num_slots = len(set(best_colors))

    clique_time = min(1.0, time_limit_s * 0.2)
    best_clique, _, _ = bron_kerbosch_pivot(graph, time_limit_s=clique_time, max_cliques=64)
    clique_lb = len(best_clique)

    if best_num_slots == clique_lb:
        return best_colors, best_num_slots, clique_lb, True

    colors = validate_preassigned(graph, preassigned)
    # Break color-permutation symmetry by pre-coloring a maximum clique when no slots are fixed.
    if not preassigned:
        for slot_idx, node_idx in enumerate(best_clique):
            colors[node_idx] = slot_idx

    used_counts: dict[int, int] = {}
    for c in colors:
        if c != -1:
            used_counts[c] = used_counts.get(c, 0) + 1

    uncolored = [v for v in range(n) if colors[v] == -1]
    deadline = time.perf_counter() + time_limit_s
    timed_out = False

    def _next_fresh_slot() -> int:
        s = 0
        while s in used_counts:
            s += 1
        return s

    def _search(remaining_count: int) -> None:
        nonlocal best_colors, best_num_slots, timed_out
        if timed_out or best_num_slots == clique_lb:
            return
        if time.perf_counter() >= deadline:
            timed_out = True
            return

        if remaining_count == 0:
            num_used = len(used_counts)
            if num_used < best_num_slots:
                best_num_slots = num_used
                best_colors = list(colors)
            return

        if len(used_counts) >= best_num_slots:
            return

        # Dynamic DSATUR variable ordering over uncolored vertices.
        best_v = -1
        best_sat = -1
        best_deg = -1
        best_forbidden: set[int] = set()
        for v in uncolored:
            if colors[v] != -1:
                continue
            forbidden = {colors[nb] for nb in graph.adj[v] if colors[nb] != -1}
            sat = len(forbidden)
            deg = graph.degree(v)
            if sat > best_sat or (sat == best_sat and deg > best_deg):
                best_v = v
                best_sat = sat
                best_deg = deg
                best_forbidden = forbidden

        candidate_slots = sorted(s for s in used_counts if s not in best_forbidden)
        for slot in candidate_slots:
            colors[best_v] = slot
            used_counts[slot] += 1
            _search(remaining_count - 1)
            used_counts[slot] -= 1
            colors[best_v] = -1
            if timed_out or best_num_slots == clique_lb:
                return

        if len(used_counts) + 1 < best_num_slots:
            fresh = _next_fresh_slot()
            colors[best_v] = fresh
            used_counts[fresh] = 1
            _search(remaining_count - 1)
            del used_counts[fresh]
            colors[best_v] = -1

    _search(len(uncolored))
    is_optimal = (not timed_out) or (best_num_slots == clique_lb)
    return best_colors, best_num_slots, clique_lb, is_optimal
