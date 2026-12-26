"""Торт Апельсинка F00002961 at A2701 (2026-12-26): the 0020 line reads its own
step in kg, never kg + pieces (`pp_calc.OWN_STEP_PAIRS`, `STEP_FAKT_KG`), and the
stored day is re-joined once (`startup.f2961_a2701_own_steps`)."""
from __future__ import annotations

import unittest
from datetime import date
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from app.services.pp_calc import faza_quantities, line_sap

D25, D26 = date(2026, 12, 25), date(2026, 12, 26)
SKU, WC, ORDER = "F00002961", "A2701", "1881065"


def read(day, op, sku=SKU):
    q = faza_quantities([(sku, WC, ORDER, 29.16, 39.0, "0020", None),
                         (sku, WC, ORDER, 324.0, 39.0, "0040", None)], day)[(sku, WC)]
    got = line_sap({"sap_plan": q["plan_qty"], "sap_actual": q["actual_qty"],
                    "by_op": q.get("by_op")}, op, sku, WC, day)
    return got["sap_plan"], got["sap_actual"]


class OwnPhase(unittest.TestCase):
    def test_0020_is_kg_and_0040_is_pieces(self):
        self.assertEqual(read(D26, "0020"), (29.16, 3.51))
        self.assertEqual(read(D26, "0040"), (324, 39))

    def test_other_days_and_products_are_untouched(self):
        self.assertEqual(read(D25, "0020"), (353.16, 39))
        self.assertEqual(read(D26, "0020", "F00002962"), (353.16, 39))


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG is not set")
class Restate(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def test_the_stored_day_is_rejoined_once(self):
        from app import startup
        from app.models import Manager, PPDaily, PPProduct, PPUpload
        db = self.pg.Session()
        db.add(Manager(id=1, name="Sultonova Umida"))
        db.flush()
        db.add(PPProduct(manager_id=1, sap_code=SKU, name="Apelsinka", work_center=WC,
                         op="0020", labor_time=190))
        db.add(PPUpload(date=D26, file_type="faza", columns=[], rows=[
            [ORDER, "0020", WC, SKU, "x", 29.16, "ДЕБЛ", D26.isoformat(), 0, "КГ ← Г"],
            [ORDER, "0040", WC, SKU, "x", 324, "ДЕБЛ", D26.isoformat(), 0, "ШТ"]]))
        db.add(PPUpload(date=D26, file_type="zaga", columns=[], rows=[
            [ORDER, SKU, "", 324, 39, 0, D26.isoformat(), "x", "", ""]]))
        db.add(PPDaily(manager_id=1, date=D26, sap_code=SKU, work_center=WC,
                       plan_qty=353.16, actual_qty=39, plan_override=29.16, actual_override=15))
        db.commit()
        with mock.patch.object(startup, "SessionLocal", self.pg.Session), \
                mock.patch.object(startup, "_dm_report") as dm:
            startup.f2961_a2701_own_steps()
            startup.f2961_a2701_own_steps()             # a second boot does nothing
        self.assertEqual(dm.call_count, 1)
        self.assertEqual(dm.call_args.args[0], "ok", dm.call_args)
        self.assertEqual(dm.call_args.kwargs["rows"],
                         [("📄", "26.12 · 0020", "353.16 → 29.16")])
        db.expire_all()
        r = db.query(PPDaily).one()
        self.assertEqual({k: v["plan_qty"] for k, v in r.sap_by_op.items()}, {"0020": 29.16, "0040": 324})
        self.assertEqual((float(r.plan_override), float(r.actual_override)), (29.16, 15))
        db.close()


if __name__ == "__main__":
    unittest.main()
