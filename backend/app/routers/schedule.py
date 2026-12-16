"""Scheduling, conflict graph view, and MPP dynamic rescheduling endpoints (F1, F2, F6)."""

from __future__ import annotations

import time
from typing import Any

from fastapi import APIRouter, BackgroundTasks, HTTPException, Query

from backend.app.schemas import (
    ColoringResponse,
    PerturbationResponse,
    RescheduleMPPRequest,
    RunStatusResponse,
    ScheduleRequest,
)
from backend.app.services.run_store import (
    RunRecord,
    coloring_result_to_schema,
    run_store,
)
from core.coloring import (
    branch_and_bound_coloring,
    bron_kerbosch_pivot,
    dsatur,
    welsh_powell,
)
from core.constraints import preprocess_instance
from core.fast_ext import solve_sa_kempe_fast
from core.metaheuristic import (
    compute_toronto_penalty,
    count_consecutive_conflicts,
    solve_mpp_reschedule,
)
from core.models.solution import ColoringResult

router = APIRouter(prefix="/api/v1/runs", tags=["schedule"])


def _execute_schedule_job(record: RunRecord, req: ScheduleRequest) -> None:
    try:
        t0 = time.perf_counter()
        model = preprocess_instance(
            record.instance,
            extra_preassigned=req.preassigned_slots or None,
        )
        g = model.graph
        clique_nodes, _, _ = bron_kerbosch_pivot(g, time_limit_s=0.5, max_cliques=64)
        clique_lb = len(clique_nodes)

        if req.algorithm == "welsh_powell":
            colors = welsh_powell(g, preassigned=model.preassigned)
            res = _wrap_simple_coloring(g, colors, clique_lb, (time.perf_counter() - t0) * 1000.0)
        elif req.algorithm == "dsatur":
            colors = dsatur(g, preassigned=model.preassigned)
            res = _wrap_simple_coloring(g, colors, clique_lb, (time.perf_counter() - t0) * 1000.0)
        elif req.algorithm == "exact_bnb":
            colors, num_slots_used, clique_lb, is_opt = branch_and_bound_coloring(
                g, preassigned=model.preassigned, time_limit_s=5.0
            )
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            gap = (
                0.0
                if is_opt or clique_lb == 0
                else max(0.0, (num_slots_used - clique_lb) / max(1e-9, float(num_slots_used)))
            )
            res = ColoringResult(
                num_slots_used=num_slots_used,
                assignment={g.exam_ids[i]: colors[i] for i in range(g.num_vertices)},
                clique_lower_bound=clique_lb,
                fractional_lower_bound=None,
                is_proven_optimal=is_opt,
                toronto_penalty=compute_toronto_penalty(g, colors),
                consecutive_conflicts=count_consecutive_conflicts(g, colors),
                solve_time_ms=elapsed_ms,
                gap=gap,
                convergence_history=[(0, round(compute_toronto_penalty(g, colors), 6))],
            )
        else:
            init_colors = dsatur(g, preassigned=model.preassigned)
            num_slots = max(req.max_slots, (max(init_colors) + 1) if init_colors else 1)
            res = solve_sa_kempe_fast(
                g,
                init_colors,
                num_slots=num_slots,
                fixed_nodes=model.fixed_nodes,
                clique_lower_bound=clique_lb,
                seed=req.seed,
                max_iterations=8000,
                same_day_forbidden=model.same_day_forbidden or None,
                slots_per_day=req.slots_per_day,
            )

        record.coloring = coloring_result_to_schema(res)
        record.status = "completed"
        record.error_message = None
    except Exception as exc:  # noqa: BLE001
        record.status = "failed"
        record.error_message = str(exc)
    finally:
        run_store.save(record)


def _wrap_simple_coloring(
    g: Any, colors: list[int], clique_lb: int, elapsed_ms: float
) -> ColoringResult:
    slots_used = len(set(colors))
    is_opt = clique_lb > 0 and slots_used == clique_lb
    gap = (
        0.0
        if is_opt or clique_lb == 0
        else max(0.0, (slots_used - clique_lb) / max(1e-9, float(slots_used)))
    )
    pen = compute_toronto_penalty(g, colors)
    return ColoringResult(
        num_slots_used=slots_used,
        assignment={g.exam_ids[i]: colors[i] for i in range(g.num_vertices)},
        clique_lower_bound=clique_lb,
        fractional_lower_bound=None,
        is_proven_optimal=is_opt,
        toronto_penalty=pen,
        consecutive_conflicts=count_consecutive_conflicts(g, colors),
        solve_time_ms=elapsed_ms,
        gap=gap,
        convergence_history=[(0, round(pen, 6))],
    )


@router.post("/{run_id}/schedule", response_model=RunStatusResponse)
def schedule_exams(
    run_id: str,
    req: ScheduleRequest,
    background_tasks: BackgroundTasks,
    async_mode: bool = Query(default=False),
) -> RunStatusResponse:
    """Run graph coloring & Kempe/SA optimization (F2, F6)."""
    record = run_store.get(run_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found")

    if async_mode:
        record.status = "running"
        record.error_message = None
        run_store.save(record)
        background_tasks.add_task(_execute_schedule_job, record, req)
        return record.to_status_response()

    _execute_schedule_job(record, req)
    if record.status == "failed":
        raise HTTPException(status_code=422, detail=record.error_message or "Scheduling failed")
    return record.to_status_response()


@router.post("/{run_id}/reschedule-mpp", response_model=PerturbationResponse)
def reschedule_mpp(run_id: str, req: RescheduleMPPRequest) -> PerturbationResponse:
    """Dynamically reschedule disrupted exams/slots minimizing affected students (MPP)."""
    record = run_store.get(run_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found")
    if record.coloring is None:
        raise HTTPException(status_code=422, detail="Run must be scheduled before MPP rescheduling")

    try:
        model = preprocess_instance(record.instance)
        res = solve_mpp_reschedule(
            graph=model.graph,
            old_assignment=record.coloring.assignment,
            exams=record.instance.exams,
            disrupted_exam_ids=req.disrupted_exam_ids,
            blocked_slots=req.blocked_slots,
            fixed_nodes=model.fixed_nodes,
            num_slots=record.instance.num_slots,
            seed=req.seed,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    new_schema: ColoringResponse = coloring_result_to_schema(res.new_coloring)
    record.coloring = new_schema
    run_store.save(record)
    return PerturbationResponse(
        affected_students=res.affected_students,
        changed_exams=res.changed_exams,
        new_coloring=new_schema,
    )


@router.get("/{run_id}/graph")
def get_conflict_graph_preview(
    run_id: str,
    max_nodes: int = Query(default=60, ge=1, le=300),
    min_weight: int = Query(default=1, ge=1),
) -> dict[str, Any]:
    """Return top conflict graph nodes, edges, and clique highlight for SVG visualization."""
    record = run_store.get(run_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found")

    g = record.graph
    clique_indices, _, _ = bron_kerbosch_pivot(g, time_limit_s=0.3, max_cliques=16)
    clique_set = set(clique_indices)
    top_indices = sorted(
        range(g.num_vertices),
        key=lambda i: (i in clique_set, g.degree(i)),
        reverse=True,
    )[:max_nodes]
    selected_set = set(top_indices)
    assignment = record.coloring.assignment if record.coloring else {}

    nodes = [
        {
            "exam_id": g.exam_ids[i],
            "course_code": record.instance.exams[i].course_code,
            "student_count": record.instance.exams[i].student_count,
            "degree": g.degree(i),
            "in_clique": i in clique_set,
            "slot": assignment.get(g.exam_ids[i]),
            "fixed_slot": record.instance.exams[i].fixed_slot,
        }
        for i in top_indices
    ]
    edges = [
        {
            "source": g.exam_ids[u],
            "target": g.exam_ids[v],
            "weight": w,
        }
        for u in top_indices
        for v, w in g.adj[u].items()
        if u < v and v in selected_set and w >= min_weight
    ]
    return {
        "nodes": nodes,
        "edges": edges,
        "clique_exam_ids": [g.exam_ids[i] for i in clique_indices],
    }
