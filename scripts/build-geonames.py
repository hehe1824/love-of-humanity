#!/usr/bin/env python3
"""Build a compact offline GeoNames gazetteer.

Downloads the official daily GeoNames extracts, keeps all populated-place (P)
records plus useful named physical features, and attaches a bounded set of
Chinese/English alternate names. Output is gzip-compressed JSON; no network
access is required by the application at runtime.
"""
from __future__ import annotations

import csv
import gzip
import json
import os
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache" / "geonames"
OUTPUT = ROOT / "public" / "data" / "map" / "geonames-index.json.gz"
BASE = "https://download.geonames.org/export/dump/"
ALL_URL = BASE + "allCountries.zip"
ALT_URL = BASE + "alternateNamesV2.zip"

# Keep all populated places, not only large cities. Add named physical features
# useful for ordinary geographic exploration; omit low-value facilities.
FEATURES = {
    "T.MT", "T.MTS", "T.HLL", "T.PLAT", "T.PASS", "T.PK",
    "H.LK", "H.LKS", "H.RSV", "H.RST", "H.STM", "H.STMI",
    "H.RIV", "H.RCH", "H.WTRC", "H.BAY", "H.BAYS", "H.BCH",
    "H.ISL", "H.ISLS", "H.CAPE", "H.FJD", "H.FJDS", "H.GULF",
    "H.RF", "H.RFS", "H.SEA", "H.OCN",
    "L.PRK", "L.RES", "L.RESP", "L.RSV", "L.LCTY",
    "S.MUS", "S.MNMT", "S.CSTL", "S.CH",
    "S.AIRP", "S.HBR", "S.BDG", "S.TOWR", "S.LTHSE",
}
LANGS = {"zh", "zh-CN", "zh-TW", "en"}
MAX_ALIASES = 8


def download(url: str, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists() and path.stat().st_size > 0:
        return
    temp = path.with_suffix(path.suffix + ".part")
    request = urllib.request.Request(url, headers={"User-Agent": "LoveOfHumanity/0.3 GeoNames data builder"})
    with urllib.request.urlopen(request, timeout=90) as response, temp.open("wb") as out:
        total = 0
        while chunk := response.read(1024 * 1024):
            out.write(chunk)
            total += len(chunk)
            if total % (32 * 1024 * 1024) < 1024 * 1024:
                print(f"Downloaded {path.name}: {total / 1024 / 1024:.1f} MiB")
    temp.replace(path)


def read_countries() -> dict[str, str]:
    path = CACHE / "countryInfo.txt"
    download(BASE + "countryInfo.txt", path)
    result = {}
    with path.open(encoding="utf-8") as stream:
        for line in stream:
            if line.startswith("#"):
                continue
            cols = line.rstrip("\n").split("\t")
            if len(cols) > 4 and cols[0]:
                result[cols[0]] = cols[4]
    return result


def main() -> None:
    all_zip = CACHE / "allCountries.zip"
    alt_zip = CACHE / "alternateNamesV2.zip"
    download(ALL_URL, all_zip)
    download(ALT_URL, alt_zip)
    countries = read_countries()

    records: dict[int, dict] = {}
    with zipfile.ZipFile(all_zip) as archive:
        member = next(name for name in archive.namelist() if name.endswith(".txt"))
        with archive.open(member) as raw:
            for line_no, raw_line in enumerate(raw, 1):
                cols = raw_line.decode("utf-8").rstrip("\n").split("\t")
                if len(cols) < 19:
                    continue
                try:
                    geoid = int(cols[0])
                    lat, lon = float(cols[4]), float(cols[5])
                except (ValueError, IndexError):
                    continue
                if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                    continue
                feature_class, feature_code = cols[6], cols[7]
                if feature_class != "P" and f"{feature_class}.{feature_code}" not in FEATURES:
                    continue
                name = cols[1].strip()
                ascii_name = cols[2].strip()
                if not name:
                    continue
                aliases = []
                if ascii_name and ascii_name.casefold() != name.casefold():
                    aliases.append(ascii_name)
                records[geoid] = {
                    "id": geoid, "n": name, "a": aliases, "_ap": [0] * len(aliases),
                    "c": countries.get(cols[8], cols[8]) if cols[8] else "",
                    "cc": cols[8], "lat": round(lat, 5), "lon": round(lon, 5),
                    "fc": feature_class, "ft": feature_code,
                    "p": int(cols[14] or 0) if cols[14].isdigit() else 0,
                }
                if line_no % 500000 == 0:
                    print(f"Scanned {line_no:,} GeoNames rows; retained {len(records):,}")

    # AlternateNamesV2 schema: alternateNameId, geonameid, isolanguage,
    # alternate name, isPreferredName, isShortName, isColloquial, isHistoric...
    with zipfile.ZipFile(alt_zip) as archive:
        member = next(name for name in archive.namelist() if name.endswith(".txt"))
        with archive.open(member) as raw:
            for line_no, raw_line in enumerate(raw, 1):
                cols = raw_line.decode("utf-8").rstrip("\n").split("\t")
                if len(cols) < 4 or cols[2] not in LANGS:
                    continue
                try:
                    geoid = int(cols[1])
                except ValueError:
                    continue
                record = records.get(geoid)
                if not record:
                    continue
                alias = cols[3].strip()
                if not alias or alias.casefold() == record["n"].casefold():
                    continue
                current = record["a"]
                priorities = record["_ap"]
                duplicate = next((i for i, value in enumerate(current) if value.casefold() == alias.casefold()), None)
                # Preferred/short names outrank ordinary alternates regardless of
                # the source file ordering; a late preferred name can replace a weak alias.
                preferred = len(cols) > 4 and cols[4] == "1"
                short = len(cols) > 5 and cols[5] == "1"
                priority = 2 if preferred else 1 if short else 0
                if duplicate is not None:
                    if priority > priorities[duplicate]:
                        current[duplicate] = alias
                        priorities[duplicate] = priority
                elif len(current) < MAX_ALIASES:
                    current.append(alias)
                    priorities.append(priority)
                elif priority > min(priorities):
                    replace_at = priorities.index(min(priorities))
                    current[replace_at] = alias
                    priorities[replace_at] = priority
                if line_no % 5000000 == 0:
                    print(f"Scanned {line_no:,} alternate names")

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    temp = OUTPUT.with_suffix(OUTPUT.suffix + ".part")
    header = {
        "dataset": "GeoNames offline gazetteer",
        "source": "https://www.geonames.org/",
        "source_license": "Creative Commons Attribution 4.0 (CC BY 4.0)",
        "attribution": "GeoNames (https://www.geonames.org/), data modified and filtered for Love of Humanity.",
        "generated_records": len(records),
    }
    with temp.open("wb") as file:
        with gzip.GzipFile(fileobj=file, mode="wb", compresslevel=6, mtime=0) as zipped:
            prefix = json.dumps(header, ensure_ascii=False, separators=(",", ":"))[:-1]
            zipped.write((prefix + ',"features":[').encode("utf-8"))
            first = True
            for record in records.values():
                record.pop("_ap", None)
                if not first:
                    zipped.write(b",")
                zipped.write(json.dumps(record, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))
                first = False
            zipped.write(b"]}")
    # Verify gzip CRC/trailer by streaming to EOF; never json.load() this
    # multi-million-record index into a second in-memory object.
    with gzip.open(temp, "rb") as check:
        first_bytes = check.read(64)
        tail = b""
        while chunk := check.read(4 * 1024 * 1024):
            tail = (tail + chunk)[-2:]
        if not first_bytes.startswith(b'{"dataset"') or tail != b"]}":
            raise RuntimeError("GeoNames output failed its streaming integrity check")
    temp.replace(OUTPUT)
    print(f"GeoNames index: {len(records):,} places; {OUTPUT.stat().st_size / 1024 / 1024:.1f} MiB gzip")


if __name__ == "__main__":
    main()
