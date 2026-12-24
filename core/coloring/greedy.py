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


def _contract_coincidence(
    graph: ConflictGraph,
    preassigned: dict[int, int] | None,
    after_pairs: Sequence[tuple[int, int]] | None,
    coincidence_pairs: Sequence[tuple[int, int]] | None,
) -> tuple[ConflictGraph, list[int], dict[int, int], list[tuple[int, int]]]:
    """Contract COINCIDENCE pairs into supernodes so equal-slot holds by construction."""
    n = graph.num_vertices
    parent = list(range(n))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    if coincidence_pairs:
        for a, b in coincidence_pairs:
            ra, rb = find(a), find(b)
            if ra != rb:
                if ra < rb:
                    parent[rb] = ra
                else:
                    parent[ra] = rb

    roots = sorted({find(i) for i in range(n)})
    root_to_s = {r: s for s, r in enumerate(roots)}
    node_to_s = [root_to_s[find(i)] for i in range(n)]
    m = len(roots)
    s_adj: list[dict[int, int]] = [{} for _ in range(m)]
    for u in range(n):
        su = node_to_s[u]
        for v, w in graph.adj[u].items():
            if u < v:
                sv = node_to_s[v]
                if su == sv:
                    raise ValueError(
                        f"COINCIDENCE conflicts with hard edge between "
                        f"{graph.exam_ids[u]} and {graph.exam_ids[v]}"
                    )
                s_adj[su][sv] = s_adj[su].get(sv, 0) + w
                s_adj[sv][su] = s_adj[sv].get(su, 0) + w

    s_ids = [f"S{s}" for s in range(m)]
    s_graph = ConflictGraph(
        exam_ids=s_ids,
        id_to_idx={sid: idx for idx, sid in enumerate(s_ids)},
        adj=s_adj,
        total_students=graph.total_students,
    )

    s_pre: dict[int, int] = {}
    if preassigned:
        for u, slot in preassigned.items():
            su = node_to_s[u]
            if su in s_pre and s_pre[su] != slot:
                raise ValueError(f"Conflicting preassigned slots inside COINCIDENCE group {su}")
            s_pre[su] = slot

    s_after: list[tuple[int, int]] = []
    if after_pairs:
        seen: set[tuple[int, int]] = set()
        for a, b in after_pairs:
            sa, sb = node_to_s[a], node_to_s[b]
            if sa != sb and (sa, sb) not in seen:
                seen.add((sa, sb))
                s_after.append((sa, sb))

    return s_graph, node_to_s, s_pre, s_after


def dsatur(
    graph: ConflictGraph,
    preassigned: dict[int, int] | None = None,
    *,
    after_pairs: Sequence[tuple[int, int]] | None = None,
    coincidence_pairs: Sequence[tuple[int, int]] | None = None,
) -> list[int]:
    """DSATUR coloring with F2 preassignment, COINCIDENCE contraction, and AFTER DAG (T1, F2)."""
    if coincidence_pairs:
        s_graph, node_to_s, s_pre, s_after = _contract_coincidence(
            graph, preassigned, after_pairs, coincidence_pairs
        )
        s_colors = dsatur(s_graph, preassigned=s_pre, after_pairs=s_after)
        return [s_colors[node_to_s[i]] for i in range(graph.num_vertices)]

    colors = validate_preassigned(graph, preassigned)
    n = graph.num_vertices
    neighbor_colors: list[set[int]] = [set() for _ in range(n)]
    uncolored_deg: list[int] = [graph.degree(v) for v in range(n)]
    uncolored: set[int] = {v for v in range(n) if colors[v] == -1}

    preds: list[set[int]] = [set() for _ in range(n)]
    if after_pairs:
        for a, b in after_pairs:
            # a AFTER b means color[a] > color[b]
            if a != b:
                preds[a].add(b)

    # Propagate preassigned slots into uncolored neighbors' saturation sets.
    for u in range(n):
        cu = colors[u]
        if cu != -1:
            for nb in graph.adj[u]:
                if colors[nb] == -1:
                    neighbor_colors[nb].add(cu)
                    uncolored_deg[nb] -= 1

    while uncolored:
        if after_pairs:
            ready = [v for v in uncolored if all(p not in uncolored for p in preds[v])]
            pool = ready if ready else list(uncolored)
        else:
            pool = list(uncolored)
        chosen = max(
            pool,
            key=lambda v: (len(neighbor_colors[v]), uncolored_deg[v], -v),
        )
        used = neighbor_colors[chosen]
        min_slot = 0
        if preds[chosen]:
            colored_preds = [colors[p] for p in preds[chosen] if colors[p] != -1]
            if colored_preds:
                min_slot = max(colored_preds) + 1
        slot = min_slot
        while slot in used:
            slot += 1
        colors[chosen] = slot
        uncolored.remove(chosen)
        for nb in graph.adj[chosen]:
            if nb in uncolored:
                neighbor_colors[nb].add(slot)
                uncolored_deg[nb] -= 1

    return colors
