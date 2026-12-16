"""«Uskunalar tozaligi» in the bot's chat (services/equipment_clean_chat.py,
docs/equipment-clean.md «In the bot's chat»): what the list offers per state,
when a round is told as clean, and the verdict's wording — no database."""
from __future__ import annotations

import unittest
from datetime import date
from types import SimpleNamespace as NS
from unittest import mock

from app.services import equipment_clean_chat as chat


def _item(eid, status, rnd=2, shift=1, name=None, **kw):
    rounds = ["clean", "clean", "clean"] if rnd is None else ["clean"] * (rnd - 1) + ["todo"] * (4 - rnd)
    return {"id": eid, "shift": shift, "key": f"{eid}:{shift}", "day": "2026-12-12",
            "name": name or f"Pech {eid}", "inv": f"INV-{eid}", "status": status,
            "round": rnd, "rounds": rounds, "opens_at": None, **kw}


def _rows(kb):
    return [[b.to_dict() for b in row] for row in kb.keyboard]


class TheList(unittest.TestCase):
    def test_nobody_s_machines_is_one_sentence(self):
        text, kb = chat.render([], "en")
        self.assertIn("No equipment is assigned to you", text)
        self.assertIsNone(kb)
        # named, but not set up yet (2026-12-16): said, not «nothing assigned»
        text, kb = chat.render([], "en", waiting=2)
        self.assertIn("2 of your machines are not set up yet", text)
        self.assertNotIn("No equipment", text)
        self.assertIsNone(kb)
        text, _kb = chat.render([_item(1, "todo")], "ru", waiting=1)
        self.assertIn("Ещё не настроено оборудования за вами: 1", text)

    def test_a_row_is_a_camera_a_disabled_note_or_only_counted(self):
        items = [
            _item(1, "todo"),
            _item(2, "pending"),
            _item(3, "wait", opens_at="2026-12-12T16:00:00+05:00"),
            _item(4, "dirty"),
            _item(5, "clean", rnd=None),
        ]
        text, kb = chat.render(items, "uz")
        self.assertIn("Tayyor: 1 / 5", text)
        rows = _rows(kb)
        machines = [r[0] for r in rows[:-1]]
        # sent back first, then not sent, then being read, then not open yet
        self.assertEqual([m["text"].split(" ")[0] for m in machines], ["🔴", "📷", "⏳", "🕗"])
        self.assertTrue(machines[0]["web_app"]["url"].endswith("/equipment-clean?m=4&s=1"))
        self.assertTrue(machines[1]["web_app"]["url"].endswith("/equipment-clean?m=1&s=1"))
        for m in machines[2:]:                       # nothing to tap: no action field at all
            self.assertEqual(set(m), {"text", "disabled"})
        self.assertIn("16:00", machines[3]["text"])
        self.assertEqual(rows[-1][0]["callback_data"], "eq:list:0")

    def test_a_long_name_gives_way_to_what_tells_the_machine_apart(self):
        text, kb = chat.render([_item(7, "todo", name="Xamir qorish mashinasi " * 6)], "uz")
        label = _rows(kb)[0][0]["text"]
        self.assertLessEqual(len(label), 60)
        self.assertTrue(label.endswith("… · INV-7 · 2/3"), label)

    def test_more_than_a_screen_is_paged(self):
        items = [_item(i, "todo") for i in range(1, 12)]
        _, kb = chat.render(items, "ru", page=1)
        rows = _rows(kb)
        self.assertEqual(len(rows), 3 + 2)                       # 11 − 8 machines, ‹ 2 / 2 ›, ↻
        nav = rows[3]
        self.assertEqual(nav[0]["callback_data"], "eq:list:0")
        self.assertEqual(nav[1]["text"], "2 / 2")
        self.assertIn("disabled", nav[2])                        # no page after the last
        self.assertEqual(rows[4][0]["callback_data"], "eq:list:1")

    def test_the_retake_under_a_verdict_opens_the_camera_at_once(self):
        kb = chat.verdict_kb(9, 2, "en")
        self.assertTrue(_rows(kb)[0][0]["web_app"]["url"].endswith("/equipment-clean?m=9&s=2&c=1"))
        self.assertEqual(_rows(kb)[1][0]["callback_data"], "eq:new")


class TheVerdict(unittest.TestCase):
    def test_a_round_is_clean_once_its_last_machine_is(self):
        done = _item(1, "todo", rnd=3)                  # rounds 1–2 behind it
        owes = _item(2, "dirty", rnd=2)
        other = _item(3, "todo", rnd=1, shift=2)        # another shift's machine is not asked
        self.assertEqual(chat.round_clean([done, owes, other], 1, "2026-12-12", 2), 0)
        owes = _item(2, "todo", rnd=3)
        self.assertEqual(chat.round_clean([done, owes, other], 1, "2026-12-12", 2), 2)
        self.assertEqual(chat.round_clean([done, owes, other], 1, "2026-12-11", 2), 0)   # not that day's slots

    def test_the_reason_is_the_reader_s_own_language_or_no_row(self):
        from app.routers.staff import _mk_notif
        params = {"machine": "Pech · INV-1", "round": 2, "n": 3,
                  "reasons": {"uz": "Un qoldig'i bor", "ru": "Остатки муки"}}
        title, body = _mk_notif("equipment_dirty", params, "uz")
        self.assertEqual(title, "Iflos: Pech · INV-1")
        self.assertIn("«Un qoldig'i bor»", body)
        self.assertIn("«Остатки муки»", _mk_notif("equipment_dirty", params, "en")[1])   # none of its own: Russian
        _, bare = _mk_notif("equipment_unclear", {**params, "reasons": {}}, "uz")
        self.assertNotIn("«", bare)


class Telling(unittest.TestCase):
    """`notify_verdict` — which notice a judged sending becomes (fakes, no database)."""

    def tell(self, status, flags=(), items=()):
        check = NS(author_key="leader:5", status=status, equipment_id=7, shift=2, round_no=2,
                   day=date(2026, 12, 12), verdict={"flags": list(flags), "reasons": {"uz": "Un qoldig'i"}})
        db = mock.Mock()
        db.get.return_value = NS(id=7, name_real="Pech", name_doc="", inv_code="INV-7")
        with mock.patch("app.routers.staff.notify_profile") as told, \
                mock.patch.object(chat.ecd, "profile_vid", return_value="V1"), \
                mock.patch.object(chat.ecd, "mine_items", return_value=list(items)):
            chat.notify_verdict(db, check)
        return told

    def test_dirty_goes_to_the_sender_with_a_way_back_to_the_camera(self):
        told = self.tell("dirty", ["dirty"])
        profile, nkey, params = told.call_args.args[1:4]
        self.assertEqual((profile, nkey), ("leader:5", "equipment_dirty"))
        self.assertEqual((params["machine"], params["round"], params["reasons"]),
                         ("Pech · INV-7", 2, {"uz": "Un qoldig'i"}))
        kb = told.call_args.kwargs["markup_fn"]("en")
        self.assertTrue(_rows(kb)[0][0]["web_app"]["url"].endswith("/equipment-clean?m=7&s=2&c=1"))

    def test_a_sending_the_ai_could_not_read_is_said_as_that(self):
        self.assertEqual(self.tell("unclear", ["ai_failed"]).call_args.args[2], "equipment_ai_failed")
        self.assertEqual(self.tell("unclear", ["unclear"]).call_args.args[2], "equipment_unclear")

    def test_clean_is_one_message_for_the_round(self):
        mine = [_item(7, "todo", rnd=3, shift=2), _item(8, "todo", rnd=2, shift=2)]
        self.tell("clean", items=mine).assert_not_called()          # machine 8 still owes round 2
        mine[1] = _item(8, "todo", rnd=3, shift=2)
        told = self.tell("clean", items=mine)
        self.assertEqual(told.call_args.args[2:4], ("equipment_round_clean", {"round": 2, "n": 2, "shift": 2}))

    def test_a_sending_not_judged_tells_nothing(self):
        self.tell("pending").assert_not_called()

    def test_every_notice_reads_in_every_language(self):
        from app.routers.staff import _mk_notif, _mk_notif_tg
        params = {"machine": "Pech · INV-7", "round": 2, "n": 3, "shift": 1, "reasons": {"ru": "Мука <на> столе"}}
        for nkey in ("equipment_dirty", "equipment_unclear", "equipment_ai_failed", "equipment_round_clean"):
            for lang in ("uz", "uz_cyrl", "ru", "en"):
                title, body = _mk_notif(nkey, params, lang)
                self.assertTrue(title and body, (nkey, lang))
                self.assertNotIn("{", title + body, (nkey, lang))
                html = _mk_notif_tg(nkey, params, lang)
                self.assertTrue(html and "{" not in html, (nkey, lang))
        self.assertIn("Мука &lt;на&gt; столе", _mk_notif_tg("equipment_dirty", params, "uz"))


if __name__ == "__main__":
    unittest.main()
