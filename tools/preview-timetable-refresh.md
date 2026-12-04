# Preview timetable refresh

The scheduled GitHub Actions job checks the latest community feed daily at 05:17 UTC and
can also be run manually. Changes to the validator run a report-only smoke check. It reports aggregate per-operator and corridor coverage; it does
not publish data or update the public site by default. A rejected feed is recorded in the summary and leaves the current preview data in place.

Locally (Python 3.10+ and Node.js):

```sh
python3 -B tools/refresh-gtfs.py /tmp/feed.zip /tmp/jugorail-staged
python3 -B -m unittest discover -s tools -p 'test_refresh_gtfs.py'
```

The current community archive attributes OpenStreetMap, but does not grant clearly documented
timetable redistribution rights. Before releasing its generated datasets, verify a licence
for the timetable itself (and any required attribution); merely having a public ZIP does
not establish it. The job accepts only explicit dated GTFS and does not infer service.

If redistribution is approved, set repository variables `JUGORAIL_GTFS_REDISTRIBUTION_APPROVED`
and `JUGORAIL_GTFS_OPEN_PR` to `true` and allow Actions to create pull requests. The validated
change would be a draft PR touching only `v2-preview/data/generated/`; inspect dates and route
coverage before intentionally merging. The root timetable and manually sourced preview
data are never targets of this job. Disable either variable to stop proposal creation.
