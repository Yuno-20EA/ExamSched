"""Downloader for official Toronto & ITC 2007 Track 1 benchmark datasets (N1, N2, R5)."""

from __future__ import annotations

import argparse
import urllib.error
import urllib.request
from pathlib import Path

TORONTO_ZIPS: dict[str, str] = {
    "version_I": "https://www.cs.nott.ac.uk/~pszrq/files/Toronto.zip",
    "version_II": "https://www.cs.nott.ac.uk/~pszrq/files/II.zip",
    "version_IIc": "https://www.cs.nott.ac.uk/~pszrq/files/correctedIIc.zip",
}

ITC_MIRROR = (
    "https://raw.githubusercontent.com/davidvanbulck/ITC-2007-CETT/main/examtt-instances/Instances"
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
    """Download official Toronto archives and ITC 2007 Track 1 (.exam) into data/raw/."""
    tor_ok = 0
    for ver, url in TORONTO_ZIPS.items():
        if _download_file(url, data_dir / "raw" / "toronto" / ver / f"{ver}.zip"):
            tor_ok += 1

    itc_ok = 0
    for idx in range(1, 13):
        fname = f"set{idx}.exam"
        if _download_file(
            f"{ITC_MIRROR}/{fname}",
            data_dir / "raw" / "itc2007" / "examination_track" / fname,
        ):
            itc_ok += 1

    return {"toronto_archives_ready": tor_ok, "itc2007_ready": itc_ok}


def main() -> None:
    parser = argparse.ArgumentParser(description="Download Toronto & ITC 2007 benchmarks.")
    parser.add_argument("--data-dir", type=Path, default=Path("data"))
    args = parser.parse_args()
    res = download_all(args.data_dir)
    print(
        f"Toronto archives ready: {res['toronto_archives_ready']}/3 | "
        f"ITC 2007 ready: {res['itc2007_ready']}/12"
    )


if __name__ == "__main__":
    main()
