"""Hair is listed, never counted, in the foreign-objects KPI from 2026-11-01;
October keeps it (docs/kpi.md «Yot jismlar», 2026-12-01). Pure — no DB."""
from __future__ import annotations

import unittest


class ForeignHair(unittest.TestCase):
    def test_hair_counts_in_october_and_not_from_november(self):
        from app.services import foreign_objects as fo
        cmap = {"4613": {"id": 1, "code": "4613", "owner_id": 7, "owner": "X", "kpi": True}}
        row = lambda d, kind: {"id": d, "date": d, "raw_code": "4613", "fault": True, "kind": kind,
                               "source": "guest", "place": None, "product": None, "description": None,
                               "status": None, "ref_no": None, "sheet_brigadir": None, "cell_name": None}
        r = fo.DEFAULT_RULE
        oct_ = fo.aggregate([row("2026-10-20", "hair")], cmap, r)
        self.assertEqual(oct_["ranking"][0]["count"], 1)
        nov = fo.aggregate([row("2026-11-03", "hair"), row("2026-11-04", "metal")], cmap, r)
        self.assertEqual(nov["ranking"][0]["count"], 1)            # the metal one only
        self.assertEqual(nov["totals"]["hair"], 1)
        self.assertEqual(nov["totals"]["fault"], 1)
        self.assertEqual([c["counted"] for c in nov["complaints"]], ["hair", "owner"])


if __name__ == "__main__":
    unittest.main()
