"""«Liderlar KPI» (2026-11-30): places never skip a number, every group a
cell belongs to has its own, the page opens on the month just ended for its
first three days, and a leader's answer keeps only their own cells."""
import unittest
from datetime import datetime


def _row(key, total, score, factory, shift, unit):
    return {"key": key, "code": key, "total": total, "concerns": {"score": score},
            "factory_id": factory, "shift": shift, "manager_id": unit}


class PlacesTest(unittest.TestCase):
    def test_ties_share_a_place_and_the_next_one_follows(self):
        from app.services.leaders_kpi import _place

        rows = [_row("a", 4.0, 5, 1, 1, 10), _row("b", 4.0, 4, 1, 2, 11),
                _row("c", 3.5, 5, 1, 1, 10), _row("d", 3.0, 1, 1, 1, 12), _row("e", 4.5, 5, 2, 1, 20)]
        _place(rows)
        by = {r["key"]: r for r in rows}
        self.assertEqual([by[k]["places"]["plant"] for k in "abcd"], [1, 1, 2, 3])   # never 1, 1, 3
        self.assertEqual(by["e"]["places"]["plant"], 1)                             # another plant
        # The number every screen prints is the place across ALL plants.
        self.assertEqual([by[k]["rank"] for k in "eabcd"], [1, 2, 2, 3, 4])
        self.assertEqual(by["c"]["rank_of"], 5)
        self.assertEqual(by["c"]["places"]["unit"], 2)
        self.assertEqual(by["c"]["of"], {"all": 5, "plant": 4, "shift": 3, "unit": 2})

    def test_the_first_days_open_on_the_month_before(self):
        from app.services.leaders_kpi import default_month

        self.assertEqual(default_month(datetime(2026, 12, 1)).isoformat(), "2026-11-01")
        self.assertEqual(default_month(datetime(2026, 12, 3, 23)).isoformat(), "2026-11-01")
        self.assertEqual(default_month(datetime(2026, 12, 4)).isoformat(), "2026-12-01")
        self.assertEqual(default_month(datetime(2026, 11, 2)).isoformat(), "2026-11-01")   # never before VIEW_FROM

    def test_a_leader_gets_only_their_own_cells(self):
        from app.services.leaders_kpi import mine

        full = {"month": "2026-11", "state": "open", "kpis": [], "rules": {},
                "rows": [{**_row("a", 4.0, 5, 1, 1, 10), "owner_id": 7},
                         {**_row("b", 3.0, 4, 1, 1, 10), "owner_id": 8}],
                "turnover": {"rule": {}, "ranking": [{"key": "a"}, {"key": "b"}],
                             "leavers": [{"cell_key": "a", "name": "x"}, {"cell_key": "b", "name": "y"}],
                             "notes": ["someone else's"]},
                "foreign": {"complaints": [{"cell_key": "b"}], "ranking": []},
                "audit": {"audits": [{"key": "a"}, {"key": "b"}]},
                "compliance": {"ranking": [{"key": "a"}], "rule": {}}}
        out = mine(full, {"a"})
        self.assertEqual([r["key"] for r in out["rows"]], ["a"])
        self.assertEqual(out["turnover"]["leavers"], [{"cell_key": "a", "name": "x"}])
        self.assertNotIn("notes", out["turnover"])
        self.assertEqual(out["foreign"]["complaints"], [])
        self.assertEqual(out["audit"]["audits"], [{"key": "a"}])
        self.assertTrue(out["compliance"]["hr_pending"])
        self.assertEqual(out["compliance"]["ranking"], [])
        self.assertEqual(out["plants"]["1"]["cells"], 2)                     # the plant's average spans both


if __name__ == "__main__":
    unittest.main()
