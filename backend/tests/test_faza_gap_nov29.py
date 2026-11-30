"""The 30 Nov one-shot (`services/faza_gap_nov29.py`): the 30.11 file's steps
dated Sunday 29.11 become 29.11's slice, and 30.11 counts the ones whose order
finishes 30.11 — Talipova's F00001225 A1461 1,800 (order 1849635)."""
from __future__ import annotations

import unittest
from datetime import date
from unittest import mock

try:
    from tests.pg_scratch import SERVER
    from tests.test_catalog_follow_ingest import _PG
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER
    from test_catalog_follow_ingest import _PG

from app.routers import production as prod

D30 = date(2026, 11, 30)
D29 = date(2026, 11, 29)


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG is not set")
class FazaGapNov29(_PG):
    def setUp(self):
        super().setUp()
        from app.models import AppSetting
        self.db.query(AppSetting).filter_by(key="oneshot:faza_gap_nov29").delete()
        self.db.commit()

    def _seed(self):
        from app.models import PPUpload
        self._units(50)
        self._line(50, "F00001225", "Pirog", wc="A1461")
        self.db.add(PPUpload(manager_id=None, date=D30, file_type="zaga", columns=["order"],
                             row_count=1, filename="zaga 3011.xlsx",
                             rows=[["1849635", "F00001225", "0001", 1800, 580, 0,
                                    "2026-11-30", "Pirog", ""]]))
        self.db.add(PPUpload(manager_id=None, date=D30, file_type="faza",
                             columns=prod.FAZA_COLUMNS, row_count=1, filename="faza 3011.xlsx",
                             rows=[["1849635", "0080", "A1464", "F00001225", "Pirog", 1800,
                                    "", "2026-11-30", 0]]))
        self._settle()

    def _run(self):
        from app.services import faza_gap_nov29
        with mock.patch("app.startup._dm_report"), \
                mock.patch.object(prod, "_autofill_manager_ids", return_value={50}):
            faza_gap_nov29.run()
        self.db.expire_all()

    def test_a1461_gets_its_1800_once(self):
        from app.models import PPUpload
        self._seed()
        self._run()
        self.assertIn(("F00001225", "A1461", 1800.0, 580.0), self._daily(50, D30))
        up = self.db.query(PPUpload).filter(PPUpload.date == D29,
                                            PPUpload.file_type == "faza").one()
        self.assertEqual(up.row_count, 233)
        self.assertIn(["1849635", "0100", "A1461", "F00001225"], [r[:4] for r in up.rows])
        self._run()   # flagged: nothing more
        self.assertEqual(self.db.query(PPUpload).filter(
            PPUpload.date == D29, PPUpload.file_type == "faza").count(), 1)

    def test_a_29_with_its_own_file_is_left_alone(self):
        from app.models import PPUpload
        self._seed()
        self.db.add(PPUpload(manager_id=None, date=D29, file_type="faza",
                             columns=prod.FAZA_COLUMNS, row_count=1, filename="own.xlsx",
                             rows=[["9", "0010", "A1461", "F1", "", 5, "", "2026-11-29", 0]]))
        self._settle()
        self._run()
        up = self.db.query(PPUpload).filter(PPUpload.date == D29,
                                            PPUpload.file_type == "faza").one()
        self.assertEqual(up.filename, "own.xlsx")
