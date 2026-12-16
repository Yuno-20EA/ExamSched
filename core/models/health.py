"""Minimal health/environment check model for core."""

from dataclasses import dataclass


@dataclass(frozen=True)
class CoreStatus:
    """Represents the core engine readiness status."""

    ready: bool
    seed: int

    def summary(self) -> str:
        """Return a human-readable status string."""
        state = "ready" if self.ready else "not-ready"
        return f"ExamSched core {state} (seed={self.seed})"
