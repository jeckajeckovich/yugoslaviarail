#!/usr/bin/env python3
"""Report changes in published Serbian rail source documents; never import a timetable."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from hashlib import sha256
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import subprocess
import tempfile
import unicodedata
from urllib.parse import quote, unquote, urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

OPERATOR = "https://www.srbvoz.rs/wp-content/redvoznje/uvod.pdf"
INFRA = "https://arhiva.infrazs.rs/pristup-infrastrukturi/red_voznje-2/"
NORTH = "bgcent_ns_su.pdf"
CAP = 12_000_000
ROMAN = "I II III IV V VI VII VIII IX X XI XII".split()
DATE = r"(\d{1,2})\s*\.\s*(\d{1,2}|[IVX]{1,4})\s*\.?\s*(20\d{2})\s*\.?"
RANGE = re.compile(DATE + r"\s*(?:[–−-]|do)\s*" + DATE, re.I)
LABEL = re.compile(r"red\s+vo[žz]nje|va[žz]i\s+od|timetable", re.I)


NORTH_PDF = f"https://www.srbvoz.rs/wp-content/redvoznje/{NORTH}"
MAIN_SOURCES = {
    "uvod.pdf": "Srbija Voz passenger timetable catalogue",
    NORTH: "Belgrade–Petrovaradin–Novi Sad TPS–Subotica",
    "bg_ml_lp_st_ni.pdf": "Belgrade–Lapovo–Niš",
}


def review_record(url, old, new, target):
    change_kind = change(old, new)
    ranges = new.get("ranges", [])
    previous_ranges = (old or {}).get("ranges", [])
    row = {"url": url, "change": change_kind, "validity": validity(new, target),
           "ranges": ranges, "previous_ranges": previous_ranges}
    name = urlsplit(url).path.rsplit("/", 1)[-1]
    if name in MAIN_SOURCES:
        row["corridor"] = MAIN_SOURCES[name]
    is_change = change_kind != "unchanged"
    if is_change or (name in MAIN_SOURCES and row["validity"] != "target_within_printed_range_check_footnotes"):
        if new["kind"] == "infrastructure_metadata":
            action = "Compare the revised infrastructure book against a carrier publication; keep it provisional."
        elif name == "uvod.pdf":
            action = "Check the new catalogue year and route links; use the route PDFs for journey-level evidence."
        elif row["validity"] == "target_within_printed_range_check_footnotes":
            action = "Verify each direction, passenger boarding stops, and the exact weekend/holiday or date-specific footnotes before proposing import."
        else:
            action = "Do not extend planner coverage from this source; find an effective passenger timetable for the requested date."
        row["review_action"] = action
    return row


def clean_url(url):
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.netloc not in {"www.srbvoz.rs", "arhiva.infrazs.rs"}:
        raise ValueError("URL outside the official monitored hosts")
    path = unquote(parts.path)
    if not path.startswith("/") or any(part in {".", ".."} for part in path.split("/")):
        raise ValueError("Unexpected document URL")
    return f"https://{parts.netloc}{quote(path, safe='/._-')}"


class OfficialRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return super().redirect_request(req, fp, code, msg, headers, clean_url(newurl))


def fetch(url, *, head=False):
    request = Request(clean_url(url), method="HEAD" if head else "GET",
                      headers={"User-Agent": "JugoRail-timetable-source-check/1.0"})
    with build_opener(OfficialRedirect()).open(request, timeout=18) as response:
        data = b"" if head else response.read(CAP + 1)
        if len(data) > CAP:
            raise ValueError("Document exceeds maximum allowed download size")
        return data, response.headers


def pdf_period(text):
    # Route PDFs often print standalone period dates at the foot of the final
    # table sheet; do not mistake a numbered holiday/season footnote for those.
    ranges = set()

    def add(row):
        def parse(values):
            day, month, year = values
            month = int(month) if month.isdigit() else ROMAN.index(month.upper()) + 1
            return date(int(year), month, int(day))
        try:
            first, last = parse(row[:3]), parse(row[3:])
            if first <= last and (last - first).days <= 420:
                ranges.add((first.isoformat(), last.isoformat()))
        except ValueError:
            pass

    for page in text.split("\f"):
        lines = page.splitlines()
        header = " ".join(lines[:12])
        for label in LABEL.finditer(header):
            for row in RANGE.findall(header[label.end():label.end() + 100]):
                add(row)
        if re.search(r"broj\s+voza", text, re.I):
            for line in [line.strip() for line in lines if line.strip()][-6:]:
                match = RANGE.fullmatch(line)
                if match:
                    add(match.groups())
    return sorted(ranges)


def catalog_links(raw):
    links = set()
    for token in raw.split():
        if not token.lower().startswith("https://www.srbvoz.rs/wp-content/redvoznje/"):
            continue
        url = clean_url(token)
        path = urlsplit(url).path
        if (re.fullmatch(r"/wp-content/redvoznje/[A-Za-z0-9_.-]+\.pdf", path, re.I)
                and path.rsplit("/", 1)[-1] not in {NORTH, "uvod.pdf"}):
            links.add(url)
    if not 4 <= len(links) <= 32:
        raise ValueError("Unexpected number of operator PDF links; review the index manually")
    return sorted(links)


class AnchorParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hrefs = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.hrefs.extend(value for key, value in attrs if key == "href" and value)


def archive_links(html, year):
    parser = AnchorParser()
    parser.feed(html)
    links = set()
    for href in parser.hrefs:
        url = urljoin(INFRA, href)
        part = urlsplit(url)
        path = unquote(part.path)
        if part.netloc != "arhiva.infrazs.rs" or not path.startswith("/wp-content/uploads/"):
            continue
        match = re.match(r"/wp-content/uploads/(20\d\d)/", path)
        if (not match or int(match[1]) not in (year - 1, year, year + 1)
                or not re.search(r"reda?\s*vo[žz]nje|knji[žz]ice|izmen[ea]|prelazak", path, re.I)
                or not path.lower().endswith((".pdf", ".7z", ".zip"))):
            continue
        links.add(clean_url(url))
    if not 1 <= len(links) <= 24:
        raise ValueError("Unexpected number of infrastructure links; review the official index")
    return sorted(links)


def poppler(program, option, path):
    args = [program, option, str(path)]
    if program == "pdftotext":
        args.append("-")
    return subprocess.run(args, text=True, encoding="utf-8", errors="replace",
                          capture_output=True, check=True, timeout=20).stdout


def get_pdf(url, *, catalog=False):
    payload, _ = fetch(url)
    if not payload[:1024].lstrip().startswith(b"%PDF-"):
        raise ValueError("Official route URL did not return a PDF")
    with tempfile.TemporaryDirectory() as folder:
        file = Path(folder) / "source.pdf"
        file.write_bytes(payload)
        txt = poppler("pdftotext", "-layout", file)
        if not txt.strip():
            raise ValueError("No readable timetable text; review scans manually")
        links = catalog_links(poppler("pdfinfo", "-url", file)) if catalog else []
    # Layout, colors, and illustrations can change without changing this digest.
    words = " ".join(unicodedata.normalize("NFC", txt).split())
    state = {"kind": "operator_pdf", "sha256": sha256(payload).hexdigest(),
             "text_sha256": sha256(words.encode()).hexdigest(),
             "ranges": [list(period) for period in pdf_period(txt)]}
    return state, links


def get_archive_metadata(url):
    _, headers = fetch(url, head=True)
    meta = {key: headers.get(key) for key in ("ETag", "Last-Modified", "Content-Length")}
    if not meta["ETag"] and not meta["Last-Modified"]:
        raise ValueError("Server did not provide a revision fingerprint")
    signature = sha256(json.dumps(meta, sort_keys=True).encode()).hexdigest()
    return {"kind": "infrastructure_metadata", "sha256": signature}


def change(old, new):
    if old is None:
        return "first_seen"
    if old == new:
        return "unchanged"
    if (new["kind"] == "operator_pdf" and old.get("text_sha256") == new["text_sha256"]
            and old.get("ranges") == new["ranges"]):
        return "pdf_bytes_changed"
    return "review_changed_source"


def validity(state, target):
    if state["kind"] != "operator_pdf":
        return "planned_infrastructure_not_operator_confirmation"
    periods = state["ranges"]
    if not periods:
        return "validity_not_machine_readable"
    # Multiple ranges can belong to different directions or pages. Do not imply
    # both directions are usable just because a single period spans the date.
    matches = [first <= target <= last for first, last in periods]
    if all(matches):
        return "target_within_printed_range_check_footnotes"
    if any(matches):
        return "different_page_ranges_review_required"
    return "target_outside_printed_ranges"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--today", type=date.fromisoformat, default=datetime.now(timezone.utc).date())
    parser.add_argument("--target", type=date.fromisoformat, help="defaults to 14 days after today")
    parser.add_argument("--state", type=Path, required=True)
    args = parser.parse_args()
    target = str(args.target or (args.today + timedelta(days=14)))
    previous = json.loads(args.state.read_text()) if args.state.exists() else {}
    staged = dict(previous)
    entries, errors = [], []
    # Also check the north range daily. The separate pilot still handles its
    # train-column differences only when the PDF bytes change.
    sources = {NORTH_PDF: "operator_pdf"}
    try:
        catalog, links = get_pdf(OPERATOR, catalog=True)
        staged[OPERATOR] = catalog
        entries.append(review_record(OPERATOR, previous.get(OPERATOR), catalog, target))
        sources.update({url: "operator_pdf" for url in links})
        for url in sorted(set(previous) - set(links) - {OPERATOR, NORTH_PDF}):
            if previous[url]["kind"] == "operator_pdf":
                entries.append({"url": url, "change": "link_missing_from_operator_catalog",
                                "review_action": "Find the replacement operator PDF before extending coverage."})
                staged.pop(url, None)
    except (OSError, ValueError, subprocess.SubprocessError) as err:
        errors.append({"url": OPERATOR, "error": str(err)})
        sources.update({url: "operator_pdf" for url in previous
                        if url != OPERATOR and previous[url]["kind"] == "operator_pdf"})

    try:
        index, _ = fetch(INFRA)
        links = archive_links(index.decode("utf-8", errors="replace"), args.today.year)
        sources.update({url: "infrastructure_metadata" for url in links})
        for url in sorted(set(previous) - set(links)):
            if previous[url]["kind"] == "infrastructure_metadata":
                entries.append({"url": url, "change": "link_missing_from_infrastructure_catalog",
                                "review_action": "Check whether a replacement infrastructure revision was published."})
                staged.pop(url, None)
    except (OSError, ValueError) as err:
        errors.append({"url": INFRA, "error": str(err)})
        sources.update({url: "infrastructure_metadata" for url in previous
                        if previous[url]["kind"] == "infrastructure_metadata"})

    def inspect(pair):
        url, kind = pair
        try:
            data = get_pdf(url)[0] if kind == "operator_pdf" else get_archive_metadata(url)
            return url, data, None
        except (OSError, ValueError, subprocess.SubprocessError) as err:
            return url, None, str(err)

    with ThreadPoolExecutor(max_workers=4) as pool:
        for url, data, error in pool.map(inspect, sorted(sources.items())):
            if error:
                errors.append({"url": url, "error": error})
            else:
                entries.append(review_record(url, previous.get(url), data, target))
                staged[url] = data

    args.state.parent.mkdir(parents=True, exist_ok=True)
    fresh = args.state.with_suffix(".tmp")
    fresh.write_text(json.dumps(staged, sort_keys=True, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    fresh.replace(args.state)
    queue = [record for record in entries if record.get("review_action")]
    queue.sort(key=lambda record: ("corridor" not in record, record["change"] == "unchanged", record["url"]))
    report = {"checked_for": target, "changed_state": staged != previous, "documents": entries,
              "review_queue": queue, "unavailable": errors, "published": False}
    print(json.dumps(report, ensure_ascii=False, indent=2), flush=True)
    return 0 if entries else 2


if __name__ == "__main__":
    raise SystemExit(main())
