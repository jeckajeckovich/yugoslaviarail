# JugoRail production cutover

Keep the live custom domain in `CNAME`. Publish a single canonical page at
`https://jugorail.jeckovich.uk/`. Do not use an HTML `base` tag to repair fetch
paths: it also changes navigation anchors and form URL resolution. The current
GitHub Action checks and can prepare a gated draft PR against
`v2-preview/data/generated/`; until that path is explicitly migrated, reuse
the same data files at both URLs. If root reuses preview JS modules, establish
one correct URL base in code (e.g. resolve each data URL against the module URL)
and test its network requests from both landing URLs. Do not copy timetable files
into two sets and expect scheduled checks to keep both synchronized.

The retired preview should either forward to root and provide a link for
JavaScript-disabled users, or remain available with one root canonical link
and a noindex directive. Retain old preview module/data URLs if any entry page
still references them. GitHub Pages uses static files: an HTML/JS forward is
not a server-side 301. Keep the preview page crawlable if serving a noindex
directive; blocking it in robots.txt prevents crawlers from seeing the directive.
List only the root URL in the sitemap. Add root title, description, canonical,
and a readable description of coverage and limitations in static HTML.

## Check the deployed data honestly

Run the existing JS application tests, then the read-only auditor:

    node --test v2-preview/tests/*.test.mjs
    python3 -B -m unittest discover -s tools -p 'test_*.py'
    python3 -B tools/audit-production.py --entry v2-preview/index.html --date 2027-02-28

For a production build:

    python3 -B tools/audit-production.py --entry index.html --production --date 2027-02-28

If root reuses module-relative preview data paths and the source still uses
literal relative paths, add `--dataset v2-preview/data`. The audit checks local
asset/JSON references, the registered canonical, sitemap/robots, calendar
exceptions, operating periods, coordinate ranges, ambiguous station names
and chronological stop times including GTFS hours after midnight. Coverage
counts are data candidates before planner-specific replacements and routing,
not a guarantee a train runs or that a journey is bookable.

Known at 2f5f48d: the base GTFS expires 12 December 2026. The 105 Serbian
infrastructure records ending 28 February 2027 are provisional; 2 dated
operator records are candidates on that date. Among the loaded legacy Bosnia
files, 33 entries have no explicit operating date range; keep them out of
dated journey searches. Two real Serbian stations both called Vitkovac are
65.2 km apart (GTFS stops 7200690 and 7200431). They must not share a graph
key or permit a transfer; keep source identities distinct even when displaying
similar names.

After Pages deploys, fetch root and the legacy URL and verify landing/SEO
metadata and core JS/JSON HTTP status and content type. In a fresh browser,
test dated Serbia, operator cross-border, at least one real transfer, empty
coverage, and the route dropdown/map together. Confirm the release marker or
served assets have changed before calling the deployment live.
