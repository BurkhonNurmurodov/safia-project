"""The candidates' exam warnings and the public «Ta'lim» link (2026-12-23).
The rules run anywhere; the passes where `SAFIA_TEST_PG` names a server."""
import unittest
from datetime import date, datetime, timedelta
from types import SimpleNamespace as NS
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from app.services import assessment_notice as N

DAY = date(2027, 1, 15)


def sitting(held=None, at=None, place=None):
    return NS(held_on=held, held_at=at, place=place)


def said(kind, on, seq=0, stamp=None):
    return NS(kind=kind, seq=seq, stamp=stamp, at=datetime(on.year, on.month, on.day, 10, tzinfo=N.TASHKENT))


class DueTest(unittest.TestCase):
    def test_start_then_date_then_change(self):
        t = DAY - timedelta(days=20)
        self.assertEqual(N.due(sitting(), [], t)[0], "start")
        start = said("start", t)
        self.assertIsNone(N.due(sitting(), [start], t))
        s = sitting(DAY, "10:00")
        occ, seq, stamp = N.due(s, [start], t)
        self.assertEqual((occ, seq), ("date", 0))
        one = said("date", t, 0, stamp)
        self.assertIsNone(N.due(s, [start, one], t))
        s.place = "Zal"
        occ, seq, stamp2 = N.due(s, [start, one], t)
        self.assertEqual((occ, seq), ("moved", 1))
        s.place = None                                  # back to the first: told again
        self.assertEqual(N.due(s, [start, one, said("date", t, 1, stamp2)], t)[:2], ("moved", 2))

    def test_one_reminder_five_days_before(self):
        s = sitting(DAY)
        early = [said("date", DAY - timedelta(days=20), 0, N.stamp_of(s))]
        self.assertIsNone(N.due(s, early, DAY - timedelta(days=6)))
        occ, seq, _ = N.due(s, early, DAY - timedelta(days=5))
        self.assertEqual(occ, "remind")
        self.assertIsNone(N.due(s, early + [said("remind", DAY, seq)], DAY - timedelta(days=4)))
        self.assertIsNone(N.due(s, early, DAY))
        late = [said("date", DAY - timedelta(days=5), 0, N.stamp_of(s))]
        self.assertIsNone(N.due(s, late, DAY - timedelta(days=4)))

    def test_nothing_for_the_past_or_a_sitting_opened_on_the_spot(self):
        self.assertIsNone(N.due(sitting(DAY), [], DAY))
        self.assertIsNone(N.due(sitting(DAY), [said("start", DAY)], DAY + timedelta(days=1)))
        self.assertEqual(N.due(sitting(DAY), [said("start", DAY)], DAY)[0], "date")

    def test_every_text_renders_in_every_language(self):
        from app.routers.staff import _mk_notif, _mk_notif_tg
        from app.services.notification_center import category_of
        a = NS(held_on=DAY, held_at=None, place="A & B", position="leader", id=1)
        for aud in N.AUDIENCES:
            p = N.params_of([{"a": a, "name": "Karimov Xolid", "where": "2531", "audience": aud}], "https://x/talim/c")
            for occ in N.OCCASIONS:
                key = N.nkey_of(occ, aud)
                self.assertEqual(category_of(key), "learning")
                for lang in N._T:
                    body, html = _mk_notif(key, p, lang)[1], _mk_notif_tg(key, p, lang)
                    self.assertIn("https://x/talim/c", body)
                    self.assertNotIn("{", body)
                    self.assertNotIn("🕘", body)         # no hour said, no row
                    self.assertEqual("Karimov" in body, aud != "self")
                    self.assertEqual("A &amp; B" in html, occ != "start")
                    self.assertFalse(html.split("\n")[2].count("<b>"), html)   # prose is not a label


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class PassTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def setUp(self):
        from app.models import Assessment, AssessmentCandidate, Cell, Manager, RoleProfile
        self.db = db = self.pg.Session()
        self.addCleanup(db.close)
        self.sent, self.abbos_ok = [], True
        for target, value in (
            ("app.database.SessionLocal", self.pg.Session),
            ("app.services.assessment_notice.SEND_FROM", date(2026, 12, 1)),
            ("app.identity.notice_holders", lambda _db, key: [1] if key in self.on else []),
            ("app.routers.staff.notify_profile",
             lambda _db, key, nkey, params, **k: self.sent.append((key, nkey, params))),
            ("app.services.assessment_notice._dm",
             lambda chat, nkey, params, lang: self.sent.append((chat, nkey, params)) or self.abbos_ok),
        ):
            p = mock.patch(target, value)
            p.start()
            self.addCleanup(p.stop)
        self.on = {"leader:1", "leader:2", "supervisor:10"}
        if db.query(Manager).count():
            from sqlalchemy import text
            db.execute(text("TRUNCATE assessment_notices, assessments, assessment_candidates, cells, "
                            "role_profiles, managers RESTART IDENTITY CASCADE"))
        db.add_all([Manager(id=10, name="Brigadir B", shift=1), Manager(id=11, name="Offline B", shift=1)])
        db.flush()
        db.add_all([RoleProfile(id=1, role="leader", name="Leader One"),
                    RoleProfile(id=2, role="leader", name="Self Made", vfx_employee_id="E2"),
                    RoleProfile(id=3, role="leader", name="Not Joined")])
        db.flush()
        db.add_all([Cell(verifix_code="100", manager_id=10, leader_id=1),
                    Cell(verifix_code="200", manager_id=10, leader_id=3),
                    Cell(verifix_code="300", manager_id=11, leader_id=None)])
        for i, code in enumerate(("100", "100", "100", "200", "300", "999")):
            c = AssessmentCandidate(id=i + 1, full_name=f"Cand {i}", employee_id=f"E{i}", cell_code=code)
            db.add(c)
            db.flush()
            db.add(Assessment(id=i + 1, candidate_id=c.id, position="leader"))
        db.commit()

    def _at(self, d, h=10):
        return datetime(d.year, d.month, d.day, h, tzinfo=N.TASHKENT)

    def test_the_chain_and_once_only(self):
        t = self._at(date(2026, 12, 23))
        self.assertEqual(N.sweep(t.replace(hour=22))["sent"], 0)
        N.sweep(t)
        got = {(k, nk.removeprefix("assessment_notice_")): p for k, nk, p in self.sent}
        from app.startup import REPORT_CHAT_ABBOS as AB
        self.assertEqual(set(got), {("leader:1", "start_team"), ("leader:2", "start_self"),
                                    ("supervisor:10", "start_team"), (AB, "start_offline"), (AB, "start_none")})
        self.assertEqual(got[("leader:1", "start_team")]["to_leader"].count("•"), 2)
        self.assertIn("Cand 3", got[("supervisor:10", "start_team")]["to_leader"])
        self.assertIn("Cand 5", got[(AB, "start_none")]["to_leader"])
        self.sent.clear()
        self.assertEqual(N.sweep(t)["due"], 0)
        self.assertEqual(self.sent, [])

    def test_a_refused_message_to_abbos_is_tried_again(self):
        t = self._at(date(2026, 12, 23))
        self.abbos_ok = False
        N.sweep(t)
        self.abbos_ok = True
        self.assertEqual(N.sweep(t), {"due": 2, "sent": 2})

    def test_off_means_off(self):
        with mock.patch.object(N, "SEND_FROM", None):
            self.assertEqual(N.sweep(self._at(date(2026, 12, 23))), {"due": 0, "sent": 0})
        self.assertEqual(self.sent, [])

    def test_the_public_link(self):
        from fastapi.testclient import TestClient
        from app.database import get_db
        from app.models import AssessmentMaterial, EducationLesson
        db = self.db
        db.add_all([EducationLesson(title="Live", url="u", provider="youtube", video_id="abc", created_by_name="Boss"),
                    EducationLesson(title="Gone", url="u", provider="loom", video_id="x", archived=True),
                    AssessmentMaterial(title="M", name="m.pdf", file_id="f", created_by="Boss", targeted=True)])
        db.commit()
        # the whole app, its sign-in wall included — and no credentials sent
        from app.main import app
        with mock.patch.dict(app.dependency_overrides, {get_db: lambda: self.db}):
            self._read_without_signing_in(TestClient(app, raise_server_exceptions=False))

    def _read_without_signing_in(self, web):
        from app.models import EducationLesson
        from app.services import public_education as P
        db = self.db
        self.assertEqual(web.get("/api/education/lessons").status_code, 401)   # the wall stands
        code = P.code(db)
        r = web.get(f"/api/public/education/{code}")
        self.assertEqual([x["title"] for x in r.json()["lessons"]], ["Live"])
        self.assertEqual([x["title"] for x in r.json()["materials"]], ["M"])
        self.assertNotIn("Boss", r.text)
        gone = db.query(EducationLesson).filter_by(title="Gone").one().id
        self.assertEqual(web.get(f"/api/public/education/{code}/media/{gone}").status_code, 404)
        P.rotate(db)
        for path in ("", "/media/1", "/materials/1/file"):
            self.assertEqual(web.get(f"/api/public/education/{code}{path}").status_code, 404)
        self.assertEqual(web.get(f"/api/public/education/{P.code(db)}").status_code, 200)


if __name__ == "__main__":
    unittest.main()
