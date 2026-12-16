"""FastAPI entrypoint for ExamSched backend."""

from fastapi import FastAPI

from core.models.health import CoreStatus

app = FastAPI(title="ExamSched API", version="0.1.0")


@app.get("/api/health")
def health() -> dict[str, str | bool | int]:
    """Health check endpoint."""
    status = CoreStatus(ready=True, seed=42)
    return {"ready": status.ready, "seed": status.seed, "summary": status.summary()}
