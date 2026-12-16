"""Unit tests for core.parsers (Toronto, ITC 2007, Tabular CSV/Excel, R5, R6)."""

from __future__ import annotations

from pathlib import Path

import pytest
from openpyxl import Workbook

from core.parsers import (
    ParserError,
    anonymize_identifier,
    parse_enrollments_csv,
    parse_excel_workbook,
    parse_itc2007_file,
    parse_itc2007_text,
    parse_rooms_csv,
    parse_toronto_files,
    parse_toronto_texts,
)


def test_toronto_parser_and_errors(tmp_path: Path) -> None:
    crs = "0001 2\n0002 1\n"
    stu = "0001 0002\n0001\n"
    inst = parse_toronto_texts("mini", crs, stu, num_slots=10, seed=7)
    assert inst.name == "mini"
    assert len(inst.exams) == 2
    assert inst.exams[0].student_count == 2
    assert inst.exams[1].student_count == 1

    crs_p = tmp_path / "mini.crs"
    stu_p = tmp_path / "mini.stu"
    crs_p.write_text(crs, encoding="utf-8")
    stu_p.write_text(stu, encoding="utf-8")
    from_disk = parse_toronto_files(crs_p, stu_p)
    assert from_disk.name == "mini"

    with pytest.raises(ParserError):
        parse_toronto_texts("bad", "", stu)
    with pytest.raises(ParserError):
        parse_toronto_texts("bad", "0001\n", stu)
    with pytest.raises(ParserError):
        parse_toronto_texts("bad", "0001 abc\n", stu)
    with pytest.raises(ParserError):
        parse_toronto_texts("bad", "0001 -3\n", stu)
    with pytest.raises(ParserError):
        parse_toronto_texts("bad", "0001 1\n0001 2\n", stu)
    with pytest.raises(ParserError):
        parse_toronto_texts("bad", crs, "9999\n")
    with pytest.raises(ParserError):
        parse_toronto_files(tmp_path / "missing.crs", stu_p)
    with pytest.raises(ParserError):
        parse_toronto_files(crs_p, tmp_path / "missing.stu")


def test_itc2007_parser_and_errors(tmp_path: Path) -> None:
    sample = """[Exams:2]
120, 1, 2, 3
90, 2, 4
[Periods:2]
15:04:2007 09:00:00, 180, 0, 0
15:04:2007 14:00:00, 180, 0, 0
[Rooms:2]
50, 0
30, 10
[PeriodHardConstraints]
0, AFTER, 1
[RoomHardConstraints]
0, ROOM_EXCLUSIVE
"""
    inst = parse_itc2007_text("itc_mini", sample)
    assert len(inst.exams) == 2
    assert inst.exams[0].room_exclusive is True
    assert len(inst.rooms) == 2
    assert inst.num_slots == 2
    assert len(inst.hard_constraints) == 2

    p = tmp_path / "itc_mini.exam"
    p.write_text(sample, encoding="utf-8")
    assert parse_itc2007_file(p).name == "itc_mini"

    with pytest.raises(ParserError):
        parse_itc2007_file(tmp_path / "nope.exam")
    with pytest.raises(ParserError):
        parse_itc2007_text("empty", "[Periods:1]\n09:00\n")
    with pytest.raises(ParserError):
        parse_itc2007_text("bad_dur", "[Exams:1]\nabc, 1\n")
    with pytest.raises(ParserError):
        parse_itc2007_text("neg_dur", "[Exams:1]\n0, 1\n")
    with pytest.raises(ParserError):
        parse_itc2007_text("bad_room", "[Exams:1]\n60, 1\n[Rooms:1]\n-5, 0\n")
    with pytest.raises(ParserError):
        parse_itc2007_text(
            "bad_hc",
            "[Exams:1]\n60, 1\n[PeriodHardConstraints]\n0, UNKNOWN, 1\n",
        )
    with pytest.raises(ParserError):
        parse_itc2007_text(
            "bad_rc",
            "[Exams:1]\n60, 1\n[RoomHardConstraints]\n0, BAD_ROOM_RULE\n",
        )


def test_tabular_csv_excel_and_anonymization(tmp_path: Path) -> None:
    csv_enr = (
        "exam_id,student_id,course_code,duration_minutes,fixed_slot\n"
        "E1,SV001,IT101,90,0\n"
        "E1,SV002,IT101,90,\n"
    )
    exams = parse_enrollments_csv(csv_enr, anonymize=True)
    assert len(exams) == 1
    assert exams[0].fixed_slot == 0
    assert exams[0].student_ids[0] == anonymize_identifier("SV001")
    assert exams[0].student_ids[0].startswith("ANON_")

    csv_rooms = "room_id,capacity,is_accessible,building\nR101,60,true,B1\n"
    rooms = parse_rooms_csv(csv_rooms)
    assert rooms[0].is_accessible is True
    assert rooms[0].capacity == 60

    xlsx_path = tmp_path / "vju.xlsx"
    wb = Workbook()
    ws_e = wb.active
    assert ws_e is not None
    ws_e.title = "enrollments"
    ws_e.append(["exam_id", "student_id"])
    ws_e.append(["E1", "SV001"])
    ws_r = wb.create_sheet("rooms")
    ws_r.append(["room_id", "capacity"])
    ws_r.append(["R1", 40])
    wb.save(xlsx_path)

    inst = parse_excel_workbook(xlsx_path, anonymize=True)
    assert len(inst.exams) == 1
    assert len(inst.rooms) == 1

    with pytest.raises(ParserError):
        parse_enrollments_csv("")
    with pytest.raises(ParserError):
        parse_enrollments_csv("exam_id\nE1\n")
    with pytest.raises(ParserError):
        parse_enrollments_csv("exam_id,student_id\n,SV1\n")
    with pytest.raises(ParserError):
        parse_enrollments_csv("exam_id,student_id,duration_minutes\nE1,SV1,0\n")
    with pytest.raises(ParserError):
        parse_enrollments_csv("exam_id,student_id,fixed_slot\nE1,SV1,-1\n")
    with pytest.raises(ParserError):
        parse_rooms_csv("room_id,capacity\nR1,-10\n")
    with pytest.raises(ParserError):
        parse_rooms_csv("room_id,capacity\nR1,10\nR1,20\n")
    with pytest.raises(ParserError):
        parse_excel_workbook(tmp_path / "missing.xlsx")
