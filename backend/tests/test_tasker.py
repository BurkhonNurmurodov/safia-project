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
        req = tasker.kru_required(day + nxt, "b", 2, "2026-12-17")
        self.assertEqual(req, [(1, "Сырье"), (3, "Сырье"), (3, "Мойка")])
        self.assertEqual(tasker.kru_missing(done, req), ["3. Сырье"])
        self.assertTrue(tasker.any_kru(day, 2))
        self.assertFalse(tasker.any_kru(day, 1))

    def test_task4_owes_exactly_the_cards_the_department_has(self):
        """2026-12-17: Tasker's `/checklists/cards` lists every department's
        cards, inspected or not — task 4 owes exactly those («The leaders don't
        owe the obxods which their department doesn't have»)."""
        def card(name, shift=1, **kw):
            return {"type_name": f"КРУ чек лист ({shift}-смена) ", "checklist_name": name,
                    "is_active": True, "type_is_active": True, "is_removed": False,
                    "removed_at": None, **kw}

        def dept(*cards, bid="b"):
            return [{"branch_id": bid, "branch_name": "B ", "checklists": list(cards)}]
        sec = ("Сырье (Бозорлик)", "Цехни текшируви", "Логистика", "Мойка")
        rnd = lambda r, t, skip=(), **kw: [card(f"{r}.{i + 2} {s} {t}", **kw)  # noqa: E731
                                           for i, s in enumerate(sec) if s not in skip]
        day = "2026-12-10"

        # «Бисквит Смазка отдел», day: no Сырье card at all — 9 owed, never 12.
        smazka = dept(card("1.1 Холодильник 09:30 - 10:30"),
                      *rnd(1, "09:30 - 10:30", ("Сырье (Бозорлик)",)),
                      *rnd(2, "11:30 - 12:30", ("Сырье (Бозорлик)",)),
                      *rnd(3, "14:30 - 15:30", ("Сырье (Бозорлик)",)))
        req = tasker.kru_required(smazka, "b", 1, day)
        self.assertEqual(len(req), 9)
        self.assertNotIn((3, "Сырье"), req)
        # The other shift's list, and another department's, owe nothing here.
        self.assertEqual(tasker.kru_required(smazka, "b", 2, day), [])
        self.assertEqual(tasker.kru_required(smazka, "x", 1, day), [])

        # «Цех Фасовка 2.21», day: rounds 2 and 3, no Мойка; the unnumbered
        # extras are never owed.
        fas = dept(*rnd(2, "11:30 - 12:30", ("Мойка",)), *rnd(3, "14:30 - 15:30", ("Мойка",)),
                   card("Мойка 16:30 - 17:30"))
        self.assertEqual(tasker.kru_required(fas, "b", 1, day),
                         [(2, "Сырье"), (2, "Цехни текшируви"), (2, "Логистика"),
                          (3, "Сырье"), (3, "Цехни текшируви"), (3, "Логистика")])

        # A card the department HAS is owed though nobody ever inspected it.
        req = tasker.kru_required(dept(*rnd(1, "03:30 - 04:30", shift=2)), "b", 2, day)
        self.assertEqual(len(req), 4)
        self.assertEqual(tasker.kru_missing(set(), req)[0], "1. Сырье")

        # A department with no КРУ card («Келес - Холодный цех») owes nothing.
        self.assertEqual(tasker.kru_required(dept(), "b", 1, day), [])
        self.assertFalse(tasker.any_kru(dept(), 1))

    def test_task4_removed_and_switched_off_cards(self):
        """A removed card is owed on the days BEFORE the one it went (Tasker's
        `removed_at`, UTC, read on Tashkent's clock); a card or a type switched
        off is owed on no day."""
        t1 = "КРУ чек лист (1-смена)"
        gone = {"type_name": t1, "checklist_name": "2.5 Логистика 11:30 - 12:30", "is_active": True,
                "type_is_active": True, "is_removed": True, "removed_at": "2026-12-09T20:30:00+00:00"}
        self.assertEqual(tasker.removed_day(gone), "2026-12-10")   # 01:30 in Tashkent
        b = [{"branch_id": "b", "checklists": [gone]}]
        self.assertEqual(tasker.kru_required(b, "b", 1, "2026-12-09"), [(2, "Логистика")])
        self.assertEqual(tasker.kru_required(b, "b", 1, "2026-12-10"), [])
        # Removed with no readable date: removed on every day.
        self.assertEqual(tasker.kru_required(
            [{"branch_id": "b", "checklists": [dict(gone, removed_at=None)]}], "b", 1, "2026-12-01"), [])
        self.assertIsNone(tasker.removed_day(dict(gone, is_removed=False)))
        off = [{"branch_id": "b", "checklists": [dict(gone, is_removed=False, is_active=False)]}]
        self.assertEqual(tasker.kru_required(off, "b", 1, "2026-12-01"), [])
        off = [{"branch_id": "b", "checklists": [dict(gone, is_removed=False, type_is_active=False)]}]
        self.assertEqual(tasker.kru_required(off, "b", 1, "2026-12-01"), [])
        on = [{"branch_id": "b", "checklists": [dict(gone, is_removed=False, removed_at=None)]}]
        self.assertEqual(tasker.kru_required(on, "b", 1, "2026-12-01"), [(2, "Логистика")])

    def test_the_card_list_is_asked_per_department(self):
        seen = []

        def handler(req):
            seen.append(str(req.url))
            return httpx.Response(200, json=[])
        with _client(handler) as c:
            tasker.call(c, "/checklists/cards", {"branch_ids": ["b1", "b2"]})
        self.assertTrue(seen[0].endswith("/checklists/cards?branch_ids=b1&branch_ids=b2"), seen)


if __name__ == "__main__":
    unittest.main()
