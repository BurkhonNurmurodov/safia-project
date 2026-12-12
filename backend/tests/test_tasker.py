"""The Tasker client: where the token may go, how an answer is read, and the
error codes the doc's table promises."""
import unittest

import httpx

from app.services import tasker

TOKEN = "tsk_" + "a" * 43


def _client(handler):
    c = tasker.client({"base": "http://localhost:8132", "token": TOKEN})
    c._transport = httpx.MockTransport(handler)
    return c


class TaskerTest(unittest.TestCase):
    def test_the_address_is_an_allow_list(self):
        ok = {
            "": tasker.PROD_BASE,
            "api.dashboard.service.safiabakery.uz": tasker.PROD_BASE,
            tasker.PROD_BASE + tasker.API_PATH + "/": tasker.PROD_BASE,
            "localhost:8132": "http://localhost:8132",
            "http://127.0.0.1:8132/tasker/api/v1/integration/factory": "http://127.0.0.1:8132",
        }
        for raw, want in ok.items():
            self.assertEqual(tasker.norm_base(raw), want, raw)
        for raw in ("http://api.dashboard.service.safiabakery.uz",       # token in clear
                    "https://api.dashboard.service.safiabakery.uz.evil.com",
                    "https://evil.com", "http://localhost",                  # no port
                    "https://user:pw@api.dashboard.service.safiabakery.uz",
                    tasker.PROD_BASE + "/other/path", "localhost:99999"):
            with self.assertRaises(ValueError, msg=raw):
                tasker.norm_base(raw)

    def test_a_pasted_token_is_cleaned_not_refused(self):
        # what a copy from a chat or a code block brings along
        for raw in (TOKEN, f" {TOKEN}\n", f"`{TOKEN}`", f'"{TOKEN}"', f"«{TOKEN}»",
                    f"​{TOKEN}﻿"):
            self.assertEqual(tasker.clean_token(raw), TOKEN, repr(raw))
        # a viewer that wrapped it and swapped its dash (seen 2026-11-12)
        dashed = "tsk_" + "abcdEFG-hij_" * 4
        for raw in (dashed.replace("-", "‑").replace("_hij", "_ hij", 1),
                    dashed.replace("-", "–").replace("EFG", "EF\nG"),
                    dashed.replace("-", "－­")):
            self.assertEqual(tasker.clean_token(raw), dashed, repr(raw))
        self.assertIsNone(tasker.token_problem(dashed))
        self.assertIn("U+00E9", tasker.token_problem("tsk_abcdé1234567"))
        self.assertTrue(tasker.valid_token(TOKEN))
        self.assertTrue(tasker.valid_token("not_tsk_prefixed+/="))   # Tasker judges it, not us
        for bad in ("", "short", "Bearer " + TOKEN, "tsk_абвгдежзий"):
            self.assertFalse(tasker.valid_token(bad), bad)

    def test_reading_values_and_names(self):
        self.assertEqual(tasker.num("38.0"), 38.0)
        self.assertEqual(tasker.num(79.16), 79.16)
        for v in (None, "", "n/a", True):
            self.assertIsNone(tasker.num(v))
        self.assertEqual(tasker.clean("ФАБРИКА КЗ "), "ФАБРИКА КЗ")
        self.assertEqual(tasker.clean("Тарталетка  ПФ - ГП"), "Тарталетка ПФ - ГП")

    def test_a_department_suggests_a_cell_by_its_code(self):
        cmap = {"8121": {"id": 1, "code": "8121"}, "2751": {"id": 2, "code": "2751"}}
        self.assertEqual(tasker.match_cell("8121 холодный цех", cmap)["id"], 1)
        self.assertEqual(tasker.match_cell("Кекс отдел А2751", cmap)["id"], 2)
        self.assertIsNone(tasker.match_cell("Сдоба Отдел", cmap))

    def test_the_token_rides_the_header_never_the_url(self):
        seen = {}

        def handler(req):
            seen["url"], seen["token"] = str(req.url), req.headers.get("x-integration-token")
            return httpx.Response(200, json=[])

        with _client(handler) as c:
            self.assertEqual(tasker.call(c, "/daily", {"start_date": "2026-11-11"}), [])
        self.assertEqual(seen["token"], TOKEN)
        self.assertNotIn(TOKEN, seen["url"])
        self.assertTrue(seen["url"].startswith("http://localhost:8132" + tasker.API_PATH + "/daily"))

    def test_error_statuses_become_named_codes(self):
        cases = {401: "unauthorized", 403: "forbidden", 422: "bad_request",
                 429: "rate_limited", 503: "unavailable", 500: "http", 302: "redirect"}
        for status, code in cases.items():
            headers = {"retry-after": "17"} if status == 429 else {}
            if status == 302:
                headers = {"location": "https://elsewhere.example/"}
            with _client(lambda req, s=status, h=headers: httpx.Response(s, headers=h, json={"detail": "x"})) as c:
                with self.assertRaises(tasker.TaskerError) as e:
                    tasker.call(c, "/departments")
            self.assertEqual(e.exception.code, code, status)
            if status == 429:
                self.assertEqual(e.exception.retry_after, "17")


    def test_checklists_grouped_by_type(self):
        got = tasker.group_checklists([
            {"branch_name": "8121 холодный цех ", "checklists": [
                {"type_name": "Обход ", "checklist_name": "Обход цеха", "total_revisions": 3},
                {"type_name": "Аудит", "checklist_name": "Санитария ", "total_revisions": 1}]},
            {"branch_name": "Мясной Отдел", "checklists": [
                {"type_name": "Обход", "checklist_name": "Обход цеха ", "total_revisions": 2}]},
        ])
        self.assertEqual(got["type_count"], 2)
        self.assertEqual(got["checklist_count"], 2)
        self.assertEqual(got["types"][1], {"type": "Обход", "checklists": [
            {"name": "Обход цеха", "departments": 2, "inspections": 5}]})

    def test_only_the_kru_cards(self):
        rows = tasker.kru_rows([{"branch_id": "b1", "branch_name": "Пирог отдел 2.26 ",
                                 "checklists": [
            {"type_name": "КРУ чек лист (2-смена) ", "checklist_name": "1.2 Сырье (Бозорлик)  18:30 - 19:30",
             "daily": [{"day": "2026-12-01", "value": "100.0"}], "total_revisions": 1},
            {"type_name": "ВНУТРЕНЯЯ ЛОГИСТИКА", "checklist_name": "Gemba obxod",
             "daily": [{"day": "2026-12-01", "value": "50.0"}], "total_revisions": 1}]}],
            {"b1": {1: ["7411"], 2: ["7416"]}})
        self.assertEqual(rows, [{"department": "Пирог отдел 2.26", "cells": ["7416"], "shift": 2,
                                 "checklist": "1.2 Сырье (Бозорлик) 18:30 - 19:30",
                                 "day": "2026-12-01", "value": 100.0, "inspections": 1}])

    def test_task4_rounds(self):
        k = tasker.kru_card
        self.assertEqual(k("1.2 Сырье (Бозорлик)  18:30 - 19:30"), (1, "Сырье"))
        self.assertEqual(k("3.3 Цехни текшируви 00:30 - 01:30"), (3, "Цехни текшируви"))
        self.assertIsNone(k("2.1 Холодильник 11:30 - 12:30"))
        self.assertIsNone(k("1.4 Инвентарь 09:30 - 10:30"))
        self.assertIsNone(k("Мойка 13:30 - 14:30"))
        t2 = "КРУ чек лист (2-смена)"
        day = [{"branch_id": "b", "checklists": [
            {"type_name": t2, "checklist_name": "1.2 Сырье 18:30 - 19:30", "total_revisions": 2,
             "daily": [{"day": "d", "value": "40.0"}]},
            {"type_name": t2, "checklist_name": "3.2 Сырье 00:30 - 01:30", "total_revisions": 1,
             "daily": [{"day": "d", "value": "100.0"}]}]}]
        nxt = [{"branch_id": "b", "checklists": [
            {"type_name": t2, "checklist_name": "3.6 Мойка 00:30 - 01:30", "total_revisions": 1,
             "daily": [{"day": "d1", "value": "100.0"}]}]}]
        # The night: 18:30 on its day, 00:30 on the next — the day's own 00:30
        # card belongs to the night before.
        done = (tasker.kru_done(day, "b", 2, range(12, 24))
                | tasker.kru_done(nxt, "b", 2, range(0, 12)))
        self.assertEqual(done, {(1, "Сырье"), (3, "Мойка")})
        req = tasker.kru_required(day + nxt, [], "b", 2)
        self.assertEqual(req, [(1, "Сырье"), (3, "Сырье"), (3, "Мойка")])
        self.assertEqual(tasker.kru_missing(done, req), ["3. Сырье"])
        self.assertEqual(len(tasker.kru_missing(set(), tasker.kru_required([], [], "b", 2))), 12)
        self.assertTrue(tasker.any_kru(day, 2))
        self.assertFalse(tasker.any_kru(day, 1))

    def test_task4_owes_only_the_cards_it_has(self):
        """2026-12-08: the rule demanded rounds 1–3 × every section, and three
        departments were failed every day for cards Tasker does not have."""
        def br(*names, shift=2):
            t = f"КРУ чек лист ({shift}-смена)"
            return [{"branch_id": "b", "checklists": [
                {"type_name": t, "checklist_name": n, "total_revisions": 1,
                 "daily": [{"day": "d", "value": "100.0"}]} for n in names]}]
        sec = ("Сырье (Бозорлик)", "Цехни текшируви", "Логистика", "Мойка")
        rnd = lambda r, t, skip=(): [f"{r}.{i + 2} {s} {t}" for i, s in enumerate(sec) if s not in skip]  # noqa: E731

        # «Хлеб отдель А2761», night: round 3 has no Мойка — 11 cards, all done.
        night = rnd(1, "18:30 - 19:30") + rnd(2, "21:30 - 22:30") + rnd(3, "00:30 - 01:30", ("Мойка",))
        req = tasker.kru_required(br(*night), [], "b", 2)
        self.assertEqual(len(req), 11)
        self.assertNotIn((3, "Мойка"), req)
        self.assertEqual(tasker.kru_missing(tasker.kru_done(br(*night), "b", 2), req), [])

        # «Цех Фасовка 2.21», day: rounds 2 and 3 numbered, the third
        # unnumbered at 16:30 — round 1 is never owed.
        fas = rnd(2, "11:30 - 12:30") + rnd(3, "14:30 - 15:30") + [f"{s} 16:30 - 17:30" for s in sec]
        req = tasker.kru_required(br(*fas, shift=1), [], "b", 1)
        self.assertEqual({r for r, _ in req}, {2, 3})
        self.assertEqual(len(req), 8)

        # A card the department HAS stays owed while it is skipped: recorded
        # 45 days ago, its section inspected this month.
        req = tasker.kru_required(br(*rnd(2, "21:30 - 22:30")), br(*rnd(1, "18:30 - 19:30")), "b", 2)
        self.assertIn((1, "Сырье"), req)
        self.assertEqual(tasker.kru_missing(tasker.kru_done(br(*rnd(2, "21:30 - 22:30")), "b", 2), req),
                         ["1. Сырье", "1. Цехни текшируви", "1. Логистика", "1. Мойка"])

        # …but not a card whose section nobody has inspected for 30 days
        # («Нарезка Бисквит отдел»: one «1.2 Сырье» in October, never since).
        req = tasker.kru_required(br(*rnd(2, "11:30 - 12:30", ("Сырье (Бозорлик)",)), shift=1),
                                  br("1.2 Сырье (Бозорлик) 09:30 - 10:30", shift=1), "b", 1)
        self.assertNotIn((1, "Сырье"), req)
        self.assertEqual(len(req), 3)

        # Nothing recorded this month = all twelve (the operator's ruling).
        self.assertEqual(len(tasker.kru_required([], br(*night), "b", 2)), 12)
        self.assertEqual(len(tasker.kru_required(br(*night, shift=1), [], "b", 2)), 12)

    def test_task4_skips_removed_cards(self):
        """2026-12-12: Tasker's admin removed cards from departments and task 4
        kept owing them — a removed card is owed up to the day before its «from»."""
        t2 = "КРУ чек лист (2-смена)"
        hist = [{"branch_id": "b", "checklists": [
            {"type_name": t2, "checklist_name": f"{r}.4 Логистика 18:30 - 19:30", "total_revisions": 1,
             "daily": [{"day": "d", "value": "100.0"}]} for r in (1, 2)]}]
        stored = {"b": {"name": "B", "cards": tasker.clean_removed(
            [{"shift": 2, "round": 2, "section": "Логистика", "from": "2026-12-05"},
             {"shift": 1, "round": 1, "section": "Логистика", "from": "2026-12-01"}])}}
        before = tasker.removed_on(stored, "b", 2, "2026-12-04")
        on = tasker.removed_on(stored, "b", 2, "2026-12-05")
        self.assertEqual(before, set())
        self.assertEqual(on, {(2, "Логистика")})
        self.assertEqual(tasker.kru_required(hist, [], "b", 2, before), [(1, "Логистика"), (2, "Логистика")])
        self.assertEqual(tasker.kru_required(hist, [], "b", 2, on), [(1, "Логистика")])
        # Nothing seen: the twelve, minus what was removed.
        self.assertEqual(len(tasker.kru_required([], [], "b", 2, on)), 11)
        with self.assertRaises(ValueError):
            tasker.clean_removed([{"shift": 2, "round": 4, "section": "Логистика", "from": "2026-12-05"}])
        with self.assertRaises(ValueError):
            tasker.clean_removed([{"shift": 2, "round": 1, "section": "Холодильник", "from": "2026-12-05"}])


if __name__ == "__main__":
    unittest.main()
