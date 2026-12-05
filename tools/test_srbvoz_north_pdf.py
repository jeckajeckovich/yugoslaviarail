import copy
import json
import unittest
from contextlib import redirect_stdout
from datetime import date
from io import StringIO
from pathlib import Path
from subprocess import CompletedProcess
from tempfile import TemporaryDirectory
from unittest.mock import patch
from srbvoz_north_pdf import between_dates, compare, main, normalize_trip, parse_layout, preflight


def example(marker="❶"):
    def page(north):
        ids = list(range(12540, 12551))
        first, last = ("Beograd centar", "Subotica") if north else ("Subotica", "Beograd centar")
        def row(label, cells):
            return f"{label:24}" + "".join(f"{v:^10}" for v in cells)
        return "\n".join((
            first + " - Petrovaradin - " + last,
            row("Broj voza", ids),
            row("Kalendar saobraćaja", [marker] + [""] * 10),
            row(first, ["5 54"] * 11),
            row("Novi Sad TPS", ["6 41"] * 11),
            row("Novi Sad TPS", ["6 42"] * 11),
            row(last, ["7 28"] * 11),
            "❶ ne saobraća subotom, nedeljom i državnim praznikom",
            "19. X 2026. - 12. XII 2026",
        ))
    return page(True) + "\f" + page(False)


class PilotTests(unittest.TestCase):
    def test_both_directions_and_arrival_departure_dwell(self):
        result = parse_layout(example())
        self.assertEqual(result["issues"], [])
        self.assertEqual(len(result["records"]), 22)
        route = result["records"]["north:12540"]
        self.assertEqual(route["stops"][1], {"station": "Novi Sad TPS", "arrival": "06:41", "departure": "06:42", "markers": []})
        self.assertEqual(route["calendar_marks"], ["❶"])
        self.assertTrue(result["review_required"])

    def test_missing_direction_fails(self):
        self.assertTrue(parse_layout(example().split("\f")[0])["issues"])

    def test_missing_and_ambiguous_dates_cannot_pass(self):
        self.assertIsNone(between_dates("XII 2026"))
        self.assertIsNone(between_dates("19. X 2026 - 12. XII 2026; 13. XII 2026 - 11. XII 2027"))

    def test_new_unrecognised_row_requires_review(self):
        text = example().replace("Novi Sad TPS", "New platform", 1)
        self.assertTrue(any("unrecognised" in issue for issue in parse_layout(text)["issues"]))

    def test_changes_report_without_storing_stop_times(self):
        candidate = parse_layout(example())
        _, state = compare(candidate, None)
        self.assertNotIn("stops", str(state))
        self.assertFalse(compare(candidate, json.loads(json.dumps(state)))[0]["validity_changed"])
        changed = copy.deepcopy(candidate)
        changed["records"]["north:12540"]["stops"][0]["departure"] = "05:55"
        changed["records"].pop("south:12550")
        report, _ = compare(changed, state)
        self.assertEqual(report["changed"], ["north:12540"])
        self.assertEqual(report["removed"], ["south:12550"])

    def test_midnight_is_explicit_not_fabricated(self):
        a = normalize_trip([("S1", 23 * 60 + 59, ""), ("S2", 10, "")])
        self.assertEqual(a[-1]["arrival"], "24:10")
        with self.assertRaises(ValueError):
            normalize_trip([("S1", 10 * 60, ""), ("S2", 9 * 60, "")])


    def test_rollover_rejects_an_unchanged_expiring_timetable(self):
        result = preflight(parse_layout(example()), date(2026, 12, 13))
        self.assertEqual(result["status"], "blocked")
        self.assertEqual(result["window"], ["2026-12-13", "2027-01-12"])
        self.assertEqual(result["counts"]["north"]["through_columns"], 11)
        self.assertFalse(result["may_publish_automatically"])

    def test_next_timetable_passes_to_manual_review_not_publication(self):
        candidate = parse_layout(example())
        candidate["validity"] = ["2026-12-13", "2027-01-12"]
        self.assertEqual(preflight(candidate, date(2026, 12, 13))["status"], "ready_for_manual_review")
        candidate["validity"][1] = "2027-01-11"
        self.assertEqual(preflight(candidate, date(2026, 12, 13))["status"], "blocked")

    def test_suburban_and_one_direction_gaps_are_rejected(self):
        candidate = parse_layout(example())
        candidate["validity"] = ["2026-12-13", "2027-02-28"]
        for n in ("south:12540", "south:12541"):
            candidate["records"][n]["stops"].pop(0)
        self.assertEqual(preflight(candidate, date(2026, 12, 13))["status"], "blocked")
        self.assertEqual(preflight(candidate, date(2026, 12, 13))["counts"]["south"]["through_columns"], 9)

    def test_passenger_station_names_are_not_conflated_or_assumed(self):
        candidate = parse_layout(example())
        candidate["validity"] = ["2026-12-13", "2027-02-28"]
        for row in candidate["records"].values():
            row["stops"][1]["station"] = "Petrovaradin" if row["direction"] == "north" else "Rangirna"
        result = preflight(candidate, date(2026, 12, 13))
        self.assertEqual(result["counts"]["north"]["via_petrovaradin"], 11)
        self.assertEqual(result["counts"]["north"]["via_novi_sad_tps"], 0)
        self.assertEqual(result["status"], "blocked")

    def test_blocked_cli_keeps_prior_files_byte_for_byte(self):
        with TemporaryDirectory() as folder:
            pdf, state, candidate = (Path(folder) / s for s in ["source.pdf", "state.json", "ready.json"])
            pdf.write_bytes(b"%PDF-testing")
            state.write_text('{"trains":{},"validity":null}\n')
            candidate.write_text("previous candidate")
            args = ["parser", str(pdf), "--state", str(state), "--candidate", str(candidate), "--review-from", "2026-12-13"]
            parsed_pdf = CompletedProcess(["pdftotext"], 0, example())
            stdout = StringIO()
            with patch("sys.argv", args), patch("srbvoz_north_pdf.subprocess.run", return_value=parsed_pdf), redirect_stdout(stdout):
                self.assertEqual(main(), 2)
            self.assertEqual(json.loads(stdout.getvalue())["preflight"]["status"], "blocked")
            self.assertEqual(state.read_text(), '{"trains":{},"validity":null}\n')
            self.assertEqual(candidate.read_text(), "previous candidate")


if __name__ == "__main__":
    unittest.main()
