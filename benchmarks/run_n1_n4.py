"""Unified reproducible benchmark suite for N1 (Toronto), N2 (ITC 2007), N3 (Solver), N4 (VJU)."""

from __future__ import annotations

import argparse
import json
import os
import platform
import statistics
import time
from pathlib import Path
from typing import Any

from benchmarks.generator import generate_random_instance, generate_vju_synthetic
from core.coloring import bron_kerbosch_pivot, dsatur
from core.constraints import (
    count_hard_constraint_violations,
    preprocess_instance,
    rebalance_slots_for_rooms,
)
from core.exact import compute_fractional_chromatic_bound, solve_ilp_coloring
from core.fast_ext import solve_sa_kempe_fast
from core.models import ConflictGraph, ProblemInstance
from core.network_flow import allocate_rooms_for_instance
from core.parsers import parse_itc2007_file, parse_toronto_files

# Carter et al. (1996) slot limits & published best Pi_best (N1 spec table).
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


def run_n1_toronto(
    data_dir: Path,
    seed: int = 42,
    sa_iters: int = 15000,
) -> list[dict[str, Any]]:
    """Run N1 across all available Toronto .crs/.stu datasets in data/toronto/."""
    results: list[dict[str, Any]] = []
    for name, (slots, pi_best) in TORONTO_SPEC.items():
        crs = data_dir / "toronto" / f"{name}.crs"
        stu = data_dir / "toronto" / f"{name}.stu"
        if not (crs.is_file() and stu.is_file()):
            results.append({"dataset": name, "status": "missing_files"})
            continue

        inst = parse_toronto_files(crs, stu, name=name, num_slots=slots, seed=seed)
        g = ConflictGraph.from_exams(inst.exams)
        init = dsatur(g)
        sa_res = solve_sa_kempe_fast(
            g,
            init,
            num_slots=max(slots, max(init) + 1),
            seed=seed,
            max_iterations=sa_iters,
        )
        threshold = pi_best * 1.15
        results.append(
            {
                "dataset": name,
                "status": "measured",
                "num_exams": g.num_vertices,
                "num_students": g.total_students,
                "slots_used": sa_res.num_slots_used,
                "target_slots": slots,
                "toronto_penalty": round(sa_res.toronto_penalty, 3),
                "pi_best_ref": pi_best,
                "threshold_15pct": round(threshold, 2),
                "within_15pct": sa_res.toronto_penalty <= threshold,
                "solve_time_ms": round(sa_res.solve_time_ms, 2),
            }
        )
    return results


def run_n2_itc2007(
    data_dir: Path,
    seed: int = 42,
    sa_iters: int = 10000,
) -> list[dict[str, Any]]:
    """Run N2 across all available ITC 2007 Track 1 .exam files in data/itc2007/."""
    results: list[dict[str, Any]] = []
    for idx in range(1, 13):
        fname = f"exam_comp_set{idx}.exam"
        fpath = data_dir / "itc2007" / fname
        if not fpath.is_file():
            results.append({"dataset": fname, "status": "missing_files"})
            continue

        inst = parse_itc2007_file(
            fpath, name=f"itc2007_set{idx}", seed=seed, allow_zero_duration=True
        )
        model = preprocess_instance(inst)
        init = dsatur(
            model.graph,
            preassigned=model.preassigned,
            after_pairs=model.after_pairs or None,
            coincidence_pairs=model.coincidence_pairs or None,
        )
        sa_res = solve_sa_kempe_fast(
            model.graph,
            init,
            num_slots=max(inst.num_slots, max(init) + 1),
            fixed_nodes=model.fixed_nodes,
            seed=seed,
            max_iterations=sa_iters,
            same_day_forbidden=model.same_day_forbidden or None,
            slots_per_day=inst.slots_per_day,
            after_pairs=model.after_pairs or None,
            coincidence_pairs=model.coincidence_pairs or None,
        )
        raw_colors = [sa_res.assignment[eid] for eid in model.graph.exam_ids]
        colors = rebalance_slots_for_rooms(inst, model, raw_colors)
        assignment = {eid: colors[i] for i, eid in enumerate(model.graph.exam_ids)}
        hard_v = count_hard_constraint_violations(model, colors, slots_per_day=inst.slots_per_day)
        room_res = allocate_rooms_for_instance(
            inst, assignment, separate_counts=model.separate_room_counts or None
        )
        results.append(
            {
                "dataset": fname,
                "status": "measured",
                "num_exams": model.graph.num_vertices,
                "hard_violations": hard_v,
                "rooms_feasible": room_res.is_feasible,
                "zero_hard_feasible": hard_v == 0 and room_res.is_feasible,
                "solve_time_ms": round(sa_res.solve_time_ms + room_res.solve_time_ms, 2),
            }
        )
    return results


def run_n3_solver_comparison(
    instances: list[ProblemInstance],
    time_limit_s: float = 600.0,
) -> list[dict[str, Any]]:
    """Run N3 reporting all 6 mandatory metrics (slots, Pi, omega, ceil(chi_f), solver_lb, gap)."""
    rows: list[dict[str, Any]] = []
    for inst in instances:
        g = ConflictGraph.from_exams(inst.exams)
        clique_nodes, _, _ = bron_kerbosch_pivot(g, time_limit_s=1.0, max_cliques=128)
        omega = len(clique_nodes)
        frac = compute_fractional_chromatic_bound(g, max_iterations=100, time_limit_s=15.0)
        ilp = solve_ilp_coloring(g, time_limit_s=time_limit_s, solver="cpsat")
        init = dsatur(g)
        sa = solve_sa_kempe_fast(
            g,
            init,
            num_slots=ilp.num_slots_used,
            clique_lower_bound=omega,
            fractional_lower_bound=frac.ceil_chi_f,
            seed=inst.seed,
            max_iterations=4000,
        )
        rows.append(
            {
                "dataset": inst.name,
                "num_exams": g.num_vertices,
                "slots_used_ilp": ilp.num_slots_used,
                "toronto_penalty_sa": round(sa.toronto_penalty, 3),
                "clique_lb_omega": omega,
                "fractional_lb_ceil": frac.ceil_chi_f,
                "solver_lb": ilp.solver_lb,
                "gap": round(ilp.gap, 4),
                "ilp_time_ms": round(ilp.solve_time_ms, 2),
            }
        )
    return rows


def run_n4_vju_benchmark(seed: int = 42, repeats: int = 30) -> dict[str, Any]:
    """Run N4 VJU 12,000-student / 450-exam room allocation benchmark across N repeats."""
    vju_inst = generate_vju_synthetic(num_exams=450, num_students=12000, seed=seed)
    model = preprocess_instance(vju_inst)
    init = dsatur(model.graph, preassigned=model.preassigned)
    sa_res = solve_sa_kempe_fast(
        model.graph,
        init,
        num_slots=28,
        fixed_nodes=model.fixed_nodes,
        seed=seed,
        max_iterations=4000,
        same_day_forbidden=model.same_day_forbidden or None,
        slots_per_day=vju_inst.slots_per_day,
    )

    times_ms: list[float] = []
    feasible = True
    for _ in range(repeats):
        t0 = time.perf_counter()
        room_res = allocate_rooms_for_instance(
            vju_inst,
            sa_res.assignment,
            separate_counts=model.separate_room_counts or None,
        )
        times_ms.append((time.perf_counter() - t0) * 1000.0)
        feasible = feasible and room_res.is_feasible

    ordered = sorted(times_ms)
    med = statistics.median(ordered)
    iqr = 0.0
    if len(ordered) >= 4:
        q1, _, q3 = statistics.quantiles(ordered, n=4)
        iqr = q3 - q1

    return {
        "dataset": vju_inst.name,
        "num_exams": len(vju_inst.exams),
        "num_students": vju_inst.total_students,
        "slots_used": sa_res.num_slots_used,
        "repeats": repeats,
        "room_alloc_median_ms": round(med, 3),
        "room_alloc_iqr_ms": round(iqr, 3),
        "all_feasible": feasible,
        "under_5s": med < 5000.0,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Run ExamSched N1-N4 benchmark suite.")
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--repeats", type=int, default=30)
    parser.add_argument("--ilp-limit", type=float, default=600.0)
    parser.add_argument("--quick", action="store_true", help="Fast verification mode for CI")
    args = parser.parse_args()

    n1 = run_n1_toronto(args.data_dir, seed=args.seed, sa_iters=2000 if args.quick else 15000)
    n2 = run_n2_itc2007(args.data_dir, seed=args.seed, sa_iters=2000 if args.quick else 10000)

    n3_instances = [
        generate_random_instance(14, 60, seed=args.seed),
        generate_random_instance(20, 90, seed=args.seed + 1),
    ]
    n3 = run_n3_solver_comparison(
        n3_instances,
        time_limit_s=5.0 if args.quick else args.ilp_limit,
    )
    n4 = run_n4_vju_benchmark(seed=args.seed, repeats=5 if args.quick else args.repeats)

    summary = {
        "hardware": {
            "platform": platform.platform(),
            "processor": platform.processor(),
            "cpu_count": os.cpu_count(),
            "python": platform.python_version(),
        },
        "n1_toronto": n1,
        "n2_itc2007": n2,
        "n3_solver_comparison": n3,
        "n4_vju_scale": n4,
    }

    out_dir = Path("benchmarks/results")
    out_dir.mkdir(parents=True, exist_ok=True)
    json_path = out_dir / "experiments_summary.json"
    json_path.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(f"Wrote {json_path}")
    print(
        f"N4 VJU 12k/450: median={n4['room_alloc_median_ms']} ms, "
        f"feasible={n4['all_feasible']}, under_5s={n4['under_5s']}"
    )
    print(f"N3 rows: {len(n3)} | N1 measured: {sum(1 for r in n1 if r['status'] == 'measured')}/13")
    print(f"N2 measured: {sum(1 for r in n2 if r['status'] == 'measured')}/12")


if __name__ == "__main__":
    main()
