"""Bron-Kerbosch maximal clique finder with Tomita pivoting for omega(G) (T1, M7)."""

from __future__ import annotations

import time

from core.models.graph import ConflictGraph


def _bitmask_to_list(mask: int) -> list[int]:
    nodes: list[int] = []
    while mask:
        lsb = mask & -mask
        nodes.append(lsb.bit_length() - 1)
        mask ^= lsb
    return nodes


def _greedy_clique(graph: ConflictGraph, adj_masks: list[int]) -> list[int]:
    """Fast greedy maximal clique warm-start so large graphs get a strong bound immediately."""
    n = graph.num_vertices
    if n == 0:
        return []
    start = max(range(n), key=lambda v: (graph.degree(v), -v))
    clique = [start]
    candidates = adj_masks[start]
    while candidates:
        best_v = -1
        best_score = -1
        tmp = candidates
        while tmp:
            lsb = tmp & -tmp
            v = lsb.bit_length() - 1
            score = (candidates & adj_masks[v]).bit_count()
            if score > best_score:
                best_score = score
                best_v = v
            tmp ^= lsb
        clique.append(best_v)
        candidates &= adj_masks[best_v]
    return clique


def bron_kerbosch_pivot(
    graph: ConflictGraph,
    time_limit_s: float = 2.0,
    max_cliques: int = 256,
) -> tuple[list[int], list[list[int]], bool]:
    """Find a maximum/maximal clique omega(G) and up to max_cliques maximal cliques.

    Returns (best_clique, maximal_cliques, completed_exhaustively).
    """
    n = graph.num_vertices
    if n == 0:
        return [], [], True

    adj_masks = [0] * n
    for u in range(n):
        m = 0
        for v in graph.adj[u]:
            m |= 1 << v
        adj_masks[u] = m

    best_clique = _greedy_clique(graph, adj_masks)
    maximal_cliques: list[list[int]] = [best_clique]
    seen_clique_masks: set[int] = {sum(1 << v for v in best_clique)}
    deadline = time.perf_counter() + time_limit_s
    timed_out = False

    def _expand(r_mask: int, p_mask: int, x_mask: int) -> None:
        nonlocal best_clique, timed_out
        if timed_out:
            return
        if time.perf_counter() >= deadline:
            timed_out = True
            return

        if p_mask == 0 and x_mask == 0:
            if r_mask not in seen_clique_masks:
                clique_nodes = _bitmask_to_list(r_mask)
                if len(clique_nodes) > len(best_clique):
                    best_clique = clique_nodes
                if len(maximal_cliques) < max_cliques:
                    maximal_cliques.append(clique_nodes)
                    seen_clique_masks.add(r_mask)
            return

        # Prune if current clique + all remaining candidates cannot improve best_clique
        # once we have enough cliques collected for ILP.
        if (
            len(maximal_cliques) >= max_cliques
            and r_mask.bit_count() + p_mask.bit_count() <= len(best_clique)
        ):
            return

        # Tomita pivot selection: choose u in P | X maximizing |P & N(u)|.
        px = p_mask | x_mask
        pivot_adj = 0
        best_deg = -1
        tmp = px
        while tmp:
            lsb = tmp & -tmp
            u = lsb.bit_length() - 1
            deg = (p_mask & adj_masks[u]).bit_count()
            if deg > best_deg:
                best_deg = deg
                pivot_adj = adj_masks[u]
                if best_deg == p_mask.bit_count():
                    break
            tmp ^= lsb

        candidates = p_mask & ~pivot_adj
        while candidates:
            lsb = candidates & -candidates
            v = lsb.bit_length() - 1
            v_bit = 1 << v
            _expand(r_mask | v_bit, p_mask & adj_masks[v], x_mask & adj_masks[v])
            p_mask &= ~v_bit
            x_mask |= v_bit
            candidates ^= lsb
            if timed_out:
                return

    all_nodes = (1 << n) - 1
    _expand(0, all_nodes, 0)
    return best_clique, maximal_cliques, not timed_out
