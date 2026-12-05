#!/usr/bin/env python3
"""Read-only check of a JugoRail page, its loaded data, and production release metadata."""
import argparse
from collections import Counter, defaultdict
from datetime import date
from html.parser import HTMLParser
import json
from math import atan2, cos, isfinite, radians, sin, sqrt
from pathlib import Path
import re
import sys
import unicodedata
from xml.etree import ElementTree
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
LOCAL_SCRIPT = re.compile(r"\b(?:import[\s\S]*?\bfrom\s*|import\s*)['\"]([^'\"]+)['\"]")
DATA_PATH = re.compile(r"""['"]((?:\./|/)?(?:v2-preview/)?data/(?:manual/|generated/)?[a-z0-9_-]+\.json(?:\?[^'"]*)?)['"]""", re.I)
TIME = re.compile(r"^([0-4]?\d):([0-5]\d)$")


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.assets, self.canonicals, self.descriptions, self.robots = [], [], [], []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script" and attrs.get("src"):
            self.assets.append(attrs["src"])
        if tag == "link":
            if "stylesheet" in attrs.get("rel", "").lower().split() and attrs.get("href"):
                self.assets.append(attrs["href"])
            if "canonical" in attrs.get("rel", "").lower().split():
                self.canonicals.append(attrs.get("href"))
        if tag == "meta" and attrs.get("name", "").lower() == "description":
            self.descriptions.append(attrs.get("content"))
        if tag == "meta" and attrs.get("name", "").lower() == "robots":
            self.robots.append(attrs.get("content", ""))


def local_path(reference, base, root):
    url = urlsplit(reference)
    if url.scheme or url.netloc or not url.path:
        return None
    name = unquote(url.path)
    resolved = ((root if name.startswith("/") else base) / name.lstrip("/")).resolve()
    if not resolved.is_relative_to(root):
        raise ValueError(f"Reference escapes site directory: {reference}")
    return resolved


def minutes(value):
    if not isinstance(value, str):
        return None
    match = TIME.fullmatch(value)
    if not match:
        return None
    hour, minute = map(int, match.groups())
    return hour * 60 + minute if hour < 48 else None


def norm(name):
    return "".join(character for character in unicodedata.normalize("NFKD", name.casefold())
                   if not unicodedata.combining(character)).strip()


def distance(a, b):
    lat_a, lng_a, lat_b, lng_b = map(radians, (*a, *b))
    angle = sin((lat_b - lat_a) / 2) ** 2 + cos(lat_a) * cos(lat_b) * sin((lng_b - lng_a) / 2) ** 2
    angle = min(1, max(0, angle))
    return 6371 * 2 * atan2(sqrt(angle), sqrt(1 - angle))


def day(raw):
    if not isinstance(raw, str):
        raise ValueError("missing date")
    if re.fullmatch(r"\d{8}", raw):
        raw = f"{raw[:4]}-{raw[4:6]}-{raw[6:]}"
    return date.fromisoformat(raw)


def get_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def audit_rail(services, calendars, target):
    errors, warnings = [], []
    ids, coordinates, counts = set(), defaultdict(set), Counter()
    active = defaultdict(set)
    cancellations = defaultdict(set)
    for row in calendars:
        try:
            cday = day(row.get("date"))
            exception = str(row.get("exception_type"))
            if exception not in {"1", "2"} or not row.get("service_id"):
                raise ValueError("unrecognized GTFS exception")
            (active if exception == "1" else cancellations)[row["service_id"]].add(cday)
        except (AttributeError, ValueError) as error:
            errors.append(f"Invalid calendar row: {error}")
    for service in services:
        sid = service.get("service_id")
        if not sid or sid in ids:
            errors.append(f"Duplicate or missing service ID: {sid!r}")
        ids.add(sid)
        path = service.get("stops", [])
        if len(path) < 2:
            errors.append(f"{sid}: expected at least two stops")
            continue
        if [service.get("origin"), service.get("destination")] != [path[0].get("station"), path[-1].get("station")]:
            errors.append(f"{sid}: endpoints disagree with ordered stops")
        category = service.get("source", "unknown")
        counts["source:" + category] += 1
        calendar_id = service.get("service_calendar_id")
        if calendar_id:
            if calendar_id not in active:
                errors.append(f"{sid}: GTFS trip has no positive dated service")
            if target in active[calendar_id] - cancellations[calendar_id]:
                counts["active:stored_gtfs"] += 1
        elif service.get("operating_from") or service.get("operating_until"):
            try:
                first, last = day(service.get("operating_from")), day(service.get("operating_until"))
                if first > last:
                    raise ValueError("range is reversed")
                weekdays = service.get("operating_weekdays", list(range(7)))
                if not isinstance(weekdays, list) or not weekdays or any(type(n) is not int or not 0 <= n <= 6 for n in weekdays):
                    raise ValueError("invalid weekday set")
                if first <= target <= last and (target.weekday() + 1) % 7 in weekdays:
                    counts["range_candidate:" + category] += 1
                source = service.get("source_details", {})
                if category in {"operator_timetable", "infrastructure_timetable"} and not str(source.get("url", "")).startswith("https://"):
                    errors.append(f"{sid}: dated source needs an HTTPS provenance link")
                if category == "infrastructure_timetable" and source.get("status") != "planned_not_confirmed_by_operator":
                    errors.append(f"{sid}: infrastructure service must remain provisional")
            except (AttributeError, ValueError) as error:
                errors.append(f"{sid}: date rule: {error}")
        else:
            counts["undated:no_timetable_evidence"] += 1

        previous = -1
        for stop in path:
            name = stop.get("station")
            if not isinstance(name, str) or not name.strip():
                errors.append(f"{sid}: nameless stop")
                continue
            vals = [stop.get("arrival"), stop.get("departure")]
            if not any(vals):
                vals = [stop.get("time")]
            ordered = [minutes(value) for value in vals if value is not None and value != ""]
            if any(value is None for value in ordered) or not ordered:
                errors.append(f"{sid}, {name}: malformed or absent stop time")
            elif ordered[0] < previous or ordered != sorted(ordered):
                errors.append(f"{sid}, {name}: times move backward (overnight should use HH>=24)")
            else:
                previous = ordered[-1]
            position = (stop.get("latitude"), stop.get("longitude"))
            if position == (None, None):
                counts["stop_rows:missing_coordinates"] += 1
            elif not all(isinstance(n, (int, float)) and not isinstance(n, bool) and isfinite(n) for n in position):
                errors.append(f"{sid}, {name}: malformed coordinates")
            elif not (-90 <= position[0] <= 90 and -180 <= position[1] <= 180):
                errors.append(f"{sid}, {name}: out-of-range latitude or longitude")
            else:
                coordinates[norm(name)].add(position)
                if not 41.62 <= position[0] <= 47.85 or not 14.0 <= position[1] <= 23.0:
                    counts["stop_rows:outside_preview_map"] += 1
    for name, points in coordinates.items():
        km = max(distance(a, b) for a in points for b in points)
        if km >= 10:
            warnings.append(f"Ambiguous station name {name!r}: coordinates up to {km:.1f} km apart. Do not merge as one transfer.")
    if counts["undated:no_timetable_evidence"]:
        warnings.append("Undated records are map/reference data only; they have no evidence of operation on the selected date.")
    return errors, warnings, dict(sorted(counts.items()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--entry", default="v2-preview/index.html")
    parser.add_argument("--date", type=date.fromisoformat, default=date(2027, 2, 28))
    parser.add_argument("--production", action="store_true", help="Require root canonical and SEO files")
    parser.add_argument("--dataset", type=Path, help="If JS resolves assets relative to its module, specify the site data directory explicitly")
    args = parser.parse_args()
    root = args.root.resolve()
    entry = (root / args.entry).resolve()
    page = Page()
    page.feed(entry.read_text(encoding="utf-8"))
    errors, warnings, seen, data_paths = [], [], set(), {}
    to_check = [(url, entry.parent) for url in page.assets]
    while to_check:
        ref, base = to_check.pop()
        path = local_path(ref, base, root)
        if path is None or path in seen:
            continue
        seen.add(path)
        if not path.is_file():
            errors.append(f"Missing local asset: {path.relative_to(root)}")
            continue
        if path.suffix not in (".js", ".mjs"):
            continue
        source = path.read_text(encoding="utf-8")
        to_check.extend((url, path.parent) for url in LOCAL_SCRIPT.findall(source) if url.startswith((".", "/")))
        for url in DATA_PATH.findall(source):
            data_path = local_path(url, entry.parent, root)
            # Relative literals are resolved by document URL unless the app explicitly
            # uses a module-relative base; support that architecture on request.
            if args.dataset and not url.startswith("/") and "v2-preview/" not in url:
                data_path = (args.dataset.resolve() / str(urlsplit(url).path).lstrip("./").removeprefix("data/")).resolve()
            data_paths[data_path] = url

    all_services, calendars = [], []
    for path, ref in sorted(data_paths.items()):
        if not path.is_file():
            errors.append(f"Missing local data: {ref}")
            continue
        payload = get_json(path)
        if path.name == "calendar.json":
            calendars.extend(payload)
        elif "/manual/" in ref or "/generated/" in ref and path.name == "services.json":
            all_services.extend(payload if isinstance(payload, list) else payload.get("services", []))
    if not all_services:
        errors.append("No loaded generated/manual timetable references found")
    audit_errors, audit_warnings, counts = audit_rail(all_services, calendars, args.date)
    errors.extend(audit_errors)
    warnings.extend(audit_warnings)
    if args.production:
        domain = (root / "CNAME").read_text().strip()
        canonical = f"https://{domain}/"
        if page.canonicals != [canonical]:
            errors.append(f"Root requires exactly one canonical URL: {canonical}")
        if len(page.descriptions) != 1 or not page.descriptions[0]:
            errors.append("Root requires one nonempty description meta")
        if any("noindex" in rule.lower() for rule in page.robots):
            errors.append("Root canonical page is unexpectedly noindex")
        for filename in ("robots.txt", "sitemap.xml"):
            if not (root / filename).is_file():
                errors.append(f"Missing production {filename}")
        sitemap = root / "sitemap.xml"
        if sitemap.is_file():
            try:
                urls = {item.text for item in ElementTree.parse(sitemap).getroot().findall(".//{*}loc")}
                if canonical not in urls or any("/v2-preview" in url for url in urls if url):
                    errors.append("Sitemap must list canonical root and not the preview URL")
            except ElementTree.ParseError:
                errors.append("Malformed sitemap.xml")
        robots = root / "robots.txt"
        if robots.is_file():
            rules = robots.read_text(encoding="utf-8")
            if not re.search(r"^Sitemap:\s*" + re.escape(canonical) + r"sitemap\.xml\s*$", rules, re.I | re.M):
                warnings.append("robots.txt should point to canonical sitemap.xml")
            if re.search(r"^Disallow:\s*/(?:v2-preview/?)?\s*$", rules, re.I | re.M):
                warnings.append("Do not disallow the canonical root or legacy landing page in robots.txt.")
        preview_path = root / "v2-preview/index.html"
        if preview_path.is_file():
            preview = Page()
            preview.feed(preview_path.read_text(encoding="utf-8"))
            if preview.canonicals != [canonical] or not any("noindex" in rule.lower() for rule in preview.robots):
                warnings.append("Legacy preview needs canonical link to root and noindex; do not block crawling it in robots.txt.")
    report = {"entry": str(entry.relative_to(root)), "selected_date": str(args.date),
              "checked_asset_count": len(seen), "checked_data_count": len(data_paths),
              "data_counts": counts, "errors": errors, "warnings": warnings}
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
