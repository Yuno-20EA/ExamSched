"""Numba @njit + CSR accelerated Kempe-Chain Simulated Annealing (T4, R8)."""

from __future__ import annotations

import math
import time
from collections.abc import Sequence

import numba
import numpy as np
from numpy.typing import NDArray

from core.coloring.greedy import _contract_coincidence
from core.metaheuristic.kempe import (
    compute_toronto_penalty,
    count_consecutive_conflicts,
)
from core.models.graph import ConflictGraph
from core.models.solution import ColoringResult


@numba.njit(cache=True)
def _xorshift64(state: int) -> int:
    x = np.uint64(state)
    x ^= x << np.uint64(13)
    x ^= x >> np.uint64(7)
    x ^= x << np.uint64(17)
    return int(x & np.uint64(0x7FFFFFFFFFFFFFFF))


@numba.njit(cache=True)
def _toronto_pi(delta: int) -> int:
    if 1 <= delta <= 5:
        return 1 << (5 - delta)
    return 0


@numba.njit(cache=True)
def _sa_kempe_kernel(
    indptr: NDArray[np.int32],
    indices: NDArray[np.int32],
    weights: NDArray[np.int32],
    sd_indptr: NDArray[np.int32],
    sd_indices: NDArray[np.int32],
    af_pred_indptr: NDArray[np.int32],
    af_pred_indices: NDArray[np.int32],
    af_succ_indptr: NDArray[np.int32],
    af_succ_indices: NDArray[np.int32],
    init_colors: NDArray[np.int32],
    mutable_nodes: NDArray[np.int32],
    fixed_mask: NDArray[np.uint8],
    slot_pool_size: int,
    total_students: int,
    slots_per_day: int,
    seed: int,
    max_iterations: int,
    initial_temp: float,
    min_temp: float,
    cooling_rate: float,
    reheat_patience: int,
    sample_every: int,
) -> tuple[NDArray[np.int32], NDArray[np.int32], NDArray[np.float64]]:
    n = len(init_colors)
    colors = init_colors.copy()
    best_colors = init_colors.copy()

    # Initial raw penalty sum (before / total_students).
    raw_pen = 0.0
    for u in range(n):
        cu = colors[u]
        for e in range(indptr[u], indptr[u + 1]):
            v = indices[e]
            if u < v:
                d = cu - colors[v]
                if d < 0:
                    d = -d
                raw_pen += weights[e] * _toronto_pi(d)

    denom = float(max(1, total_students))
    curr_penalty = raw_pen / denom
    best_penalty = curr_penalty

    max_samples = (max_iterations // max(1, sample_every)) + 2
    hist_iters = np.zeros(max_samples, dtype=np.int32)
    hist_vals = np.zeros(max_samples, dtype=np.float64)
    hist_len = 1
    hist_iters[0] = 0
    hist_vals[0] = best_penalty

    visited_stamp = np.zeros(n, dtype=np.int32)
    in_chain_stamp = np.zeros(n, dtype=np.int32)
    queue = np.empty(n, dtype=np.int32)
    chain = np.empty(n, dtype=np.int32)
    stamp = 0

    rng_state = seed if seed != 0 else 42
    num_mutable = len(mutable_nodes)
    temp = initial_temp
    no_improve = 0

    for it in range(1, max_iterations + 1):
        rng_state = _xorshift64(rng_state)
        u = mutable_nodes[rng_state % num_mutable]
        color_a = colors[u]

        rng_state = _xorshift64(rng_state)
        color_b = rng_state % slot_pool_size
        if color_b == color_a:
            color_b = (color_a + 1) % slot_pool_size

        # BFS for Kempe chain H in G[V_a U V_b].
        stamp += 1
        q_head = 0
        q_tail = 1
        c_len = 0
        queue[0] = u
        visited_stamp[u] = stamp
        aborted = False

        while q_head < q_tail:
            curr = queue[q_head]
            q_head += 1
            chain[c_len] = curr
            in_chain_stamp[curr] = stamp
            c_len += 1

            target_c = color_b if colors[curr] == color_a else color_a
            for e in range(indptr[curr], indptr[curr + 1]):
                nb = indices[e]
                if visited_stamp[nb] != stamp and colors[nb] == target_c:
                    if fixed_mask[nb] != 0:
                        aborted = True
                        break
                    visited_stamp[nb] = stamp
                    queue[q_tail] = nb
                    q_tail += 1
            if aborted:
                break

        # Check F6 same-day constraints if active.
        if not aborted and len(sd_indptr) > 1:
            for ci in range(c_len):
                cu_node = chain[ci]
                new_cu = color_b if colors[cu_node] == color_a else color_a
                new_day = new_cu // slots_per_day
                for s_e in range(sd_indptr[cu_node], sd_indptr[cu_node + 1]):
                    sd_nb = sd_indices[s_e]
                    same_day = (colors[sd_nb] // slots_per_day) == new_day
                    if in_chain_stamp[sd_nb] != stamp and same_day:
                        aborted = True
                        break
                if aborted:
                    break

        # Check ITC AFTER precedence constraints: a AFTER b requires color[a] > color[b].
        if not aborted and (len(af_pred_indptr) > 1 or len(af_succ_indptr) > 1):
            for ci in range(c_len):
                u_node = chain[ci]
                new_u = color_b if colors[u_node] == color_a else color_a
                if len(af_pred_indptr) > 1:
                    for pe in range(af_pred_indptr[u_node], af_pred_indptr[u_node + 1]):
                        pred = af_pred_indices[pe]
                        p_col = (
                            (color_b if colors[pred] == color_a else color_a)
                            if in_chain_stamp[pred] == stamp
                            else colors[pred]
                        )
                        if new_u <= p_col:
                            aborted = True
                            break
                if aborted:
                    break
                if len(af_succ_indptr) > 1:
                    for se in range(af_succ_indptr[u_node], af_succ_indptr[u_node + 1]):
                        succ = af_succ_indices[se]
                        s_col = (
                            (color_b if colors[succ] == color_a else color_a)
                            if in_chain_stamp[succ] == stamp
                            else colors[succ]
                        )
                        if s_col <= new_u:
                            aborted = True
                            break
                if aborted:
                    break

        if not aborted:
            delta_raw = 0.0
            for ci in range(c_len):
                cu_node = chain[ci]
                old_cu = colors[cu_node]
                new_cu = color_b if old_cu == color_a else color_a
                for e in range(indptr[cu_node], indptr[cu_node + 1]):
                    nb = indices[e]
                    if in_chain_stamp[nb] == stamp:
                        continue
                    cv = colors[nb]
                    d_old = old_cu - cv
                    if d_old < 0:
                        d_old = -d_old
                    d_new = new_cu - cv
                    if d_new < 0:
                        d_new = -d_new
                    delta_raw += weights[e] * (_toronto_pi(d_new) - _toronto_pi(d_old))

            delta = delta_raw / denom
            accept = delta <= 0.0
            if not accept and temp > 1e-12:
                rng_state = _xorshift64(rng_state)
                u_rand = (rng_state & 0xFFFFFFFF) / 4294967296.0
                if u_rand < math.exp(-delta / temp):
                    accept = True

            if accept:
                for ci in range(c_len):
                    cu_node = chain[ci]
                    colors[cu_node] = color_b if colors[cu_node] == color_a else color_a
                curr_penalty += delta
                if curr_penalty < best_penalty - 1e-9:
                    best_penalty = curr_penalty if curr_penalty > 0.0 else 0.0
                    for k in range(n):
                        best_colors[k] = colors[k]
                    no_improve = 0
                else:
                    no_improve += 1
            else:
                no_improve += 1
        else:
            no_improve += 1

        temp *= cooling_rate
        if temp < min_temp:
            temp = min_temp
        if no_improve >= reheat_patience:
            half_init = initial_temp * 0.5
            if half_init > temp:
                temp = half_init
            no_improve = 0

        if (it % sample_every == 0 or it == max_iterations) and hist_len < max_samples:
            hist_iters[hist_len] = it
            hist_vals[hist_len] = best_penalty
            hist_len += 1

    return best_colors, hist_iters[:hist_len], hist_vals[:hist_len]


def graph_to_csr_arrays(
    graph: ConflictGraph,
) -> tuple[NDArray[np.int32], NDArray[np.int32], NDArray[np.int32]]:
    """Convert ConflictGraph to NumPy int32 CSR arrays."""
    indptr, indices, weights = graph.to_csr()
    return (
        np.asarray(indptr, dtype=np.int32),
        np.asarray(indices, dtype=np.int32),
        np.asarray(weights, dtype=np.int32),
    )


def solve_sa_kempe_fast(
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
    after_pairs: Sequence[tuple[int, int]] | None = None,
    coincidence_pairs: Sequence[tuple[int, int]] | None = None,
) -> ColoringResult:
    """Run Numba-accelerated CSR Kempe-Chain Simulated Annealing (R8)."""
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

    if coincidence_pairs:
        s_graph, node_to_s, s_pre, s_after = _contract_coincidence(
            graph,
            {fn: initial_colors[fn] for fn in fixed_nodes},
            after_pairs,
            coincidence_pairs,
        )
        m = s_graph.num_vertices
        s_init = [0] * m
        for i in range(n):
            s_init[node_to_s[i]] = initial_colors[i]
        s_sd: dict[int, set[int]] = {}
        if same_day_forbidden:
            for u, vs in same_day_forbidden.items():
                su = node_to_s[u]
                for v in vs:
                    sv = node_to_s[v]
                    if su != sv:
                        s_sd.setdefault(su, set()).add(sv)
        s_sd_frozen = {k: frozenset(v) for k, v in s_sd.items()} if s_sd else None
        s_res = solve_sa_kempe_fast(
            s_graph,
            s_init,
            num_slots=num_slots,
            fixed_nodes=frozenset(s_pre.keys()),
            clique_lower_bound=clique_lower_bound,
            fractional_lower_bound=fractional_lower_bound,
            seed=seed,
            max_iterations=max_iterations,
            initial_temp=initial_temp,
            min_temp=min_temp,
            cooling_rate=cooling_rate,
            reheat_patience=reheat_patience,
            same_day_forbidden=s_sd_frozen,
            slots_per_day=slots_per_day,
            after_pairs=s_after or None,
        )
        expanded = [s_res.assignment[s_graph.exam_ids[node_to_s[i]]] for i in range(n)]
        final_penalty = compute_toronto_penalty(graph, expanded)
        consecutive = count_consecutive_conflicts(graph, expanded)
        slots_used = len(set(expanded))
        effective_lb = max(clique_lower_bound, fractional_lower_bound or 0)
        is_optimal = effective_lb > 0 and slots_used == effective_lb
        gap = (
            0.0
            if is_optimal or effective_lb == 0
            else max(0.0, (slots_used - effective_lb) / max(1e-9, float(slots_used)))
        )
        return ColoringResult(
            num_slots_used=slots_used,
            assignment={graph.exam_ids[i]: expanded[i] for i in range(n)},
            clique_lower_bound=clique_lower_bound,
            fractional_lower_bound=fractional_lower_bound,
            is_proven_optimal=is_optimal,
            toronto_penalty=final_penalty,
            consecutive_conflicts=consecutive,
            solve_time_ms=(time.perf_counter() - t0) * 1000.0,
            gap=gap,
            convergence_history=s_res.convergence_history,
        )

    indptr, indices, weights = graph_to_csr_arrays(graph)
    init_arr = np.asarray(initial_colors, dtype=np.int32)
    base_slots = max(num_slots if num_slots is not None else 1, int(init_arr.max()) + 1)
    slot_pool_size = max(base_slots, 1)

    fixed_mask = np.zeros(n, dtype=np.uint8)
    for fn in fixed_nodes:
        fixed_mask[fn] = 1
    mutable_nodes = np.asarray([v for v in range(n) if v not in fixed_nodes], dtype=np.int32)

    if same_day_forbidden:
        sd_indptr_list = [0]
        sd_indices_list: list[int] = []
        for u in range(n):
            for v in sorted(same_day_forbidden.get(u, ())):
                sd_indices_list.append(v)
            sd_indptr_list.append(len(sd_indices_list))
        sd_indptr = np.asarray(sd_indptr_list, dtype=np.int32)
        sd_indices = np.asarray(sd_indices_list, dtype=np.int32)
    else:
        sd_indptr = np.zeros(1, dtype=np.int32)
        sd_indices = np.zeros(0, dtype=np.int32)

    if after_pairs:
        pred_map: list[list[int]] = [[] for _ in range(n)]
        succ_map: list[list[int]] = [[] for _ in range(n)]
        for a, b in after_pairs:
            if a != b:
                pred_map[a].append(b)
                succ_map[b].append(a)
        ap_indptr, ap_idx = [0], []
        for u in range(n):
            ap_idx.extend(sorted(set(pred_map[u])))
            ap_indptr.append(len(ap_idx))
        as_indptr, as_idx = [0], []
        for u in range(n):
            as_idx.extend(sorted(set(succ_map[u])))
            as_indptr.append(len(as_idx))
        af_pred_indptr = np.asarray(ap_indptr, dtype=np.int32)
        af_pred_indices = np.asarray(ap_idx, dtype=np.int32)
        af_succ_indptr = np.asarray(as_indptr, dtype=np.int32)
        af_succ_indices = np.asarray(as_idx, dtype=np.int32)
    else:
        af_pred_indptr = np.zeros(1, dtype=np.int32)
        af_pred_indices = np.zeros(0, dtype=np.int32)
        af_succ_indptr = np.zeros(1, dtype=np.int32)
        af_succ_indices = np.zeros(0, dtype=np.int32)

    if len(mutable_nodes) == 0 or slot_pool_size < 2 or max_iterations <= 0:
        best_colors_list = list(initial_colors)
        history = [(0, round(compute_toronto_penalty(graph, best_colors_list), 6))]
    else:
        sample_every = max(1, max_iterations // 40)
        best_arr, hist_it, hist_val = _sa_kempe_kernel(
            indptr=indptr,
            indices=indices,
            weights=weights,
            sd_indptr=sd_indptr,
            sd_indices=sd_indices,
            af_pred_indptr=af_pred_indptr,
            af_pred_indices=af_pred_indices,
            af_succ_indptr=af_succ_indptr,
            af_succ_indices=af_succ_indices,
            init_colors=init_arr,
            mutable_nodes=mutable_nodes,
            fixed_mask=fixed_mask,
            slot_pool_size=slot_pool_size,
            total_students=graph.total_students,
            slots_per_day=slots_per_day,
            seed=seed,
            max_iterations=max_iterations,
            initial_temp=initial_temp,
            min_temp=min_temp,
            cooling_rate=cooling_rate,
            reheat_patience=reheat_patience,
            sample_every=sample_every,
        )
        best_colors_list = [int(x) for x in best_arr]
        history = [
            (int(it_v), round(float(val), 6))
            for it_v, val in zip(hist_it, hist_val, strict=True)
        ]

    final_penalty = compute_toronto_penalty(graph, best_colors_list)
    consecutive = count_consecutive_conflicts(graph, best_colors_list)
    slots_used = len(set(best_colors_list))
    effective_lb = max(clique_lower_bound, fractional_lower_bound or 0)
    is_optimal = effective_lb > 0 and slots_used == effective_lb
    gap = (
        0.0
        if is_optimal or effective_lb == 0
        else max(0.0, (slots_used - effective_lb) / max(1e-9, float(slots_used)))
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    assignment = {graph.exam_ids[i]: best_colors_list[i] for i in range(n)}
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
