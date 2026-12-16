# Benchmark & Anonymized Datasets (R5)

## 1. Toronto Exam Timetabling Benchmarks (N1 — 13 Datasets)
- **Source:** Carter, M. W., Laporte, G., & Lee, S. Y. (1996). *Examination timetabling: Algorithmic strategies and applications*. Journal of the Operational Research Society, 47(3), 373–383.
- **Repository:** University of Nottingham / Toronto Benchmark Archive (`.crs` and `.stu` formats).
- **License:** Public academic research benchmark.
- **Access Date:** `2026-12-16`
- **Datasets:** `car-f-92`, `car-s-91`, `ear-f-83`, `hec-s-92`, `kfu-s-93`, `lse-f-91`, `pur-s-93`, `rye-s-93`, `sta-f-83`, `tre-s-92`, `uta-s-92`, `ute-s-92`, `yor-f-83`.

## 2. ITC 2007 Track 1 — Examination Timetabling (N2 — 12 Datasets)
- **Source:** McCollum, B., et al. (2010). *Setting the Research Agenda in Automated Timetabling: The Second International Timetabling Competition*. INFORMS Journal on Computing.
- **Format:** `.exam` (`[Exams]`, `[Periods]`, `[Rooms]`, `[PeriodHardConstraints]`, `[RoomHardConstraints]`).
- **License:** Public academic competition benchmark.
- **Access Date:** `2026-12-16`
- **Datasets:** `exam_comp_set1.exam` through `exam_comp_set12.exam`.

## 3. University Scale Anonymized / Synthetic Dataset (N4)
- **Scale:** 12,000 students, 450 exams, 40 rooms, 28 slots, 120 invigilators, 30 special-needs students.
- **Privacy (R5):** Generated deterministically (`seed=42`) via `benchmarks/generator.py::generate_vju_synthetic`, or ingested from university `.xlsx`/`.csv` with `core/parsers/tabular.py::anonymize_identifier` (one-way SHA-256 hashing of student/lecturer IDs). Zero raw PII is stored or committed.
