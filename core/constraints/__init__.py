"""Business constraint preprocessing for F2 pre-assignment and F6 special needs."""

from core.constraints.preprocessor import (
    PreprocessedModel,
    count_hard_constraint_violations,
    preprocess_instance,
    rebalance_slots_for_rooms,
)

__all__ = [
    "PreprocessedModel",
    "count_hard_constraint_violations",
    "preprocess_instance",
    "rebalance_slots_for_rooms",
]
