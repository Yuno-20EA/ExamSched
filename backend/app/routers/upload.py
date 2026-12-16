"""Upload & run initialization endpoints (F1, R5, R6)."""

from __future__ import annotations

import tempfile
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

from backend.app.schemas import (
    ExamInput,
    InvigilatorInput,
    RoomInput,
    RunStatusResponse,
    StudentSpecialNeedInput,
)
from backend.app.services.run_store import run_store
from benchmarks.generator import generate_random_instance, generate_vju_synthetic
from core.models.domain import (
    Exam,
    Invigilator,
    ProblemInstance,
    Room,
    StudentSpecialNeed,
)
from core.parsers import (
    ParserError,
    anonymize_identifier,
    parse_enrollments_csv,
    parse_excel_workbook,
    parse_itc2007_text,
    parse_rooms_csv,
    parse_toronto_texts,
)

router = APIRouter(prefix="/api/v1/runs", tags=["runs"])


class JsonUploadRequest(BaseModel):
    """Structured JSON upload payload for programmatic or UI dataset submission."""

    name: str = Field(min_length=1)
    exams: list[ExamInput] = Field(min_length=1)
    rooms: list[RoomInput] = Field(default_factory=list)
    special_needs: list[StudentSpecialNeedInput] = Field(default_factory=list)
    invigilators: list[InvigilatorInput] = Field(default_factory=list)
    num_slots: int = Field(default=30, gt=0)
    slots_per_day: int = Field(default=3, gt=0)
    seed: int = 42
    anonymize: bool = False


@router.post("/upload-json", response_model=RunStatusResponse)
def upload_json(payload: JsonUploadRequest) -> RunStatusResponse:
    """Create a run from structured JSON input."""
    exams = tuple(
        Exam(
            exam_id=e.exam_id,
            course_code=e.course_code,
            course_name=e.course_name,
            duration_minutes=e.duration_minutes,
            student_ids=tuple(
                anonymize_identifier(s) if payload.anonymize else s for s in e.student_ids
            ),
            fixed_slot=e.fixed_slot,
            lecturer_ids=tuple(
                anonymize_identifier(lid) if payload.anonymize else lid for lid in e.lecturer_ids
            ),
            requires_accessible_room=e.requires_accessible_room,
            room_exclusive=e.room_exclusive,
        )
        for e in payload.exams
    )
    rooms = tuple(
        Room(
            room_id=r.room_id,
            name=r.name,
            capacity=r.capacity,
            is_accessible=r.is_accessible,
            building=r.building,
        )
        for r in payload.rooms
    )
    needs = tuple(
        StudentSpecialNeed(
            student_id=anonymize_identifier(sn.student_id) if payload.anonymize else sn.student_id,
            needs_separate_room=sn.needs_separate_room,
            extra_time_ratio=sn.extra_time_ratio,
            no_two_exams_same_day=sn.no_two_exams_same_day,
        )
        for sn in payload.special_needs
    )
    invs = tuple(
        Invigilator(
            invigilator_id=(
                anonymize_identifier(inv.invigilator_id)
                if payload.anonymize
                else inv.invigilator_id
            ),
            name="Anonymous" if payload.anonymize else inv.name,
            unavailable_slots=frozenset(inv.unavailable_slots),
            taught_exam_ids=frozenset(inv.taught_exam_ids),
            min_shifts=inv.min_shifts,
            max_shifts=inv.max_shifts,
        )
        for inv in payload.invigilators
    )
    inst = ProblemInstance(
        name=payload.name,
        exams=exams,
        rooms=rooms,
        num_slots=payload.num_slots,
        slots_per_day=payload.slots_per_day,
        special_needs=needs,
        invigilators=invs,
        seed=payload.seed,
    )
    record = run_store.create(inst)
    return record.to_status_response()


def _decode_utf8(raw: bytes, label: str) -> str:
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise HTTPException(
            status_code=422, detail=f"{label} must be UTF-8 encoded text"
        ) from exc


@router.post("/upload-files", response_model=RunStatusResponse)
async def upload_files(
    format: Annotated[Literal["toronto", "itc2007", "csv", "xlsx"], Form()],
    primary_file: Annotated[UploadFile, File()],
    name: Annotated[str, Form()] = "uploaded_dataset",
    num_slots: Annotated[int, Form()] = 30,
    slots_per_day: Annotated[int, Form()] = 3,
    anonymize: Annotated[bool, Form()] = True,
    secondary_file: Annotated[UploadFile | None, File()] = None,
) -> RunStatusResponse:
    """Create a run from uploaded .crs/.stu, .exam, .csv, or .xlsx files (F1, R5, R6)."""
    if num_slots <= 0 or slots_per_day <= 0:
        raise HTTPException(status_code=422, detail="num_slots and slots_per_day must be > 0")

    primary_bytes = await primary_file.read()
    try:
        if format == "toronto":
            if secondary_file is None:
                raise HTTPException(
                    status_code=422, detail="Toronto format requires both .crs and .stu files"
                )
            sec_bytes = await secondary_file.read()
            inst = parse_toronto_texts(
                name=name,
                crs_text=_decode_utf8(primary_bytes, ".crs file"),
                stu_text=_decode_utf8(sec_bytes, ".stu file"),
                num_slots=num_slots,
            )
        elif format == "itc2007":
            inst = parse_itc2007_text(
                name=name,
                text=_decode_utf8(primary_bytes, ".exam file"),
            )
        elif format == "csv":
            exams = parse_enrollments_csv(
                _decode_utf8(primary_bytes, "enrollments.csv"), anonymize=anonymize
            )
            rooms: tuple[Room, ...] = ()
            if secondary_file is not None:
                sec_bytes = await secondary_file.read()
                rooms = parse_rooms_csv(_decode_utf8(sec_bytes, "rooms.csv"))
            inst = ProblemInstance(
                name=name,
                exams=exams,
                rooms=rooms,
                num_slots=num_slots,
                slots_per_day=slots_per_day,
            )
        else:
            with tempfile.NamedTemporaryFile(suffix=".xlsx", delete=False) as tmp:
                tmp.write(primary_bytes)
                tmp_path = Path(tmp.name)
            try:
                inst = parse_excel_workbook(tmp_path, anonymize=anonymize)
            finally:
                tmp_path.unlink(missing_ok=True)
    except (ParserError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    record = run_store.create(inst)
    return record.to_status_response()


@router.post("/demo", response_model=RunStatusResponse)
def create_demo_run(
    preset: Literal["small", "vju"] = "small",
    seed: int = 42,
) -> RunStatusResponse:
    """Create a reproducible synthetic demo run ('small' or 'vju' N4 scale)."""
    if preset == "vju":
        inst = generate_vju_synthetic(num_exams=450, num_students=12000, seed=seed)
    else:
        inst = generate_random_instance(
            num_exams=24,
            num_students=160,
            exams_per_student=4,
            num_rooms=6,
            room_capacity=60,
            num_slots=12,
            seed=seed,
        )
        # Attach realistic invigilators and special needs to small demo.
        invs = tuple(
            Invigilator(
                invigilator_id=f"LEC_{i:02d}",
                name=f"Lecturer {i:02d}",
                unavailable_slots=frozenset({i % 6}),
                taught_exam_ids=frozenset({inst.exams[i].exam_id}),
                min_shifts=1,
                max_shifts=8,
            )
            for i in range(10)
        )
        inst = ProblemInstance(
            name=inst.name,
            exams=inst.exams,
            rooms=inst.rooms,
            num_slots=inst.num_slots,
            slots_per_day=inst.slots_per_day,
            special_needs=(
                StudentSpecialNeed(
                    student_id="S000000",
                    needs_separate_room=True,
                    extra_time_ratio=0.5,
                    no_two_exams_same_day=True,
                ),
            ),
            invigilators=invs,
            seed=seed,
        )

    record = run_store.create(inst)
    return record.to_status_response()


@router.get("/{run_id}", response_model=RunStatusResponse)
def get_run(run_id: str) -> RunStatusResponse:
    """Fetch current status, stats, and results of a run."""
    record = run_store.get(run_id)
    if record is None:
        raise HTTPException(status_code=404, detail=f"Run {run_id!r} not found")
    return record.to_status_response()
