"""Constraint preprocessor for F2 pre-assignment, F6 special needs, and ITC hard constraints."""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass, field

from core.coloring.greedy import validate_preassigned
from core.models.domain import ProblemInstance
from core.models.graph import ConflictGraph


@dataclass(slots=True)
class PreprocessedModel:
    """Graph and flow metadata after applying F2 pre-assignments & F6 special needs."""

    graph: ConflictGraph
    preassigned: dict[int, int]
    fixed_nodes: frozenset[int]
    separate_room_counts: dict[str, int]
    effective_durations: dict[str, int]
    same_day_forbidden: dict[int, frozenset[int]]
    after_pairs: list[tuple[int, int]] = field(default_factory=list)
    coincidence_pairs: list[tuple[int, int]] = field(default_factory=list)


def preprocess_instance(
    instance: ProblemInstance,
    extra_preassigned: dict[str, int] | None = None,
) -> PreprocessedModel:
    """Transform F2 pre-assignments, F6 special needs, and ITC H1-H5 into graph & flow rules."""
    graph = ConflictGraph.from_exams(instance.exams)

    # 1. F2: Merge exam.fixed_slot with extra_preassigned overrides and validate.
    preassigned: dict[int, int] = {}
    for idx, exam in enumerate(instance.exams):
        if exam.fixed_slot is not None:
            if exam.fixed_slot >= instance.num_slots:
                raise ValueError(
                    f"Exam {exam.exam_id} fixed_slot={exam.fixed_slot} "
                    f"exceeds num_slots={instance.num_slots}"
                )
            preassigned[idx] = exam.fixed_slot

    if extra_preassigned:
        for eid, slot in extra_preassigned.items():
            if eid not in graph.id_to_idx:
                raise ValueError(f"Unknown exam_id in preassigned_slots: {eid!r}")
            if slot < 0 or slot >= instance.num_slots:
                raise ValueError(
                    f"Preassigned slot {slot} for {eid} out of [0, {instance.num_slots})"
                )
            preassigned[graph.id_to_idx[eid]] = slot

    # 2. Apply ITC binary period constraints into conflict structure before preassign validation.
    after_pairs: list[tuple[int, int]] = []
    coincidence_pairs: list[tuple[int, int]] = []
    for hc in instance.hard_constraints:
        if hc.exam_a not in graph.id_to_idx:
            continue
        idx_a = graph.id_to_idx[hc.exam_a]
        if hc.exam_b is None or hc.exam_b not in graph.id_to_idx:
            continue
        idx_b = graph.id_to_idx[hc.exam_b]
        if hc.kind == "EXCLUSION":
            graph.add_edge(idx_a, idx_b, weight=1)
        elif hc.kind == "AFTER":
            graph.add_edge(idx_a, idx_b, weight=1)
            after_pairs.append((idx_a, idx_b))
        elif hc.kind == "COINCIDENCE":
            coincidence_pairs.append((idx_a, idx_b))

    validate_preassigned(graph, preassigned)

    # 3. F6: Integrate student special needs directly into graph & flow parameters.
    needs_by_sid = {sn.student_id: sn for sn in instance.special_needs}
    separate_room_counts: dict[str, int] = {}
    effective_durations: dict[str, int] = {}
    same_day_map: dict[int, set[int]] = {}
    no_same_day_student_exams: dict[str, list[int]] = {}

    for idx, exam in enumerate(instance.exams):
        max_extra = 0.0
        sep_count = 0
        for sid in dict.fromkeys(exam.student_ids):
            sn = needs_by_sid.get(sid)
            if sn is None:
                continue
            if sn.needs_separate_room:
                sep_count += 1
            if sn.extra_time_ratio > max_extra:
                max_extra = sn.extra_time_ratio
            if sn.no_two_exams_same_day:
                no_same_day_student_exams.setdefault(sid, []).append(idx)

        if sep_count > 0:
            separate_room_counts[exam.exam_id] = sep_count
        effective_durations[exam.exam_id] = math.ceil(exam.duration_minutes * (1.0 + max_extra))

    for eids in no_same_day_student_exams.values():
        k = len(eids)
        for i in range(k):
            u = eids[i]
            for j in range(i + 1, k):
                v = eids[j]
                same_day_map.setdefault(u, set()).add(v)
                same_day_map.setdefault(v, set()).add(u)
                # Ensure conflict graph also treats them as hard conflicts if not already linked.
                if v not in graph.adj[u]:
                    graph.add_edge(u, v, weight=1)

    same_day_forbidden = {u: frozenset(vs) for u, vs in same_day_map.items()}
    return PreprocessedModel(
        graph=graph,
        preassigned=preassigned,
        fixed_nodes=frozenset(preassigned),
        separate_room_counts=separate_room_counts,
        effective_durations=effective_durations,
        same_day_forbidden=same_day_forbidden,
        after_pairs=after_pairs,
        coincidence_pairs=coincidence_pairs,
    )


def count_hard_constraint_violations(
    model: PreprocessedModel,
    colors: Sequence[int],
    slots_per_day: int = 3,
) -> int:
    """Count hard violations (conflicts, preassigned, same-day F6, AFTER, COINCIDENCE)."""
    violations = 0
    g = model.graph
    for u in range(g.num_vertices):
        cu = colors[u]
        for v in g.adj[u]:
            if u < v and cu == colors[v]:
                violations += 1
    for u, fixed_slot in model.preassigned.items():
        if colors[u] != fixed_slot:
            violations += 1
    for u, forbidden in model.same_day_forbidden.items():
        day_u = colors[u] // slots_per_day
        for v in forbidden:
            if u < v and colors[v] // slots_per_day == day_u:
                violations += 1
    for idx_a, idx_b in model.after_pairs:
        if colors[idx_a] <= colors[idx_b]:
            violations += 1
    for idx_a, idx_b in model.coincidence_pairs:
        if colors[idx_a] != colors[idx_b]:
            violations += 1
    return violations


def rebalance_slots_for_rooms(
    instance: ProblemInstance,
    model: PreprocessedModel,
    colors: Sequence[int],
) -> list[int]:
    """Move exams from overloaded slots to feasible slots with room capacity headroom."""
    res = list(colors)
    if not instance.rooms or instance.num_slots <= 0:
        return res

    g = model.graph
    n = g.num_vertices
    total_cap = sum(r.capacity for r in instance.rooms)
    num_slots = instance.num_slots
    exam_sizes = [e.student_count for e in instance.exams]

    # Build coincidence components so moves keep COINCIDENCE invariant intact.
    parent = list(range(n))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for a, b in model.coincidence_pairs:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra
    comps: dict[int, list[int]] = {}
    for i in range(n):
        comps.setdefault(find(i), []).append(i)

    slot_load = [0] * max(num_slots, max(res, default=0) + 1)
    for i, s in enumerate(res):
        if 0 <= s < len(slot_load):
            slot_load[s] += exam_sizes[i]

    preds: list[list[int]] = [[] for _ in range(n)]
    succs: list[list[int]] = [[] for _ in range(n)]
    for a, b in model.after_pairs:
        preds[a].append(b)
        succs[b].append(a)

    for _ in range(4):
        moved_any = False
        for members in sorted(comps.values(), key=lambda m: -sum(exam_sizes[i] for i in m)):
            if any(i in model.fixed_nodes for i in members):
                continue
            cur_s = res[members[0]]
            comp_size = sum(exam_sizes[i] for i in members)
            if cur_s < num_slots and slot_load[cur_s] <= total_cap:
                continue
            member_set = set(members)
            forbidden: set[int] = set()
            min_s = 0
            max_s = num_slots - 1
            for u in members:
                for nb in g.adj[u]:
                    if nb not in member_set:
                        forbidden.add(res[nb])
                for p in preds[u]:
                    if p not in member_set and res[p] + 1 > min_s:
                        min_s = res[p] + 1
                for sc in succs[u]:
                    if sc not in member_set and res[sc] - 1 < max_s:
                        max_s = res[sc] - 1
            candidates = [
                s
                for s in range(min_s, max_s + 1)
                if s != cur_s and s not in forbidden and slot_load[s] + comp_size <= total_cap
            ]
            if not candidates:
                continue
            best_s = min(candidates, key=lambda s: (slot_load[s], s))
            slot_load[cur_s] -= comp_size
            slot_load[best_s] += comp_size
            for u in members:
                res[u] = best_s
            moved_any = True
        if not moved_any:
            break
    return res
