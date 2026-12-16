FROM python:3.12-slim

WORKDIR /app
COPY pyproject.toml README.md ./
COPY core ./core
COPY backend ./backend
COPY benchmarks ./benchmarks

RUN pip install --no-cache-dir -e .

EXPOSE 8000
CMD ["uvicorn", "backend.app.main:app", "--host", "0.0.0.0", "--port", "8000"]
