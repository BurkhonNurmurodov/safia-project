"""«Auditlar»: one login reads several months of the panel's report, the
month and band rules, and a refused login stops the clock."""
import unittest
from datetime import date

from app.services import panel_audits as pa, sd_panel
from tests.test_sd_panel import _panel


class PanelAuditsTest(unittest.TestCase):
    def test_months_and_bands(self):
        self.assertEqual(pa.months_between(date(2026, 10, 15), date(2027, 1, 2)),
                         [date(2026, 10, 1), date(2026, 11, 1), date(2026, 12, 1), date(2027, 1, 1)])
        self.assertEqual([pa.band_of(v) for v in (95, 90, 85, 75, 70, 0, None)],
                         ["a90", "a80", "a80", "a70", "low", "low", None])

    def test_one_login_reads_every_month(self):
        paths = [sd_panel.report_path("2026-10-01", "2026-10-31", 10),
                 sd_panel.report_path("2026-11-01", "2026-11-30", 16)]
        self.assertTrue(paths[0].endswith("start=2026-10-01&end=2026-10-31&type=10"))
        seen = {}
        with _panel(seen=seen):
            got = sd_panel.read_reports("user1", "pw", paths)
        self.assertEqual([len(got[p]) for p in paths], [2, 2])
        self.assertEqual(seen.get("LoginForm[username]"), ["user1"])

    def test_a_refused_login_raises_before_any_report(self):
        with _panel(post_status=200):
            with self.assertRaises(sd_panel.PanelError) as cm:
                sd_panel.read_reports("user1", "bad", [sd_panel.report_path("2026-10-01", "2026-10-31", 16)])
        self.assertEqual(cm.exception.code, "refused")

    def test_a_changed_page_fails_that_month_only(self):
        with _panel(report="<html>no table</html>"):
            got = sd_panel.read_reports("u", "p", [sd_panel.report_path("2026-10-01", "2026-10-31", 16)])
        err = next(iter(got.values()))
        self.assertIsInstance(err, sd_panel.PanelError)
        self.assertEqual(err.code, "shape")


if __name__ == "__main__":
    unittest.main()


class BrigadirBreakdownTest(unittest.TestCase):
    """«Tahlil»' brigadir ranking: a minus is its cell's brigadir's — or the
    brigadir a room on no cell names — with that brigadir's top questions."""

    def _run(self, rows, f=None):
        from unittest import mock
        from app.models import PanelAuditRow
        cmap = {
            "9422": {"id": 1, "code": "9422", "manager_id": 7, "brigadir": "Axmedova Munisa", "shift": 1},
            "2811": {"id": 2, "code": "2811", "manager_id": 7, "brigadir": "Axmedova Munisa", "shift": 1},
            "7331": {"id": 3, "code": "7331", "manager_id": 9, "brigadir": "O'razov Asqar", "shift": 2},
        }
        brigs = [({"manager_id": 9, "brigadir": "O'razov Asqar", "shift": 2}, pa._skel("O'razov"), pa._skel("Asqar"))]
        items = [PanelAuditRow(workshop=w, workshop_id=None, inspector="I", day=date(2026, 12, d), total=t,
                               question=q, top=top) for w, d, t, q, top in rows]
        with mock.patch.object(pa, "_cmap", return_value=cmap), mock.patch.object(pa, "_brigs", return_value=brigs):
            return pa._by_brigadir(None, items, date(2026, 12, 5), f or {})

    def test_ranked_by_minuses_with_their_reasons(self):
        out = self._run([
            ("9422 - Фасовка", 1, 80.0, "Pol", None),
            ("9422 - Фасовка", 1, 80.0, "Pol", 1),
            ("2811 - Сдоба", 2, 70.0, "Kiyim", None),
            ("Келес морозильник (кру) Урозов Аскар", 3, 60.0, "Harorat", None),
            ("Склад Б2Б", 3, 50.0, "Pol", None),
        ])
        self.assertEqual([b["id"] for b in out["brigadirs"]], [7, 9])
        munisa = out["brigadirs"][0]
        self.assertEqual((munisa["minuses"], munisa["top"], munisa["inspections"], munisa["cells"]), (3, 1, 2, 2))
        self.assertEqual(munisa["avg"], 75.0)
        self.assertEqual(munisa["reasons"][0], {"name": "Pol", "minuses": 2, "top": 1})
        self.assertEqual(out["brigadirs"][1]["cells"], 0)          # a room, on no cell
        self.assertEqual((out["brigadirs_n"], out["unplaced"]), (2, 1))

    def test_a_filter_keeps_only_what_it_names(self):
        rows = [("9422 - Фасовка", 1, 80.0, "Pol", None),
                ("Келес морозильник (кру) Урозов Аскар", 3, 60.0, "Harorat", None)]
        self.assertEqual([b["id"] for b in self._run(rows, {"shift": 2})["brigadirs"]], [9])
        self.assertEqual([b["id"] for b in self._run(rows, {"manager": [7]})["brigadirs"]], [7])
