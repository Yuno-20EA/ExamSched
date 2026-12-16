"""Greedy graph coloring algorithms (Welsh-Powell & DSATUR) self-implemented (T1, R1)."""

from __future__ import annotations

from collections.abc import Sequence

from core.models.graph import ConflictGraph


def validate_preassigned(
    graph: ConflictGraph,
    preassigned: dict[int, int] | None,
) -> list[int]:
    """Initialize vertex color array from preassigned slots and verify conflict freedom."""
    n = graph.num_vertices
    colors = [-1] * n
    if not preassigned:
        return colors

    for idx, slot in preassigned.items():
        if idx < 0 or idx >= n:
            raise ValueError(f"Preassigned vertex index out of range: {idx}")
        if slot < 0:
            raise ValueError(f"Preassigned slot must be >= 0, got {slot} for vertex {idx}")
        colors[idx] = slot

    for u, slot_u in preassigned.items():
        for v in graph.adj[u]:
            if colors[v] == slot_u:
                raise ValueError(
                    f"Preassigned conflict between {graph.exam_ids[u]} and "
                    f"{graph.exam_ids[v]} on slot {slot_u}"
                )
    return colors


def is_proper_coloring(graph: ConflictGraph, colors: Sequence[int]) -> bool:
    """Return True iff every vertex has color >= 0 and no edge shares a color."""
    n = graph.num_vertices
    if len(colors) != n:
        return False
    for u in range(n):
        cu = colors[u]
        if cu < 0:
            return False
        for v in graph.adj[u]:
            if colors[v] == cu:
                return False
    return True


def _smallest_available_slot(used: set[int]) -> int:
    slot = 0
    while slot in used:
        slot += 1
    return slot


def welsh_powell(
    graph: ConflictGraph,
    preassigned: dict[int, int] | None = None,
) -> list[int]:
    """Welsh-Powell greedy coloring sorted by descending degree (T1)."""
    colors = validate_preassigned(graph, preassigned)
    order = sorted(
        (v for v in range(graph.num_vertices) if colors[v] == -1),
        key=lambda v: (-graph.degree(v), v),
    )
    for v in order:
        neighbor_slots = {colors[nb] for nb in graph.adj[v] if colors[nb] != -1}
        colors[v] = _smallest_available_slot(neighbor_slots)
    return colors


def dsatur(
    graph: ConflictGraph,
    preassigned: dict[int, int] | None = None,
) -> list[int]:
    """DSATUR coloring with preassignment constraint propagation (T1, F2)."""
    colors = validate_preassigned(graph, preassigned)
    n = graph.num_vertices
    neighbor_colors: list[set[int]] = [set() for _ in range(n)]
    uncolored_deg: list[int] = [graph.degree(v) for v in range(n)]
    uncolored: set[int] = {v for v in range(n) if colors[v] == -1}

    # Propagate preassigned slots into uncolored neighbors' saturation sets.
    for u in range(n):
        cu = colors[u]
        if cu != -1:
            for nb in graph.adj[u]:
                if colors[nb] == -1:
                    neighbor_colors[nb].add(cu)
                    uncolored_deg[nb] -= 1

    while uncolored:
        chosen = max(
            uncolored,
            key=lambda v: (len(neighbor_colors[v]), uncolored_deg[v], -v),
        )
        slot = _smallest_available_slot(neighbor_colors[chosen])
        colors[chosen] = slot
        uncolored.remove(chosen)
        for nb in graph.adj[chosen]:
            if nb in uncolored:
                neighbor_colors[nb].add(slot)
                uncolored_deg[nb] -= 1

    return colors
