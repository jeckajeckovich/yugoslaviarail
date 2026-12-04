#!/usr/bin/env python3
"""Check a GTFS snapshot and stage only generated JugoRail preview data."""
import argparse
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from zipfile import BadZipFile, ZipFile

ROOT = Path(__file__).resolve().parents[1]
BASELINE = ROOT / "v2-preview/data/generated"
FILES = ("calendar", "metadata", "routes", "services", "stations")
GTFS = {"agency.txt", "stops.txt", "routes.txt", "trips.txt", "stop_times.txt", "calendar_dates.txt"}
MAX_BYTES = 150 * 1024 * 1024
CORRIDORS = {
    "corridor:Subotica-Szeged": ({"subotica"}, {"szeged"}),
    "corridor:Belgrade-Bar": ({"beograd centar", "beograd", "zemun"}, {"bar"}),
}
CIR = "абвгдђежзијклљмнњопрстћуфхцчџш"
LAT = "a b v g d đ e ž z i j k l lj m n nj o p r s t ć u f h c č dž š".split()
TO_LATIN = str.maketrans(dict(zip(CIR + CIR.upper(), LAT + [s.capitalize() for s in LAT], strict=True)))
AGENCIES = {"EFZ:55____:": "MÁV", "EFZ:62____:": "Željeznički prevoz Crne Gore", "EFZ:72____:": "Srbija Voz"}


def extract(archive, target):
    with ZipFile(archive) as source:
        allowed = GTFS | {"shapes.txt"}
        entries = [item for item in source.infolist() if item.filename in allowed]
        names = {item.filename for item in entries}
        if not GTFS <= names or len(names) != len(entries):
            raise ValueError("GTFS archive is missing required files or has duplicate entries")
        if sum(item.file_size for item in entries) > MAX_BYTES:
            raise ValueError("GTFS archive exceeds the uncompressed size limit")
        for item in entries:
            with source.open(item) as src, (target / item.filename).open("xb") as dst:
                shutil.copyfileobj(src, dst)


def read(folder, file):
    return json.loads((folder / f"{file}.json").read_text(encoding="utf-8"))


def write(folder, file, data):
    (folder / f"{file}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def route_agency(services, routes):
    agency_by_id = {route["route_id"]: route["agency_id"] for route in routes}
    for trip in services:
        stops = {stop["station"].translate(TO_LATIN).strip().casefold() for stop in trip["stops"]}
        corridors = [name for name, (a, b) in CORRIDORS.items() if stops & a and stops & b]
        agency = agency_by_id.get(trip["route_id"])
        if agency == "unknown" and "corridor:Subotica-Szeged" in corridors:
            agency = "EFZ:55____:"  # Known legacy agency placeholder.
        if not agency or not trip.get("service_calendar_id") or len(trip["stops"]) < 2:
            raise ValueError("GTFS route has no agency, calendar, or usable stops")
        yield trip, agency, corridors


def normalize_generated(folder):
    routes = read(folder, "routes")
    services = read(folder, "services")
    for trip, agency, _ in route_agency(services, routes):
        for key in ("origin", "destination", "name"):
            if isinstance(trip.get(key), str):
                trip[key] = trip[key].translate(TO_LATIN)
        for stop in trip["stops"]:
            stop["station"] = stop["station"].translate(TO_LATIN)
        if agency not in AGENCIES:
            raise ValueError(f"Unrecognized operator {agency}; verify attribution before importing")
        trip["operator"] = AGENCIES[agency]
    write(folder, "services", services)
    stations = read(folder, "stations")
    for stop in stations:
        stop["name"] = stop["name"].translate(TO_LATIN)
    write(folder, "stations", stations)


def active_coverage(folder):
    by_service = defaultdict(Counter)
    for trip, agency, corridors in route_agency(read(folder, "services"), read(folder, "routes")):
        by_service[trip["service_calendar_id"]].update((agency, *corridors))
    added, removed = defaultdict(set), defaultdict(set)
    for row in read(folder, "calendar"):
        key, raw, mode = row["service_id"], row["date"], str(row["exception_type"])
        if not isinstance(raw, str) or len(raw) != 8 or not raw.isascii() or not raw.isdigit():
            raise ValueError("Invalid GTFS calendar date")
        when = datetime.strptime(raw, "%Y%m%d").date()
        if mode not in ("1", "2"):
            raise ValueError("Invalid GTFS service exception type")
        if key in by_service:
            (added if mode == "1" else removed)[when].add(key)

    coverage = defaultdict(dict)
    for when, keys in added.items():
        totals = Counter()
        active = keys - removed[when]
        for key in active:
            totals.update(by_service[key])
        for lane, count in totals.items():
            coverage[lane][when] = count
    if not coverage:
        raise ValueError("GTFS has no active dated trips")
    # Some trips have future additions explicitly cancelled in the source.
    # Do not fabricate service for them, but forbid truly undated trip IDs.
    if set(by_service) - set().union(*added.values()):
        raise ValueError("Trip calendars missing positive date records")
    return dict(coverage)


def validate(candidate, baseline, today, horizon):
    reasons = []
    end_required = today + timedelta(days=horizon)
    week = timedelta(days=6)
    for lane in sorted(candidate.keys() | baseline.keys()):
        current = candidate.get(lane)
        previous = baseline.get(lane)
        if not current:
            reasons.append(f"{lane}: no dated coverage")
            continue
        if not any(today <= when <= today + week for when in current):
            reasons.append(f"{lane}: no usable trips during next week")
        target = max(max(previous), end_required) if previous else end_required
        if max(current) < target:
            reasons.append(f"{lane}: ends {max(current)}, requires at least {target}")
        if previous:
            reference = today if max(previous) >= today + week else max(previous) - week
            old_count = sum(n for when, n in previous.items() if reference <= when <= reference + week)
            new_count = sum(n for when, n in current.items() if today <= when <= today + week)
            if new_count < old_count * .7:
                reasons.append(f"{lane}: weekly service count drops from {old_count} to {new_count}")
            gaps = sorted(when for when in previous if when >= today and when not in current)
            if gaps:
                reasons.append(f"{lane}: drops {len(gaps)} covered future dates (first {gaps[0]})")
    return reasons


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--baseline", type=Path, default=BASELINE)
    parser.add_argument("--today", type=date.fromisoformat, default=datetime.now(timezone.utc).date())
    parser.add_argument("--horizon", type=int, default=14)
    parser.add_argument("--source-url")
    args = parser.parse_args()
    output = args.output.resolve()
    if output.is_relative_to(ROOT) or output.exists() or args.horizon < 1:
        parser.error("Output must be a new directory outside the checkout and the horizon must be positive")
    try:
        with TemporaryDirectory() as scratch:
            tmp = Path(scratch)
            inputs, generated = tmp / "inputs", tmp / "generated"
            inputs.mkdir()
            extract(args.archive, inputs)
            subprocess.run(["node", str(ROOT / "tools/import-gtfs-timetable.mjs"), str(inputs),
                            str(generated / "services.json")], check=True, stdout=subprocess.DEVNULL)
            candidate = active_coverage(generated)
            baseline = active_coverage(args.baseline)
            reasons = validate(candidate, baseline, args.today, args.horizon)
            stats = {key: {"start": min(days).isoformat(), "end": max(days).isoformat(),
                           "train_days": sum(days.values())} for key, days in sorted(candidate.items())}
            print(json.dumps({"policy_date": str(args.today), "accepted": not reasons,
                              "coverage_by_operator_and_corridor": stats, "reasons": reasons},
                             ensure_ascii=False, indent=2), flush=True)
            if reasons:
                return 2
            normalize_generated(generated)
            meta = read(generated, "metadata")
            meta.update({"source_url": args.source_url, "coverage_by_operator_and_corridor": stats})
            write(generated, "metadata", meta)
            output.mkdir()
            for name in FILES:
                shutil.copy2(generated / f"{name}.json", output / f"{name}.json")
    except (BadZipFile, KeyError, OSError, RuntimeError, TypeError, ValueError, subprocess.SubprocessError) as error:
        parser.exit(2, f"GTFS candidate rejected: {error}\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
