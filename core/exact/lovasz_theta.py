"""Lovasz Theta function theta(G-bar) via dual eigenvalue SDP optimization (Extension 1)."""

from __future__ import annotations

import time
from dataclasses import dataclass

import numpy as np

from core.models.graph import ConflictGraph


@dataclass(slots=True, frozen=True)
class LovaszThetaResult:
    """Result of Lovasz Sandwich bound computation: omega(G) <= theta(G_bar) <= chi_f(G)."""

    theta_complement: float
    iterations: int
    solve_time_ms: float


def compute_lovasz_theta_complement(
    graph: ConflictGraph,
    max_iterations: int = 500,
) -> LovaszThetaResult:
    """Approximate vartheta(overline{G}) = min lambda_max(A) with A_ii=1, A_ij=1 for ij in E(G).

    Uses LogSumExp smooth convex approximation + Adam with decaying temperature and step size.
    """
    t0 = time.perf_counter()
    n = graph.num_vertices
    if n == 0:
        return LovaszThetaResult(theta_complement=0.0, iterations=0, solve_time_ms=0.0)
    if graph.num_edges == 0:
        return LovaszThetaResult(theta_complement=1.0, iterations=0, solve_time_ms=0.0)

    free_pairs: list[tuple[int, int]] = [
        (i, j)
        for i in range(n)
        for j in range(i + 1, n)
        if j not in graph.adj[i]
    ]
    if not free_pairs:
        # Complete graph K_n: A = J -> lambda_max = n.
        return LovaszThetaResult(
            theta_complement=float(n),
            iterations=0,
            solve_time_ms=(time.perf_counter() - t0) * 1000.0,
        )

    num_free = len(free_pairs)
    x = np.zeros(num_free, dtype=np.float64)
    m = np.zeros(num_free, dtype=np.float64)
    v = np.zeros(num_free, dtype=np.float64)
    best_lambda = float(n)
    a_mat = np.ones((n, n), dtype=np.float64)

    for t in range(1, max_iterations + 1):
        for idx, (i, j) in enumerate(free_pairs):
            val = float(x[idx])
            a_mat[i, j] = val
            a_mat[j, i] = val

        eigvals, eigvecs = np.linalg.eigh(a_mat)
        lam_max = float(eigvals[-1])
        if lam_max < best_lambda:
            best_lambda = lam_max

        tau = max(1e-5, 0.05 * (0.985**t))
        ex = np.exp((eigvals - lam_max) / tau)
        probs = ex / np.sum(ex)
        grad_mat = (eigvecs * probs) @ eigvecs.T
        grad = np.array([2.0 * grad_mat[i, j] for i, j in free_pairs], dtype=np.float64)

        m = 0.9 * m + 0.1 * grad
        v = 0.999 * v + 0.001 * (grad * grad)
        m_hat = m / (1.0 - 0.9**t)
        v_hat = v / (1.0 - 0.999**t)
        lr = 0.1 * (0.992**t)
        x -= lr * m_hat / (np.sqrt(v_hat) + 1e-8)

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return LovaszThetaResult(
        theta_complement=best_lambda,
        iterations=max_iterations,
        solve_time_ms=elapsed_ms,
    )
