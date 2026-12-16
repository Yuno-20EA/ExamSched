"""FastAPI entrypoint for ExamSched backend (R2, R6)."""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.app.routers import invigilators, lookup, rooms, schedule, upload
from core.models.health import CoreStatus
from core.parsers import ParserError

app = FastAPI(title="ExamSched API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(ParserError)
async def parser_error_handler(_request: Request, exc: ParserError) -> JSONResponse:
    """Return safe HTTP 422 JSON error for malformed dataset inputs (R6)."""
    return JSONResponse(status_code=422, content={"detail": str(exc)})


@app.get("/api/health")
def health() -> dict[str, str | bool | int]:
    """Health check endpoint."""
    status = CoreStatus(ready=True, seed=42)
    return {"ready": status.ready, "seed": status.seed, "summary": status.summary()}


app.include_router(upload.router)
app.include_router(schedule.router)
app.include_router(rooms.router)
app.include_router(invigilators.router)
app.include_router(lookup.router)
