"""Simulated Annealing optimizer using Kempe chains & incremental Delta Pi (T4, R4)."""

from __future__ import annotations

import math
import random
import time
from collections.abc import Sequence

from core.metaheuristic.kempe import (
    apply_kempe_swap,
    compute_delta_penalty,
    compute_toronto_penalty,
    count_consecutive_conflicts,
    find_kempe_chain,
)
from core.models.graph import ConflictGraph
from core.models.solution import ColoringResult


def _violates_same_day(
    colors: Sequence[int],
    chain: Sequence[int],
    color_a: int,
    color_b: int,
    same_day_forbidden: dict[int, frozenset[int]],
    slots_per_day: int,
) -> bool:
    chain_set = set(chain)
    for u in chain:
        forbidden = same_day_forbidden.get(u)
        if not forbidden:
            continue
        new_cu = color_b if colors[u] == color_a else color_a
        new_day = new_cu // slots_per_day
        for v in forbidden:
            if v in chain_set:
                continue
            if colors[v] // slots_per_day == new_day:
                return True
    return False


def solve_sa_kempe(
    graph: ConflictGraph,
    initial_colors: Sequence[int],
    num_slots: int | None = None,
    fixed_nodes: frozenset[int] = frozenset(),
    clique_lower_bound: int = 0,
    fractional_lower_bound: int | None = None,
    seed: int = 42,
    max_iterations: int = 5000,
    initial_temp: float = 2.0,
    min_temp: float = 1e-4,
    cooling_rate: float = 0.9985,
    reheat_patience: int = 1000,
    same_day_forbidden: dict[int, frozenset[int]] | None = None,
    slots_per_day: int = 3,
) -> ColoringResult:
    """Minimize Toronto penalty Pi(c) via Simulated Annealing with Kempe-chain moves."""
    t0 = time.perf_counter()
    n = graph.num_vertices
    if n == 0:
        return ColoringResult(
            num_slots_used=0,
            assignment={},
            clique_lower_bound=0,
            fractional_lower_bound=fractional_lower_bound,
            is_proven_optimal=True,
            toronto_penalty=0.0,
            consecutive_conflicts=0,
            solve_time_ms=0.0,
            gap=0.0,
            convergence_history=[(0, 0.0)],
        )

    colors = list(initial_colors)
    slot_pool_size = num_slots if num_slots is not None else (max(colors) + 1)
    slot_pool_size = max(slot_pool_size, max(colors) + 1, 1)

    mutable_nodes = [v for v in range(n) if v not in fixed_nodes]
    current_penalty = compute_toronto_penalty(graph, colors)
    best_colors = list(colors)
    best_penalty = current_penalty
    history: list[tuple[int, float]] = [(0, round(current_penalty, 6))]

    if slot_pool_size >= 2 and mutable_nodes and max_iterations > 0:
        rng = random.Random(seed)  # nosec B311 - deterministic optimization RNG (R4)
        temp = initial_temp
        no_improve = 0
        sample_every = max(1, max_iterations // 40)

        for it in range(1, max_iterations + 1):
            u = rng.choice(mutable_nodes)
            color_a = colors[u]
            color_b = rng.randrange(slot_pool_size)
            if color_b == color_a:
                color_b = (color_a + 1) % slot_pool_size

            chain = find_kempe_chain(
                graph, colors, u, color_a, color_b, fixed_nodes=fixed_nodes
            )
            if chain is not None and (
                same_day_forbidden is None
                or not _violates_same_day(
                    colors, chain, color_a, color_b, same_day_forbidden, slots_per_day
                )
            ):
                delta = compute_delta_penalty(graph, colors, chain, color_a, color_b)
                if delta <= 0.0 or (temp > 1e-12 and rng.random() < math.exp(-delta / temp)):
                    apply_kempe_swap(colors, chain, color_a, color_b)
                    current_penalty += delta
                    if current_penalty < best_penalty - 1e-9:
                        best_penalty = max(0.0, current_penalty)
                        best_colors = list(colors)
                        no_improve = 0
                    else:
                        no_improve += 1
                else:
                    no_improve += 1
            else:
                no_improve += 1

            temp = max(min_temp, temp * cooling_rate)
            if no_improve >= reheat_patience:
                temp = max(temp, initial_temp * 0.5)
                no_improve = 0

            if it % sample_every == 0 or it == max_iterations:
                history.append((it, round(best_penalty, 6)))

    # Recompute exact best penalty & consecutive conflicts cleanly to eliminate float drift.
    final_penalty = compute_toronto_penalty(graph, best_colors)
    consecutive = count_consecutive_conflicts(graph, best_colors)
    slots_used = len(set(best_colors))
    effective_lb = max(clique_lower_bound, fractional_lower_bound or 0)
    is_optimal = effective_lb > 0 and slots_used == effective_lb
    gap = (
        0.0
        if is_optimal or effective_lb == 0
        else max(0.0, (slots_used - effective_lb) / max(1e-9, float(slots_used)))
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    assignment = {graph.exam_ids[i]: best_colors[i] for i in range(n)}
    return ColoringResult(
        num_slots_used=slots_used,
        assignment=assignment,
        clique_lower_bound=clique_lower_bound,
        fractional_lower_bound=fractional_lower_bound,
        is_proven_optimal=is_optimal,
        toronto_penalty=final_penalty,
        consecutive_conflicts=consecutive,
        solve_time_ms=elapsed_ms,
        gap=gap,
        convergence_history=history,
    )
