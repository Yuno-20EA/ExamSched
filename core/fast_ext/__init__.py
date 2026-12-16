"""High-performance CSR + Numba acceleration kernels (R8)."""

from core.fast_ext.csr_sa import graph_to_csr_arrays, solve_sa_kempe_fast

__all__ = ["graph_to_csr_arrays", "solve_sa_kempe_fast"]
