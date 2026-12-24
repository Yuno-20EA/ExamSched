"""Create 2 standalone verification datasets for direct upload testing in the ExamSched app."""

from __future__ import annotations

import csv
import json
import shutil
from collections.abc import Sequence
from pathlib import Path

from core.models import Exam, Invigilator, Room
from core.parsers import parse_itc2007_file, parse_toronto_files


def _write_csv_bundle(
    out_dir: Path,
    prefix: str,
    inst_exams: Sequence[Exam],
    inst_rooms: Sequence[Room],
) -> None:
    enr_path = out_dir / f"{prefix}_enrollments.csv"
    with enr_path.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["exam_id", "student_id", "course_code", "course_name", "duration_minutes"])
        for ex in inst_exams:
            for sid in ex.student_ids:
                w.writerow([ex.exam_id, sid, ex.course_code, ex.course_name, ex.duration_minutes])

    room_path = out_dir / f"{prefix}_rooms.csv"
    with room_path.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["room_id", "name", "capacity", "is_accessible", "building"])
        for r in inst_rooms:
            w.writerow([r.room_id, r.name, r.capacity, str(r.is_accessible).lower(), r.building])


def _make_default_invigilators(count: int) -> list[Invigilator]:
    return [
        Invigilator(
            invigilator_id=f"LEC_{i:02d}",
            name=f"Giang vien {i:02d}",
            min_shifts=0,
            max_shifts=15,
        )
        for i in range(count)
    ]


def build_samples() -> None:
    root = Path("data/app_samples")
    # 1. Toronto HEC92 (official Version I)
    hec_dir = root / "toronto_hec92"
    hec_dir.mkdir(parents=True, exist_ok=True)
    src_crs = Path("data/raw/toronto/version_I/hec-s-92.crs")
    src_stu = Path("data/raw/toronto/version_I/hec-s-92.stu")
    shutil.copy2(src_crs, hec_dir / "hec-s-92.crs")
    shutil.copy2(src_stu, hec_dir / "hec-s-92.stu")

    hec_inst = parse_toronto_files(src_crs, src_stu, name="toronto_hec92", num_slots=18, seed=42)
    # Attach realistic rooms for full 3D room & Edmonds-Karp verification in the app.
    hec_rooms = [
        Room(
            room_id=f"R{i+1:02d}",
            name=f"Phong thi A{i+1:02d}",
            capacity=cap,
            is_accessible=(i < 3),
            building="Nha A" if i < 10 else "Nha B",
        )
        for i, cap in enumerate(
            [200, 180, 160, 150, 140, 120, 120, 100, 100, 90,
             90, 80, 80, 70, 70, 60, 60, 50, 50, 40]
        )
    ]
    hec_invs = _make_default_invigilators(30)
    _write_csv_bundle(hec_dir, "hec-s-92", hec_inst.exams, hec_rooms)
    hec_json = {
        "name": "Toronto Benchmark — HEC-S-92 (Version I)",
        "num_slots": 18,
        "slots_per_day": 2,
        "seed": 42,
        "anonymize": False,
        "exams": [
            {
                "exam_id": e.exam_id,
                "course_code": e.course_code,
                "course_name": e.course_name,
                "duration_minutes": e.duration_minutes,
                "student_ids": list(e.student_ids),
                "room_exclusive": e.room_exclusive,
            }
            for e in hec_inst.exams
        ],
        "rooms": [
            {
                "room_id": r.room_id,
                "name": r.name,
                "capacity": r.capacity,
                "is_accessible": r.is_accessible,
                "building": r.building,
            }
            for r in hec_rooms
        ],
        "invigilators": [
            {
                "invigilator_id": inv.invigilator_id,
                "name": inv.name,
                "unavailable_slots": [],
                "taught_exam_ids": [],
                "min_shifts": inv.min_shifts,
                "max_shifts": inv.max_shifts,
            }
            for inv in hec_invs
        ],
    }
    (hec_dir / "hec-s-92_app.json").write_text(
        json.dumps(hec_json, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    # 2. ITC 2007 Track 1 — set9.exam (compact 169 exams, 25 periods, 3 rooms)
    itc_dir = root / "itc2007_set9"
    itc_dir.mkdir(parents=True, exist_ok=True)
    src_itc = Path("data/raw/itc2007/examination_track/set9.exam")
    shutil.copy2(src_itc, itc_dir / "set9.exam")

    itc_inst = parse_itc2007_file(src_itc, name="itc2007_set9", seed=42, allow_zero_duration=True)
    itc_invs = _make_default_invigilators(25)
    _write_csv_bundle(itc_dir, "set9", itc_inst.exams, itc_inst.rooms)
    itc_json = {
        "name": "ITC 2007 Track 1 — Set 9",
        "num_slots": itc_inst.num_slots,
        "slots_per_day": itc_inst.slots_per_day,
        "seed": 42,
        "anonymize": False,
        "exams": [
            {
                "exam_id": e.exam_id,
                "course_code": e.course_code,
                "course_name": e.course_name,
                "duration_minutes": e.duration_minutes,
                "student_ids": list(e.student_ids),
                "room_exclusive": e.room_exclusive,
            }
            for e in itc_inst.exams
        ],
        "rooms": [
            {
                "room_id": r.room_id,
                "name": r.name,
                "capacity": r.capacity,
                "is_accessible": r.is_accessible,
                "building": r.building or "ITC Hall",
            }
            for r in itc_inst.rooms
        ],
        "invigilators": [
            {
                "invigilator_id": inv.invigilator_id,
                "name": inv.name,
                "unavailable_slots": [],
                "taught_exam_ids": [],
                "min_shifts": inv.min_shifts,
                "max_shifts": inv.max_shifts,
            }
            for inv in itc_invs
        ],
    }
    (itc_dir / "set9_app.json").write_text(
        json.dumps(itc_json, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    print(
        "Built app samples: "
        f"toronto_hec92 ({len(hec_inst.exams)} exams, {hec_inst.total_students} students) & "
        f"itc2007_set9 ({len(itc_inst.exams)} exams, {itc_inst.total_students} students, "
        f"{len(itc_inst.rooms)} rooms)"
    )


if __name__ == "__main__":
    build_samples()
