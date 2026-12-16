"""Reference ILP coloring model with clique cuts & symmetry breaking (T5, N3)."""

from __future__ import annotations

import math
import time
from dataclasses import dataclass
from typing import Literal

import highspy
from ortools.sat.python import cp_model

from core.coloring.clique import bron_kerbosch_pivot
from core.coloring.greedy import dsatur, validate_preassigned
from core.models.graph import ConflictGraph


@dataclass(slots=True, frozen=True)
class ExactColoringResult:
    """Output of reference ILP solver for comparison against heuristics (T5, M4, N3)."""

    num_slots_used: int
    assignment: dict[str, int]
    solver_lb: int
    solver_ub: int
    gap: float
    is_proven_optimal: bool
    clique_lower_bound: int
    solve_time_ms: float
    solver_name: str


def _prepare_clique_cuts(
    graph: ConflictGraph,
) -> tuple[list[list[int]], list[tuple[int, int]], int]:
    """Collect maximal cliques and any edges not covered by those cliques."""
    best_clique, maximal_cliques, _ = bron_kerbosch_pivot(
        graph, time_limit_s=1.0, max_cliques=256
    )
    cliques_ge2 = [c for c in maximal_cliques if len(c) >= 2]
    covered_edges: set[tuple[int, int]] = set()
    for clique in cliques_ge2:
        k = len(clique)
        for i in range(k):
            u = clique[i]
            for j in range(i + 1, k):
                v = clique[j]
                covered_edges.add((u, v) if u < v else (v, u))

    uncovered_edges: list[tuple[int, int]] = []
    for u in range(graph.num_vertices):
        for v in graph.adj[u]:
            if u < v and (u, v) not in covered_edges:
                uncovered_edges.append((u, v))

    return cliques_ge2, uncovered_edges, len(best_clique)


def solve_ilp_coloring(
    graph: ConflictGraph,
    preassigned: dict[int, int] | None = None,
    time_limit_s: float = 600.0,
    solver: Literal["cpsat", "highs"] = "cpsat",
) -> ExactColoringResult:
    """Solve graph coloring ILP (T5) using OR-Tools CP-SAT or HiGHS."""
    t0 = time.perf_counter()
    n = graph.num_vertices
    if n == 0:
        return ExactColoringResult(
            num_slots_used=0,
            assignment={},
            solver_lb=0,
            solver_ub=0,
            gap=0.0,
            is_proven_optimal=True,
            clique_lower_bound=0,
            solve_time_ms=0.0,
            solver_name=solver,
        )

    validate_preassigned(graph, preassigned)
    init_colors = dsatur(graph, preassigned=preassigned)
    t_max = max(init_colors) + 1
    cliques, uncovered_edges, clique_lb = _prepare_clique_cuts(graph)
    use_symmetry_breaking = not preassigned

    if solver == "cpsat":
        return _solve_cpsat(
            graph=graph,
            init_colors=init_colors,
            t_max=t_max,
            cliques=cliques,
            uncovered_edges=uncovered_edges,
            clique_lb=clique_lb,
            preassigned=preassigned or {},
            use_symmetry_breaking=use_symmetry_breaking,
            time_limit_s=time_limit_s,
            t0=t0,
        )
    return _solve_highs(
        graph=graph,
        init_colors=init_colors,
        t_max=t_max,
        cliques=cliques,
        uncovered_edges=uncovered_edges,
        clique_lb=clique_lb,
        preassigned=preassigned or {},
        use_symmetry_breaking=use_symmetry_breaking,
        time_limit_s=time_limit_s,
        t0=t0,
    )


def _solve_cpsat(
    graph: ConflictGraph,
    init_colors: list[int],
    t_max: int,
    cliques: list[list[int]],
    uncovered_edges: list[tuple[int, int]],
    clique_lb: int,
    preassigned: dict[int, int],
    use_symmetry_breaking: bool,
    time_limit_s: float,
    t0: float,
) -> ExactColoringResult:
    n = graph.num_vertices
    model = cp_model.CpModel()
    x: dict[tuple[int, int], cp_model.IntVar] = {}
    y = [model.new_bool_var(f"y_{t}") for t in range(t_max)]

    for m in range(n):
        for t in range(t_max):
            if use_symmetry_breaking and t > m:
                continue
            x[(m, t)] = model.new_bool_var(f"x_{m}_{t}")
        model.add_exactly_one(x[(m, t)] for t in range(t_max) if (m, t) in x)

    for m, fixed_t in preassigned.items():
        model.add(x[(m, fixed_t)] == 1)

    for t in range(t_max):
        for clique in cliques:
            terms = [x[(m, t)] for m in clique if (m, t) in x]
            if terms:
                model.add(sum(terms) <= y[t])
        for u, v in uncovered_edges:
            terms = [x[(m, t)] for m in (u, v) if (m, t) in x]
            if terms:
                model.add(sum(terms) <= y[t])
        for m in range(n):
            if (m, t) in x:
                model.add(x[(m, t)] <= y[t])

    if use_symmetry_breaking:
        for t in range(t_max - 1):
            model.add(y[t] >= y[t + 1])

    model.minimize(sum(y))
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = max(0.01, time_limit_s)
    solver.parameters.num_search_workers = 1
    status = solver.solve(model)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        colors = [0] * n
        for m in range(n):
            for t in range(t_max):
                if (m, t) in x and solver.value(x[(m, t)]) == 1:
                    colors[m] = t
                    break
        ub = len(set(colors))
        lb = max(clique_lb, int(math.ceil(solver.best_objective_bound - 1e-9)))
        is_opt = status == cp_model.OPTIMAL or ub == lb
    else:
        colors = list(init_colors)
        ub = len(set(colors))
        lb = clique_lb
        is_opt = ub == lb

    gap = 0.0 if is_opt else max(0.0, (ub - lb) / max(1e-9, float(ub)))
    return ExactColoringResult(
        num_slots_used=ub,
        assignment={graph.exam_ids[m]: colors[m] for m in range(n)},
        solver_lb=lb,
        solver_ub=ub,
        gap=gap,
        is_proven_optimal=is_opt,
        clique_lower_bound=clique_lb,
        solve_time_ms=elapsed_ms,
        solver_name="cpsat",
    )


def _solve_highs(
    graph: ConflictGraph,
    init_colors: list[int],
    t_max: int,
    cliques: list[list[int]],
    uncovered_edges: list[tuple[int, int]],
    clique_lb: int,
    preassigned: dict[int, int],
    use_symmetry_breaking: bool,
    time_limit_s: float,
    t0: float,
) -> ExactColoringResult:
    n = graph.num_vertices
    h = highspy.Highs()  # type: ignore[no-untyped-call]
    h.setOptionValue("output_flag", False)
    h.setOptionValue("time_limit", max(0.01, time_limit_s))
    h.setOptionValue("threads", 1)

    y: list[highspy.highs_var] = [h.addBinary(obj=1.0) for _ in range(t_max)]
    x: dict[tuple[int, int], highspy.highs_var] = {}
    for m in range(n):
        row_vars: list[highspy.highs_var] = []
        for t in range(t_max):
            if use_symmetry_breaking and t > m:
                continue
            var = h.addBinary(obj=0.0)
            x[(m, t)] = var
            row_vars.append(var)
        h.addRow(1.0, 1.0, len(row_vars), [int(v.index) for v in row_vars], [1.0] * len(row_vars))

    for m, fixed_t in preassigned.items():
        h.addConstr(x[(m, fixed_t)] == 1)

    for t in range(t_max):
        for clique in cliques:
            terms = [x[(m, t)] for m in clique if (m, t) in x]
            if terms:
                h.addConstr(sum(terms) <= y[t])
        for u, v in uncovered_edges:
            terms = [x[(m, t)] for m in (u, v) if (m, t) in x]
            if terms:
                h.addConstr(sum(terms) <= y[t])
        for m in range(n):
            if (m, t) in x:
                h.addConstr(x[(m, t)] <= y[t])

    if use_symmetry_breaking:
        for t in range(t_max - 1):
            h.addConstr(y[t] >= y[t + 1])

    h.minimize()
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    model_status = h.getModelStatus()
    sol_col = h.getSolution().col_value

    if sol_col is not None and len(sol_col) >= t_max and model_status in (
        highspy.HighsModelStatus.kOptimal,
        highspy.HighsModelStatus.kTimeLimit,
    ):
        colors = [0] * n
        for m in range(n):
            for t in range(t_max):
                if (m, t) in x:
                    var_idx = int(x[(m, t)].index)
                    if sol_col[var_idx] > 0.5:
                        colors[m] = t
                        break
        ub = len(set(colors))
        dual_bound = h.getInfo().mip_dual_bound
        lb = max(
            clique_lb,
            int(math.ceil(dual_bound - 1e-9)) if math.isfinite(dual_bound) else clique_lb,
        )
        is_opt = model_status == highspy.HighsModelStatus.kOptimal or ub == lb
    else:
        colors = list(init_colors)
        ub = len(set(colors))
        lb = clique_lb
        is_opt = ub == lb

    gap = 0.0 if is_opt else max(0.0, (ub - lb) / max(1e-9, float(ub)))
    return ExactColoringResult(
        num_slots_used=ub,
        assignment={graph.exam_ids[m]: colors[m] for m in range(n)},
        solver_lb=lb,
        solver_ub=ub,
        gap=gap,
        is_proven_optimal=is_opt,
        clique_lower_bound=clique_lb,
        solve_time_ms=elapsed_ms,
        solver_name="highs",
    )
