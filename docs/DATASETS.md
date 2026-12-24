# Benchmark & Anonymized Datasets (R5)

## 1. Toronto Exam Timetabling Benchmarks (N1 — 13 Datasets)
- **Source:** Carter, M. W., Laporte, G., & Lee, S. Y. (1996). *Examination timetabling: Algorithmic strategies and applications*. Journal of the Operational Research Society, 47(3), 373–383.
- **Official Archive:** University of Nottingham (`https://www.cs.nott.ac.uk/~pszrq/data.htm`):
  - Version I: `files/Toronto.zip` (13 pairs `.crs`/`.stu`, CRC-32 verified on extraction)
  - Version II: `files/II.zip` (6 pairs)
  - Version IIc: `files/correctedIIc.zip` (3 corrected `.stu` files)
- **License:** Public academic research benchmark.
- **Access Date:** `2026-12-24`
- **Datasets:** `car-f-92`, `car-s-91`, `ear-f-83`, `hec-s-92`, `kfu-s-93`, `lse-f-91`, `pur-s-93`, `rye-s-93`, `sta-f-83`, `tre-s-92`, `uta-s-92`, `ute-s-92`, `yor-f-83`.

## 2. ITC 2007 Track 1 — Examination Timetabling (N2 — 12 Datasets)
- **Source:** McCollum, B., et al. (2010). *Setting the Research Agenda in Automated Timetabling: The Second International Timetabling Competition*. INFORMS Journal on Computing.
- **Official Mirror:** David Van Bulck — `https://github.com/davidvanbulck/ITC-2007-CETT` (`examtt-instances/Instances/set1.exam`..`set12.exam`, plus `toy.exam`, `toy2.exam`).
- **Format:** `.exam` (`[Exams]`, `[Periods]`, `[Rooms]`, `[PeriodHardConstraints]`, `[RoomHardConstraints]`, `[InstitutionalWeightings]`).
- **Known Official Data Notes:** Uses `EXAM_COINCIDENCE` (normalized to `COINCIDENCE`); `set6.exam` line 95 (`E93`) has `duration = 0` (handled via `allow_zero_duration=True`).
- **License:** Public academic competition benchmark.
- **Access Date:** `2026-12-24`
- **Datasets:** `set1.exam` through `set12.exam` (`exam_comp_set1..12.exam`).

## 3. University Scale Anonymized / Synthetic Dataset (N4)
- **Scale:** 12,000 students, 450 exams, 40 rooms, 28 slots, 120 invigilators, 30 special-needs students.
- **Privacy (R5):** Generated deterministically (`seed=42`) via `benchmarks/generator.py::generate_vju_synthetic`, or ingested from university `.xlsx`/`.csv` with `core/parsers/tabular.py::anonymize_identifier` (one-way SHA-256 hashing of student/lecturer IDs). Zero raw PII is stored or committed.
