import importlib.util
from pathlib import Path
from datetime import date, timedelta
import tempfile
import unittest
from zipfile import ZipFile

spec = importlib.util.spec_from_file_location("refresh", Path(__file__).with_name("refresh-gtfs.py"))
refresh = importlib.util.module_from_spec(spec)
spec.loader.exec_module(refresh)
TODAY = date(2026, 12, 4)


def days(first, last, count=12):
    return {TODAY + timedelta(days=offset): count for offset in range(first, last + 1)}


class ValidatorTests(unittest.TestCase):
    def test_accept_extended_coverage(self):
        self.assertFalse(refresh.validate({"SRB": days(0, 25)}, {"SRB": days(-10, 8)}, TODAY, 14))

    def test_short_horizon_rejected(self):
        self.assertIn("requires at least 2026-12-18",
                      refresh.validate({"SRB": days(0, 9)}, {"SRB": days(-10, 8)}, TODAY, 14)[0])

    def test_longer_baseline_cannot_be_removed(self):
        self.assertIn("requires at least 2026-12-29",
                      refresh.validate({"SRB": days(0, 23)}, {"SRB": days(-10, 25)}, TODAY, 14)[0])

    def test_preexisting_hole(self):
        data = days(0, 25)
        del data[TODAY + timedelta(days=8)]
        self.assertIn("drops 1 covered future dates",
                      refresh.validate({"SRB": data}, {"SRB": days(-10, 12)}, TODAY, 14)[0])

    def test_operator_or_corridor_omitted(self):
        self.assertEqual(refresh.validate({"SRB": days(0, 25)},
                                          {"SRB": days(-10, 12), "HU-link": days(-10, 12)},
                                          TODAY, 14), ["HU-link: no dated coverage"])

    def test_regression_against_expired_feed(self):
        self.assertIn("drops from 84 to 14",
                      refresh.validate({"SRB": days(0, 25, 2)}, {"SRB": days(-15, -2)}, TODAY, 14)[0])

    def test_transliteration(self):
        self.assertEqual("Београд центар / Суботица / Љиг / Ђурђево".translate(refresh.TO_LATIN),
                         "Beograd centar / Subotica / Ljig / Đurđevo")

    def test_archive_missing_required_files(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            with ZipFile(root / "feed.zip", "w") as archive:
                archive.writestr("../escape", "dummy")
            with self.assertRaises(ValueError):
                refresh.extract(root / "feed.zip", root)


if __name__ == "__main__":
    unittest.main()
