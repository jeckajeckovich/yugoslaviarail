# Srbija Voz north-corridor PDF pilot

The report-only GitHub Action checks the operator's published
Belgrade Centar–Petrovaradin–Novi Sad TPS–Subotica PDF daily and when
the parser changes. Even an unchanged file is checked for expiry. Reports
compare validity dates and added, removed, or changed train columns against
the previous fingerprint snapshot. The rollover preflight requires 31 days
from the later of 13 December 2026 or the check date, with at least ten
through train columns in each direction that have a timed Novi Sad area stop.
These are printed columns, not a promise of ten trains per day. Passing
means ready for manual review; it never authorises publishing.
Times and train rows are not stored in public Actions cache or deployed.

For local review:

    curl -fsSL 'https://www.srbvoz.rs/wp-content/redvoznje/bgcent_ns_su.pdf' -o /tmp/north.pdf
    python3 -B tools/srbvoz_north_pdf.py /tmp/north.pdf --state /tmp/north-state.json --candidate /tmp/north-review.json --review-from 2026-12-13

Install Poppler (pdftotext) first. The optional candidate contains both
directions, station times and calendar marks, and is not planner-ready.
Coloured table cells, seasonal exceptions, train renumbering, holidays
and stop restrictions need human verification. Unknown layouts or validity
dates or a failed preflight produce a report only, and never overwrite the previous fingerprints.
The PDF pilot never touches GTFS, application files, or published schedules.

## Wider Serbian source watch

A separate read-only workflow checks the official [Srbija Voz PDF catalogue](https://www.srbvoz.rs/wp-content/redvoznje/uvod.pdf),
then each distinct linked route PDF. It also checks the northern corridor’s expiry
daily, even if unchanged, while the pilot above handles train-column comparisons.
It also checks the [infrastructure timetable index](https://arhiva.infrazs.rs/pristup-infrastrukturi/red_voznje-2/)
for new archives and revised archive HTTP fingerprints. It does not download and republish
those archives. Infrastructure plans are not carrier confirmation.

Run at 05:57 UTC daily, or pick a date manually via Actions. Locally:

    python3 -B tools/check_serbian_sources.py --target 2027-02-28 --state /tmp/jugorail-source-state.json

Reports surface first-seen/changed PDFs, links removed from the catalogue, unreadable or
expired validity headers, and fetch failures. A date inside a printed range still requires
checking individual train calendars and operator notices. Warnings are GitHub Actions
annotations, not rider notifications or automated data writes. The cached state contains
fingerprints, public URLs and date ranges only; PDFs, train rows and the existing public
timetable are never published or changed by this monitor. Poppler supplies pdftotext and
pdfinfo. The separate community GTFS validation workflow is unchanged.


### Review a candidate, not just a changed hash

The wider workflow summary links changed files and names both the prior and
current printed periods. It flags missing target-date coverage for the core
north/south sources even if the files didn't change. Opening a new PDF is not
enough: record its effective dates and direction, check each passenger stop
and calendar, and distinguish operator evidence from infrastructure plans.
Never copy a train's operating notes from a different PDF or assume an
unmarked train is confirmed beyond the source's printed range.

Checked 2026-12-05:

- [North, Srbija Voz](https://www.srbvoz.rs/wp-content/redvoznje/bgcent_ns_su.pdf)
  has a printed period 19 October through 12 December 2026. Petrovaradin and
  Novi Sad TPS are distinct rows; use a train's own column. On this PDF ❶
  excludes Saturdays, Sundays, and public holidays; ❷ excludes Saturdays and
  the day before a public holiday. Some columns also have seasonal/stop marks.
- [South, Srbija Voz](https://www.srbvoz.rs/wp-content/redvoznje/bg_ml_lp_st_ni.pdf)
  has a printed period 14 December 2025 through 12 December 2026. Its ❶ label
  excludes Sundays and public holidays (not Saturdays), and ❷ excludes
  Saturdays and the day before a public holiday. Calendar notes are PDF-specific.
- No newer passenger timetable covering February was confirmed in these
  sources. The infrastructure book remains planning-only and cannot be
  promoted automatically.
