"""HR's monthly compliance (2026-12-02): a worker scores the mean of the
checks that apply, a ranked cell takes HR's own figure through the rule's
bands, a ranked cell HR names no figure for gets none, and an HR month is
everyone's — the board, `cut` and «Mening KPI» stop hiding it."""
import unittest

from tests import pg_scratch

RULE = {"weight": 0.2, "full": 5, "bands": [{"above": 70, "score": 3}, {"above": 65, "score": 2}], "worst": 1}


def _p(name, med="Годен", firm="SAFIA QANDOLAT", att=None):
    from app.services.category_hr import checks, score

    c = checks(med, firm, att)
    return {"name": name, "med": med, "firm": firm, "att": att, "checks": c, "score": score(c)}


def _cell(code, owner=7):
    return {"id": 1, "code": code, "owner_id": owner, "owner": "X", "manager_id": 3, "factory_id": 1, "shift": 1}


class HrComplianceTest(unittest.TestCase):
    def test_a_worker_scores_the_mean_of_the_checks_that_apply(self):
        self.assertEqual(_p("a")["score"], 1)
        self.assertEqual(_p("b", med="Не осмотрен")["score"], 0.5)
        self.assertAlmostEqual(_p("c", att=["Стажёр", "Младший", "2026-11-30", "непрошел"])["score"], 2 / 3)
        self.assertEqual(_p("d", med="Негоден", firm="MADINA-QANDOLAT")["score"], 0)

    def test_hrs_scale_runs_0_to_5_edges_inclusive(self):
        from app.services.category_compliance import _clean_rule, score_of

        r = _clean_rule({})
        got = [score_of(x, r) for x in (100, 99.9, 85, 84.9, 70, 69.9, 65, 64.9, 0.1, 0)]
        self.assertEqual(got, [5, 4, 4, 3, 3, 2, 2, 1, 1, 0])
        self.assertEqual(score_of(70, _clean_rule(RULE)), 2)     # an old «above» rule still reads

    def test_cells_take_hrs_figure_and_the_worst_come_first(self):
        from app.services.category_hr import month_payload, people_of

        hr = {"file": "f", "loaded_at": "2026-12-02T10:00:00+05:00", "cells": {
            "11": {"code": "0011", "rate": 0.75, "people": [_p("a"), _p("b", med="Не осмотрен")]},
            "12": {"code": "0012", "rate": 1, "people": [_p("c")]},
            "99": {"code": "0099", "rate": 1, "people": [_p("e")]}}}
        cmap = {"11": _cell("0011"), "12": _cell("0012"), "13": _cell("0013"), "14": _cell("0014", owner=None)}
        out = month_payload(hr, cmap, RULE, {})
        by = {x["key"]: x for x in out["ranking"]}
        self.assertEqual([x["key"] for x in out["ranking"]], ["11", "12", "13"])   # 14 has no owner
        self.assertEqual((by["11"]["rate"], by["11"]["score"], by["11"]["points"], by["11"]["failing"]), (75.0, 3, 0.6, 1))
        self.assertEqual((by["12"]["score"], by["12"]["points"]), (5, 1.0))
        self.assertIsNone(by["13"]["score"])                                        # HR names no figure
        self.assertEqual(out["notices"], {"no_hr": ["0013"], "hr_unranked": ["0099"]})
        self.assertEqual(out["totals"]["rate"], 87.5)                               # HR's «Среднее»
        self.assertEqual([p["name"] for p in people_of(hr, ["11"])["people"]["11"]], ["b", "a"])

    def test_the_workbook_rebuilds_or_is_refused(self):
        import io

        import openpyxl

        from app.services.category_hr import from_workbook

        def book(rate):
            wb = openpyxl.Workbook()
            v = wb.active
            v.title = "Verifix"
            v.append(["ФИО", "Организационная единица", "Должность", "Разряд", "Наличие медосмотра", "Фирма (прием)"])
            v.append(["A", "0030 Мойка", "Мойщик", "Стажёр", "Годен", "SAFIA QANDOLAT"])
            v.append(["B", "0030 Мойка", "Мойщик", "Стажёр", "Не осмотрен", "SAFIA QANDOLAT"])
            a = wb.create_sheet("Аттестация")
            a.append(["Сотрудник", "Орг. единица", "Предыдущий разряд", "Новый разряд", "Дата изменения", "Аттестация"])
            a.append(["A", "0999 Elsewhere", "Стажёр", "Младший", "2026-11-30", "непрошел"])
            c = wb.create_sheet("Соответсвие Лидера")
            c.append(["Лидер ФИО", "Номер ячейки", "Орг. единица", "Всего сотрудников", "Соответствие"])
            c.append(["L", 30, "0030 Мойка", 2, rate])
            c.append([None, None, "Среднее: 58%", None, None])
            buf = io.BytesIO()
            wb.save(buf)
            buf.seek(0)
            return buf

        out = from_workbook(book((2 / 3 + 0.5) / 2))        # A: med ✓ firm ✓ att ✗ — by name
        self.assertEqual([c["code"] for c in out["cells"]], ["0030"])
        self.assertEqual(len(out["people"]), 2)
        from app.services.category_hr import att_month
        self.assertEqual(att_month(out), "2026-11")             # the upload refuses another month
        with self.assertRaises(ValueError):
            from_workbook(book(1))

    def test_an_hr_month_is_shown_to_everyone(self):
        from app.services.leaders_kpi import cut, mine

        cp = {"source": "hr", "rule": {}, "ranking": [{"key": "a"}, {"key": "b"}]}
        full = {"rows": [{"key": "a", "factory_id": 1, "owner_id": 7, "total": 1, "concerns": {}}], "compliance": cp}
        self.assertIs(cut(full, {"admin": False}), full)
        self.assertEqual(mine(full, {"a"})["compliance"]["ranking"], [{"key": "a"}])
        self.assertTrue(cut({**full, "compliance": {"rule": {}}}, {"admin": False})["compliance"]["hr_pending"])


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class HrMonthStoredTest(unittest.TestCase):
    """The upload's row is the month's switch: stored, stamped, read back."""

    @classmethod
    def setUpClass(cls):
        cls.pg = pg_scratch.ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def test_save_then_read(self):
        from datetime import date

        from app.services import category_hr

        from app.models import TurnoverPerson

        m = date(2026, 11, 1)
        with self.pg.Session() as db:
            # Verifix codes «0611 Обработка яиц» A0061: HR's figure lands there.
            db.add(TurnoverPerson(employee_id="e1", name="X", unit_name="0611  Обработка яиц", code="A0061"))
            self.assertIsNone(category_hr.stamp(db, m))
            self.assertIsNone(category_hr.month(db, m))
            data = {"cells": [{"code": "0030", "unit": "0030 Мойка", "leader": None, "rate": 0.75},
                              {"code": "0611", "unit": "0611 Обработка яиц", "leader": None, "rate": 1}],
                    "people": [{"code": "0030", "name": "A", "job": "j", "grade": "g", "med": "Годен",
                                "firm": "SAFIA QANDOLAT", "att": None},
                               {"code": "0030", "name": "B", "job": "j", "grade": "g", "med": "Не осмотрен",
                                "firm": "SAFIA QANDOLAT", "att": None},
                               {"code": "0611", "name": "C", "job": "j", "grade": "g", "med": "Годен",
                                "firm": "SAFIA QANDOLAT", "att": None}]}
            self.assertEqual(category_hr.save(db, m, data, "admin", "f.xlsx"), {"month": "2026-11", "cells": 2, "people": 3})
            db.commit()
            hr = category_hr.month(db, m)
            self.assertIsNotNone(category_hr.stamp(db, m))
            self.assertEqual([p["score"] for p in hr["cells"]["30"]["people"]], [1, 0.5])
            self.assertEqual([p["name"] for p in hr["cells"]["A0061"]["people"]], ["C"])
            self.assertNotIn("611", hr["cells"])
            self.assertIsNone(category_hr.month(db, date(2026, 12, 1)))


if __name__ == "__main__":
    unittest.main()
