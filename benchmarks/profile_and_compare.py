"""R8 Profiler & 30-run Median/IQR comparison: Pure Python SA vs Numba CSR SA & VJU <5s."""

from __future__ import annotations

import cProfile
import io
import json
import os
import platform
import pstats
import statistics
import time
from pathlib import Path

from benchmarks.generator import generate_random_instance, generate_vju_synthetic
from core.coloring import dsatur
from core.constraints import preprocess_instance
from core.fast_ext import solve_sa_kempe_fast
from core.metaheuristic import solve_sa_kempe
from core.models import ConflictGraph
from core.network_flow import allocate_rooms_for_instance
from core.parsers import parse_toronto_files


def _median_iqr(values: list[float]) -> dict[str, float]:
    ordered = sorted(values)
    med = statistics.median(ordered)
    q1, _, q3 = statistics.quantiles(ordered, n=4)
    return {"median_ms": round(med, 3), "iqr_ms": round(q3 - q1, 3), "min_ms": round(ordered[0], 3)}


def main() -> None:
    pur_crs = Path("data/toronto/pur-s-93.crs")
    pur_stu = Path("data/toronto/pur-s-93.stu")
    if pur_crs.is_file() and pur_stu.is_file():
        stress_inst = parse_toronto_files(pur_crs, pur_stu, name="pur-s-93", num_slots=42)
    else:
        # Fallback stress dataset matching pur-s-93 scale (2,419 exams, 30,032 students).
        stress_inst = generate_random_instance(
            num_exams=2419,
            num_students=30032,
            exams_per_student=4,
            num_rooms=40,
            room_capacity=120,
            num_slots=42,
            seed=42,
        )

    stress_graph = ConflictGraph.from_exams(stress_inst.exams)
    stress_init = dsatur(stress_graph)
    stress_slots = max(42, max(stress_init) + 1)

    # 1. cProfile hotspot identification on Pure Python SA (500 iterations).
    pr = cProfile.Profile()
    pr.enable()
    solve_sa_kempe(stress_graph, stress_init, num_slots=stress_slots, max_iterations=500, seed=42)
    pr.disable()
    s = io.StringIO()
    pstats.Stats(pr, stream=s).sort_stats("cumulative").print_stats(10)

    # 2. Warm-up Numba JIT before timed 30-run benchmark.
    solve_sa_kempe_fast(
        stress_graph, stress_init, num_slots=stress_slots, max_iterations=100, seed=42
    )

    # 3. 30-run comparison (Pure Python vs Numba CSR on 2,000 SA iterations).
    py_times: list[float] = []
    numba_times: list[float] = []
    for run_idx in range(30):
        t0 = time.perf_counter()
        solve_sa_kempe(
            stress_graph,
            stress_init,
            num_slots=stress_slots,
            max_iterations=2000,
            seed=42 + run_idx,
        )
        py_times.append((time.perf_counter() - t0) * 1000.0)

        t1 = time.perf_counter()
        solve_sa_kempe_fast(
            stress_graph,
            stress_init,
            num_slots=stress_slots,
            max_iterations=2000,
            seed=42 + run_idx,
        )
        numba_times.append((time.perf_counter() - t1) * 1000.0)

    # 4. N4 VJU 12,000 students / 450 exams room allocation benchmark (30 runs).
    vju_inst = generate_vju_synthetic(num_exams=450, num_students=12000, seed=42)
    vju_model = preprocess_instance(vju_inst)
    vju_init = dsatur(vju_model.graph, preassigned=vju_model.preassigned)
    vju_res = solve_sa_kempe_fast(
        vju_model.graph,
        vju_init,
        num_slots=28,
        fixed_nodes=vju_model.fixed_nodes,
        seed=42,
        max_iterations=3000,
        same_day_forbidden=vju_model.same_day_forbidden or None,
        slots_per_day=vju_inst.slots_per_day,
    )

    room_times: list[float] = []
    room_feasible = True
    for _ in range(30):
        tr0 = time.perf_counter()
        room_out = allocate_rooms_for_instance(
            vju_inst,
            vju_res.assignment,
            separate_counts=vju_model.separate_room_counts or None,
        )
        room_times.append((time.perf_counter() - tr0) * 1000.0)
        room_feasible = room_feasible and room_out.is_feasible

    py_stats = _median_iqr(py_times)
    numba_stats = _median_iqr(numba_times)
    room_stats = _median_iqr(room_times)
    speedup = py_stats["median_ms"] / max(1e-6, numba_stats["median_ms"])

    report = {
        "hardware": {
            "platform": platform.platform(),
            "processor": platform.processor(),
            "cpu_count": os.cpu_count(),
            "python": platform.python_version(),
        },
        "stress_dataset": {
            "name": stress_inst.name,
            "num_exams": stress_graph.num_vertices,
            "num_students": stress_graph.total_students,
            "num_edges": stress_graph.num_edges,
        },
        "sa_2000_iters_30_runs": {
            "pure_python": py_stats,
            "numba_csr": numba_stats,
            "speedup_factor": round(speedup, 2),
        },
        "vju_12k_450_room_allocation_30_runs": {
            **room_stats,
            "all_feasible": room_feasible,
            "under_5s_threshold": room_stats["median_ms"] < 5000.0,
        },
        "cprofile_top10": s.getvalue(),
    }

    out_dir = Path("benchmarks/results")
    out_dir.mkdir(parents=True, exist_ok=True)
    out_file = out_dir / "profiling_report.json"
    out_file.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Saved profiling report to {out_file}")
    print(f"Pure Python SA median: {py_stats['median_ms']} ms (IQR: {py_stats['iqr_ms']} ms)")
    print(f"Numba CSR SA median:  {numba_stats['median_ms']} ms (IQR: {numba_stats['iqr_ms']} ms)")
    print(f"Speedup: {speedup:.2f}x")
    print(
        f"VJU 12k/450 Room Allocation median: {room_stats['median_ms']} ms "
        f"(IQR: {room_stats['iqr_ms']} ms, feasible={room_feasible})"
    )


if __name__ == "__main__":
    main()
