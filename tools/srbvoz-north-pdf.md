# Srbija Voz north-corridor PDF pilot

The report-only GitHub Action checks the operator's published
Belgrade Centar–Petrovaradin–Novi Sad TPS–Subotica PDF daily and when
the parser changes. Identical bytes skip re-parsing; a changed file is
compared with the previous snapshot using train fingerprints. Reports show
validity dates, added/removed/changed train columns, and unresolved footnotes.
Times and train rows are not stored in public Actions cache or deployed.

For local review:

    curl -fsSL 'https://www.srbvoz.rs/wp-content/redvoznje/bgcent_ns_su.pdf' -o /tmp/north.pdf
    python3 -B tools/srbvoz_north_pdf.py /tmp/north.pdf --state /tmp/north-state.json --candidate /tmp/north-review.json

Install Poppler (pdftotext) first. The optional candidate contains both
directions, station times and calendar marks, and is not planner-ready.
Coloured table cells, seasonal exceptions, train renumbering, holidays
and stop restrictions need human verification. Unknown layouts or validity
dates produce a report only, and never overwrite the previous fingerprints.
The PDF pilot never touches GTFS, application files, or published schedules.
