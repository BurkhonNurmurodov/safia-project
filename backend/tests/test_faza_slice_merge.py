"""An upload's steps dated an EARLIER day reach that day's slice even when the
day already has a file (2026-12-04): Talipova's F00001225, order 1854450
(1,320, due 4.12), whose A1461 step SAP re-dated to 3.12 after the 3.12 file
was exported — `production.merge_slice_rows`."""
from __future__ import annotations

import unittest

from app.routers.production import merge_slice_rows


def _op(order, op, wc, plan, day):
    return {"order": order, "op": op, "wc": wc, "name": "Pirog", "plan": plan,
            "status": "ДЕБЛ", "date": day, "conf": 0}


SKU = {"1854450": "F00001225"}


class MergeSliceRows(unittest.TestCase):
    def test_missing_step_is_appended_to_a_stored_slice(self):
        stored = [["1854450", "0020", "A2751", "F00001225", "Pirog", 1320, "", "2026-12-03", 1320]]
        known = {("1854450", "0020")}
        rows, added = merge_slice_rows(stored, [
            _op("1854450", "0020", "A2751", 1320, "2026-12-03"),
            _op("1854450", "0100", "A1461", 1320, "2026-12-03"),
        ], known, SKU)
        self.assertEqual(added, 1)
        self.assertEqual(rows[0], stored[0])           # the stored step is kept as it was
        self.assertEqual(rows[1][:4], ["1854450", "0100", "A1461", "F00001225"])
        self.assertIn(("1854450", "0100"), known)

    def test_a_step_stored_on_another_day_is_not_added_twice(self):
        known = {("1854450", "0100")}                  # e.g. in the 2.12 slice
        rows, added = merge_slice_rows(None, [_op("1854450", "0100", "A1461", 1320, "2026-12-03")],
                                       known, SKU)
        self.assertEqual((rows, added), ([], 0))

    def test_a_day_with_no_slice_gets_the_new_steps(self):
        rows, added = merge_slice_rows(None, [_op("1854450", "0100", "A1461", 1320, "2026-12-03")],
                                       set(), SKU)
        self.assertEqual(added, 1)
        self.assertEqual(rows[0][2], "A1461")


if __name__ == "__main__":
    unittest.main()
