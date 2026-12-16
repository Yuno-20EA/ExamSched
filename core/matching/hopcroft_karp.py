"""Hopcroft-Karp maximum bipartite matching self-implemented in O(|E|sqrt(|V|)) (T3, R1)."""

from __future__ import annotations

from collections import deque
from collections.abc import Sequence

_INF = 10**18


def hopcroft_karp(
    num_left: int,
    num_right: int,
    adj_left: Sequence[Sequence[int]],
) -> dict[int, int]:
    """Find a maximum cardinality matching from left [0..num_left) to right [0..num_right)."""
    if num_left == 0 or num_right == 0:
        return {}
    if len(adj_left) != num_left:
        raise ValueError(f"Expected adj_left length {num_left}, got {len(adj_left)}")

    pair_u = [-1] * num_left
    pair_v = [-1] * num_right
    dist = [_INF] * num_left
    dist_nil = _INF

    def _bfs() -> bool:
        nonlocal dist_nil
        queue: deque[int] = deque()
        for u in range(num_left):
            if pair_u[u] == -1:
                dist[u] = 0
                queue.append(u)
            else:
                dist[u] = _INF
        dist_nil = _INF

        while queue:
            u = queue.popleft()
            if dist[u] < dist_nil:
                for v in adj_left[u]:
                    pv = pair_v[v]
                    if pv == -1:
                        if dist_nil == _INF:
                            dist_nil = dist[u] + 1
                    elif dist[pv] == _INF:
                        dist[pv] = dist[u] + 1
                        queue.append(pv)
        return dist_nil != _INF

    def _dfs(u: int) -> bool:
        for v in adj_left[u]:
            pv = pair_v[v]
            if pv == -1:
                if dist[u] + 1 == dist_nil:
                    pair_v[v] = u
                    pair_u[u] = v
                    return True
            elif dist[pv] == dist[u] + 1 and _dfs(pv):
                pair_v[v] = u
                pair_u[u] = v
                return True
        dist[u] = _INF
        return False

    while _bfs():
        for u in range(num_left):
            if pair_u[u] == -1:
                _dfs(u)

    return {u: v for u, v in enumerate(pair_u) if v != -1}
