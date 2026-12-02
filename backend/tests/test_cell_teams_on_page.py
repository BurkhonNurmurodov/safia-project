"""Every cell of the unit counted in the загрузка keeps its team on the
«Zagruzka fayli» page, SKUs or none (2026-12-02, the operator, after A14312's
lines were moved to A1437 and the team vanished from «Odamlar soni»).

    SAFIA_TEST_PG=postgresql://me@localhost:5432/postgres \\
        ./venv/bin/python -m unittest tests.test_cell_teams_on_page
"""
from __future__ import annotations

import unittest

try:
    from tests.test_dated_leader_scope import CODE, D, SERVER, _PG
except ImportError:  # run from inside tests/
    from test_dated_leader_scope import CODE, D, SERVER, _PG

from app.routers import production


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG is not set")
class CellTeamsStayOnThePage(_PG):

    def _unit(self):
        X = self.X
        self._units(X)
        for vfx, sap, in_load in (("0101", CODE, True),      # lines + a plan
                                  ("0102", "B1111", True),   # no line at all
                                  ("0103", "C3333", False),  # not in the загрузка
                                  ("1612", "A0162", True)):  # catalog names it «1612»
            c = self._cell(vfx, X, sap=sap)
            c.in_load = in_load
        self._line(X, "F001", "Non", wc=CODE)
        self._line(X, "F002", "Bulka", wc="1612", sort=1)
        self._daily(X, D, "F001", CODE, 10, 0)
        self._commit()

    def test_a_cell_with_no_sku_keeps_its_team(self):
        self._unit()
        wcs = {w["work_center"]: w for w in production._build_dashboard(
            self.db, self.X, D)["work_centers"]}
        # «1612» is listed only on a day it carries a plan (unchanged), and its
        # cell A0162 is not added beside it
        self.assertEqual(set(wcs), {CODE, "B1111"})
        self.assertTrue(wcs["B1111"]["cell_only"])
        self.assertTrue(wcs["B1111"]["people_locked"])     # the day has a plan elsewhere
        self.assertEqual(wcs["B1111"]["total_labor"], 0)
        self.assertFalse(wcs[CODE]["cell_only"])

    def test_a_leader_sees_only_their_cells(self):
        self._unit()
        dash = production._build_dashboard(self.db, self.X, D, wc_scope={CODE}, payload=None,
                                           group_scope={(CODE, None)})
        self.assertEqual([w["work_center"] for w in dash["work_centers"]], [CODE])


if __name__ == "__main__":
    unittest.main()
