"""Downloader for the 13 Toronto and 12 ITC 2007 Track 1 benchmark datasets (N1, N2, R5)."""

from __future__ import annotations

import argparse
import urllib.error
import urllib.request
from pathlib import Path

TORONTO_NAMES: tuple[str, ...] = (
    "car-f-92",
    "car-s-91",
    "ear-f-83",
    "hec-s-92",
    "kfu-s-93",
    "lse-f-91",
    "pur-s-93",
    "rye-s-93",
    "sta-f-83",
    "tre-s-92",
    "uta-s-92",
    "ute-s-92",
    "yor-f-83",
)

# Public academic mirrors for Toronto (.crs/.stu) and ITC 2007 (.exam).
TORONTO_MIRROR = (
    "https://raw.githubusercontent.com/DaviSalles/timetabling-datasets/master/toronto"
)
ITC_MIRROR = (
    "https://raw.githubusercontent.com/DaviSalles/timetabling-datasets/master/itc2007"
)


def _download_file(url: str, dest: Path, timeout_s: float = 15.0) -> bool:
    if dest.is_file() and dest.stat().st_size > 0:
        return True
    dest.parent.mkdir(parents=True, exist_ok=True)
    try:
        with urllib.request.urlopen(url, timeout=timeout_s) as resp:  # noqa: S310
            data = resp.read()
        dest.write_bytes(data)
        return True
    except (urllib.error.URLError, TimeoutError, OSError):
        return False


def download_all(data_dir: Path = Path("data")) -> dict[str, int]:
    """Download Toronto (13) and ITC 2007 (12) datasets into data/toronto & data/itc2007."""
    tor_ok = 0
    for name in TORONTO_NAMES:
        crs_ok = _download_file(
            f"{TORONTO_MIRROR}/{name}.crs", data_dir / "toronto" / f"{name}.crs"
        )
        stu_ok = _download_file(
            f"{TORONTO_MIRROR}/{name}.stu", data_dir / "toronto" / f"{name}.stu"
        )
        if crs_ok and stu_ok:
            tor_ok += 1

    itc_ok = 0
    for idx in range(1, 13):
        fname = f"exam_comp_set{idx}.exam"
        if _download_file(f"{ITC_MIRROR}/{fname}", data_dir / "itc2007" / fname):
            itc_ok += 1

    return {"toronto_ready": tor_ok, "itc2007_ready": itc_ok}


def main() -> None:
    parser = argparse.ArgumentParser(description="Download Toronto & ITC 2007 benchmarks.")
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    args = parser.parse_args()
    res = download_all(args.data_dir)
    print(f"Toronto ready: {res['toronto_ready']}/13 | ITC 2007 ready: {res['itc2007_ready']}/12")


if __name__ == "__main__":
    main()
