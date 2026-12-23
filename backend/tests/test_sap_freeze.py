"""A frozen unit-day takes no SAP write (`services/sap_freeze`, 2026-12-16).

    ./venv/bin/python -m unittest tests.test_sap_freeze
"""
from __future__ import annotations

import unittest
from datetime import date
from types import SimpleNamespace as NS

from app.services import sap_freeze


class Frozen(unittest.TestCase):
    def test_his_16th_to_21st_only(self):
        units = {3: NS(name="Абдукаримов Санжар"), 11: NS(name="Talipova Mamura")}
        db = NS(get=lambda _cls, mid: units.get(mid))
        self.assertTrue(sap_freeze.frozen(db, 3, date(2026, 12, 16)))
        self.assertTrue(sap_freeze.frozen(db, 3, date(2026, 12, 17)))
        self.assertTrue(sap_freeze.frozen(db, 3, date(2026, 12, 18)))
        self.assertTrue(sap_freeze.frozen(db, 3, date(2026, 12, 19)))
        self.assertTrue(sap_freeze.frozen(db, 3, date(2026, 12, 20)))
        self.assertTrue(sap_freeze.frozen(db, 3, date(2026, 12, 21)))
        self.assertFalse(sap_freeze.frozen(db, 3, date(2026, 12, 22)))
        self.assertFalse(sap_freeze.frozen(db, 11, date(2026, 12, 16)))
        self.assertFalse(sap_freeze.frozen(db, None, date(2026, 12, 16)))

    def test_raximova_22nd_only(self):
        for name in ("Raximova Kamola", "Рахимова Камола"):
            db = NS(get=lambda _cls, mid, n=name: {5: NS(name=n)}.get(mid))
            self.assertTrue(sap_freeze.frozen(db, 5, date(2026, 12, 22)), name)
            self.assertFalse(sap_freeze.frozen(db, 5, date(2026, 12, 21)), name)
            self.assertFalse(sap_freeze.frozen(db, 5, date(2026, 12, 23)), name)

    def test_the_upload_writes_nothing(self):
        from unittest import mock
        from app.routers import production as prod
        with mock.patch.object(prod.sap_freeze, "frozen", return_value=True), \
                mock.patch.object(prod.pp_catalog, "lock") as lock:
            n = prod._ingest_for_manager(object(), 3, date(2026, 12, 16), "both",
                                         faza_ops=[], order_sku={}, order_deliv={})
        self.assertEqual(n, 0)
        lock.assert_not_called()


if __name__ == "__main__":
    unittest.main()
