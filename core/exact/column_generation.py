"""Column Generation (Mehrotra & Trick, 1996) for fractional chromatic number chi_f(G) (T6)."""

from __future__ import annotations

import math
import time
from dataclasses import dataclass

import highspy

from core.coloring.greedy import dsatur
from core.models.graph import ConflictGraph


@dataclass(slots=True, frozen=True)
class FractionalColoringResult:
    """Output of Column Generation solving the fractional coloring LP (T6, M7)."""

    chi_f: float
    ceil_chi_f: int
    rmp_objective: float
    dual_lower_bound: float
    iterations: int
    columns_generated: int
    is_exact: bool
    solve_time_ms: float


def _greedy_mwis(
    adj_masks: list[int],
    weights: list[float],
    active_mask: int,
) -> tuple[list[int], float]:
    """Fast greedy Maximum Weight Independent Set warm-start."""
    chosen: list[int] = []
    total_w = 0.0
    rem = active_mask
    while rem:
        best_v = -1
        best_score = -1.0
        tmp = rem
        while tmp:
            lsb = tmp & -tmp
            v = lsb.bit_length() - 1
            deg_in_rem = (rem & adj_masks[v]).bit_count()
            score = weights[v] / (deg_in_rem + 1.0)
            if score > best_score:
                best_score = score
                best_v = v
            tmp ^= lsb
        if best_v == -1 or weights[best_v] <= 1e-12:
            break
        chosen.append(best_v)
        total_w += weights[best_v]
        rem &= ~(adj_masks[best_v] | (1 << best_v))
    return chosen, total_w


def solve_mwis_bnb(
    graph: ConflictGraph,
    weights: list[float],
    time_limit_s: float = 1.0,
) -> tuple[list[int], float, float, bool]:
    """Solve Maximum Weight Independent Set via Branch-and-Bound.

    Returns (best_set, best_weight, valid_upper_bound_theta, completed_exhaustively).
    """
    n = graph.num_vertices
    active = [v for v in range(n) if weights[v] > 1e-9]
    if not active:
        return [], 0.0, 0.0, True

    adj_masks = [0] * n
    for u in active:
        m = 0
        for v in graph.adj[u]:
            if weights[v] > 1e-9:
                m |= 1 << v
        adj_masks[u] = m

    active_mask = 0
    for v in active:
        active_mask |= 1 << v

    best_set, best_w = _greedy_mwis(adj_masks, weights, active_mask)
    ordered_active = sorted(active, key=lambda v: (-weights[v], v))
    deadline = time.perf_counter() + time_limit_s
    timed_out = False
    max_open_ub = best_w

    def _rem_weight(mask: int) -> float:
        total = 0.0
        tmp = mask
        while tmp:
            lsb = tmp & -tmp
            total += weights[lsb.bit_length() - 1]
            tmp ^= lsb
        return total

    def _search(curr_set: list[int], curr_w: float, cand_mask: int) -> None:
        nonlocal best_set, best_w, timed_out, max_open_ub
        if timed_out:
            ub = curr_w + _rem_weight(cand_mask)
            if ub > max_open_ub:
                max_open_ub = ub
            return
        if time.perf_counter() >= deadline:
            timed_out = True
            ub = curr_w + _rem_weight(cand_mask)
            if ub > max_open_ub:
                max_open_ub = ub
            return

        if curr_w > best_w + 1e-12:
            best_w = curr_w
            best_set = list(curr_set)

        if cand_mask == 0:
            return

        ub = curr_w + _rem_weight(cand_mask)
        if ub <= best_w + 1e-9:
            return

        # Pick first candidate in descending-weight order present in cand_mask.
        chosen_v = -1
        for v in ordered_active:
            if (cand_mask >> v) & 1:
                chosen_v = v
                break

        v_bit = 1 << chosen_v
        # Branch 1: include chosen_v (drop chosen_v and all its neighbors).
        curr_set.append(chosen_v)
        _search(curr_set, curr_w + weights[chosen_v], cand_mask & ~(adj_masks[chosen_v] | v_bit))
        curr_set.pop()

        # Branch 2: exclude chosen_v.
        _search(curr_set, curr_w, cand_mask & ~v_bit)

    _search([], 0.0, active_mask)
    upper_theta = best_w if not timed_out else max(best_w, max_open_ub)
    return best_set, best_w, upper_theta, not timed_out


def compute_fractional_chromatic_bound(
    graph: ConflictGraph,
    max_iterations: int = 200,
    time_limit_s: float = 10.0,
) -> FractionalColoringResult:
    """Compute fractional chromatic number chi_f(G) via Mehrotra-Trick Column Generation."""
    t0 = time.perf_counter()
    n = graph.num_vertices
    if n == 0:
        return FractionalColoringResult(
            chi_f=0.0,
            ceil_chi_f=0,
            rmp_objective=0.0,
            dual_lower_bound=0.0,
            iterations=0,
            columns_generated=0,
            is_exact=True,
            solve_time_ms=0.0,
        )

    h = highspy.Highs()  # type: ignore[no-untyped-call]
    h.setOptionValue("output_flag", False)
    h.setOptionValue("threads", 1)

    for _ in range(n):
        h.addRow(1.0, highspy.kHighsInf, 0, [], [])

    seen_cols: set[frozenset[int]] = set()
    # Warm-start RMP with DSATUR independent sets + singletons so RMP is immediately feasible.
    dsatur_colors = dsatur(graph)
    color_classes: dict[int, list[int]] = {}
    for v, c in enumerate(dsatur_colors):
        color_classes.setdefault(c, []).append(v)

    for nodes in color_classes.values():
        col_key = frozenset(nodes)
        if col_key not in seen_cols:
            seen_cols.add(col_key)
            h.addCol(1.0, 0.0, highspy.kHighsInf, len(nodes), nodes, [1.0] * len(nodes))

    for v in range(n):
        col_key = frozenset({v})
        if col_key not in seen_cols:
            seen_cols.add(col_key)
            h.addCol(1.0, 0.0, highspy.kHighsInf, 1, [v], [1.0])

    best_dual_lb = 0.0
    rmp_obj = float(len(color_classes))
    is_exact = False
    iters = 0
    deadline = t0 + time_limit_s

    for it in range(1, max_iterations + 1):
        iters = it
        h.minimize()
        rmp_obj = float(h.getObjectiveValue())
        duals = [max(0.0, float(d)) for d in h.getSolution().row_dual]

        rem_time = deadline - time.perf_counter()
        if rem_time <= 0.0:
            break

        indep_set, theta, upper_theta, exact_pricing = solve_mwis_bnb(
            graph, duals, time_limit_s=min(1.0, rem_time)
        )
        if upper_theta > 1e-12:
            iter_lb = sum(duals) / upper_theta
            if iter_lb > best_dual_lb:
                best_dual_lb = iter_lb

        if theta <= 1.0 + 1e-7 and exact_pricing:
            is_exact = True
            best_dual_lb = max(best_dual_lb, rmp_obj)
            break

        col_key = frozenset(indep_set)
        if not indep_set or col_key in seen_cols:
            break
        seen_cols.add(col_key)
        h.addCol(
            1.0,
            0.0,
            highspy.kHighsInf,
            len(indep_set),
            indep_set,
            [1.0] * len(indep_set),
        )

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    chi_f_val = rmp_obj if is_exact else best_dual_lb
    ceil_val = int(math.ceil(chi_f_val - 1e-9))
    return FractionalColoringResult(
        chi_f=chi_f_val,
        ceil_chi_f=ceil_val,
        rmp_objective=rmp_obj,
        dual_lower_bound=best_dual_lb,
        iterations=iters,
        columns_generated=len(seen_cols),
        is_exact=is_exact,
        solve_time_ms=elapsed_ms,
    )
