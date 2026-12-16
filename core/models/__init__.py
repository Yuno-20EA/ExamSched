"""Core domain, graph, and solution models."""

from core.models.domain import (
    Exam,
    HardConstraint,
    HardConstraintKind,
    Invigilator,
    ProblemInstance,
    Room,
    StudentSpecialNeed,
)
from core.models.graph import ConflictGraph
from core.models.health import CoreStatus
from core.models.solution import (
    ColoringResult,
    GraphStats,
    InvigilatorAssignmentItem,
    InvigilatorAssignmentResult,
    MinCutDiagnostic,
    PerturbationResult,
    RoomAllocationResult,
    RoomAssignmentItem,
)

__all__ = [
    "ColoringResult",
    "ConflictGraph",
    "CoreStatus",
    "Exam",
    "GraphStats",
    "HardConstraint",
    "HardConstraintKind",
    "Invigilator",
    "InvigilatorAssignmentItem",
    "InvigilatorAssignmentResult",
    "MinCutDiagnostic",
    "PerturbationResult",
    "ProblemInstance",
    "Room",
    "RoomAllocationResult",
    "RoomAssignmentItem",
    "StudentSpecialNeed",
]
