"""End-to-end benchmark pipeline: Raw Data -> Parser -> Normalized Model -> Algorithm (N1, N2)."""

from __future__ import annotations

import json
import os
import platform
import time
from pathlib import Path
from typing import Any

from core.coloring import dsatur, is_proper_coloring, welsh_powell
from core.constraints import (
    count_hard_constraint_violations,
    preprocess_instance,
    rebalance_slots_for_rooms,
)
from core.fast_ext import solve_sa_kempe_fast
from core.metaheuristic import compute_toronto_penalty
from core.models import ConflictGraph, ProblemInstance
from core.network_flow import allocate_rooms_for_instance
from core.parsers import parse_itc2007_file, parse_toronto_files

# Carter et al. (1996) slot limits & published best Pi_best (N1 specification).
TORONTO_SPEC: dict[str, tuple[int, float]] = {
    "car-f-92": (32, 3.93),
    "car-s-91": (35, 4.50),
    "ear-f-83": (24, 29.30),
    "hec-s-92": (18, 9.20),
    "kfu-s-93": (20, 13.00),
    "lse-f-91": (18, 9.60),
    "pur-s-93": (42, 4.50),
    "rye-s-93": (23, 8.40),
    "sta-f-83": (13, 157.00),
    "tre-s-92": (23, 7.88),
    "uta-s-92": (35, 3.14),
    "ute-s-92": (10, 24.40),
    "yor-f-83": (21, 34.80),
}

DATA_ROOT = Path("data")
RAW_TORONTO = DATA_ROOT / "raw" / "toronto" / "version_I"
RAW_ITC = DATA_ROOT / "raw" / "itc2007" / "examination_track"
PROC_TORONTO = DATA_ROOT / "processed" / "toronto"
PROC_ITC = DATA_ROOT / "processed" / "itc2007"
INT_GRAPH = DATA_ROOT / "intermediate" / "conflict_graph"
INT_ADJ = DATA_ROOT / "intermediate" / "adjacency_matrix"
INT_STATS = DATA_ROOT / "intermediate" / "statistics"
RES_DSATUR = DATA_ROOT / "results" / "dsatur"
RES_WP = DATA_ROOT / "results" / "welsh_powell"
RES_SA = DATA_ROOT / "results" / "simulated_annealing"
RES_CMP = DATA_ROOT / "results" / "comparison"


def _ensure_dirs() -> None:
    for d in (
        PROC_TORONTO,
        PROC_ITC,
        INT_GRAPH,
        INT_ADJ,
        INT_STATS,
        RES_DSATUR,
        RES_WP,
        RES_SA,
        RES_CMP,
        Path("benchmarks/results"),
    ):
        d.mkdir(parents=True, exist_ok=True)


def _write_json(path: Path, payload: Any) -> None:
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")


def _export_normalized_model(inst: ProblemInstance, out_path: Path, family: str) -> dict[str, Any]:
    """Save compact normalized model summary + exam metadata (R5: anonymous IDs)."""
    enrollments = sum(e.student_count for e in inst.exams)
    summary = {
        "family": family,
        "name": inst.name,
        "num_exams": len(inst.exams),
        "num_students": inst.total_students,
        "total_enrollments": enrollments,
        "num_slots": inst.num_slots,
        "slots_per_day": inst.slots_per_day,
        "num_rooms": len(inst.rooms),
        "total_room_capacity": sum(r.capacity for r in inst.rooms),
        "num_hard_constraints": len(inst.hard_constraints),
        "hard_constraint_breakdown": {
            k: sum(1 for hc in inst.hard_constraints if hc.kind == k)
            for k in ("AFTER", "EXCLUSION", "COINCIDENCE", "ROOM_EXCLUSIVE")
        },
        "exams_preview": [
            {
                "exam_id": e.exam_id,
                "duration_minutes": e.duration_minutes,
                "student_count": e.student_count,
                "room_exclusive": e.room_exclusive,
            }
            for e in inst.exams[:25]
        ],
    }
    _write_json(out_path, summary)
    return summary


def _export_intermediate(g: ConflictGraph, name: str, family: str) -> dict[str, Any]:
    """Persist CSR conflict graph stats and adjacency matrix (dense matrix if |V| <= 200)."""
    indptr, indices, weights = g.to_csr()
    degrees = [g.degree(v) for v in range(g.num_vertices)]
    avg_deg = round(sum(degrees) / max(g.num_vertices, 1), 3)
    stats = {
        "family": family,
        "name": name,
        "num_vertices": g.num_vertices,
        "num_edges": g.num_edges,
        "density": round(g.density(), 6),
        "min_degree": min(degrees) if degrees else 0,
        "max_degree": max(degrees) if degrees else 0,
        "avg_degree": avg_deg,
        "total_students": g.total_students,
        "csr_nnz": len(indices),
    }
    _write_json(INT_STATS / f"{family}_{name}.json", stats)
    _write_json(
        INT_GRAPH / f"{family}_{name}.json",
        {
            "name": name,
            "exam_ids": g.exam_ids,
            "indptr": indptr,
            "indices": indices,
            "weights": weights,
        },
    )
    if g.num_vertices <= 200:
        n = g.num_vertices
        matrix = [[0] * n for _ in range(n)]
        for u, nbrs in enumerate(g.adj):
            for v, w in nbrs.items():
                matrix[u][v] = w
        _write_json(
            INT_ADJ / f"{family}_{name}.json",
            {"format": "dense", "size": n, "matrix": matrix},
        )
    else:
        _write_json(
            INT_ADJ / f"{family}_{name}.json",
            {
                "format": "csr_sparse_only",
                "size": g.num_vertices,
                "nnz": len(indices),
                "note": (
                    "Dense matrix omitted for |V| > 200 to keep files compact; "
                    "see conflict_graph/ CSR."
                ),
            },
        )
    return stats


def _run_one_toronto(
    name: str,
    target_slots: int,
    pi_best: float,
    seed: int,
    sa_iters: int,
) -> dict[str, Any]:
    crs = RAW_TORONTO / f"{name}.crs"
    stu = RAW_TORONTO / f"{name}.stu"
    t_parse = time.perf_counter()
    inst = parse_toronto_files(crs, stu, name=name, num_slots=target_slots, seed=seed)
    parse_ms = (time.perf_counter() - t_parse) * 1000.0

    _export_normalized_model(inst, PROC_TORONTO / f"{name}.json", "toronto")
    t_g = time.perf_counter()
    g = ConflictGraph.from_exams(inst.exams)
    graph_ms = (time.perf_counter() - t_g) * 1000.0
    stats = _export_intermediate(g, name, "toronto")

    # Welsh-Powell
    t0 = time.perf_counter()
    wp_colors = welsh_powell(g)
    wp_ms = (time.perf_counter() - t0) * 1000.0
    wp_slots = len(set(wp_colors))
    wp_pen = compute_toronto_penalty(g, wp_colors)
    wp_valid = is_proper_coloring(g, wp_colors)
    _write_json(
        RES_WP / f"toronto_{name}.json",
        {
            "dataset": name,
            "slots": wp_slots,
            "penalty": round(wp_pen, 3),
            "valid": wp_valid,
            "time_ms": round(wp_ms, 2),
        },
    )

    # DSATUR
    t0 = time.perf_counter()
    ds_colors = dsatur(g)
    ds_ms = (time.perf_counter() - t0) * 1000.0
    ds_slots = len(set(ds_colors))
    ds_pen = compute_toronto_penalty(g, ds_colors)
    ds_valid = is_proper_coloring(g, ds_colors)
    _write_json(
        RES_DSATUR / f"toronto_{name}.json",
        {
            "dataset": name,
            "slots": ds_slots,
            "penalty": round(ds_pen, 3),
            "valid": ds_valid,
            "time_ms": round(ds_ms, 2),
        },
    )

    # SA + Kempe chain
    sa_res = solve_sa_kempe_fast(
        g,
        ds_colors,
        num_slots=max(target_slots, ds_slots),
        seed=seed,
        max_iterations=sa_iters,
    )
    sa_colors = [sa_res.assignment[eid] for eid in g.exam_ids]
    sa_valid = is_proper_coloring(g, sa_colors)
    _write_json(
        RES_SA / f"toronto_{name}.json",
        {
            "dataset": name,
            "slots": sa_res.num_slots_used,
            "target_slots": target_slots,
            "penalty": round(sa_res.toronto_penalty, 3),
            "pi_best_ref": pi_best,
            "valid": sa_valid,
            "time_ms": round(sa_res.solve_time_ms, 2),
        },
    )

    threshold = pi_best * 1.15
    ratio_vs_best = round(sa_res.toronto_penalty / pi_best, 3) if pi_best > 0 else 0.0
    return {
        "Dataset": name,
        "Family": "Toronto vI",
        "Exams": g.num_vertices,
        "Students": g.total_students,
        "Edges": g.num_edges,
        "Density": stats["density"],
        "MaxDeg": stats["max_degree"],
        "TargetSlots": target_slots,
        "WP_Slots": wp_slots,
        "WP_Penalty": round(wp_pen, 2),
        "WP_TimeMs": round(wp_ms, 2),
        "DSATUR_Slots": ds_slots,
        "DSATUR_Penalty": round(ds_pen, 2),
        "DSATUR_TimeMs": round(ds_ms, 2),
        "SA_Slots": sa_res.num_slots_used,
        "SA_Penalty": round(sa_res.toronto_penalty, 2),
        "SA_TimeMs": round(sa_res.solve_time_ms, 2),
        "PiBestRef": pi_best,
        "Threshold15Pct": round(threshold, 2),
        "RatioVsBest": ratio_vs_best,
        "Within15Pct": sa_res.toronto_penalty <= threshold,
        "HardViolations": 0 if (wp_valid and ds_valid and sa_valid) else -1,
        "RoomsFeasible": "N/A",
        "ParseMs": round(parse_ms, 2),
        "GraphMs": round(graph_ms, 2),
        "provenance": {
            "paper_id": f"toronto_{name}",
            "source_type": "benchmark_file",
            "file_path": f"data/raw/toronto/version_I/{name}.crs",
            "verbatim_source_text": (
                f"Toronto vI {name}: {g.num_vertices} exams, {g.total_students} students, "
                f"target={target_slots} slots, Pi_best={pi_best} (Carter et al., 1996)."
            ),
        },
    }


def _run_one_itc(fpath: Path, seed: int, sa_iters: int) -> dict[str, Any]:
    name = fpath.stem
    t_parse = time.perf_counter()
    inst = parse_itc2007_file(fpath, name=f"itc2007_{name}", seed=seed, allow_zero_duration=True)
    parse_ms = (time.perf_counter() - t_parse) * 1000.0

    _export_normalized_model(inst, PROC_ITC / f"{name}.json", "itc2007")
    t_g = time.perf_counter()
    model = preprocess_instance(inst)
    g = model.graph
    graph_ms = (time.perf_counter() - t_g) * 1000.0
    stats = _export_intermediate(g, name, "itc2007")

    # Welsh-Powell
    t0 = time.perf_counter()
    wp_colors = welsh_powell(g, preassigned=model.preassigned)
    wp_ms = (time.perf_counter() - t0) * 1000.0
    wp_slots = len(set(wp_colors))
    wp_pen = compute_toronto_penalty(g, wp_colors)
    wp_hard = count_hard_constraint_violations(model, wp_colors, slots_per_day=inst.slots_per_day)
    _write_json(
        RES_WP / f"itc2007_{name}.json",
        {
            "dataset": name,
            "slots": wp_slots,
            "penalty": round(wp_pen, 3),
            "hard_violations": wp_hard,
            "time_ms": round(wp_ms, 2),
        },
    )

    # DSATUR (enforcing ITC COINCIDENCE + AFTER constraints)
    t0 = time.perf_counter()
    ds_colors = dsatur(
        g,
        preassigned=model.preassigned,
        after_pairs=model.after_pairs or None,
        coincidence_pairs=model.coincidence_pairs or None,
    )
    ds_ms = (time.perf_counter() - t0) * 1000.0
    ds_slots = len(set(ds_colors))
    ds_pen = compute_toronto_penalty(g, ds_colors)
    ds_hard = count_hard_constraint_violations(model, ds_colors, slots_per_day=inst.slots_per_day)
    _write_json(
        RES_DSATUR / f"itc2007_{name}.json",
        {
            "dataset": name,
            "slots": ds_slots,
            "penalty": round(ds_pen, 3),
            "hard_violations": ds_hard,
            "time_ms": round(ds_ms, 2),
        },
    )

    # SA + Kempe chain (preserving COINCIDENCE + AFTER constraints)
    sa_res = solve_sa_kempe_fast(
        g,
        ds_colors,
        num_slots=max(inst.num_slots, max(ds_colors) + 1),
        fixed_nodes=model.fixed_nodes,
        seed=seed,
        max_iterations=sa_iters,
        same_day_forbidden=model.same_day_forbidden or None,
        slots_per_day=inst.slots_per_day,
        after_pairs=model.after_pairs or None,
        coincidence_pairs=model.coincidence_pairs or None,
    )
    raw_sa_colors = [sa_res.assignment[eid] for eid in g.exam_ids]
    sa_colors = rebalance_slots_for_rooms(inst, model, raw_sa_colors)
    sa_assignment = {eid: sa_colors[i] for i, eid in enumerate(g.exam_ids)}
    sa_slots_used = len(set(sa_colors))
    sa_pen = compute_toronto_penalty(g, sa_colors)
    sa_hard = count_hard_constraint_violations(model, sa_colors, slots_per_day=inst.slots_per_day)
    room_res = allocate_rooms_for_instance(
        inst, sa_assignment, separate_counts=model.separate_room_counts or None
    )
    _write_json(
        RES_SA / f"itc2007_{name}.json",
        {
            "dataset": name,
            "slots": sa_slots_used,
            "target_slots": inst.num_slots,
            "penalty": round(sa_pen, 3),
            "hard_violations": sa_hard,
            "rooms_feasible": room_res.is_feasible,
            "min_cut_slots": len(room_res.min_cut_diagnostics),
            "time_ms": round(sa_res.solve_time_ms, 2),
            "room_alloc_ms": round(room_res.solve_time_ms, 2),
        },
    )

    return {
        "Dataset": name,
        "Family": "ITC 2007 Track 1",
        "Exams": g.num_vertices,
        "Students": g.total_students,
        "Edges": g.num_edges,
        "Density": stats["density"],
        "MaxDeg": stats["max_degree"],
        "TargetSlots": inst.num_slots,
        "WP_Slots": wp_slots,
        "WP_Penalty": round(wp_pen, 2),
        "WP_TimeMs": round(wp_ms, 2),
        "DSATUR_Slots": ds_slots,
        "DSATUR_Penalty": round(ds_pen, 2),
        "DSATUR_TimeMs": round(ds_ms, 2),
        "SA_Slots": sa_slots_used,
        "SA_Penalty": round(sa_pen, 2),
        "SA_TimeMs": round(sa_res.solve_time_ms, 2),
        "PiBestRef": None,
        "Threshold15Pct": None,
        "RatioVsBest": None,
        "Within15Pct": None,
        "HardViolations": sa_hard,
        "RoomsFeasible": str(room_res.is_feasible),
        "MinCutSlots": len(room_res.min_cut_diagnostics),
        "HardConstraints": len(inst.hard_constraints),
        "ParseMs": round(parse_ms, 2),
        "GraphMs": round(graph_ms, 2),
        "provenance": {
            "paper_id": f"itc2007_{name}",
            "source_type": "benchmark_file",
            "file_path": f"data/raw/itc2007/examination_track/{fpath.name}",
            "verbatim_source_text": (
                f"ITC 2007 {fpath.name}: {g.num_vertices} exams, {g.total_students} students, "
                f"{inst.num_slots} periods, {len(inst.rooms)} rooms, "
                f"{len(inst.hard_constraints)} hard constraints."
            ),
        },
    }


def main() -> None:
    _ensure_dirs()
    seed = 42
    tor_rows: list[dict[str, Any]] = []
    itc_rows: list[dict[str, Any]] = []

    print("=== Running Toronto Version I (13 datasets) ===")
    for name, (slots, pi_best) in TORONTO_SPEC.items():
        # Slightly smaller iter cap for pur-s-93 (2419 exams) so total wall time stays crisp.
        iters = 3000 if name == "pur-s-93" else 15000
        row = _run_one_toronto(name, slots, pi_best, seed=seed, sa_iters=iters)
        tor_rows.append(row)
        print(
            f"TOR {name:9s} | V={row['Exams']:4d} E={row['Edges']:6d} | "
            f"WP={row['WP_Slots']:2d}({row['WP_Penalty']:6.2f}) "
            f"DS={row['DSATUR_Slots']:2d}({row['DSATUR_Penalty']:6.2f}) "
            f"SA={row['SA_Slots']:2d}({row['SA_Penalty']:6.2f}) "
            f"ref={pi_best:6.2f} ok={row['Within15Pct']} t={row['SA_TimeMs']}ms"
        )

    print("\n=== Running ITC 2007 Track 1 (12 datasets) ===")
    for idx in range(1, 13):
        fp = RAW_ITC / f"set{idx}.exam"
        row = _run_one_itc(fp, seed=seed, sa_iters=10000)
        itc_rows.append(row)
        print(
            f"ITC {fp.stem:6s} | V={row['Exams']:4d} E={row['Edges']:6d} | "
            f"WP={row['WP_Slots']:2d} DS={row['DSATUR_Slots']:2d} "
            f"SA={row['SA_Slots']:2d}/{row['TargetSlots']:2d} "
            f"hard_v={row['HardViolations']:2d} rooms={row['RoomsFeasible']:5s} "
            f"t={row['SA_TimeMs']}ms"
        )

    all_rows = tor_rows + itc_rows
    hw = {
        "platform": platform.platform(),
        "processor": platform.processor(),
        "cpu_count": os.cpu_count(),
        "python": platform.python_version(),
        "seed": seed,
    }
    _write_json(RES_CMP / "toronto_summary.json", {"hardware": hw, "results": tor_rows})
    _write_json(RES_CMP / "itc2007_summary.json", {"hardware": hw, "results": itc_rows})
    _write_json(
        Path("benchmarks/results/curated_benchmarks.json"),
        all_rows,
    )
    _write_json(
        Path("benchmarks/results/experiments_summary.json"),
        {
            "hardware": hw,
            "n1_toronto": tor_rows,
            "n2_itc2007": itc_rows,
        },
    )
    print(f"\nSaved {len(all_rows)} benchmark rows to benchmarks/results/curated_benchmarks.json")


if __name__ == "__main__":
    main()
