from datetime import date
import importlib.util
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase

SPEC = importlib.util.spec_from_file_location("audit", Path(__file__).with_name("audit-production.py"))
audit = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(audit)
TODAY = date(2027, 2, 28)


def service(sid, start, finish):
    return {"service_id": sid, "source": "test", "origin": start["station"],
            "destination": finish["station"], "stops": [start, finish]}


def stop(name, t, lat=None, lng=None):
    return {"station": name, "arrival": t, "departure": t, "latitude": lat, "longitude": lng}


class AuditTests(TestCase):
    def test_static_resolution_matches_document_semantics(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            self.assertEqual(audit.local_path("data/a.json?v=1", root / "v2-preview", root),
                             root / "v2-preview/data/a.json")
            self.assertEqual(audit.local_path("/data/a.json", root / "v2-preview", root),
                             root / "data/a.json")
            self.assertIsNone(audit.local_path("https://example.org/a.js", root, root))

    def test_midnight_and_invalid_minutes(self):
        self.assertEqual(audit.minutes("24:05"), 1445)
        self.assertIsNone(audit.minutes("01:60"))
        self.assertIsNone(audit.minutes("48:05"))
        self.assertEqual(audit.day("20270228"), TODAY)

    def test_undated_data_cannot_count_as_timed_coverage(self):
        svc = service("t1", stop("A", "23:59"), stop("B", "24:07"))
        errors, _, report = audit.audit_rail([svc], [], TODAY)
        self.assertEqual(errors, [])
        self.assertEqual(report["undated:no_timetable_evidence"], 1)
        self.assertNotIn("active:stored_gtfs", report)
        self.assertFalse(any(k.startswith("range_candidate:") for k in report))

    def test_distant_station_names_warn_and_calendar_cancel_wins(self):
        svcs = [
            {**service("t1", stop("A", "13:50"), stop("Vitkovac", "14:00", 43.59, 21.55)),
             "service_calendar_id": "c"},
            service("t2", stop("Vitkovac", "14:20", 43.79, 20.79), stop("B", "15:00")),
        ]
        calendars = [{"service_id": "c", "date": "20270228", "exception_type": n} for n in (1, 2)]
        errors, warnings, report = audit.audit_rail(svcs, calendars, TODAY)
        self.assertFalse(errors)
        self.assertTrue(any("Ambiguous station" in warning for warning in warnings))
        self.assertNotIn("active:stored_gtfs", report)

    def test_time_reversal_and_unqualified_planned_service_fail(self):
        svc = {**service("t1", stop("A", "23:59"), stop("B", "00:07")),
               "source": "infrastructure_timetable", "operating_from": "2026-12-12",
               "operating_until": "2027-02-28", "source_details": {"url": "https://infrazs.rs/"}}
        errors, _, report = audit.audit_rail([svc], [], TODAY)
        self.assertTrue(any("times move backward" in error for error in errors))
        self.assertTrue(any("must remain provisional" in error for error in errors))
        self.assertEqual(report["range_candidate:infrastructure_timetable"], 1)
