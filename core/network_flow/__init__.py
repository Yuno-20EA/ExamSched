"""Network flow algorithms: Edmonds-Karp Max-Flow & Min-Cut diagnostics (T2)."""

from core.network_flow.edmonds_karp import (
    FlowEdge,
    FlowNetwork,
    allocate_rooms_for_instance,
    allocate_rooms_for_slot,
)

__all__ = [
    "FlowEdge",
    "FlowNetwork",
    "allocate_rooms_for_instance",
    "allocate_rooms_for_slot",
]
