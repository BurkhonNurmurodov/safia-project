"""The SAP page cut per plant × shift (`production.sap.<f>.<s>`, 2026-12-09):
a shift's grant reaches its own units only — an upload naming nobody fills
the auto-fill set of THAT shift, a named unit elsewhere is a 403 — while the
whole tab and the older upload-only grant keep the whole plant.

    ./venv/bin/python -m unittest tests.test_sap_slot_reach
"""
from __future__ import annotations

import unittest
from unittest import mock

from fastapi import HTTPException

from app.capabilities import CAP_PROD_UPLOAD, sap_slot_cap, tab_cap
from app.routers import production as P

# unit → (plant, shift): two Uchtepa shifts, Keles shift 1, one unit with no shift
UNITS = {1: (1, 1), 2: (1, 1), 3: (1, 2), 4: (2, 1), 5: (1, None)}


def _run(caps, fn):
    with mock.patch.object(P, "caller_caps", return_value={c: "all" for c in caps}), \
         mock.patch.object(P, "_slot_of", side_effect=lambda db, ids: {m: UNITS[m] for m in ids}), \
         mock.patch.object(P, "_autofill_manager_ids", return_value=set(UNITS)):
        return fn()


class Reach(unittest.TestCase):
    def test_whole_tab_reaches_everything(self):
        self.assertIsNone(_run([tab_cap("production")], lambda: P._sap_reach(None, {})))

    def test_upload_only_grant_reaches_the_plant_for_upload_not_settings(self):
        self.assertIsNone(_run([CAP_PROD_UPLOAD], lambda: P._sap_reach(None, {})))
        self.assertEqual(_run([CAP_PROD_UPLOAD], lambda: P._sap_reach(None, {}, settings=True)), set())

    def test_unnamed_upload_stays_in_the_shift(self):
        got, _ = _run([sap_slot_cap(1, 1)], lambda: P._auto_targets(None, {}, None))
        self.assertEqual(got, [1, 2])

    def test_picked_pairs_cannot_widen_the_grant(self):
        got, _ = _run([sap_slot_cap(1, 1)], lambda: P._auto_targets(None, {}, ["1:2", "1:1"]))
        self.assertEqual(got, [1, 2])

    def test_whole_tab_picks_a_shift(self):
        got, _ = _run([tab_cap("production")], lambda: P._auto_targets(None, {}, ["1:2"]))
        self.assertEqual(got, [3])
        got, _ = _run([tab_cap("production")], lambda: P._auto_targets(None, {}, None))
        self.assertEqual(got, [1, 2, 3, 4, 5])

    def test_out_of_reach_is_refused(self):
        for ids in ([3], [1, 4], [5]):
            with self.assertRaises(HTTPException) as e:
                _run([sap_slot_cap(1, 1)], lambda: P._check_reach(None, {}, ids))
            self.assertEqual(e.exception.status_code, 403)
        _run([sap_slot_cap(1, 1)], lambda: P._check_reach(None, {}, [1, 2]))   # no raise

    def test_unit_without_a_shift_needs_the_whole_tab(self):
        _run([tab_cap("production")], lambda: P._check_reach(None, {}, [5]))   # no raise


if __name__ == "__main__":
    unittest.main()
