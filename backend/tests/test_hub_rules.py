"""The Hub sync's rules (app/services/hub_rules.py) — no database."""
import unittest
import uuid
from datetime import datetime, timedelta, timezone

from app.services import hub_rules as R

NOW = datetime(2026, 12, 8, 9, 0, tzinfo=timezone.utc)
T0 = "2026-12-08T08:00:00.000Z"
T1 = "2026-12-08T08:30:00.000Z"
T2 = "2026-12-08T08:45:00.000Z"
BY = {"name": "Цой Татьяна", "title": "Директор ДКК"}


def ev(type_, data, at=T1, origin="hub", eid=None):
    return R.check_envelope({"eventId": eid or str(uuid.uuid4()), "type": type_, "origin": origin,
                             "occurredAt": at, "actor": BY, "task": {"hub": "h1", "partner": None},
                             "data": data}, NOW)


def known():
    return {"comments": set(), "files": set(), "removed": set(), "decisions": set()}


def apply(fields, fat, e):
    return R.apply_event(fields, fat, e, R.check_event(e), known())


def decision(action, at=T1):
    return {"id": str(uuid.uuid4()), "action": action, "note": "", "by": BY, "at": at}


class Times(unittest.TestCase):
    def test_parse(self):
        self.assertEqual(R.parse_time(T0), datetime(2026, 12, 8, 8, tzinfo=timezone.utc))
        self.assertIsNone(R.parse_time("2026-12-08T08:00:00"))         # no zone
        self.assertIsNone(R.parse_time("yesterday"))
        self.assertEqual(R.wire(R.parse_time(T0)), T0)

    def test_future_refused(self):
        with self.assertRaises(R.Invalid):
            ev("task.archived", {}, at=R.wire(NOW + timedelta(minutes=6)))
        ev("task.archived", {}, at=R.wire(NOW + timedelta(minutes=4)))  # within 5 minutes

    def test_latest_wins_hub_on_ties(self):
        self.assertTrue(R.wins(T1, T0, "partner"))
        self.assertFalse(R.wins(T0, T1, "hub"))
        self.assertTrue(R.wins(T1, T1, "hub"))
        self.assertFalse(R.wins(T1, T1, "partner"))
        self.assertTrue(R.wins(T1, None, "partner"))
        # Same instant, other spelling: still a tie.
        self.assertTrue(R.wins("2026-12-08T13:30:00.000+05:00", T1, "hub"))


class Updated(unittest.TestCase):
    def test_later_applies_earlier_does_not(self):
        fields, fat = {"title": "Old"}, {"title": T0}
        self.assertTrue(apply(fields, fat, ev("task.updated", {"changes": {"title": "New"}})).changed)
        self.assertEqual((fields["title"], fat["title"]), ("New", T1))
        d = apply(fields, fat, ev("task.updated", {"changes": {"title": "Older"}}, at=T0))
        self.assertFalse(d.changed)
        self.assertEqual(fields["title"], "New")

    def test_nested_haccp_keys_read_as_dotted(self):
        fields, fat = {}, {}
        apply(fields, fat, ev("task.updated", {"changes": {"haccp": {"result": "ok", "urgent": True}}}))
        self.assertEqual((fields["haccp.result"], fields["haccp.urgent"]), ("ok", True))

    def test_breaches(self):
        for changes in ({"status": "done"}, {"nope": 1}, {"title": ""}, {"priority": "low"},
                        {"due": "2026-02-30"}, {"coowners": [{"title": "x"}]}, {"haccp.urgent": "yes"}):
            with self.subTest(changes=changes), self.assertRaises(R.Invalid):
                R.check_event(ev("task.updated", {"changes": changes}))


class Country(unittest.TestCase):
    """Change 5.1: the task's country."""

    def test_read_without_case_and_only_two(self):
        for raw, kept in (("KZ", "KZ"), ("kz", "KZ"), ("uz", "UZ"), (None, "UZ")):
            self.assertEqual(R.clean_field("country", raw), kept)
        for bad in ("RU", "", 1, ["KZ"]):
            with self.subTest(bad=bad), self.assertRaises(R.Invalid):
                R.check_event(ev("task.updated", {"changes": {"country": bad}}))

    def test_hub_wins_the_same_second(self):
        fields, fat = {"country": "UZ"}, {"country": T1}
        apply(fields, fat, ev("task.updated", {"changes": {"country": "KZ"}}, origin="partner"))
        self.assertEqual(fields["country"], "UZ")
        apply(fields, fat, ev("task.updated", {"changes": {"country": "KZ"}}))
        self.assertEqual((fields["country"], fat["country"]), ("KZ", T1))


class Status(unittest.TestCase):
    def test_decision_required_and_must_match(self):
        with self.assertRaises(R.Invalid):
            R.check_event(ev("task.status_changed", {"status": "done"}))
        with self.assertRaises(R.Invalid):
            R.check_event(ev("task.status_changed", {"status": "done", "decision": decision("rejected")}))
        with self.assertRaises(R.Invalid):
            R.check_event(ev("task.status_changed", {}))

    def test_done_then_back_clears_the_decision(self):
        fields, fat = {"status": "review", "decision": None}, {"status": T0}
        dec = decision("done")
        apply(fields, fat, ev("task.status_changed", {"status": "done", "decision": dec}))
        self.assertEqual((fields["status"], fields["decision"]["id"]), ("done", dec["id"]))
        apply(fields, fat, ev("task.status_changed", {"status": "progress", "note": "why"}, at=T2))
        self.assertEqual((fields["status"], fields["decision"]), ("progress", None))

    def test_result_comment_kept_when_the_status_loses(self):
        fields, fat = {"status": "done"}, {"status": T2}
        e = ev("task.status_changed", {"status": "review", "resultText": "сделано"}, at=T1)
        d = apply(fields, fat, e)
        self.assertEqual(fields["status"], "done")                       # lost on time
        self.assertEqual(len(d.comments), 1)
        self.assertEqual(d.comments[0]["id"], e["eventId"])
        self.assertTrue(d.comments[0]["text"].startswith("Результат:"))

    def test_haccp_round_only_grows_and_decision_kept(self):
        fields, fat = {"status": "review", "haccp.round": 3}, {"status": T2}
        hd = {"id": str(uuid.uuid4()), "by": BY, "action": "revision", "note": "", "at": T1, "round": 3}
        d = apply(fields, fat, ev("task.status_changed", {"haccpDecision": hd, "haccpRound": 2}))
        self.assertEqual(fields["haccp.round"], 3)
        self.assertEqual([x["id"] for x in d.decisions], [hd["id"]])
        self.assertEqual(fields["status"], "review")                     # a decision moves no status
        apply(fields, fat, ev("task.status_changed", {"status": "review", "haccpRound": 4}, at=T0))
        self.assertEqual(fields["haccp.round"], 4)                       # grows even when the status loses


class Ids(unittest.TestCase):
    def test_ids_kept_as_received(self):
        up = str(uuid.uuid4()).upper()
        c = {"id": up, "author": {"name": "X"}, "text": "hi", "at": T0}
        self.assertEqual(R.check_event(ev("comment.added", {"comment": c}))["comment"]["id"], up)
        self.assertEqual(ev("task.archived", {}, eid=up)["eventId"], up)

    def test_actor_and_empty_names_are_not_refused(self):
        e = R.check_envelope({"eventId": str(uuid.uuid4()), "type": "task.archived", "origin": "hub",
                              "occurredAt": T1, "actor": {"name": ""}, "task": {"hub": "h1"},
                              "data": None}, NOW)
        self.assertEqual(e["data"], {})
        self.assertIsNone(R.clean_field("owner", {"name": "  "}))


class Children(unittest.TestCase):
    def file(self, fid=None):
        return {"id": fid or str(uuid.uuid4()), "name": "a.jpg", "mimeType": "image/jpeg", "size": 10,
                "sha256": "a" * 64, "stage": "before", "uploadedBy": {"name": "X"}, "at": T0,
                "url": "https://hub.example/files/1"}

    def test_removed_file_never_added_back(self):
        f = self.file()
        k = known()
        k["removed"].add(f["id"])
        e = ev("file.added", {"file": f})
        self.assertEqual(R.apply_event({}, {}, e, R.check_event(e), k).files, [])

    def test_bad_file_refused(self):
        for bad in ({"mimeType": "image/gif"}, {"size": R.MAX_FILE + 1}, {"stage": "during"},
                    {"url": "http://plain"}, {"sha256": "xyz"}):
            with self.subTest(bad=bad), self.assertRaises(R.Invalid):
                R.check_event(ev("file.added", {"file": {**self.file(), **bad}}))

    def test_comment_merged_by_id(self):
        c = {"id": str(uuid.uuid4()), "author": {"name": "X"}, "text": "hi", "at": T0}
        k = known()
        k["comments"].add(c["id"])
        e = ev("comment.added", {"comment": c})
        self.assertEqual(R.apply_event({}, {}, e, R.check_event(e), k).comments, [])


class Full(unittest.TestCase):
    def task(self, **kw):
        t = {"ids": {"hub": "h1", "partner": None}, "number": "КР-1", "kind": "haccp", "title": "Проверка",
             "status": "done", "decision": decision("done", T0), "archived": False, "priority": "high",
             "haccp": {"result": "r", "round": 2, "decisions": []},
             "comments": [], "files": [], "createdAt": T0,
             "fieldUpdatedAt": {"title": T0, "status": T0, "priority": T0, "archived": T0, "haccp.result": T0}}
        t.update(kw)
        return t

    def test_new_task(self):
        fields, fat = {}, {}
        R.merge_full(fields, fat, self.task(), known(), NOW, strict=True)
        self.assertEqual((fields["title"], fields["status"], fields["haccp.result"], fields["haccp.round"]),
                         ("Проверка", "done", "r", 2))
        self.assertEqual(fat["status"], T0)

    def test_strict_refuses_pull_skips(self):
        bad = self.task(priority="low")
        with self.assertRaises(R.Invalid):
            R.merge_full({}, {}, bad, known(), NOW, strict=True)
        fields, fat = {}, {}
        d = R.merge_full(fields, fat, bad, known(), NOW, strict=False)
        self.assertNotIn("priority", fields)
        self.assertEqual(fields["title"], "Проверка")
        self.assertTrue(d.skipped)

    def test_merge_keeps_our_newer_value(self):
        fields, fat = {"title": "Ours", "status": "progress", "decision": None}, {"title": T2, "status": T2}
        d = R.merge_full(fields, fat, self.task(), known(), NOW, strict=False)
        self.assertEqual((fields["title"], fields["status"]), ("Ours", "progress"))
        self.assertTrue(d.changed)                                         # priority, result, round arrived


if __name__ == "__main__":
    unittest.main()
