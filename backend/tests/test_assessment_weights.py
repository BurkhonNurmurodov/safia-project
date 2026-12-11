"""«Nomzodlarni baholash» — the OVERALL result weights the departments
(2026-12-11, the operator): Kaizen and Production 27.5 % each, TB, HR and OKK
15 % each. Each department's share is its pass ÷ graded; a department whose
judge has not submitted is left out and the others' weights scaled back up.
The per-judge, per-type and per-question figures stay plain pass ÷ graded,
and `passed` / `judged` of the overall stay the plain counts.
"""
import unittest

from app.services import assessment as rules


def _items():
    """A 20-question sitting as the draw makes it: Kaizen 5, Production 6,
    TB / HR / OKK 3 each."""
    out, pos = [], 0
    for dept, n in (("kaizen", 5), ("production", 6), ("tb", 3), ("hr", 3), ("okk", 3)):
        for _ in range(n):
            pos += 1
            out.append({"id": pos, "position": pos, "department": dept, "qtype": "theory", "text": f"Q{pos}"})
    return out


def _ev(items, dept, passed):
    """A submitted scorecard of `dept` passing its first `passed` questions."""
    own = [it for it in items if it["department"] == dept]
    return {"department": dept, "judge_name": dept, "submitted_at": "2026-12-11T10:00:00",
            "overall_feedback": "ok",
            "grades": {it["id"]: {"verdict": "pass" if i < passed else "fail"} for i, it in enumerate(own)}}


class WeightsTest(unittest.TestCase):
    def test_weights_add_up_to_100_over_every_department(self):
        self.assertEqual(sum(rules.WEIGHTS.values()), 100.0)
        self.assertEqual(set(rules.WEIGHTS), set(rules.DEPARTMENTS))

    def test_overall_is_the_weighted_departments_not_the_pooled_share(self):
        items = _items()
        # Kaizen 5/5, Production 3/6, TB 0/3, HR 3/3, OKK 3/3 → pooled 14/20 = 70 %
        evs = [_ev(items, "kaizen", 5), _ev(items, "production", 3), _ev(items, "tb", 0),
               _ev(items, "hr", 3), _ev(items, "okk", 3)]
        res = rules.results(items, evs)
        # 27.5·1 + 27.5·0.5 + 15·0 + 15·1 + 15·1 = 71.25
        self.assertEqual(res["overall"]["pct"], 71.2)
        self.assertEqual((res["overall"]["passed"], res["overall"]["judged"]), (14, 20))
        self.assertEqual(res["weights"], rules.WEIGHTS)
        # a department's own share is untouched
        self.assertEqual(res["by_department"]["production"]["pct"], 50.0)

    def test_a_partial_panel_scales_the_submitted_weights_to_100(self):
        items = _items()
        # only Kaizen (5/5) and TB (0/3) are in: 27.5 / (27.5 + 15) = 64.7 %
        res = rules.results(items, [_ev(items, "kaizen", 5), _ev(items, "tb", 0)])
        self.assertEqual(res["overall"]["pct"], 64.7)

    def test_nothing_graded_has_no_result(self):
        self.assertIsNone(rules.weighted_pct({}))
        self.assertIsNone(rules.weighted_pct({"kaizen": (0, 0)}))
        self.assertEqual(rules.weighted_pct({"hr": (2, 3)}), 66.7)

    def test_stored_weights_replace_the_default(self):
        items = _items()
        evs = [_ev(items, "kaizen", 5), _ev(items, "production", 3), _ev(items, "tb", 0),
               _ev(items, "hr", 3), _ev(items, "okk", 3)]
        mine = {"kaizen": 20, "production": 20, "tb": 20, "hr": 20, "okk": 20}
        res = rules.results(items, evs, mine)
        # 20·1 + 20·0.5 + 20·0 + 20·1 + 20·1 = 70
        self.assertEqual(res["overall"]["pct"], 70.0)
        self.assertEqual(res["weights"], mine)


class CleanWeightsTest(unittest.TestCase):
    def test_a_good_table_is_kept_in_panel_order(self):
        w = rules.clean_weights({"okk": 15, "hr": "15", "tb": 15.0, "production": "27,5", "kaizen": 27.5})
        self.assertEqual(list(w), list(rules.SEAT_ORDER))
        self.assertEqual(w["production"], 27.5)

    def test_a_zero_weight_is_allowed(self):
        w = rules.clean_weights({"kaizen": 50, "production": 50, "tb": 0, "hr": 0, "okk": 0})
        self.assertEqual(w["tb"], 0.0)

    def test_refusals(self):
        bad = [None, [], {"kaizen": 100},                                   # not a table / one missing
               {"kaizen": -1, "production": 41, "tb": 20, "hr": 20, "okk": 20},
               {"kaizen": 101, "production": 0, "tb": 0, "hr": 0, "okk": 0},
               {"kaizen": "x", "production": 40, "tb": 20, "hr": 20, "okk": 20},
               {"kaizen": True, "production": 40, "tb": 20, "hr": 20, "okk": 20}]
        for v in bad:
            with self.assertRaises(ValueError) as c:
                rules.clean_weights(v)
            self.assertEqual(str(c.exception), "bad_weights", v)
        with self.assertRaises(ValueError) as c:
            rules.clean_weights({"kaizen": 30, "production": 30, "tb": 15, "hr": 15, "okk": 15})
        self.assertEqual(str(c.exception), "weights_sum")

    def test_the_default_passes_its_own_check(self):
        self.assertEqual(rules.clean_weights(rules.WEIGHTS), rules.WEIGHTS)


if __name__ == "__main__":
    unittest.main()
