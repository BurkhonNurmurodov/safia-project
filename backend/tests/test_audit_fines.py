"""«Jarimalar» — a technologist's fines off a cell's month of the technical
audit (services/tech_audit.py, docs/audits.md): the average minus the sum of
the fines, no floor, a cell with no audit starting from 0 %, and the 2nd of the
next month as the last day a fine is the author's to change."""
import unittest
import unittest.mock
from datetime import date

from app.services import tech_audit as ta


class FinesOffTheMonth(unittest.TestCase):
    CMAP = {k: {"id": i, "code": k, "owner_id": i, "owner": f"O{k}", "archived": False}
            for i, k in enumerate(["7416", "9422", "8920"], 1)}

    def _ranking(self, audits, fines):
        with unittest.mock.patch.object(ta, "ranked", return_value=True), \
                unittest.mock.patch.object(ta, "owned", return_value=True):
            out = ta.aggregate(audits, self.CMAP, ta.json.loads(ta.json.dumps(ta.DEFAULT_RULE)), fines=fines)
        return {x["code"]: x for x in out["ranking"]}

    def test_two_fines_on_one_cell_add_up_and_move_the_band(self):
        audits = [{"date": "2026-11-04", "division": "7416 - Цех", "workshop_id": 1, "rating": 92.5}]
        fines = [{"id": 1, "cell_id": 1, "pct": 5, "reason": "a"}, {"id": 2, "cell_id": 1, "pct": 3, "reason": "b"}]
        row = self._ranking(audits, fines)["7416"]
        self.assertEqual((row["avg"], row["fine"], row["pct"], row["score"]), (92.5, 8, 84.5, 2))
        self.assertEqual([f["id"] for f in row["fines"]], [1, 2])

    def test_no_audit_with_a_fine_is_zero_minus_it_and_without_one_stays_blank(self):
        row = self._ranking([], [{"id": 1, "cell_id": 2, "pct": 5, "reason": "a"}])
        self.assertEqual((row["9422"]["pct"], row["9422"]["score"]), (-5.0, 0))
        self.assertEqual((row["8920"]["pct"], row["8920"]["score"]), (None, None))

    def test_fines_past_the_average_go_negative(self):
        audits = [{"date": "2026-11-04", "division": "8920", "workshop_id": 3, "rating": 40.0}]
        row = self._ranking(audits, [{"id": 1, "cell_id": 3, "pct": 50, "reason": "a"}])["8920"]
        self.assertEqual((row["pct"], row["score"]), (-10.0, 0))

    def test_a_month_is_open_through_the_2nd_of_the_next(self):
        nov = date(2026, 11, 1)
        self.assertTrue(ta.fine_open(nov, date(2026, 11, 30)))
        self.assertTrue(ta.fine_open(nov, date(2026, 12, 2)))
        self.assertFalse(ta.fine_open(nov, date(2026, 12, 3)))
        self.assertTrue(ta.fine_open(nov, date(2026, 12, 3), admin=True))
        self.assertTrue(ta.fine_open(date(2026, 12, 1), date(2027, 1, 2)))   # December → 2 January
        self.assertFalse(ta.fine_open(date(2026, 12, 1), date(2026, 11, 30), admin=True))   # never ahead


if __name__ == "__main__":
    unittest.main()
