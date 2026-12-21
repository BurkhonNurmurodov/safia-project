"""«Tibbiy ko'rik» shift-start notices (docs/med-check.md): which group a
worker stands in, and the message drawn from it — pure, no database."""
import unittest
from datetime import date

from app.services import med_check as M
from app.services import med_notice as N
from app.services import med_notice_rich as R

NOW = date(2026, 12, 22)


def _row(eid, name, cell, next_d, visit=None):
    return {"id": eid, "name": name, "cell": cell, **M.judge(NOW, next_d, visit)}


CELLS = {1: {"id": 1, "code": "7331", "unit": 10, "leader": "Ruziyeva Iqbol"},
         2: {"id": 2, "code": "7416", "unit": 10, "leader": "Karimova Jamila"}}

ROWS = [
    _row("1", "Toshmatova Dilnoza", 1, date(2026, 12, 20)),            # expired 19 Dec
    _row("2", "Aliyev Sardor", 1, date(2026, 12, 9)),                   # expired 8 Dec
    _row("3", "Xolmatova Malika", 1, date(2027, 1, 4)),                 # late, valid to 3 Jan
    _row("4", "Nazarova Gulnora", 2, date(2027, 1, 8)),                 # soon
    _row("5", "Bek Bekzod", 2, None),                                   # no date
    _row("6", "Ok Person", 2, date(2027, 5, 1)),                        # fine
    _row("7", "Waiting Expired", 2, date(2026, 12, 21), visit=date(2026, 12, 18)),
    _row("8", "Waiting Valid", 2, date(2027, 1, 2), visit=date(2026, 12, 20)),
    _row("9", "Nodate Visited", 2, None, visit=date(2026, 12, 20)),
]


def _payload(kind="leader", cells=(1, 2)):
    p = {"date": NOW.isoformat(), "warn_days": M.WARN_DAYS, "kind": kind,
         "who": "Rahimova Nodira", "shift": 1,
         "cells": [{"id": c, "code": CELLS[c]["code"]} for c in cells]}
    N._fill(p, [r for r in ROWS if r["cell"] in cells], CELLS)
    per = p.pop("_per_cell")
    if kind == "unit":
        p["cells"] = [{"id": c, "code": CELLS[c]["code"], "leader": CELLS[c]["leader"], **per[c]}
                      for c in cells if c in per]
    return p


class Groups(unittest.TestCase):
    def test_each_worker_lands_in_one_group(self):
        p = _payload()
        self.assertEqual([r["name"] for r in p["red"]],
                         ["Aliyev Sardor", "Toshmatova Dilnoza", "Waiting Expired"])
        self.assertEqual([r["name"] for r in p["late"]], ["Xolmatova Malika"])
        self.assertEqual([r["name"] for r in p["soon"]], ["Nazarova Gulnora"])
        # No date — with or without a clinic mark — is counted, never listed.
        self.assertEqual(p["nodate"], 2)
        # Waiting: the expired one (listed ⏳ under red) and the valid one.
        self.assertEqual(p["waiting"], 2)

    def test_days(self):
        p = _payload()
        self.assertEqual(p["red"][0]["ago"], 14)      # 8 Dec → 22 Dec
        self.assertEqual(p["red"][1]["ago"], 3)       # 19 Dec
        self.assertEqual(p["late"][0]["left"], 12)    # valid to 3 Jan
        self.assertTrue(p["red"][2]["waiting"])

    def test_per_cell_tally(self):
        p = _payload("unit")
        by = {c["code"]: (c["red"], c["late"], c["soon"]) for c in p["cells"]}
        self.assertEqual(by, {"7331": (2, 1, 0), "7416": (1, 0, 1)})


class Message(unittest.TestCase):
    def test_every_language_renders(self):
        for lang in ("uz", "uz_cyrl", "ru", "en"):
            for kind in ("leader", "unit"):
                p = _payload(kind)
                body = R.leader_body(p, lang) if kind == "leader" else R.unit_body(p, lang)
                self.assertTrue(body.startswith("<h3>🔴 "), (lang, kind))
                self.assertIn("<table bordered striped>", body)
                self.assertTrue(R.classic(p, lang))

    def test_short_names_and_waiting_mark(self):
        body = R.leader_body(_payload(), "uz")
        self.assertIn("A. Sardor", body)
        self.assertIn("⏳ W. Expired", body)
        self.assertNotIn("Ok Person", body)

    def test_brigadir_names_only_today(self):
        body = R.unit_body(_payload("unit"), "uz")
        self.assertNotIn("G. Nazarova", body)
        self.assertNotIn("N. Gulnora", body)
        self.assertIn("🟡 1 xodim 5 kun ichida", body)

    def test_heading_icon_is_the_worst(self):
        p = _payload(cells=(2,))
        p["red"] = []
        p["count"]["red"] = 0
        self.assertTrue(R.leader_body(p, "uz").startswith("<h3>🟡 "))

    def test_long_group_is_capped(self):
        p = _payload()
        p["red"] = [dict(p["red"][0], name=f"Worker{i} X") for i in range(R.CAP + 4)]
        p["count"]["red"] = len(p["red"])
        body = R.leader_body(p, "uz")
        self.assertIn("+ yana 4 xodim", body)
        self.assertEqual(body.count("Worker"), R.CAP)

    def test_text_is_escaped(self):
        p = _payload()
        p["red"][0]["name"] = "A <b>B"
        self.assertNotIn("<b>B", R.leader_body(p, "uz").replace("<b>B.", ""))


if __name__ == "__main__":
    unittest.main()
