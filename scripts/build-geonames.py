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
import hashlib
import json
import os
import re
import unicodedata
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".cache" / "geonames"
OUTPUT_DIR = ROOT / "public" / "data" / "map" / "geonames"
SHARD_COUNT = 256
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


def shard_for_initial(initial: str) -> int:
    """Stable 8-bit multiplicative hash shared with the TypeScript search client."""
    codepoint = ord(initial[0])
    return ((codepoint * 2654435761) & 0xFFFFFFFF) >> 24


def record_search_initials(record: dict) -> set[str]:
    initials: set[str] = set()
    for value in [record["n"], *record["a"]]:
        normalized = unicodedata.normalize("NFKC", value).casefold().strip()
        if not normalized:
            continue
        initials.add(normalized[0])
        # Index each word start as well as the full name, so users can search
        # "York" inside "New York" without downloading the entire gazetteer.
        initials.update(token[0] for token in re.split(r"[^\w]+", normalized) if token)
    return initials


def cached_shards_are_complete() -> bool:
    manifest_path = OUTPUT_DIR / "manifest.json"
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        if manifest.get("shard_count") != SHARD_COUNT or manifest.get("shard_algorithm") != "multiplicative-hash-v1":
            return False
        shards = manifest.get("shards")
        if not isinstance(shards, list) or len(shards) != SHARD_COUNT:
            return False
        for shard in shards:
            path = OUTPUT_DIR / str(shard.get("file", ""))
            if (not path.is_file() or path.stat().st_size != shard.get("bytes")
                    or hashlib.sha256(path.read_bytes()).hexdigest() != shard.get("sha256")):
                return False
        return True
    except (OSError, ValueError, TypeError):
        return False


def main() -> None:
    if os.environ.get("LOVE_HUMANITY_REBUILD_GEONAMES") != "1" and cached_shards_are_complete():
        print("GeoNames shard cache is complete; skipping the multi-million-record rebuild")
        return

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

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    streams = []
    zipped_streams = []
    counts = [0] * SHARD_COUNT
    for shard_id in range(SHARD_COUNT):
        target = OUTPUT_DIR / f"shard-{shard_id:02x}.json.gz"
        temporary = target.with_suffix(target.suffix + ".part")
        raw = temporary.open("wb")
        zipped = gzip.GzipFile(fileobj=raw, mode="wb", compresslevel=6, mtime=0)
        zipped.write(b'{"features":[')
        streams.append((raw, temporary, target))
        zipped_streams.append(zipped)

    try:
        for record in records.values():
            record.pop("_ap", None)
            shard_ids = {shard_for_initial(initial) for initial in record_search_initials(record)}
            payload = json.dumps(record, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            for shard_id in shard_ids:
                if counts[shard_id]:
                    zipped_streams[shard_id].write(b",")
                zipped_streams[shard_id].write(payload)
                counts[shard_id] += 1
        for zipped in zipped_streams:
            zipped.write(b"]}")
    finally:
        for zipped in zipped_streams:
            zipped.close()
        for raw, _, _ in streams:
            raw.close()

    shards = []
    for shard_id, (_, temporary, target) in enumerate(streams):
        # Promote only complete gzip members after every stream has closed.
        temporary.replace(target)
        shards.append({
            "id": shard_id,
            "file": target.name,
            "records": counts[shard_id],
            "bytes": target.stat().st_size,
            "sha256": hashlib.sha256(target.read_bytes()).hexdigest(),
        })

    total_bytes = sum(shard["bytes"] for shard in shards)
    manifest = {
        "dataset": "GeoNames offline gazetteer",
        "source": "https://www.geonames.org/",
        "source_license": "Creative Commons Attribution 4.0 (CC BY 4.0)",
        "attribution": "GeoNames (https://www.geonames.org/), data modified and filtered for Love of Humanity.",
        "generated_records": len(records),
        "total_bytes": total_bytes,
        "shard_count": SHARD_COUNT,
        "shard_algorithm": "multiplicative-hash-v1",
        "shards": shards,
    }
    manifest_path = OUTPUT_DIR / "manifest.json"
    manifest_temp = manifest_path.with_suffix(".json.part")
    manifest_temp.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    manifest_temp.replace(manifest_path)
    print(f"GeoNames index: {len(records):,} places across {SHARD_COUNT} lazy shards")


if __name__ == "__main__":
    main()
