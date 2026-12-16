"""Weighted undirected conflict graph G = (M, E) with CSR export."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

from core.models.domain import Exam


@dataclass(slots=True)
class ConflictGraph:
    """Weighted undirected conflict graph where w_uv >= 1 counts shared students."""

    exam_ids: list[str]
    id_to_idx: dict[str, int]
    adj: list[dict[int, int]]
    total_students: int

    @classmethod
    def from_exams(cls, exams: Sequence[Exam]) -> ConflictGraph:
        """Build G = (M, E) from enrolled student lists in O(sum(S(m)) + |E|)."""
        exam_ids = [e.exam_id for e in exams]
        id_to_idx = {eid: idx for idx, eid in enumerate(exam_ids)}
        if len(id_to_idx) != len(exam_ids):
            raise ValueError("Duplicate exam_id detected in exams")

        adj: list[dict[int, int]] = [{} for _ in exam_ids]
        student_exams: dict[str, list[int]] = {}
        for idx, exam in enumerate(exams):
            for sid in dict.fromkeys(exam.student_ids):
                student_exams.setdefault(sid, []).append(idx)

        for enrolled in student_exams.values():
            k = len(enrolled)
            for i in range(k):
                u = enrolled[i]
                adj_u = adj[u]
                for j in range(i + 1, k):
                    v = enrolled[j]
                    adj_u[v] = adj_u.get(v, 0) + 1
                    adj[v][u] = adj[v].get(u, 0) + 1

        return cls(
            exam_ids=exam_ids,
            id_to_idx=id_to_idx,
            adj=adj,
            total_students=len(student_exams),
        )

    @property
    def num_vertices(self) -> int:
        """Number of exam vertices |M|."""
        return len(self.exam_ids)

    @property
    def num_edges(self) -> int:
        """Number of conflict edges |E|."""
        return sum(len(neighbors) for neighbors in self.adj) // 2

    def degree(self, idx: int) -> int:
        """Unweighted degree deg(v) of vertex idx."""
        return len(self.adj[idx])

    def max_degree(self) -> int:
        """Maximum degree across all vertices (0 for empty graph)."""
        if not self.adj:
            return 0
        return max(len(neighbors) for neighbors in self.adj)

    def density(self) -> float:
        """Conflict density D = 2|E| / (|M|(|M|-1))."""
        n = self.num_vertices
        if n < 2:
            return 0.0
        return (2.0 * self.num_edges) / (n * (n - 1))

    def add_edge(self, idx_u: int, idx_v: int, weight: int = 1) -> None:
        """Add or increment an undirected edge (u, v) for F6/hard constraints."""
        if idx_u == idx_v:
            return
        self.adj[idx_u][idx_v] = self.adj[idx_u].get(idx_v, 0) + weight
        self.adj[idx_v][idx_u] = self.adj[idx_v].get(idx_u, 0) + weight

    def to_csr(self) -> tuple[list[int], list[int], list[int]]:
        """Export graph to Compressed Sparse Row (indptr, indices, weights)."""
        indptr: list[int] = [0]
        indices: list[int] = []
        weights: list[int] = []
        for neighbors in self.adj:
            for v in sorted(neighbors):
                indices.append(v)
                weights.append(neighbors[v])
            indptr.append(len(indices))
        return indptr, indices, weights
