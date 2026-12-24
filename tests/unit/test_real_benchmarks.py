"""Regression tests against downloaded official Toronto vI & ITC 2007 Track 1 datasets."""

from __future__ import annotations

from pathlib import Path

import pytest

from core.coloring import dsatur, is_proper_coloring, welsh_powell
from core.models import ConflictGraph
from core.parsers import parse_itc2007_file, parse_toronto_files

RAW_TORONTO = Path("data/raw/toronto/version_I")
RAW_ITC = Path("data/raw/itc2007/examination_track")


@pytest.mark.skipif(
    not (RAW_TORONTO / "hec-s-92.crs").is_file(), reason="Toronto vI not downloaded"
)
def test_real_toronto_version_i_all_13_parse_and_color() -> None:
    crs_files = sorted(RAW_TORONTO.glob("*.crs"))
    assert len(crs_files) == 13
    for crs in crs_files:
        stu = RAW_TORONTO / f"{crs.stem}.stu"
        inst = parse_toronto_files(crs, stu, name=crs.stem)
        g = ConflictGraph.from_exams(inst.exams)
        assert g.num_vertices == len(inst.exams)
        if crs.stem in {"hec-s-92", "sta-f-83", "ute-s-92", "yor-f-83", "ear-f-83"}:
            assert is_proper_coloring(g, welsh_powell(g))
            assert is_proper_coloring(g, dsatur(g))


@pytest.mark.skipif(not (RAW_ITC / "set9.exam").is_file(), reason="ITC 2007 not downloaded")
def test_real_itc2007_all_12_parse_properly() -> None:
    for idx in range(1, 13):
        fp = RAW_ITC / f"set{idx}.exam"
        inst = parse_itc2007_file(fp, name=f"set{idx}", allow_zero_duration=True)
        assert len(inst.exams) > 0
        assert len(inst.rooms) > 0
        assert inst.num_slots > 0


def test_itc2007_exam_coincidence_and_zero_duration_flag() -> None:
    from core.parsers import ParserError, parse_itc2007_text

    text = (
        "[Exams:2]\n"
        "0, 1, 2\n"
        "90, 2, 3\n"
        "[Periods:2]\n"
        "09:00\n"
        "14:00\n"
        "[Rooms:1]\n"
        "20, 0\n"
        "[PeriodHardConstraints]\n"
        "0, EXAM_COINCIDENCE, 1\n"
    )
    with pytest.raises(ParserError):
        parse_itc2007_text("strict", text)
    inst = parse_itc2007_text("relaxed", text, allow_zero_duration=True)
    assert inst.exams[0].duration_minutes == 1
    assert inst.hard_constraints[0].kind == "COINCIDENCE"
