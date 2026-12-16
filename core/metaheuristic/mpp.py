"""Minimum Perturbation Problem (MPP) dynamic rescheduling (Extension 2)."""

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
from core.models.domain import Exam
from core.models.graph import ConflictGraph
from core.models.solution import ColoringResult, PerturbationResult


def _build_student_exam_map(exams: Sequence[Exam]) -> dict[str, list[int]]:
    mapping: dict[str, list[int]] = {}
    for idx, exam in enumerate(exams):
        for sid in dict.fromkeys(exam.student_ids):
            mapping.setdefault(sid, []).append(idx)
    return mapping


def _count_affected_students(
    student_exams: dict[str, list[int]],
    old_colors: Sequence[int],
    new_colors: Sequence[int],
) -> int:
    if not student_exams:
        return sum(1 for a, b in zip(old_colors, new_colors, strict=True) if a != b)
    affected = 0
    for eids in student_exams.values():
        if any(old_colors[i] != new_colors[i] for i in eids):
            affected += 1
    return affected


def solve_mpp_reschedule(
    graph: ConflictGraph,
    old_assignment: dict[str, int],
    exams: Sequence[Exam] = (),
    disrupted_exam_ids: Sequence[str] = (),
    blocked_slots: Sequence[int] = (),
    fixed_nodes: frozenset[int] = frozenset(),
    num_slots: int | None = None,
    seed: int = 42,
    max_iterations: int = 1500,
) -> PerturbationResult:
    """Dynamically reschedule after exam/slot disruptions minimizing student schedule changes."""
    t0 = time.perf_counter()
    n = graph.num_vertices
    if n == 0:
        empty_res = ColoringResult(
            num_slots_used=0,
            assignment={},
            clique_lower_bound=0,
            fractional_lower_bound=None,
            is_proven_optimal=True,
            toronto_penalty=0.0,
            consecutive_conflicts=0,
            solve_time_ms=0.0,
        )
        return PerturbationResult(affected_students=0, changed_exams=[], new_coloring=empty_res)

    old_colors = [old_assignment[eid] for eid in graph.exam_ids]
    blocked_set = set(blocked_slots)
    disrupted_set = {
        graph.id_to_idx[eid] for eid in disrupted_exam_ids if eid in graph.id_to_idx
    }
    for i, c in enumerate(old_colors):
        if c in blocked_set:
            disrupted_set.add(i)

    for fn in fixed_nodes:
        if old_colors[fn] in blocked_set:
            raise ValueError(
                f"Fixed exam {graph.exam_ids[fn]} sits on blocked slot {old_colors[fn]}"
            )

    max_old_slot = max(old_colors)
    slot_pool = max(num_slots or (max_old_slot + 2), max_old_slot + 2)
    allowed_slots = [s for s in range(slot_pool) if s not in blocked_set]
    if not allowed_slots:
        raise ValueError("All slots are blocked; no feasible rescheduling slot remains")

    # Step 1: Repair disrupted vertices greedily without touching unaffected vertices first.
    colors = list(old_colors)
    for u in sorted(disrupted_set, key=lambda idx: (-graph.degree(idx), idx)):
        if u in fixed_nodes:
            continue
        neighbor_slots = {
            colors[nb] for nb in graph.adj[u] if nb not in disrupted_set or nb < u
        }
        valid_choices = [s for s in allowed_slots if s not in neighbor_slots]
        if valid_choices:
            # Prefer original slot if valid, else lowest penalty slot.
            if old_colors[u] in valid_choices:
                colors[u] = old_colors[u]
            else:
                colors[u] = min(
                    valid_choices,
                    key=lambda s: (
                        sum(
                            w * (1 << (5 - abs(s - colors[nb])))
                            for nb, w in graph.adj[u].items()
                            if 1 <= abs(s - colors[nb]) <= 5
                        ),
                        s,
                    ),
                )
        else:
            # Expand slot pool cleanly by adding a new unblocked slot.
            new_slot = max(slot_pool, max(colors) + 1)
            while new_slot in blocked_set:
                new_slot += 1
            allowed_slots.append(new_slot)
            slot_pool = max(slot_pool, new_slot + 1)
            colors[u] = new_slot
        disrupted_set.discard(u)

    # Step 2: Perturbation-minimizing SA over Kempe chains avoiding blocked_slots.
    student_exams = _build_student_exam_map(exams)
    best_colors = list(colors)
    best_affected = _count_affected_students(student_exams, old_colors, best_colors)
    best_penalty = compute_toronto_penalty(graph, best_colors)
    best_score = best_affected * 1000.0 + best_penalty
    curr_penalty = best_penalty
    curr_score = best_score

    mutable_nodes = [v for v in range(n) if v not in fixed_nodes]
    rng = random.Random(seed)  # nosec B311 - deterministic optimization RNG (R4)
    temp = 50.0
    history: list[tuple[int, float]] = [(0, round(best_penalty, 6))]

    if len(allowed_slots) >= 2 and mutable_nodes and max_iterations > 0:
        for it in range(1, max_iterations + 1):
            u = rng.choice(mutable_nodes)
            ca = colors[u]
            cb = rng.choice(allowed_slots)
            if cb == ca:
                continue
            chain = find_kempe_chain(graph, colors, u, ca, cb, fixed_nodes=fixed_nodes)
            if chain is None:
                continue

            delta_pen = compute_delta_penalty(graph, colors, chain, ca, cb)
            apply_kempe_swap(colors, chain, ca, cb)
            new_affected = _count_affected_students(student_exams, old_colors, colors)
            new_penalty = max(0.0, curr_penalty + delta_pen)
            new_score = new_affected * 1000.0 + new_penalty
            delta_score = new_score - curr_score

            if delta_score <= 0.0 or rng.random() < math.exp(-delta_score / max(1e-6, temp)):
                curr_penalty = new_penalty
                curr_score = new_score
                if new_score < best_score - 1e-9:
                    best_score = new_score
                    best_affected = new_affected
                    best_penalty = new_penalty
                    best_colors = list(colors)
            else:
                apply_kempe_swap(colors, chain, cb, ca)

            temp = max(0.05, temp * 0.996)
            if it % max(1, max_iterations // 25) == 0:
                history.append((it, round(best_penalty, 6)))

    final_penalty = compute_toronto_penalty(graph, best_colors)
    changed_exams = [
        graph.exam_ids[i] for i in range(n) if best_colors[i] != old_colors[i]
    ]
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    new_coloring = ColoringResult(
        num_slots_used=len(set(best_colors)),
        assignment={graph.exam_ids[i]: best_colors[i] for i in range(n)},
        clique_lower_bound=0,
        fractional_lower_bound=None,
        is_proven_optimal=False,
        toronto_penalty=final_penalty,
        consecutive_conflicts=count_consecutive_conflicts(graph, best_colors),
        solve_time_ms=elapsed_ms,
        gap=0.0,
        convergence_history=history,
    )
    return PerturbationResult(
        affected_students=best_affected,
        changed_exams=changed_exams,
        new_coloring=new_coloring,
    )
