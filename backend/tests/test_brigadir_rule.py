"""«Brigadirlar reytingi» — the scoring rule (2026-12-08, the operator: «I should
be able to give point out of 5 for each one of the metrics like it is in KPI»).

`brigadir_rule.clean` is what a rule IS: every statistic's weight and its four
edges, validated whole. The Excel of a board scored out of 5 carries the
scores, the figures and the rule; a tab from before still gets its 0–100 file.
No database needed.
"""
import unittest

from openpyxl import load_workbook

from app.routers import leaderboard
from app.services import brigadir_rule as br


def _rule(**over):
    r = {k: {"weight": v["weight"], "edges": list(v["edges"])} for k, v in br.DEFAULT_RULE.items()}
    for k, v in over.items():
        r[k].update(v)
    return r


class TheRule(unittest.TestCase):
    def test_the_defaults_are_a_rule(self):
        r = br.clean({})
        self.assertEqual(list(r), list(br.KEYS))
        self.assertAlmostEqual(sum(v["weight"] for v in r.values()), 100, places=2)
        self.assertEqual(r["eff"]["edges"], [95, 90, 80, 70])
        # Fewer minutes is better: Ojidaniya's edges climb.
        self.assertEqual(r["idle"]["edges"], [1, 2.5, 5, 7.5])

    def test_a_part_is_laid_over_the_defaults(self):
        r = br.clean({"eff": {"weight": 15.12, "edges": [100, 95, 85, 75]}})
        self.assertEqual(r["eff"]["edges"], [100, 95, 85, 75])
        self.assertEqual(r["plan"], br.clean({})["plan"])

    def test_weights_must_add_up_to_100(self):
        with self.assertRaisesRegex(br.BadRule, "add up to 100"):
            br.clean(_rule(eff={"weight": 30}))
        # Moved from one statistic to another, it is a rule again.
        r = br.clean(_rule(eff={"weight": 25.12}, tech={"weight": 0}))
        self.assertEqual(r["tech"]["weight"], 0)

    def test_five_is_the_hardest_to_reach(self):
        with self.assertRaisesRegex(br.BadRule, "eff: the edges are out of order"):
            br.clean(_rule(eff={"edges": [90, 95, 80, 70]}))
        with self.assertRaisesRegex(br.BadRule, "eff: the edges are out of order"):
            br.clean(_rule(eff={"edges": [95, 90, 90, 70]}))
        # Minutes run the other way.
        with self.assertRaisesRegex(br.BadRule, "idle: the edges are out of order"):
            br.clean(_rule(idle={"edges": [7.5, 5, 2.5, 1]}))

    def test_what_is_not_a_rule_is_refused(self):
        for bad, said in (
            ([], "must be an object"),
            ({"zag": {"weight": 5}}, "unknown statistic: zag"),
            ({"eff": 5}, "eff: must be an object"),
            (_rule(eff={"weight": "15"}), "eff: weight must be a number"),
            (_rule(eff={"weight": True}), "eff: weight must be a number"),
            (_rule(eff={"weight": -1}), "between 0 and 100"),
            (_rule(eff={"edges": [95, 90, 80]}), "edges must be 4 numbers"),
            (_rule(eff={"edges": [95, 90, 80, None]}), "an edge must be a number"),
            (_rule(eff={"edges": [2000, 90, 80, 70]}), "an edge must be between 0 and 1000"),
        ):
            with self.assertRaisesRegex(br.BadRule, said):
                br.clean(bad)

    def test_whole_numbers_are_kept_whole(self):
        r = br.clean(_rule(eff={"weight": 15.12, "edges": [95.0, 90, 80, 70]}))
        self.assertEqual(r["eff"]["edges"][0], 95)
        self.assertIsInstance(r["eff"]["edges"][0], int)
        self.assertIsInstance(r["tasker"]["weight"], int)


class TheWorkbook(unittest.TestCase):
    COLS = [{"key": "eff", "label": "Samaradorlik"}, {"key": "idle", "label": "Ojidaniya", "unit": "min"}]

    def _book(self, **body):
        return load_workbook(leaderboard.build_workbook(leaderboard.ExportIn(**body)))

    def _find(self, ws, text):
        for row in ws.iter_rows():
            for c in row:
                if c.value == text:
                    return c
        self.fail(f"{text!r} is not on «{ws.title}»")

    def test_a_board_out_of_five_is_three_sheets(self):
        wb = self._book(
            scale=5, columns=self.COLS, labels={"sheet": "Umumiy", "figSheet": "Ko'rsatkichlar", "ruleSheet": "Qoida"},
            rule_head=["Ko'rsatkich", "Vazn", "5", "4", "3", "2", "1"],
            rule_rows=[["Samaradorlik", "15,12%", "> 95%", "> 90%", "> 80%", "> 70%", "≤ 70%"]],
            rows=[{"place": 1, "name": "Aripova Manzura", "shift": 1, "score": 4.62,
                   "scores": {"eff": 5, "idle": 2}, "values": {"eff": 106.0, "idle": 6.4}},
                  {"place": 2, "name": "Nobody Measured", "shift": 2, "score": 2.5,
                   "scores": {"eff": None, "idle": None}, "values": {"eff": None, "idle": None}}])
        self.assertEqual(wb.sheetnames, ["Umumiy", "Ko'rsatkichlar", "Qoida"])
        scores, figures, rule = wb.worksheets
        who = self._find(scores, "Aripova Manzura")
        row = [c.value for c in scores[who.row]]
        # place · name · shift · plant · total · the two scores
        self.assertEqual(row[1:8], [1, "Aripova Manzura", "S1", "—", 4.62, 5, 2])
        self.assertEqual(scores.cell(who.row, 6).number_format, "0.00")
        # 5 is green, 2 is red — the page's tones.
        self.assertEqual(scores.cell(who.row, 7).fill.fgColor.rgb[-6:], "E7F8EE")
        self.assertEqual(scores.cell(who.row, 8).fill.fgColor.rgb[-6:], "FDEAEA")
        # The figures: a percent, minutes to one decimal, each in its score's tone.
        fig = self._find(figures, "Aripova Manzura")
        self.assertEqual([figures.cell(fig.row, c).value for c in (7, 8)], [106.0, 6.4])
        self.assertEqual(figures.cell(fig.row, 7).number_format, '0"%"')
        self.assertEqual(figures.cell(fig.row, 8).number_format, "0.0")
        self.assertEqual(figures.cell(fig.row, 8).fill.fgColor.rgb[-6:], "FDEAEA")
        # A statistic with no figure is «—», never 0.
        none = self._find(scores, "Nobody Measured")
        self.assertEqual([scores.cell(none.row, c).value for c in (7, 8)], ["—", "—"])
        # The rule, as the page worded it.
        line = self._find(rule, "Samaradorlik")
        self.assertEqual([c.value for c in rule[line.row]][1:8],
                         ["Samaradorlik", "15,12%", "> 95%", "> 90%", "> 80%", "> 70%", "≤ 70%"])

    def test_a_tab_from_before_gets_the_0_100_file(self):
        wb = self._book(columns=[{"key": "eff", "label": "Samaradorlik"}], labels={"sheet": "Umumiy"},
                        rows=[{"place": 1, "name": "Aripova Manzura", "score": 95.04, "values": {"eff": 106.0}}])
        self.assertEqual(wb.sheetnames, ["Umumiy"])
        ws = wb.worksheets[0]
        who = self._find(ws, "Aripova Manzura")
        self.assertEqual(ws.cell(who.row, 6).value, 95.0)
        self.assertEqual(ws.cell(who.row, 6).number_format, "0.0")
        self.assertEqual(ws.cell(who.row, 7).value, 106.0)
        self.assertEqual(ws.cell(who.row, 7).fill.fgColor.rgb[-6:], "E7F8EE")


if __name__ == "__main__":
    unittest.main()
