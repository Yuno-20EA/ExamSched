"""End-to-end FastAPI backend & Excel/PDF export tests (R2, R6, F1-F6)."""

from __future__ import annotations

import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook

from backend.app.main import app
from backend.app.routers import invigilators as inv_router
from backend.app.routers import lookup as lookup_router
from backend.app.routers import rooms as rooms_router
from backend.app.routers import schedule as sched_router
from backend.app.routers import upload as upload_router
from backend.app.services.run_store import RunStore


@pytest.fixture()
def isolated_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    temp_store = RunStore(runs_dir=tmp_path / "runs")
    for mod in (upload_router, sched_router, rooms_router, inv_router, lookup_router):
        monkeypatch.setattr(mod, "run_store", temp_store)
    return TestClient(app)


def test_full_end_to_end_demo_pipeline_and_exports(isolated_client: TestClient) -> None:
    # 1. Create small demo run
    r_demo = isolated_client.post("/api/v1/runs/demo?preset=small&seed=42")
    assert r_demo.status_code == 200
    run_id = r_demo.json()["run_id"]
    assert r_demo.json()["graph_stats"]["num_exams"] == 24

    # 2. Fetch run & conflict graph preview
    r_get = isolated_client.get(f"/api/v1/runs/{run_id}")
    assert r_get.status_code == 200
    r_graph = isolated_client.get(f"/api/v1/runs/{run_id}/graph")
    assert r_graph.status_code == 200
    assert len(r_graph.json()["nodes"]) == 24

    # 3. Schedule with pre-assignment (F2) + SA Kempe
    r_sched = isolated_client.post(
        f"/api/v1/runs/{run_id}/schedule",
        json={"algorithm": "sa_kempe", "max_slots": 12, "preassigned_slots": {"EX0000": 0}},
    )
    assert r_sched.status_code == 200
    assert r_sched.json()["coloring"]["assignment"]["EX0000"] == 0

    # 4. Allocate rooms (Edmonds-Karp + F6)
    r_rooms = isolated_client.post(f"/api/v1/runs/{run_id}/rooms")
    assert r_rooms.status_code == 200
    assert r_rooms.json()["is_feasible"] is True

    # 5. Assign invigilators (Circulation)
    r_inv = isolated_client.post(f"/api/v1/runs/{run_id}/invigilators")
    assert r_inv.status_code == 200
    assert r_inv.json()["is_feasible"] is True

    # 6. Lookup personal timetable (F5)
    r_lookup = isolated_client.get(f"/api/v1/runs/{run_id}/lookup?code=S000000")
    assert r_lookup.status_code == 200
    first_exam = r_lookup.json()["student_exams"][0]
    assert first_exam["seat_number"].startswith("SBD-")
    assert first_exam["time_window"] is not None
    assert first_exam["assigned_room"] is not None

    # 7. Export Excel (.xlsx) & PDF (.pdf)
    r_xlsx = isolated_client.get(f"/api/v1/runs/{run_id}/export?format=xlsx")
    assert r_xlsx.status_code == 200
    assert r_xlsx.content[:2] == b"PK"

    r_pdf = isolated_client.get(f"/api/v1/runs/{run_id}/export?format=pdf&student_id=S000000")
    assert r_pdf.status_code == 200
    assert r_pdf.content[:4] == b"%PDF"

    # 8. MPP dynamic rescheduling blocking slot 1
    r_mpp = isolated_client.post(
        f"/api/v1/runs/{run_id}/reschedule-mpp",
        json={"blocked_slots": [1], "seed": 42},
    )
    assert r_mpp.status_code == 200
    assert all(s != 1 for s in r_mpp.json()["new_coloring"]["assignment"].values())


def test_uploads_validation_errors_r6_and_algorithms(isolated_client: TestClient) -> None:
    # JSON upload with negative capacity fails gracefully (HTTP 422, no crash)
    r_bad_json = isolated_client.post(
        "/api/v1/runs/upload-json",
        json={
            "name": "bad",
            "exams": [
                {
                    "exam_id": "E1",
                    "course_code": "C1",
                    "course_name": "N1",
                    "duration_minutes": 90,
                    "student_ids": ["S1"],
                }
            ],
            "rooms": [{"room_id": "R1", "name": "R1", "capacity": -5}],
        },
    )
    assert r_bad_json.status_code == 422

    # Valid JSON upload + test alternative scheduling algorithms + async background task
    r_ok_json = isolated_client.post(
        "/api/v1/runs/upload-json",
        json={
            "name": "mini_json",
            "anonymize": True,
            "exams": [
                {
                    "exam_id": "E1",
                    "course_code": "C1",
                    "course_name": "N1",
                    "duration_minutes": 90,
                    "student_ids": ["SV001", "SV002"],
                },
                {
                    "exam_id": "E2",
                    "course_code": "C2",
                    "course_name": "N2",
                    "duration_minutes": 90,
                    "student_ids": ["SV002", "SV003"],
                },
            ],
            "rooms": [{"room_id": "R1", "name": "R1", "capacity": 1}],
        },
    )
    assert r_ok_json.status_code == 200
    rid = r_ok_json.json()["run_id"]

    # Anonymized lookup still works via raw student code!
    assert isolated_client.post(
        f"/api/v1/runs/{rid}/schedule", json={"algorithm": "exact_bnb"}
    ).status_code == 200
    assert isolated_client.post(
        f"/api/v1/runs/{rid}/schedule", json={"algorithm": "welsh_powell"}
    ).status_code == 200
    assert isolated_client.post(
        f"/api/v1/runs/{rid}/schedule?async_mode=true", json={"algorithm": "dsatur"}
    ).status_code == 200

    r_room_fail = isolated_client.post(f"/api/v1/runs/{rid}/rooms")
    assert r_room_fail.status_code == 200
    assert r_room_fail.json()["is_feasible"] is False
    assert len(r_room_fail.json()["min_cut_diagnostics"]) > 0

    r_lookup_anon = isolated_client.get(f"/api/v1/runs/{rid}/lookup?code=SV001")
    assert len(r_lookup_anon.json()["student_exams"]) == 1

    # Conflicting F2 pre-assignment -> 422
    r_conflict = isolated_client.post(
        f"/api/v1/runs/{rid}/schedule",
        json={"algorithm": "dsatur", "preassigned_slots": {"E1": 0, "E2": 0}},
    )
    assert r_conflict.status_code == 422

    # File upload tests: Toronto, Excel, and malformed CSV -> 422
    r_tor = isolated_client.post(
        "/api/v1/runs/upload-files",
        data={"format": "toronto", "name": "tor_mini"},
        files={
            "primary_file": ("mini.crs", b"0001 1\n0002 1\n"),
            "secondary_file": ("mini.stu", b"0001 0002\n"),
        },
    )
    assert r_tor.status_code == 200

    wb = Workbook()
    ws = wb.active
    assert ws is not None
    ws.title = "enrollments"
    ws.append(["exam_id", "student_id"])
    ws.append(["E1", "S1"])
    xbuf = io.BytesIO()
    wb.save(xbuf)
    r_xlsx_up = isolated_client.post(
        "/api/v1/runs/upload-files",
        data={"format": "xlsx", "name": "up_xlsx"},
        files={"primary_file": ("test.xlsx", xbuf.getvalue())},
    )
    assert r_xlsx_up.status_code == 200

    r_bad_csv = isolated_client.post(
        "/api/v1/runs/upload-files",
        data={"format": "csv", "name": "bad_csv"},
        files={"primary_file": ("bad.csv", b"wrong_col\n123\n")},
    )
    assert r_bad_csv.status_code == 422
    assert isolated_client.get("/api/v1/runs/nonexistent").status_code == 404
