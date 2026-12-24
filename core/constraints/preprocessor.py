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


def _build_comp_meta(
    n: int,
    coincidence_pairs: Sequence[tuple[int, int]],
    after_pairs: Sequence[tuple[int, int]],
) -> tuple[list[list[int]], list[list[int]], list[list[int]]]:
    parent = list(range(n))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for a, b in coincidence_pairs:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra
    comp_map: dict[int, list[int]] = {}
    for i in range(n):
        comp_map.setdefault(find(i), []).append(i)
    comps = list(comp_map.values())

    preds: list[list[int]] = [[] for _ in range(n)]
    succs: list[list[int]] = [[] for _ in range(n)]
    for a, b in after_pairs:
        preds[a].append(b)
        succs[b].append(a)
    return comps, preds, succs


def _allowed_slots(
    members: list[int],
    res: list[int],
    g: ConflictGraph,
    preds: list[list[int]],
    succs: list[list[int]],
    num_slots: int,
) -> tuple[int, int, set[int]]:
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
    return min_s, max_s, forbidden


def rebalance_slots_for_rooms(
    instance: ProblemInstance,
    model: PreprocessedModel,
    colors: Sequence[int],
) -> list[int]:
    """Move or swap exams from overloaded slots to satisfy total room capacity per slot."""
    res = list(colors)
    if not instance.rooms or instance.num_slots <= 0:
        return res

    g = model.graph
    n = g.num_vertices
    total_cap = sum(r.capacity for r in instance.rooms)
    num_slots = instance.num_slots
    exam_sizes = [e.student_count for e in instance.exams]
    comps, preds, succs = _build_comp_meta(n, model.coincidence_pairs, model.after_pairs)
    comps.sort(key=lambda m: -sum(exam_sizes[i] for i in m))

    def _overload_of(load_arr: list[int]) -> int:
        return sum(max(0, x - total_cap) for x in load_arr)

    def _run_moves_and_swaps(cur: list[int]) -> list[int]:
        out = list(cur)
        slot_load = [0] * max(num_slots, max(out, default=0) + 1)
        for i, s in enumerate(out):
            if 0 <= s < len(slot_load):
                slot_load[s] += exam_sizes[i]

        # Phase 1: Single-component moves reducing total overload (or clearing out-of-range).
        for _ in range(8):
            moved_any = False
            for members in comps:
                if any(i in model.fixed_nodes for i in members):
                    continue
                cur_s = out[members[0]]
                comp_size = sum(exam_sizes[i] for i in members)
                if cur_s < num_slots and slot_load[cur_s] <= total_cap:
                    continue
                min_s, max_s, forbidden = _allowed_slots(members, out, g, preds, succs, num_slots)
                best_s = -1
                best_key = (
                    0 if cur_s >= num_slots else max(0, slot_load[cur_s] - total_cap),
                    slot_load[cur_s] if cur_s < num_slots else 10**9,
                    cur_s,
                )
                for s in range(min_s, max_s + 1):
                    if s == cur_s or s in forbidden:
                        continue
                    cur_ov = (
                        max(0, slot_load[cur_s] - total_cap) + max(0, slot_load[s] - total_cap)
                        if cur_s < num_slots
                        else 10**9
                    )
                    new_ov = (
                        max(0, slot_load[cur_s] - comp_size - total_cap)
                        + max(0, slot_load[s] + comp_size - total_cap)
                        if cur_s < num_slots
                        else max(0, slot_load[s] + comp_size - total_cap)
                    )
                    if new_ov < cur_ov or (
                        cur_s >= num_slots and slot_load[s] + comp_size <= total_cap
                    ):
                        key = (new_ov - cur_ov, slot_load[s] + comp_size, s)
                        if (key < (0, best_key[1], best_key[2]) or best_s == -1) and (
                            best_s == -1
                            or key
                            < (
                                max(0, slot_load[cur_s] - comp_size - total_cap)
                                + max(0, slot_load[best_s] + comp_size - total_cap)
                                - cur_ov,
                                slot_load[best_s] + comp_size,
                                best_s,
                            )
                        ):
                            best_s = s
                if best_s != -1:
                    if cur_s < len(slot_load):
                        slot_load[cur_s] -= comp_size
                    slot_load[best_s] += comp_size
                    for u in members:
                        out[u] = best_s
                    moved_any = True
            if not moved_any:
                break

        # Phase 2: Pairwise swaps when any slot remains overloaded.
        if _overload_of(slot_load) > 0:
            for _ in range(4):
                swapped = False
                for i_a, ma in enumerate(comps):
                    if any(u in model.fixed_nodes for u in ma):
                        continue
                    sa = out[ma[0]]
                    if sa >= num_slots or slot_load[sa] <= total_cap:
                        continue
                    size_a = sum(exam_sizes[u] for u in ma)
                    set_a = set(ma)
                    for mb in comps[i_a + 1 :]:
                        if any(u in model.fixed_nodes for u in mb):
                            continue
                        sb = out[mb[0]]
                        if sb == sa or sb >= num_slots:
                            continue
                        size_b = sum(exam_sizes[u] for u in mb)
                        if size_a <= size_b and slot_load[sb] <= total_cap:
                            continue
                        cur_ov = max(0, slot_load[sa] - total_cap) + max(
                            0, slot_load[sb] - total_cap
                        )
                        new_ov = max(0, slot_load[sa] - size_a + size_b - total_cap) + max(
                            0, slot_load[sb] - size_b + size_a - total_cap
                        )
                        if new_ov >= cur_ov:
                            continue
                        # Verify conflict edges and AFTER constraints for both components swapped.
                        set_b = set(mb)
                        if any(nb in set_b for u in ma for nb in g.adj[u]):
                            continue
                        ok = True
                        for u in ma:
                            if any(out[nb] == sb for nb in g.adj[u] if nb not in set_a):
                                ok = False
                                break
                            if any(out[p] >= sb for p in preds[u] if p not in set_a):
                                ok = False
                                break
                            if any(out[sc] <= sb for sc in succs[u] if sc not in set_a):
                                ok = False
                                break
                        if not ok:
                            continue
                        for u in mb:
                            if any(out[nb] == sa for nb in g.adj[u] if nb not in set_b):
                                ok = False
                                break
                            if any(out[p] >= sa for p in preds[u] if p not in set_b):
                                ok = False
                                break
                            if any(out[sc] <= sa for sc in succs[u] if sc not in set_b):
                                ok = False
                                break
                        if not ok:
                            continue
                        slot_load[sa] += size_b - size_a
                        slot_load[sb] += size_a - size_b
                        for u in ma:
                            out[u] = sb
                        for u in mb:
                            out[u] = sa
                        swapped = True
                        if slot_load[sa] <= total_cap:
                            break
                if not swapped or _overload_of(slot_load) == 0:
                    break

        # Phase 2b: Kempe-chain swap from overloaded slot to underloaded slot (with COINCIDENCE).
        if _overload_of(slot_load) > 0 and not model.after_pairs:
            mates: list[list[int]] = [[] for _ in range(n)]
            for a, b in model.coincidence_pairs:
                mates[a].append(b)
                mates[b].append(a)
            for _ in range(12):
                improved = False
                for u in range(n):
                    if u in model.fixed_nodes:
                        continue
                    sa = out[u]
                    if sa >= num_slots or slot_load[sa] <= total_cap:
                        continue
                    cur_total_ov = _overload_of(slot_load)
                    for sb in range(num_slots):
                        if sb == sa or slot_load[sb] >= total_cap:
                            continue
                        chain = [u]
                        seen = {u}
                        queue_i = 0
                        blocked = False
                        while queue_i < len(chain):
                            curr = chain[queue_i]
                            queue_i += 1
                            cur_c = out[curr]
                            for mt in mates[curr]:
                                if mt not in seen:
                                    if mt in model.fixed_nodes:
                                        blocked = True
                                        break
                                    seen.add(mt)
                                    chain.append(mt)
                            if blocked:
                                break
                            target_c = sb if cur_c == sa else sa
                            for nb in g.adj[curr]:
                                if nb not in seen and out[nb] == target_c:
                                    if nb in model.fixed_nodes:
                                        blocked = True
                                        break
                                    seen.add(nb)
                                    chain.append(nb)
                            if blocked:
                                break
                        if blocked:
                            continue
                        delta_a = sum(
                            -exam_sizes[x] if out[x] == sa else exam_sizes[x] for x in chain
                        )
                        new_a = slot_load[sa] + delta_a
                        new_b = slot_load[sb] - delta_a
                        new_total_ov = (
                            cur_total_ov
                            - max(0, slot_load[sa] - total_cap)
                            - max(0, slot_load[sb] - total_cap)
                            + max(0, new_a - total_cap)
                            + max(0, new_b - total_cap)
                        )
                        if new_total_ov < cur_total_ov:
                            for x in chain:
                                out[x] = sb if out[x] == sa else sa
                            slot_load[sa] = new_a
                            slot_load[sb] = new_b
                            improved = True
                            break
                    if improved and _overload_of(slot_load) == 0:
                        break
                if not improved or _overload_of(slot_load) == 0:
                    break
        return out

    res = _run_moves_and_swaps(res)
    cur_loads = [0] * max(num_slots, max(res, default=0) + 1)
    for i, s in enumerate(res):
        if 0 <= s < len(cur_loads):
            cur_loads[s] += exam_sizes[i]
    if _overload_of(cur_loads) == 0 or model.after_pairs or model.fixed_nodes:
        return res

    # Phase 3: Saturation-first (size tie-break) capacity-aware greedy packing + repair.
    placed = [-1] * n
    pack_load = [0] * num_slots
    unplaced = list(range(len(comps)))
    ok_pack = True
    while unplaced:
        best_pos = max(
            unplaced,
            key=lambda ci: (
                len({placed[nb] for u in comps[ci] for nb in g.adj[u] if placed[nb] != -1}),
                sum(exam_sizes[u] for u in comps[ci]),
                sum(g.degree(u) for u in comps[ci]),
            ),
        )
        unplaced.remove(best_pos)
        members = comps[best_pos]
        comp_size = sum(exam_sizes[u] for u in members)
        forbidden = {placed[nb] for u in members for nb in g.adj[u] if placed[nb] != -1}
        cands = [
            s
            for s in range(num_slots)
            if s not in forbidden and pack_load[s] + comp_size <= total_cap
        ]
        if not cands:
            cands = [s for s in range(num_slots) if s not in forbidden]
        if not cands:
            ok_pack = False
            break
        best_s = min(cands, key=lambda s: (pack_load[s], s))
        pack_load[best_s] += comp_size
        for u in members:
            placed[u] = best_s
    if ok_pack:
        repaired = _run_moves_and_swaps(placed)
        rep_loads = [0] * num_slots
        for i, s in enumerate(repaired):
            rep_loads[s] += exam_sizes[i]
        if _overload_of(rep_loads) < _overload_of(cur_loads):
            res = repaired
            cur_loads = rep_loads

    if _overload_of(cur_loads) == 0:
        return res

    # Phase 4: Deterministic multi-start single-move + Kempe-swap overload search (R1, R4).
    import random

    node_comp = {u: c for c in comps for u in c}
    mates: list[list[int]] = [[] for _ in range(n)]
    for a, b in model.coincidence_pairs:
        mates[a].append(b)
        mates[b].append(a)

    best_out = list(res)
    best_ov = _overload_of(cur_loads)

    for attempt in range(12):
        if best_ov == 0:
            break
        rng = random.Random(instance.seed + attempt)
        if attempt == 0:
            out = list(res)
            loads = [0] * num_slots
            for i, s in enumerate(out):
                if 0 <= s < num_slots:
                    loads[s] += exam_sizes[i]
        else:
            out = [-1] * n
            loads = [0] * num_slots
            unp = list(range(len(comps)))
            ok_att = True
            while unp:
                bp = max(
                    unp,
                    key=lambda ci: (
                        len({out[nb] for u in comps[ci] for nb in g.adj[u] if out[nb] != -1}),
                        sum(exam_sizes[u] for u in comps[ci]),
                        sum(g.degree(u) for u in comps[ci]),
                    ),
                )
                unp.remove(bp)
                comp = comps[bp]
                csz = sum(exam_sizes[u] for u in comp)
                forb = {out[nb] for u in comp for nb in g.adj[u] if out[nb] != -1}
                cands = [s for s in range(num_slots) if s not in forb]
                if not cands:
                    ok_att = False
                    break
                bs = min(cands, key=lambda s: (loads[s], rng.random()))
                loads[bs] += csz
                for u in comp:
                    out[u] = bs
            if not ok_att:
                continue

        cur_ov = _overload_of(loads)
        for _ in range(20000):
            if cur_ov == 0:
                break
            over_nodes = [i for i in range(n) if loads[out[i]] > total_cap]
            if not over_nodes:
                break
            u = rng.randrange(n) if rng.random() < 0.5 else rng.choice(over_nodes)
            sa = out[u]
            if rng.random() < 0.55:
                comp = node_comp[u]
                cset = set(comp)
                csz = sum(exam_sizes[x] for x in comp)
                forb = {out[nb] for x in comp for nb in g.adj[x] if nb not in cset}
                cands = [s for s in range(num_slots) if s != sa and s not in forb]
                if not cands:
                    continue
                sb = rng.choice(cands)
                na, nb_l = loads[sa] - csz, loads[sb] + csz
                nov = (
                    cur_ov
                    - max(0, loads[sa] - total_cap)
                    - max(0, loads[sb] - total_cap)
                    + max(0, na - total_cap)
                    + max(0, nb_l - total_cap)
                )
                if nov <= cur_ov or (nov - cur_ov <= 60 and rng.random() < 0.08):
                    for x in comp:
                        out[x] = sb
                    loads[sa], loads[sb] = na, nb_l
                    cur_ov = nov
            else:
                sb = rng.randrange(num_slots)
                if sb == sa:
                    continue
                chain = [u]
                seen = {u}
                qi = 0
                while qi < len(chain):
                    curr = chain[qi]
                    qi += 1
                    cur_c = out[curr]
                    for mt in mates[curr]:
                        if mt not in seen:
                            seen.add(mt)
                            chain.append(mt)
                    tc = sb if cur_c == sa else sa
                    for nb in g.adj[curr]:
                        if nb not in seen and out[nb] == tc:
                            seen.add(nb)
                            chain.append(nb)
                da = sum(-exam_sizes[x] if out[x] == sa else exam_sizes[x] for x in chain)
                na, nb_l = loads[sa] + da, loads[sb] - da
                nov = (
                    cur_ov
                    - max(0, loads[sa] - total_cap)
                    - max(0, loads[sb] - total_cap)
                    + max(0, na - total_cap)
                    + max(0, nb_l - total_cap)
                )
                if nov <= cur_ov or (nov - cur_ov <= 60 and rng.random() < 0.08):
                    for x in chain:
                        out[x] = sb if out[x] == sa else sa
                    loads[sa], loads[sb] = na, nb_l
                    cur_ov = nov
        if cur_ov < best_ov:
            best_ov = cur_ov
            best_out = out
    return best_out
