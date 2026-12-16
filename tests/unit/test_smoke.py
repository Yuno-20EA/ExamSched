"""Smoke tests for core module."""

from core.models.health import CoreStatus


def test_core_status_ready() -> None:
    status = CoreStatus(ready=True, seed=42)
    assert status.summary() == "ExamSched core ready (seed=42)"


def test_core_status_not_ready() -> None:
    status = CoreStatus(ready=False, seed=0)
    assert status.summary() == "ExamSched core not-ready (seed=0)"
