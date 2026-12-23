"""«Brigadirlar KPI» — the operator's rule of 2026-12-16: four yes / no
criteria at 25 % each, the total = the yeses × 25 %.

Turnover is the whole unit pooled, yes at 60 % or below; KRU the average of
the brigadir's audited cells (an unaudited one is not counted, 2026-12-22),
yes at 80 % or above; DKK the
resolved share of the month's quality records, hair included, yes at 90 % or
above and yes with no record at all. No database needed.
"""
import unittest
from types import SimpleNamespace

from app.services import brigadirs_kpi as bk


def _rule():
    return {k: dict(v) for k, v in bk.DEFAULT_RULE.items()}


class WhoIsABrigadir(unittest.TestCase):
    def test_only_an_acting_one_is_left_out(self):
        for kind, yes in (("supervisor", True), ("acting", False), (None, True)):
            self.assertIs(bk.is_brigadir(SimpleNamespace(supervisor_kind=kind)), yes)


class Turnover(unittest.TestCase):
    def test_the_whole_unit_is_one_count(self):
        r = _rule()["turnover"]
        # 2 + 3 left of 40 + 20 working, × 12: 100.0 — not 120, the mean of 60 and 180.
        cells = [{"working": 40, "left": 2}, {"working": 20, "left": 3}]
        x = bk._turnover_of(cells, 12, r)
        self.assertEqual(x["value"], 100.0)
        self.assertIs(x["pass"], False)

    def test_a_cell_nobody_works_in_still_counts_its_leavers(self):
        r = _rule()["turnover"]
        x = bk._turnover_of([{"working": 100, "left": 2}, {"working": 0, "left": 3}], 12, r)
        self.assertEqual(x["value"], 60.0)          # 5 ÷ 100 × 12
        self.assertEqual(x["left_unrated"], 0)

    def test_sixty_exactly_is_yes(self):
        r = _rule()["turnover"]
        self.assertIs(bk._turnover_of([{"working": 100, "left": 5}], 12, r)["pass"], True)
        self.assertIs(bk._turnover_of([{"working": 1000, "left": 51}], 12, r)["pass"], False)   # 61.2

    def test_nobody_working_has_no_figure(self):
        x = bk._turnover_of([{"working": 0, "left": 0}], 12, _rule()["turnover"])
        self.assertIsNone(x["value"])
        self.assertIsNone(x["pass"])


class Dkk(unittest.TestCase):
    def test_ninety_exactly_is_yes(self):
        r = _rule()["okk"]
        self.assertIs(bk._okk_of({"total": 10, "done": 9}, r)["pass"], True)
        self.assertIs(bk._okk_of({"total": 100, "done": 89}, r)["pass"], False)

    def test_no_record_is_yes(self):
        x = bk._okk_of({}, _rule()["okk"])
        self.assertIsNone(x["pct"])
        self.assertIs(x["pass"], True)

    def test_hair_is_counted(self):
        self.assertIs(_rule()["okk"]["skip_hair"], False)


class Kru(unittest.TestCase):
    def test_a_cell_is_the_average_of_its_audits(self):
        c = bk._kru_cell("7411", {"code": "7411", "id": 1},
                         [{"rating": 90.0}, {"rating": 80.0}, {"rating": 75.5}])
        self.assertEqual(c["pct"], 81.83)
        self.assertEqual(c["audits"], 3)

    def test_an_unaudited_cell_has_no_figure(self):
        c = bk._kru_cell("7412", {"code": "7412", "id": 2}, [])
        self.assertIsNone(c["pct"])
        self.assertEqual(c["audits"], 0)

    def test_a_zero_score_is_a_real_zero(self):
        cells = [bk._kru_cell("a", {}, [{"rating": 0.0}]), bk._kru_cell("b", {}, [{"rating": 90.0}])]
        self.assertEqual(bk._kru_of(cells, _rule()["kru"])["value"], 45.0)

    def test_the_brigadir_is_the_plain_average_of_the_audited_cells(self):
        r = _rule()["kru"]
        cells = [bk._kru_cell("a", {}, [{"rating": 100.0}]), bk._kru_cell("b", {}, [{"rating": 90.0}]),
                 bk._kru_cell("c", {}, [])]
        x = bk._kru_of(cells, r)
        self.assertEqual(x["value"], 95.0)          # (100 + 90) ÷ 2, «c» is not counted
        self.assertIs(x["pass"], True)
        self.assertEqual((x["cells"], x["audited"], x["audits"]), (3, 2, 2))

    def test_eighty_exactly_is_yes(self):
        r = _rule()["kru"]
        self.assertIs(bk._kru_of([bk._kru_cell("a", {}, [{"rating": 80.0}])], r)["pass"], True)
        self.assertIs(bk._kru_of([bk._kru_cell("a", {}, [{"rating": 79.94}])], r)["pass"], False)

    def test_no_audited_cell_has_no_figure(self):
        for cells in ([], [bk._kru_cell("a", {}, []), bk._kru_cell("b", {}, [])]):
            x = bk._kru_of(cells, _rule()["kru"])
            self.assertIsNone(x["value"])
            self.assertIsNone(x["pass"])
            self.assertEqual((x["cells"], x["audited"]), (len(cells), 0))


class Places(unittest.TestCase):
    """A brigadir's place: best result first, equal results share a place,
    and places never skip a number (1, 1, 2)."""

    def test_places_never_skip(self):
        rows = [{"pct": n} for n in (75, 25, 75, 50, 0, 50)]
        bk._place(rows)
        self.assertEqual([x["rank"] for x in rows], [1, 3, 1, 2, 4, 2])

    def test_a_result_out_of_three_is_placed_by_its_share(self):
        # 3 of 4 · 2 of 3 (KRU left out) · 2 of 4
        rows = [{"pct": n} for n in (50, 67, 75)]
        bk._place(rows)
        self.assertEqual([x["rank"] for x in rows], [3, 2, 1])

    def test_everybody_level_is_first(self):
        rows = [{"pct": 0}, {"pct": 0}]
        bk._place(rows)
        self.assertEqual([x["rank"] for x in rows], [1, 1])


if __name__ == "__main__":
    unittest.main()
