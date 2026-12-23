"""A «Ta'lim» guide's feedback (2026-12-21, `routers/education_guides.py`).

The operator: «at the end of each guide website, we should let readers to
leave feedback if they wanna suggest or saw some errors, and rating out of 5
star».

The rules that need no database: a guide is named by its slug, a rating is 1
to 5 whole stars, a remark is an `idea` or an `error`, an empty form is
refused, the remarks are their managers' alone. Where `SAFIA_TEST_PG` names a
server: ONE rating per reader per guide, changed in place; every remark kept;
the score is the mean of the readers' ratings; a remark is marked handled and
back; the reader's own stars ride on each of their remarks.
"""
import re
import unittest
from pathlib import Path
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from fastapi import HTTPException

from app.routers import education_guides as r


def _code(fn, *a, **kw):
    with unittest.TestCase().assertRaises(HTTPException) as ctx:
        fn(*a, **kw)
    return ctx.exception.status_code, ctx.exception.detail["code"]


class RulesTest(unittest.TestCase):
    def test_every_endpoint_asks_the_guides_page(self):
        # Every route asks for the pages; WHICH guide is open to the caller is
        # asked per guide (`_guide` — `AudienceTest` in test_education_materials).
        routes = {(m, route.path): route for route in r.router.routes for m in route.methods}
        self.assertEqual(set(routes), {
            ("GET", "/api/education/guides/access"), ("POST", "/api/education/guides/seen/{slug}"),
            ("GET", "/api/education/guides/{slug}/feedback/me"), ("POST", "/api/education/guides/{slug}/feedback"),
            ("GET", "/api/education/guides/feedback/summary"), ("GET", "/api/education/guides/{slug}/feedback"),
            ("PUT", "/api/education/guides/feedback/notes/{nid}"), ("DELETE", "/api/education/guides/feedback/notes/{nid}"),
        })
        for route in routes.values():
            self.assertIn(r.PAGE, [d.call for d in route.dependant.dependencies], route.path)

    def test_every_lesson_endpoint_asks_the_lessons_page(self):
        # A lesson's form is read by whoever opens «Ta'lim» — page key `education`.
        routes = {(m, route.path): route for route in r.lesson_router.routes for m in route.methods}
        self.assertEqual(set(routes), {
            ("GET", "/api/education/lessons/{lesson_id}/feedback/me"),
            ("POST", "/api/education/lessons/{lesson_id}/feedback"),
            ("GET", "/api/education/lessons/feedback/summary"), ("GET", "/api/education/lessons/{lesson_id}/feedback"),
            ("PUT", "/api/education/lessons/feedback/notes/{nid}"),
            ("DELETE", "/api/education/lessons/feedback/notes/{nid}"),
        })
        for route in routes.values():
            self.assertIn(r.LESSON_PAGE, [d.call for d in route.dependant.dependencies], route.path)

    def test_a_lesson_key_is_never_a_guide_slug(self):
        self.assertEqual(r.lesson_key(12), "lesson:12")
        self.assertEqual(_code(r._slug, r.lesson_key(12)), (404, "not_found"))

    def test_a_guide_is_named_by_its_slug(self):
        self.assertEqual(r._slug("haccp-sifat-va-oziq-ovqat-xavfsizligi"), "haccp-sifat-va-oziq-ovqat-xavfsizligi")
        for bad in ("", "Bad Slug", "../x", "-x", "x" * 65):
            self.assertEqual(_code(r._slug, bad), (404, "not_found"))

    def test_a_form_is_checked_before_anything_is_stored(self):
        db = mock.MagicMock()
        payload = {"sub": "5", "full_name": "Oʻquvchi"}
        with mock.patch.object(r, "_key", return_value="top-manager:3"), \
                mock.patch.object(r.material_audience, "opens_guide", return_value=True):
            for body, code in (({"rating": 0}, "bad_rating"), ({"rating": 6}, "bad_rating"),
                               ({"rating": 4.5}, "bad_rating"), ({"rating": True}, "bad_rating"),
                               ({"rating": "5"}, "bad_rating"), ({"text": "x", "kind": "bug"}, "bad_kind"),
                               ({}, "empty"), ({"text": "   "}, "empty")):
                self.assertEqual(_code(r.send_feedback, "kundalik-kaizen", body, db=db, payload=payload),
                                 (400, code), body)
        db.add.assert_not_called()
        db.commit.assert_not_called()

    def test_the_form_offers_exactly_the_kinds_the_server_takes(self):
        # The form's buttons (guides/feedback.js) and KINDS move together:
        # a button the server refuses would lose a reader's note at «Send».
        js = (Path(__file__).resolve().parents[2] / "frontend/src/guides/feedback.js").read_text("utf-8")
        self.assertEqual(tuple(re.findall(r'data-k="([a-z]+)"', js)), r.KINDS)
        self.assertIn("kind = '" + r.KINDS[0] + "'", js)   # the first button is the default
        # ...and the page around the frame passes each of them on unchanged:
        # it once turned every kind but «error» into «idea» (fixed 2026-12-22).
        m = re.search(r"FEEDBACK_KINDS = \[([^\]]*)\]", js)
        self.assertIsNotNone(m)
        self.assertEqual(tuple(re.findall(r'"([a-z]+)"', m.group(1))), r.KINDS)
        page = (Path(__file__).resolve().parents[2] / "frontend/src/pages/EducationGuide.jsx").read_text("utf-8")
        self.assertIn("kind: FEEDBACK_KINDS.includes(f.kind) ? f.kind : FEEDBACK_KINDS[0]", page)

    def test_the_remarks_are_the_managers_alone(self):
        db = mock.MagicMock()
        with mock.patch.object(r, "_manages", return_value=False):
            self.assertEqual(_code(r.guide_feedback, "kundalik-kaizen", db=db, payload={}), (403, "admin_only"))
            self.assertEqual(_code(r.mark_note, 1, {"done": True}, db=db, payload={}), (403, "admin_only"))
            self.assertEqual(_code(r.delete_note, 1, db=db, payload={}), (403, "admin_only"))
        db.commit.assert_not_called()


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class FeedbackTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from sqlalchemy import text
        self.db = self.pg.Session()
        self.db.execute(text("TRUNCATE guide_ratings, guide_notes, education_lessons RESTART IDENTITY CASCADE"))
        self.db.commit()
        self.who = "top-manager:1"
        everything = mock.Mock(manages=False, holds=True)   # every guide is open to these readers
        for p in (mock.patch.object(r, "_key", side_effect=lambda db, payload: payload["key"]),
                  mock.patch.object(r.material_audience, "opens_guide", return_value=True),
                  mock.patch.object(r.material_audience, "Reader", return_value=everything)):
            p.start()
            self.addCleanup(p.stop)

    def tearDown(self):
        self.db.close()

    def _send(self, key, name, **body):
        return r.send_feedback("kundalik-kaizen", body, db=self.db, payload={"key": key, "full_name": name})

    def test_one_rating_per_reader_and_every_remark(self):
        self.assertEqual(self._send("top-manager:1", "Ali", rating=3), {"rating": 3})
        self.assertEqual(self._send("top-manager:1", "Ali", rating=5, text="Rasm xato", kind="error", lang="uz"),
                         {"rating": 5})                                  # changed in place
        self.assertEqual(self._send("admin:2", "Vali", rating=2), {"rating": 2})
        self._send("admin:2", "Vali", text="  Video qoʻshing  ", lang="xx")  # no stars: the rating stays
        self.assertEqual(r.my_feedback("kundalik-kaizen", db=self.db, payload={"key": "admin:2"}), {"rating": 2})
        self.assertEqual(r.my_feedback("kundalik-kaizen", db=self.db, payload={"key": "admin:9"}), {"rating": None})

        with mock.patch.object(r, "_manages", return_value=True):
            s = r.feedback_summary(db=self.db, payload={})
            self.assertTrue(s["can_manage"])
            self.assertEqual(s["guides"]["kundalik-kaizen"], {"avg": 3.5, "count": 2, "notes": 2, "open": 2})
            d = r.guide_feedback("kundalik-kaizen", db=self.db, payload={})
        self.assertEqual((d["avg"], d["count"]), (3.5, 2))
        self.assertEqual(d["dist"], {"5": 1, "4": 0, "3": 0, "2": 1, "1": 0})
        self.assertEqual([(n["author"], n["kind"], n["text"], n["lang"], n["rating"]) for n in d["notes"]], [
            ("Vali", "comment", "Video qoʻshing", None, 2),              # newest first, trimmed, unknown lang dropped, no kind = feedback
            ("Ali", "error", "Rasm xato", "uz", 5),
        ])

        # A reader who is no manager sees the score, never the remarks' counts.
        with mock.patch.object(r, "_manages", return_value=False):
            s = r.feedback_summary(db=self.db, payload={})
        self.assertEqual(s, {"guides": {"kundalik-kaizen": {"avg": 3.5, "count": 2}}, "can_manage": False})

    def test_a_remark_is_handled_and_back(self):
        self._send("admin:2", "Vali", text="Birinchi")
        self._send("admin:2", "Vali", text="Ikkinchi")
        with mock.patch.object(r, "_manages", return_value=True):
            first = r.guide_feedback("kundalik-kaizen", db=self.db, payload={})["notes"][-1]
            out = r.mark_note(first["id"], {"done": True}, db=self.db, payload={"full_name": "Menejer"})
            self.assertEqual(out["done_by"], "Menejer")
            notes = r.guide_feedback("kundalik-kaizen", db=self.db, payload={})["notes"]
            self.assertEqual([n["text"] for n in notes], ["Ikkinchi", "Birinchi"])   # waiting ones first
            self.assertEqual(r.feedback_summary(db=self.db, payload={})["guides"]["kundalik-kaizen"]["open"], 1)
            r.mark_note(first["id"], {"done": False}, db=self.db, payload={"full_name": "Menejer"})
            self.assertEqual(r.feedback_summary(db=self.db, payload={})["guides"]["kundalik-kaizen"]["open"], 2)
            r.delete_note(first["id"], db=self.db, payload={})
            self.assertEqual(_code(r.mark_note, first["id"], {"done": True}, db=self.db, payload={}),
                             (404, "not_found"))
            self.assertEqual(len(r.guide_feedback("kundalik-kaizen", db=self.db, payload={})["notes"]), 1)

    def test_a_lesson_has_its_own_feedback_beside_the_guides(self):
        from app.models import EducationLesson, EducationLessonTarget
        lesson = EducationLesson(title="SAP", url="https://youtu.be/x", provider="youtube", video_id="x")
        self.db.add(lesson)
        self.db.commit()
        self.db.add(EducationLessonTarget(lesson_id=lesson.id, profile_key="leader:7"))
        self.db.commit()
        lid = lesson.id
        given, stranger = {"key": "leader:7", "full_name": "Lider"}, {"key": "leader:8", "full_name": "Boshqa"}

        def viewer(db, payload):
            return payload.get("key")
        with mock.patch.object(r.identity, "viewer_profile_key", side_effect=viewer), \
                mock.patch.object(r, "_manages", return_value=False):
            # Only somebody the lesson was given to rates it; an unknown lesson is not found.
            self.assertEqual(_code(r.lesson_send_feedback, lid, {"rating": 5}, db=self.db, payload=stranger),
                             (403, "not_your_lesson"))
            self.assertEqual(_code(r.lesson_send_feedback, lid + 99, {"rating": 5}, db=self.db, payload=given),
                             (404, "not_found"))
            self.assertEqual(r.lesson_send_feedback(lid, {"rating": 4, "text": "Ovoz past", "kind": "idea"},
                                                    db=self.db, payload=given), {"rating": 4})
            self.assertEqual(r.lesson_my_feedback(lid, db=self.db, payload=given), {"rating": 4})
            self.assertEqual(r.lessons_feedback_summary(db=self.db, payload=given),
                             {"lessons": {str(lid): {"avg": 4.0, "count": 1}}, "can_manage": False})
            self.assertEqual(_code(r.lesson_feedback, lid, db=self.db, payload=given), (403, "admin_only"))
        self._send("admin:2", "Vali", rating=2, text="Qo'llanma")

        with mock.patch.object(r, "_manages", return_value=True):
            # Neither side's summary carries the other's rows …
            self.assertEqual(set(r.feedback_summary(db=self.db, payload={})["guides"]), {"kundalik-kaizen"})
            self.assertEqual(set(r.lessons_feedback_summary(db=self.db, payload={})["lessons"]), {str(lid)})
            d = r.lesson_feedback(lid, db=self.db, payload={})
            self.assertEqual([(n["author"], n["kind"], n["text"], n["rating"]) for n in d["notes"]],
                             [("Lider", "idea", "Ovoz past", 4)])
            # … and neither side's doors open the other's remarks.
            guide_note = r.guide_feedback("kundalik-kaizen", db=self.db, payload={})["notes"][0]["id"]
            lesson_note = d["notes"][0]["id"]
            self.assertEqual(_code(r.mark_note, lesson_note, {"done": True}, db=self.db, payload={}), (404, "not_found"))
            self.assertEqual(_code(r.lesson_delete_note, guide_note, db=self.db, payload={}), (404, "not_found"))
            self.assertEqual(r.lesson_mark_note(lesson_note, {"done": True}, db=self.db,
                                                payload={"full_name": "Menejer"})["done_by"], "Menejer")
            self.assertEqual(r.lessons_feedback_summary(db=self.db, payload={})["lessons"][str(lid)]["open"], 0)


if __name__ == "__main__":
    unittest.main()
