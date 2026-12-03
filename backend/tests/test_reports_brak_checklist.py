"""«Hisobotlar» — Brak % and «Lider hisobotlari» in «Asosiy ko'rsatkichlar»
(2026-12-03).

`services/reports.compose` folds: brak % (`defects.brak`, «Nuqsonlar»
«Tahlil»'s headline, two decimals — `pct2`) lands in Key figures with a change
in hundredths of a point, never withheld while the month runs. «Lider
hisobotlari» (`checklist.avg`) is scored in the BROWSER by the leaders' board
functions, so the server only RESERVES the row: every value None, marked
`client: "checklist"` wherever it is lifted.
"""
import unittest
from datetime import date

from app.services import reports


def _months(partial: bool) -> list[dict]:
    return [
        {"from": date(2026, 10, 1), "to": date(2026, 10, 31), "end": date(2026, 10, 31),
         "partial": False, "ym": "2026-10"},
        {"from": date(2026, 11, 1), "to": date(2026, 11, 20 if partial else 30),
         "end": date(2026, 11, 30), "partial": partial, "ym": "2026-11"},
    ]


def _compose(brak, partial=True) -> dict:
    return reports.compose({
        "months": _months(partial), "unit_ids": {1},
        "plan": {}, "eff": {}, "sload": {}, "att": {}, "vkinds": {}, "ontime": {},
        "arc": {}, "kpi": {}, "audits": {}, "turnover": {}, "idle": {}, "idle_share": {},
        "cost": None, "qual": {}, "qual_n": {}, "xav": {}, "vfx_scope": None,
        **({} if brak is None else {"brak": brak}),
        "scope": {"units": 1},
    })


def _rows(out: dict, section: str) -> dict:
    sec = next(s for s in out["sections"] if s["key"] == section)
    return {r["key"]: r for b in sec["blocks"] for r in b["rows"]}


class BrakTest(unittest.TestCase):
    def test_in_key_figures_two_decimals_change_in_hundredths(self):
        rows = _rows(_compose({"2026-10": 0.42, "2026-11": 0.37}), "figures")
        r = rows["defects.brak"]
        self.assertEqual(r["values"], [0.42, 0.37])
        self.assertEqual(r["fmt"], "pct2")
        self.assertEqual(r["section"], "defects")
        self.assertEqual(r["delta"], -0.05)        # kept while the month runs: a rate
        self.assertNotIn("no_delta", r)

    def test_no_sheet_is_a_dash_never_zero(self):
        r = _rows(_compose({"2026-11": 0.37}), "figures")["defects.brak"]
        self.assertEqual(r["values"], [None, 0.37])
        self.assertIsNone(r["delta"])
        self.assertEqual(_rows(_compose(None), "figures")["defects.brak"]["values"], [None, None])

    def test_not_in_the_summary_nor_a_section(self):
        out = _compose({"2026-10": 0.42, "2026-11": 0.37})
        self.assertNotIn("defects.brak", _rows(out, "summary"))
        self.assertNotIn("defects", [s["key"] for s in out["sections"]])


class ChecklistRowTest(unittest.TestCase):
    def test_reserved_last_in_key_figures_for_the_page_to_fill(self):
        rows = _rows(_compose({}), "figures")
        self.assertEqual(list(rows)[-2:], ["defects.brak", "checklist.avg"])
        r = rows["checklist.avg"]
        self.assertEqual(r["client"], "checklist")
        self.assertEqual(r["values"], [None, None])
        self.assertEqual(r["fmt"], "pct")
        self.assertIsNone(r["delta"])

    def test_not_a_section(self):
        self.assertNotIn("checklist", [s["key"] for s in _compose({})["sections"]])


class DeltaTest(unittest.TestCase):
    def test_precision_follows_the_format(self):
        self.assertEqual(reports._delta(0.37, 0.42, "pct2"), -0.05)
        self.assertEqual(reports._delta(3.84, 3.71, "num2"), 0.13)
        self.assertEqual(reports._delta(88.24, 80.0, "pct"), 8.2)


if __name__ == "__main__":
    unittest.main()
