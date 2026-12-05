from datetime import date
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from unittest import TestCase, mock

import check_serbian_sources as src


def href(path):
    return f"https://www.srbvoz.rs/wp-content/redvoznje/{path}.pdf"


class SourceMonitorTest(TestCase):
    def test_date_headers_both_formats_and_no_footnotes(self):
        body = ("Red vožnje: 13. XII 2026. - 11. XII 2027.\f"
                "Važi od 14.12.2025. do 12.12.2026. godine\n"
                + "\n" * 12 + "Važi od 01.01.2025. do 01.01.2026.")
        self.assertEqual(src.pdf_period(body), [
            ("2025-12-14", "2026-12-12"), ("2026-12-13", "2027-12-11")])

    def test_ambiguous_and_expired_ranges(self):
        pdf = {"kind": "operator_pdf", "ranges": [
            ["2025-12-14", "2026-12-12"], ["2026-12-13", "2027-12-11"]]}
        self.assertEqual(src.validity(pdf, "2027-02-28"), "different_page_ranges_review_required")
        self.assertEqual(src.validity(pdf, "2027-12-12"), "target_outside_printed_ranges")
        pdf["ranges"] = []
        self.assertEqual(src.validity(pdf, "2027-02-28"), "validity_not_machine_readable")

    def test_catalog_discovery_dedupes_and_does_not_follow_random_links(self):
        accepted = [href(name) for name in ["ni", "si", "pg", "senta"]]
        tokens = accepted + [
            accepted[0] + "?v=1", href("bgcent_ns_su"), "http://localhost/private.pdf",
            "https://www.srbvoz.rs.evil.test/wp-content/redvoznje/hijack.pdf",
            "https://www.srbvoz.rs/not_the_path/outside.pdf"]
        self.assertEqual(src.catalog_links("\n".join(tokens)), sorted(accepted))

    def test_catalog_incomplete_cannot_replace_previous_links(self):
        with self.assertRaises(ValueError):
            src.catalog_links(href("ni"))

    def test_archive_discovery_is_limited_to_official_recent_documents(self):
        html = ('<a href="/wp-content/uploads/2026/12/Knjizice reda voznje 2026-2027.7z">official</a>'
                '<a href="https://elsewhere.test/2026/Knjizice reda voznje.7z">external</a>'
                '<a href="/wp-content/uploads/2021/12/Knjizice reda voznje 2021.7z">old</a>')
        self.assertEqual(src.archive_links(html, 2026), [
            "https://arhiva.infrazs.rs/wp-content/uploads/2026/12/Knjizice%20reda%20voznje%202026-2027.7z"])

    def test_change_distinguishes_bytes_diff_from_text_change(self):
        a = {"kind": "operator_pdf", "ranges": [], "sha256": "a", "text_sha256": "same"}
        self.assertEqual(src.change(a, {**a, "sha256": "b"}), "pdf_bytes_changed")
        self.assertEqual(src.change(a, {**a, "text_sha256": "different"}), "review_changed_source")

    def test_failed_sources_preserve_previous_hash(self):
        with TemporaryDirectory() as scratch:
            state = Path(scratch) / "state.json"
            previous = {href("ni"): {"kind": "operator_pdf", "sha256": "old"}}
            state.write_text(json.dumps(previous))
            with mock.patch.object(src, "get_pdf", side_effect=OSError("down")), \
                 mock.patch.object(src, "fetch", side_effect=OSError("down")), \
                 mock.patch.object(sys, "argv", ["check", "--state", str(state)]), \
                 mock.patch("builtins.print"):
                self.assertEqual(src.main(), 2)
            self.assertEqual(json.loads(state.read_text()), previous)
