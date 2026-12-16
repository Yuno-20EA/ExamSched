"""Unit tests for benchmarks.generator (R4 deterministic seed & N4 VJU scale)."""

from __future__ import annotations

from benchmarks.generator import (
    generate_edge_case,
    generate_random_instance,
    generate_vju_synthetic,
)
from core.models import ConflictGraph


def test_edge_cases() -> None:
    empty = generate_edge_case("empty")
    assert len(empty.exams) == 0

    zero = generate_edge_case("zero_students", n=4)
    g_zero = ConflictGraph.from_exams(zero.exams)
    assert g_zero.num_vertices == 4
    assert g_zero.num_edges == 0

    comp = generate_edge_case("complete", n=5)
    g_comp = ConflictGraph.from_exams(comp.exams)
    assert g_comp.num_edges == 10

    disc = generate_edge_case("disconnected", n=4)
    g_disc = ConflictGraph.from_exams(disc.exams)
    assert g_disc.num_edges == 2


def test_reproducible_seed_and_vju_synthetic() -> None:
    a = generate_random_instance(num_exams=15, num_students=40, seed=123)
    b = generate_random_instance(num_exams=15, num_students=40, seed=123)
    assert a == b

    vju = generate_vju_synthetic(num_exams=60, num_students=400, seed=42)
    assert len(vju.exams) == 60
    assert vju.exams[0].fixed_slot == 0
    assert len(vju.rooms) == 40
    assert len(vju.special_needs) > 0
    assert len(vju.invigilators) == 120
