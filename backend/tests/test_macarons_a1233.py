"""Five macarons moved from Artikova Masuda's A1281 to Murodali Ochilov's A1233
from 27 Dec 2026 (`startup.macarons_a1281_to_a1233`, then `…_dec27` for the day
already past), their SAP orders with them
(`sap_order_wc.SKU_WC`). The figures are the 27 and 28.12 SAP files' own."""
from __future__ import annotations

import unittest
from datetime import date, datetime
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from app.services import sap_order_wc

D26, D27, D28 = (date(2026, 12, d) for d in (26, 27, 28))
SKUS = ("F00001238", "F00001239", "F00001240", "F00001241", "F00001242")


class SkuRule(unittest.TestCase):
    def wc(self, sku, wc, day):
        return sap_order_wc.apply([{"order": "1", "wc": wc}], {"1": sku}, day)[0]["wc"]

    def test_from_the_27th_and_only_these_at_a1281(self):
        self.assertEqual(self.wc("F00001242", "A1281", D28), "A1233")
        self.assertEqual(self.wc("F00001242", "A1281", D27), "A1233")
        self.assertEqual(self.wc("F00001242", "A1281", D26), "A1281")
        self.assertEqual(self.wc("F00001242", "A1281", None), "A1281")
        self.assertEqual(self.wc("F00001242", "A1235", D28), "A1235")
        self.assertEqual(self.wc("F00001243", "A1281", D28), "A1281")


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG is not set")
class Move(unittest.TestCase):
    def setUp(self):
        self.pg = ScratchDB()

    def tearDown(self):
        self.pg.drop()

    def seed(self, db):
        from app.models import (AppSetting, Manager, PPDaily, PPLineDaily, PPProduct, PPUpload)
        db.add_all([Manager(id=2, name="Artikova Masuda", shift=1),
                    Manager(id=14, name="Murodali Ochilov", shift=2),
                    Manager(id=32, name="Artikova Masuda", shift=2)])
        db.flush()
        for i, s in enumerate(SKUS):
            for mid, wc in ((2, "A1281"), (32, "A1280"), (14, "A1235")):
                db.add(PPProduct(manager_id=mid, sap_code=s, name=f"Макаронс {i}", work_center=wc,
                                 op="0020", labor_time=10.9, uom="dona", cap_yellow=40, sort_order=i))
        db.add(PPProduct(manager_id=2, sap_code="F1", name="other", work_center="A1281", labor_time=5))
        db.add(PPProduct(manager_id=14, sap_code="F2", name="буше", work_center="A1233",
                         labor_time=5, sort_order=76))
        for d, orders in ((D27, {"1882669": ("F00001242", 296)}),
                          (D28, {"1882754": ("F00001242", 58), "1882755": ("F1", 10)})):
            db.add(PPUpload(date=d, file_type="faza", columns=[], rows=[
                [o, "0020", "A1281", s, "x", q, "", d.isoformat(), 0, "ШТ"]
                for o, (s, q) in orders.items()]))
            db.add(PPUpload(date=d, file_type="zaga", columns=[], rows=[
                [o, s, "", q, 0, 0, d.isoformat(), "x", "", ""] for o, (s, q) in orders.items()]))
            for s, q in orders.values():
                db.add(PPDaily(manager_id=2, date=d, sap_code=s, work_center="A1281",
                               plan_qty=q, actual_qty=0))
            db.add(PPLineDaily(manager_id=2, date=d, qty_key="F00001242", work_center="A1281",
                               line_key="макаронс 4|10.9#0", actual_override=50))
        db.add(AppSetting(key="pp_sap_qty_lines", value=(
            '{"2": {"A1281\\tF00001242\\tмакаронс 4|10.9#0": [["2026-12-15", null]]}}')))
        db.commit()

    def run_it(self, times=1, job="macarons_a1281_to_a1233"):
        from app import startup
        from app.services import pp_catalog
        noon = datetime(2026, 12, 28, 11, 0, tzinfo=pp_catalog.TZ)
        with mock.patch.object(startup, "SessionLocal", self.pg.Session), \
                mock.patch.object(pp_catalog, "now_local", return_value=noon), \
                mock.patch.object(startup, "_dm_report") as dm:
            for _ in range(times):
                getattr(startup, job)()
        self.assertEqual(dm.call_count, 1)
        return dm.call_args

    def test_moved_from_the_28th_with_plan_and_typed_values_once(self):
        from app.models import PPDaily, PPLineDaily
        from app.services import pp_catalog, sap_qty
        db = self.pg.Session()
        self.seed(db)
        self.assertEqual(self.run_it(times=2).args[0], "ok")
        db.expire_all()

        def at(mid, day, wc):
            return sorted(p.sap_code for p in pp_catalog.at(db, mid, day).lines
                          if p.active and p.work_center == wc)

        self.assertEqual(at(2, D27, "A1281"), ["F00001238", "F00001239", "F00001240",
                                               "F00001241", "F00001242", "F1"])
        self.assertEqual(at(14, D27, "A1233"), ["F2"])
        self.assertEqual(at(2, D28, "A1281"), ["F1"])
        self.assertEqual(at(14, D28, "A1233"), [*SKUS, "F2"])
        self.assertEqual(at(14, D28, "A1235"), list(SKUS))      # his own lines stay
        self.assertEqual(at(32, D28, "A1280"), list(SKUS))      # her night team too
        new = next(p for p in pp_catalog.at(db, 14, D28).lines
                   if p.sap_code == "F00001242" and p.work_center == "A1233")
        self.assertEqual((new.op, float(new.labor_time), new.uom, float(new.cap_yellow)),
                         ("0020", 10.9, "dona", 40.0))

        self.assertEqual({(r.manager_id, r.date.day, r.sap_code, r.work_center): float(r.plan_qty)
                          for r in db.query(PPDaily).all()},
                         {(2, 27, "F00001242", "A1281"): 296, (2, 28, "F1", "A1281"): 10,
                          (14, 28, "F00001242", "A1233"): 58})
        self.assertEqual({(r.manager_id, r.date.day, r.work_center) for r in db.query(PPLineDaily).all()},
                         {(2, 27, "A1281"), (14, 28, "A1233")})
        key = ("F00001242", "A1233", "макаронс 4|10.9#0")
        self.assertIn(key, sap_qty.lines_on_day(sap_qty.line_eras(db), 14, D28))
        self.assertNotIn(key, sap_qty.lines_on_day(sap_qty.line_eras(db), 14, D27))
        db.close()

    def test_the_27th_moves_too_and_the_26th_does_not(self):
        from app.models import PPDaily, PPLineDaily
        from app.services import pp_catalog, sap_qty, zagruzka_source
        db = self.pg.Session()
        self.seed(db)
        self.run_it()
        before = zagruzka_source.wc_labor(db, [2, 14], D27, D27)
        db.close()
        self.assertEqual(self.run_it(times=2, job="macarons_a1233_dec27").args[0], "ok")
        db = self.pg.Session()      # a fresh one: `sap_qty` memoises its marks per session

        def at(mid, day, wc):
            return sorted(p.sap_code for p in pp_catalog.at(db, mid, day).lines
                          if p.active and p.work_center == wc)

        for day, hers, his in ((D26, [*SKUS, "F1"], ["F2"]), (D27, ["F1"], [*SKUS, "F2"]),
                               (D28, ["F1"], [*SKUS, "F2"])):
            self.assertEqual((at(2, day, "A1281"), at(14, day, "A1233")), (hers, his), day)
        self.assertEqual({(r.manager_id, r.date.day, r.work_center): float(r.plan_qty)
                          for r in db.query(PPDaily).filter_by(sap_code="F00001242").all()},
                         {(14, 27, "A1233"): 296, (14, 28, "A1233"): 58})
        typed = {(r.manager_id, r.qty_key, r.work_center): (float(r.plan_override), r.actual_override)
                 for r in db.query(PPLineDaily).filter_by(date=D27).all()}
        self.assertEqual(typed, {(14, s, "A1233"): (296, 50) if s == "F00001242" else (0, None)
                                 for s in SKUS})
        key = ("F00001242", "A1233", "макаронс 4|10.9#0")
        eras = sap_qty.line_eras(db)
        self.assertEqual([key in sap_qty.lines_on_day(eras, 14, d) for d in (D26, D27, D28)],
                         [False, True, True])
        # the minutes of 27.12 leave her team and reach his, the same number
        after = zagruzka_source.wc_labor(db, [2, 14], D27, D27)
        day = D27.isoformat()
        self.assertAlmostEqual(before[(2, day, "A1281")][0], 296 * 10.9 / 60, places=3)
        self.assertEqual(after[(14, day, "A1233")], before[(2, day, "A1281")])
        self.assertNotIn((2, day, "A1281"), {k for k, v in after.items() if any(v)})
        db.close()

    def test_the_27th_waits_for_the_first_move(self):
        db = self.pg.Session()
        self.seed(db)
        self.assertEqual(self.run_it(job="macarons_a1233_dec27").args[0], "warn")
        db.close()

    def test_the_next_upload_fills_his_team_and_not_hers(self):
        from app.models import PPDaily
        from app.routers.production import _ingest_for_manager, _stored_slices
        db = self.pg.Session()
        self.seed(db)
        self.run_it()
        db.expire_all()
        ops, sku, deliv = _stored_slices(db, D28)
        for mid in (2, 14, 32):
            _ingest_for_manager(db, mid, D28, "both", faza_ops=ops, order_sku=sku, order_deliv=deliv)
        db.commit()
        self.assertEqual({(r.manager_id, r.sap_code, r.work_center): float(r.plan_qty)
                          for r in db.query(PPDaily).filter(PPDaily.date == D28).all()},
                         {(2, "F1", "A1281"): 10, (14, "F00001242", "A1233"): 58})
        db.close()

    def test_it_changes_nothing_when_a_line_is_missing(self):
        from app.models import PPProduct
        db = self.pg.Session()
        self.seed(db)
        db.query(PPProduct).filter_by(manager_id=2, sap_code="F00001240").delete()
        db.commit()
        self.assertEqual(self.run_it(times=2).args[0], "warn")
        self.assertEqual(db.query(PPProduct).filter_by(manager_id=14, work_center="A1233").count(), 1)
        db.close()


if __name__ == "__main__":
    unittest.main()
