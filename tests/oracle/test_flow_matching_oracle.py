"""Oracle tests (R3, TASK-20): 50 random graphs comparing Flow & Matching vs NetworkX."""

from __future__ import annotations

import random

import networkx as nx

from core.matching import hopcroft_karp
from core.network_flow import FlowNetwork


def test_50_random_flow_networks_zero_error_against_networkx() -> None:
    """Verify 0 max-flow error across 50 random directed capacitated networks."""
    for idx in range(50):
        rng = random.Random(2000 + idx)
        n = 4 + (idx % 12)
        source, sink = 0, n - 1
        net = FlowNetwork(n)
        g_nx: nx.DiGraph[int] = nx.DiGraph()
        g_nx.add_nodes_from(range(n))

        for u in range(n - 1):
            for v in range(1, n):
                if u != v and rng.random() < 0.45:
                    cap = rng.randint(1, 25)
                    net.add_edge(u, v, cap)
                    if g_nx.has_edge(u, v):
                        g_nx[u][v]["capacity"] += cap
                    else:
                        g_nx.add_edge(u, v, capacity=cap)

        our_flow, s_star = net.edmonds_karp(source, sink)
        nx_flow = int(nx.maximum_flow_value(g_nx, source, sink))
        assert our_flow == nx_flow

        # Verify Min-Cut capacity equals max flow.
        cut_cap = sum(
            data["capacity"]
            for u, v, data in g_nx.edges(data=True)
            if u in s_star and v not in s_star
        )
        assert cut_cap == our_flow


def test_50_random_bipartite_graphs_zero_error_against_networkx() -> None:
    """Verify 0 matching-cardinality error across 50 random bipartite graphs."""
    for idx in range(50):
        rng = random.Random(3000 + idx)
        n_left = 3 + (idx % 10)
        n_right = 3 + ((idx * 3) % 10)
        adj_left: list[list[int]] = [[] for _ in range(n_left)]
        g_nx: nx.Graph[str] = nx.Graph()
        left_nodes = [f"L{u}" for u in range(n_left)]
        right_nodes = [f"R{v}" for v in range(n_right)]
        g_nx.add_nodes_from(left_nodes, bipartite=0)
        g_nx.add_nodes_from(right_nodes, bipartite=1)

        for u in range(n_left):
            for v in range(n_right):
                if rng.random() < 0.4:
                    adj_left[u].append(v)
                    g_nx.add_edge(left_nodes[u], right_nodes[v])

        our_match = hopcroft_karp(n_left, n_right, adj_left)
        # Validate matching edges & injectivity.
        assert len(set(our_match.values())) == len(our_match)
        for u, v in our_match.items():
            assert v in adj_left[u]

        nx_match = nx.bipartite.maximum_matching(g_nx, top_nodes=left_nodes)
        nx_size = sum(1 for u in left_nodes if u in nx_match)
        assert len(our_match) == nx_size
