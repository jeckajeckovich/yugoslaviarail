#!/usr/bin/env python3
"""Extract a review-only candidate from the published Srbija Voz north-corridor PDF."""
import argparse
from datetime import date, timedelta
from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess

STATIONS = (
    "Beograd centar", "Novi Beograd", "Tošin bunar", "Zemun", "Zemunsko polje",
    "Batajnica", "Nova Pazova", "Stara Pazova", "Inđija", "Beška", "Sremski Karlovci",
    "Petrovaradin", "Novi Sad TPS", "Stepanovićevo", "Zmajevo", "Vrbas Nova",
    "Lovćenac-Mali Iđoš", "Bačka Topola", "Žednik", "Naumovićevo", "Subotica",
)
ALIASES = {"tps novi sad": "Novi Sad TPS"}
ALIASES.update({station.casefold(): station for station in STATIONS})
STATION_LINE = re.compile(r"^\s*(" + "|".join(re.escape(s) for s in sorted(ALIASES, key=len, reverse=True)) + r")(?:\s{2,}|$)", re.I)
TRAIN = re.compile(r"\b\d{3,5}\b")
CLOCK = re.compile(r"(?<!\d)(\d{1,2})\s+(\d{2})(?!\d)([\*†‡]?)")
SYMBOL = re.compile(r"[❶-❿①-⑳\*†‡]+")
ROMANS = "I II III IV V VI VII VIII IX X XI XII".split()
DATE_RANGE = re.compile(r"(\d{1,2})\.\s*([IVX]{1,4})\.?\s*(20\d\d)\.?\s*[–−-]\s*(\d{1,2})\.\s*([IVX]{1,4})\.?\s*(20\d\d)")
ALLOWED = 12_000_000


def digest(data):
    return sha256(json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()


def center(match):
    # A footnote after a clock isn't part of the cell's column alignment.
    return (match.start() + (match.end(2) if match.lastindex else match.end())) / 2


def nearest(columns, position, tolerance=4.5):
    distances = sorted((abs(x - position), tid) for tid, x in columns)
    if not distances or distances[0][0] > tolerance or (len(distances) > 1 and distances[1][0] - distances[0][0] < 0.8):
        raise ValueError("unclear column alignment")
    return distances[0][1]


def between_dates(txt):
    pairs = set()
    for da, ma, ya, db, mb, yb in DATE_RANGE.findall(txt):
        try:
            a = date(int(ya), ROMANS.index(ma) + 1, int(da))
            b = date(int(yb), ROMANS.index(mb) + 1, int(db))
        except ValueError:
            continue
        if a <= b and (b - a).days <= 420:
            pairs.add((a.isoformat(), b.isoformat()))
    return list(next(iter(pairs))) if len(pairs) == 1 else None


def normalize_trip(path):
    stops = []
    previous = -1
    for name, raw, marker in path:
        minute = raw + (previous // 1440 * 1440 if previous >= 0 else 0)
        if minute < previous and previous % 1440 >= 20 * 60 and raw < 6 * 60:
            minute += 1440
        if minute < previous:
            raise ValueError("non-chronological stop times")
        previous = minute
        when = f"{minute // 60:02d}:{minute % 60:02d}"
        if stops and stops[-1]["station"] == name:
            stops[-1]["departure"] = when
            if marker:
                stops[-1]["markers"].append(marker)
        else:
            stops.append({"station": name, "arrival": when, "departure": when, "markers": [marker] if marker else []})
    return stops


def parse_layout(txt):
    records = {}
    issues = []
    directions = set()
    notes = []
    pages = 0
    period = between_dates(txt)
    if not period:
        issues.append("No single explicit validity range could be read.")
    for pg, page in enumerate(txt.split("\f"), 1):
        if not page.strip():
            continue
        lines = page.splitlines()
        heads = [i for i, line in enumerate(lines) if "broj voza" in line.casefold()]
        if len(heads) != 1:
            issues.append(f"Page {pg}: expected one train-number header.")
            continue
        head = heads[0]
        title = " ".join(lines[:head]).casefold()
        bel, sub = title.find("beograd centar"), title.find("subotica")
        if min(bel, sub) < 0:
            issues.append(f"Page {pg}: unfamiliar route header.")
            continue
        direction = "north" if bel < sub else "south"
        directions.add(direction)
        header = lines[head]
        columns = [(m.group(), center(m)) for m in TRAIN.finditer(header)]
        if len(columns) < 2 or len({n for n, _ in columns}) != len(columns):
            issues.append(f"Page {pg}: unexpected train-number layout.")
            continue
        paths = {tid: [] for tid, _ in columns}
        marks = {tid: [] for tid, _ in columns}
        cal_count = 0
        for line in lines[head+1:]:
            if "kalendar saobraćaja" in line.casefold():
                cal_count += 1
                for m in SYMBOL.finditer(line):
                    try:
                        marks[nearest(columns, center(m))].append(m.group())
                    except ValueError:
                        issues.append(f"Page {pg}: calendar marker could not be assigned.")
                continue
            if SYMBOL.match(line.strip()):
                notes.append(" ".join(line.split()))
                continue
            match = STATION_LINE.match(line)
            if not match:
                # A new station row with timetable-looking cells is not silently discarded.
                stripped = line.strip()
                if stripped and re.match(r"^[^\W\d_]", stripped) and "date" not in stripped.casefold() and len(list(CLOCK.finditer(line))) >= 2 and not stripped.startswith(("Kolski razred", "iz ", "za ")):
                    issues.append(f"Page {pg}: an unrecognised timetable row.")
                continue
            station = ALIASES[match[1].casefold()]
            for m in CLOCK.finditer(line, match.end()):
                try:
                    hours, minutes = int(m[1]), int(m[2])
                    if hours > 23 or minutes > 59:
                        raise ValueError("invalid clock")
                    tid = nearest(columns, center(m))
                    paths[tid].append((station, hours * 60 + minutes, m[3]))
                except ValueError as error:
                    issues.append(f"Page {pg}: {error}.")
        if not cal_count:
            issues.append(f"Page {pg}: service-calendar row missing.")
        pages += 1
        for tid, stops in paths.items():
            try:
                stop_rows = normalize_trip(stops)
            except ValueError as error:
                issues.append(f"Page {pg}, train {tid}: {error}.")
                continue
            if len(stop_rows) < 2:
                issues.append(f"Page {pg}, train {tid}: fewer than two usable stops.")
                continue
            key = direction + ":" + tid
            if key in records:
                issues.append(f"Page {pg}: duplicate train number in one direction.")
                continue
            records[key] = {"number": tid, "direction": direction, "stops": stop_rows,
                            "calendar_marks": marks[tid], "page": pg}
    if directions != {"north", "south"}:
        issues.append("Both travel directions were not found.")
    if len(records) < 20:
        issues.append("Suspiciously low number of train columns for this corridor.")
    return {"validity": period, "records": records, "pages": pages,
            "calendar_notes": sorted(set(notes)), "issues": sorted(set(issues)),
            "review_required": True}


NORTH_ENDPOINTS = ("Beograd centar", "Subotica")
NOVI_SAD_STOPS = {"Novi Sad TPS", "Petrovaradin"}


def preflight(candidate, start, days=31, minimum_trains=10):
    """Gate for review, not proof that any train runs on an individual date."""
    end = start + timedelta(days=days - 1)
    reasons = list(candidate["issues"])
    if not candidate["validity"]:
        reasons.append("The document has no unambiguous printed validity range.")
    else:
        first, last = map(date.fromisoformat, candidate["validity"])
        if not first <= start or last < end:
            reasons.append("Printed validity does not cover the entire review window.")
    counts = {}
    for direction, stops in (("north", NORTH_ENDPOINTS), ("south", NORTH_ENDPOINTS[::-1])):
        through = []
        for record in candidate["records"].values():
            if record["direction"] != direction:
                continue
            names = [s["station"] for s in record["stops"]]
            if all(stop in names for stop in stops) and names.index(stops[0]) < names.index(stops[1]):
                through.append(names[names.index(stops[0]) + 1 : names.index(stops[1])])
        counts[direction] = {
            "through_columns": len(through),
            "via_novi_sad_tps": sum("Novi Sad TPS" in intermediate for intermediate in through),
            "via_petrovaradin": sum("Petrovaradin" in intermediate for intermediate in through)
        }
        if len(through) < minimum_trains:
            reasons.append(f"{direction}: fewer than {minimum_trains} through train columns.")
        if sum(bool(NOVI_SAD_STOPS.intersection(intermediate)) for intermediate in through) < minimum_trains:
            reasons.append(f"{direction}: fewer than {minimum_trains} through columns with a timed Novi Sad area stop.")
    return {
        "status": "blocked" if reasons else "ready_for_manual_review",
        "window": [start.isoformat(), end.isoformat()],
        "counts": counts,
        "blocking_reasons": sorted(set(reasons)),
        "manual_checks": [
            "Read the PDF footnotes for weekdays, weekends, holidays and seasonal exceptions.",
            "Verify passenger boarding and alighting by station; Petrovaradin and Novi Sad TPS are separate.",
            "Spot-check at least one weekday and one weekend in each direction against the operator.",
            "Confirm redistribution permission before publishing any extracted timetable."
        ],
        "may_publish_automatically": False
    }


def compare(candidate, previous):
    # Cache only fingerprints: no timetable PDF, times or stop rows.
    rows = candidate["records"]
    fingerprints = {key: digest({k: v for k, v in row.items() if k != "page"}) for key, row in rows.items()}
    old = (previous or {}).get("trains", {})
    added = sorted(fingerprints.keys() - old.keys()) if previous else []
    removed = sorted(old.keys() - fingerprints.keys())
    changed = sorted(k for k in fingerprints.keys() & old.keys() if fingerprints[k] != old[k])
    marked = sum(bool(row["calendar_marks"] or any(stop["markers"] for stop in row["stops"])) for row in rows.values())
    return {"first_snapshot": previous is None, "validity": candidate["validity"],
            "pages": candidate["pages"], "train_columns": len(rows), "marked_trains": marked,
            "calendar_note_count": len(candidate["calendar_notes"]), "issues": candidate["issues"],
            "added": added, "removed": removed, "changed": changed,
            "validity_changed": bool(previous and previous.get("validity") != candidate["validity"]),
            "notes_changed": bool(previous and previous.get("notes") != digest(candidate["calendar_notes"]))}, {
        "validity": candidate["validity"], "trains": fingerprints, "notes": digest(candidate["calendar_notes"])}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("pdf", type=Path)
    p.add_argument("--state", type=Path, help="Local file of comparison fingerprints; overwritten only if layout checks pass")
    p.add_argument("--candidate", type=Path, help="Optional local structured rows for review; not published by CI")
    p.add_argument("--review-from", type=date.fromisoformat, help="Require the 31-day window starting on this date")
    args = p.parse_args()
    if args.pdf.stat().st_size > ALLOWED:
        p.error("PDF exceeds size limit")
    with args.pdf.open("rb") as inp:
        if inp.read(5) != b"%PDF-":
            p.error("Source is not a PDF")
    proc = subprocess.run(["pdftotext", "-layout", str(args.pdf), "-"], capture_output=True, text=True, check=True, timeout=35)
    candidate = parse_layout(proc.stdout)
    previous = json.loads(args.state.read_text()) if args.state and args.state.is_file() else None
    report, state = compare(candidate, previous)
    if args.review_from:
        report["preflight"] = preflight(candidate, args.review_from)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if candidate["issues"] or (args.review_from and report["preflight"]["status"] == "blocked"):
        return 2
    if args.state:
        args.state.parent.mkdir(parents=True, exist_ok=True)
        args.state.write_text(json.dumps(state, ensure_ascii=False, indent=2) + "\n")
    if args.candidate:
        args.candidate.write_text(json.dumps(candidate, ensure_ascii=False, indent=2) + "\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
