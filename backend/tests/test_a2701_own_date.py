"""Sultonova Umida's A2701 (2026-12-26): F00001612 and F00001614 count there on
their step's own SAP date from 25.12 (`pp_calc.STEP_DATE_PAIRS`), and the days
already uploaded are restated once (`startup.f1612_f1614_a2701_own_date`). The
rows are the 25.12 SAP files' own."""
from __future__ import annotations

import unittest
from datetime import date
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from app.services.pp_calc import faza_quantities, ops_for_day

D24, D25, D26 = (date(2026, 12, d) for d in (24, 25, 26))
# order: (SKU, quantity, finish, [(step, team, its SAP date)])
ORDERS = {
    "1880551": ("F00001612", 200, D26, [("0020", "A2701", D25), ("0040", "A1871", D26)]),
    "1880550": ("F00001613", 150, D26, [("0020", "A2701", D25)]),
    "1879397": ("F00001614", 150, D25, [("0040", "A2701", D24)]),
}
SKU = {o: v[0] for o, v in ORDERS.items()}
DUE = {o: v[2] for o, v in ORDERS.items()}
OPS = [{"order": o, "op": s, "wc": wc, "plan": float(q), "date": d.isoformat()}
       for o, (_k, q, _f, steps) in ORDERS.items() for s, wc, d in steps]


def plan(day):
    kept, _ = ops_for_day(OPS, DUE, day, SKU)
    return {k: v["plan_qty"] for k, v in faza_quantities(
        [(SKU[o["order"]], o["wc"], o["order"], o["plan"], 0.0) for o in kept], day).items()}


class OwnDate(unittest.TestCase):
    def test_1612_is_the_25ths_and_not_the_26ths(self):
        self.assertEqual(plan(D25).get(("F00001612", "A2701")), 200)
        self.assertNotIn(("F00001612", "A2701"), plan(D26))

    def test_the_packing_team_and_the_other_products_keep_the_finish_day(self):
        self.assertEqual(plan(D26).get(("F00001612", "A1871")), 200)
        self.assertEqual(plan(D26).get(("F00001613", "A2701")), 150)

    def test_1614s_step_of_the_24th_is_not_the_25ths(self):
        self.assertNotIn(("F00001614", "A2701"), plan(D25))


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG is not set")
class Restate(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def test_the_stored_days_are_restated_once(self):
        from app import startup
        from app.models import Manager, PPDaily, PPProduct, PPUpload
        db = self.pg.Session()
        db.add(Manager(id=1, name="Sultonova Umida"))
        db.flush()
        for s in ("F00001612", "F00001613", "F00001614"):
            db.add(PPProduct(manager_id=1, sap_code=s, name=s, work_center="A2701", labor_time=60))
        for d in (D24, D25, D26):
            db.add(PPUpload(date=d, file_type="faza", columns=[], rows=[
                [o["order"], o["op"], o["wc"], SKU[o["order"]], "x", o["plan"], "", o["date"], 0, "ШТ"]
                for o in OPS if o["date"] == d.isoformat()]))
            db.add(PPUpload(date=d, file_type="zaga", columns=[], rows=[
                [o, k, "", q, 0, 0, f.isoformat(), "x", "", ""]
                for o, (k, q, f, _s) in ORDERS.items()]))
        # what the finish-day rule had stored; the 26th's 1612 carries a typed ФАКТ
        for s, d, q, typed in (("F00001612", D26, 200, 7), ("F00001613", D26, 150, None),
                               ("F00001614", D25, 150, None), ("F00001614", D24, 99, None)):
            db.add(PPDaily(manager_id=1, date=d, sap_code=s, work_center="A2701",
                           plan_qty=q, actual_qty=0, actual_override=typed))
        db.commit()

        def stored():
            db.expire_all()
            return {(r.sap_code, r.date.day): (float(r.plan_qty), r.actual_override and float(r.actual_override))
                    for r in db.query(PPDaily).all()}

        with mock.patch.object(startup, "SessionLocal", self.pg.Session), \
                mock.patch.object(startup, "_dm_report") as dm:
            startup.f1612_f1614_a2701_own_date()
            self.assertEqual(dm.call_args.args[0], "ok", dm.call_args)
            want = {("F00001612", 25): (200, None), ("F00001612", 26): (0, 7),
                    ("F00001613", 26): (150, None), ("F00001614", 24): (99, None)}
            self.assertEqual(stored(), want)
            startup.f1612_f1614_a2701_own_date()        # a second boot does nothing
            self.assertEqual(dm.call_count, 1)
            self.assertEqual(stored(), want)
        db.close()


if __name__ == "__main__":
    unittest.main()
