"""A guest's position and department read from Verifix (`profile_post`,
2026-12-22): the tie first, then a name only ONE working person carries."""
from __future__ import annotations

import unittest
from types import SimpleNamespace as NS
from unittest import mock

from app.services import profile_post


def _emp(eid, name, job="j1", div="d1", unit="d1", status="W", **kw):
    return {"id": eid, "name": name, "status": status, "job": job, "div": div, "unit": unit, **kw}


ORG = {
    "divs": {"d1": {"id": "d1", "name": "HR департамент"},
             "d2": {"id": "d2", "name": "Отдел обучения"},
             "c1": {"id": "c1", "name": "7416 Цех", "raw_code": "7416"},
             "k6": {"id": "k6", "name": "Отдел инвентаря производство", "raw_code": "0006"},
             "n1": {"id": "n1", "name": "111", "raw_code": "111"}},
    "jobs": {"j1": {"id": "j1", "name": "Специалист"}, "j2": {"id": "j2", "name": "Инженер"}},
    "emps": {e["id"]: e for e in [
        _emp("1", "SHERKULOVA NAFISA ALISHER QIZI", unit="d2"),
        _emp("2", "XUSANOV AZIMJON BOTIR O'G'LI", job="j2"),
        _emp("3", "OMONOV SARDOR ALI O'G'LI"), _emp("4", "OMONOV SARDOR VALI O'G'LI"),
        _emp("5", "KARIMOV OLIM", status="D", dismissed="2026-11-01"),
        _emp("6", "RAHIMOV JASUR", div="", unit="c1"),
        _emp("7", "AYUPOV ASOMIDDIN", div="k6", unit="k6"),
        _emp("8", "TOSHEV BEK", div="n1", unit="d2"), _emp("9", "TOSHEV ANVAR", div="n1", unit="n1"),
        _emp("10", "SODIQOV ALI", unit="c1"),
    ]},
}


class Posts(unittest.TestCase):
    def _posts(self, *profiles, held=()):
        db = mock.MagicMock()
        db.query.return_value.filter.return_value.all.return_value = [NS(our_id=i) for i in held]
        profile_post._index.update(at=None, val=None)
        with mock.patch.object(profile_post.verifix_org, "stored", return_value=(ORG, None)), \
             mock.patch.object(profile_post.verifix_org, "guard", return_value=None):
            return profile_post.posts(db, [NS(id=i, name=n, vfx_employee_id=v) for i, n, v in profiles])

    def test_a_name_in_either_order_finds_the_one_working_person(self):
        got = self._posts((1, "Nafisa Sherkulova", None), (2, "Xusanov Azimjon", None))
        self.assertEqual((got[1]["job"], got[1]["dept"], got[1]["seat"], got[1]["by"]),
                         ("Специалист", "HR департамент", "Отдел обучения", "name"))
        self.assertEqual((got[2]["job"], got[2]["seat"]), ("Инженер", None))

    def test_the_tie_wins_over_the_name(self):
        got = self._posts((1, "Nafisa Sherkulova", "2"))[1]
        self.assertEqual((got["job"], got["by"]), ("Инженер", "tie"))

    def test_nobody_is_guessed(self):
        got = self._posts((1, "Sardor Omonov", None), (2, "Olim Karimov", None),
                          (3, "Karimov Olim", None), (4, "Play Reviewer", None),
                          (5, "Nafisa Sherkulova", None), held=(5,))
        self.assertEqual({k: v["why"] for k, v in got.items()},
                         {1: "ambiguous", 2: "not_working", 3: "not_working", 4: "not_found", 5: "untied"})

    def test_a_tied_leaver_says_so(self):
        got = self._posts((1, "Karimov Olim", "5"), (2, "Rahimov Jasur", None))
        self.assertEqual(got[1]["left"], "2026-11-01")
        self.assertEqual((got[2]["dept"], got[2]["seat"]), ("Цех", None))

    def test_a_department_is_its_name_never_its_code(self):
        got = self._posts((1, "a", "7"), (2, "b", "8"), (3, "c", "9"), (4, "d", "10"))
        self.assertEqual([(got[i]["dept"], got[i]["seat"]) for i in (1, 2, 3, 4)],
                         [("Отдел инвентаря производство", None),   # coded, and named
                          ("Отдел обучения", None),                 # named by a number: its seat
                          ("111", None),                            # nothing better anywhere
                          ("HR департамент", "7416")])              # a cell seat stays its code

    def test_a_cut_read_says_no_read(self):
        with mock.patch.object(profile_post.verifix_org, "stored", return_value=(None, None)):
            got = profile_post.posts(mock.MagicMock(), [NS(id=1, name="A B", vfx_employee_id=None)])
        self.assertEqual(got, {1: {"why": "no_read"}})


if __name__ == "__main__":
    unittest.main()
