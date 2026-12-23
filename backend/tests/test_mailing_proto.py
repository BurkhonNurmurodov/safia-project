"""«Mailing» (docs/mailing.md): the IMAP wire parsing, folder names, message
structure, the «is a robot» test, the HTML cleaner and the guard's arithmetic.
No server and no database — the end-to-end check against a real Dovecot is
described in the doc."""
from __future__ import annotations

import unittest
from datetime import datetime, timedelta, timezone
from email import message_from_bytes, policy
from email.message import EmailMessage

from app.services import mail_proto as P
from app.services import mailing as M


FETCH = [(b'1 (UID 5 FLAGS (\\Seen \\Answered) BODY[HEADER.FIELDS (FROM SUBJECT)] {44}',
          b'From: A <a@x.uz>\r\nSubject: =?utf-8?b?0J/RgNC40LLQtdGC?=\r\n\r\n'),
         b' BODYSTRUCTURE (("TEXT" "PLAIN" ("CHARSET" "UTF-8") NIL NIL "QUOTED-PRINTABLE" 12 1 NIL NIL NIL NIL)'
         b'("APPLICATION" "PDF" ("NAME" "x.pdf") NIL NIL "BASE64" 400 NIL ("ATTACHMENT" ("FILENAME" "x.pdf")) NIL NIL)'
         b' "MIXED" ("BOUNDARY" "b") NIL NIL NIL))']


class Wire(unittest.TestCase):
    def test_fetch_items_and_headers(self):
        d = P.fetch_items(FETCH)[0]
        self.assertEqual(P.as_int(d["UID"]), 5)
        self.assertEqual(P.flags_of(d), {"\\Seen", "\\Answered"})
        self.assertEqual(P.flags_of({"FLAGS": [b"\\SEEN", b"$Label1"]}), {"\\Seen", "$Label1"})
        h = P.parse_headers(P.section(d, "BODY[HEADER"))
        self.assertEqual(h["from"], {"name": "A", "email": "a@x.uz"})
        self.assertEqual(h["subject"], "Привет")

    def test_structure(self):
        parts = P.walk_structure(P.fetch_items(FETCH)[0]["BODYSTRUCTURE"])
        self.assertEqual([(p["part"], p["mime"]) for p in parts],
                         [("1", "text/plain"), ("2", "application/pdf")])
        self.assertFalse(P.is_attachment(parts[0]))
        self.assertTrue(P.is_attachment(parts[1]))
        self.assertEqual(parts[1]["filename"], "x.pdf")

    def test_single_part_structure_is_part_1(self):
        bs = P.parse_lists([b'("TEXT" "HTML" ("CHARSET" "utf-8") NIL NIL "7BIT" 10 1 NIL NIL NIL NIL)'])[0]
        self.assertEqual([(p["part"], p["mime"]) for p in P.walk_structure(bs)], [("1", "text/html")])


class FolderNames(unittest.TestCase):
    def test_modified_utf7_round_trip(self):
        for name in ("INBOX", "Отправленные", "A&B Отпр", "Arxiv/2026", "Ko'rib chiqish"):
            self.assertEqual(P.utf7_decode(P.utf7_encode(name)), name)
        self.assertEqual(P.utf7_encode("Отправленные"), "&BB4EQgQ,BEAEMAQyBDsENQQ9BD0ESwQ1-")
        self.assertEqual(P.utf7_encode("A&B"), "A&-B")

    def test_list_lines(self):
        rows = P.parse_list([b'(\\HasNoChildren \\Sent) "/" "Sent"', b'(\\HasNoChildren) "." INBOX',
                             (b'(\\HasNoChildren) "/" {6}', b'Arxiv2')])
        self.assertEqual([(r["name"], r["delim"]) for r in rows], [("Sent", "/"), ("INBOX", "."), ("Arxiv2", "/")])
        self.assertIn("\\sent", rows[0]["flags"])


class Robots(unittest.TestCase):
    def test_automatic(self):
        self.assertTrue(P.is_automatic({"from": {"email": "no-reply@x.uz"}}))
        self.assertTrue(P.is_automatic({"from": {"email": "ali@x.uz"}, "list_id": "<l.x.uz>"}))
        self.assertTrue(P.is_automatic({"from": {"email": "ali@x.uz"}, "auto_submitted": "auto-replied"}))
        self.assertFalse(P.is_automatic({"from": {"email": "ali@x.uz"}, "auto_submitted": "no"}))
        self.assertFalse(P.is_automatic({"from": {"email": "ali.valiyev@x.uz"}}))


class Html(unittest.TestCase):
    def test_clean_strips_active_content_and_inlines_cid(self):
        out = M.clean_html('<p onclick="x()">Hi</p><script>alert(1)</script><iframe src="//e"></iframe>'
                           '<a href="javascript:alert(2)">l</a><img src="cid:logo1">',
                           {"logo1": "data:image/png;base64,AAAA"})
        low = out.lower()
        for bad in ("<script", "onclick", "javascript:", "<iframe"):
            self.assertNotIn(bad, low)
        self.assertIn("data:image/png;base64,AAAA", out)


    def test_clean_keeps_words_that_look_like_a_handler(self):
        self.assertIn("jami online = 5 ta", M.clean_html("<p>jami online = 5 ta</p>", {}))
        self.assertNotIn("onerror", M.clean_html('<img alt="a>b" onerror=x()>', {}))


class Outgoing(unittest.TestCase):
    def test_plain_letter_has_no_html(self):
        self.assertIsNone(M.outgoing_html(None))
        self.assertIsNone(M.outgoing_html("<div>Salom https://x.uz</div><div><br/></div>"))

    def test_only_the_composers_tags_go_out(self):
        out = M.outgoing_html('<div onclick="x()"><b>A &lt; B</b> &amp; https://x.uz/a?b=1&amp;c=2.</div>'
                              '<script>bad()</script><img src="//t"><a href="javascript:bad()">l</a>'
                              '<a href="https://y.uz">https://y.uz</a><ul><li>bir</li></ul>')
        for bad in ("onclick", "bad()", "<img", "javascript"):
            self.assertNotIn(bad, out)
        self.assertIn("<b>A &lt; B</b> &amp; ", out)
        self.assertIn('<a href="https://x.uz/a?b=1&amp;c=2">https://x.uz/a?b=1&amp;c=2</a>.', out)
        self.assertIn('<a href="https://y.uz">https://y.uz</a>', out)
        self.assertIn("<ul><li>bir</li></ul>", out)

    def test_message_shape(self):
        def shape(html, files):
            m = EmailMessage()
            M.fill_body(m, "Салом", html, files)
            m = message_from_bytes(m.as_bytes(policy=policy.SMTP), policy=policy.default)
            self.assertEqual(m.get_body(("plain",)).get_content().strip(), "Салом")
            return [p.get_content_type() for p in m.walk()]
        pdf = [("x.pdf", "application/pdf", b"%PDF")]
        self.assertEqual(shape(None, []), ["text/plain"])
        self.assertEqual(shape("<b>Салом</b>", []), ["multipart/alternative", "text/plain", "text/html"])
        self.assertEqual(shape("<b>Салом</b>", pdf), ["multipart/mixed", "multipart/alternative", "text/plain",
                                                      "text/html", "application/pdf"])


class Guard(unittest.TestCase):
    def test_wait_left(self):
        now = datetime(2026, 12, 20, 12, 0, tzinfo=timezone.utc)
        w = timedelta(minutes=15)
        two = [now - timedelta(minutes=1), now - timedelta(minutes=2)]
        self.assertEqual(M._wait_left(two, 3, w, now), 0)
        three = two + [now - timedelta(minutes=5)]
        # the oldest of the last three leaves the window in 10 minutes
        self.assertEqual(M._wait_left(three, 3, w, now), 600)
        old = [now - timedelta(minutes=20)] * 5
        self.assertEqual(M._wait_left(old, 3, w, now), 0)


if __name__ == "__main__":
    unittest.main()


class AutoCheck(unittest.TestCase):
    """The card's check run by itself (2026-12-21): once when none was ever
    stored, again after a refused certificate — throttled, never raising."""

    def setUp(self):
        self._lp, self._rp = M.last_probe, M.run_probe
        self.stored = None
        self.runs = 0

        def run(_db):
            self.runs += 1
            self.stored = {"at": datetime.now(timezone.utc).isoformat(),
                           "imap": {"ok": True}, "smtp": {"ok": False}}
            return self.stored

        M.last_probe = lambda _db: self.stored
        M.run_probe = run

    def tearDown(self):
        M.last_probe, M.run_probe = self._lp, self._rp

    def test_first_check_runs_once(self):
        M.ensure_checked(None)
        M.ensure_checked(None)
        self.assertEqual(self.runs, 1)
        self.assertIs(M.port_ok(None, "smtp"), False)
        self.assertIs(M.port_ok(None, "imap"), True)

    def test_recheck_is_throttled(self):
        M.recheck(None)                     # nothing stored → runs
        M.recheck(None)                     # fresh → skipped
        self.assertEqual(self.runs, 1)
        self.stored["at"] = (datetime.now(timezone.utc) - timedelta(seconds=M.RECHECK_S + 5)).isoformat()
        M.recheck(None)
        self.assertEqual(self.runs, 2)

    def test_a_failing_check_never_raises(self):
        class Db:
            rolled = False

            def rollback(self):
                Db.rolled = True

        def boom(_db):
            raise OSError("down")

        M.run_probe = boom
        M.ensure_checked(Db())
        self.assertTrue(Db.rolled)
        self.assertIsNone(M.port_ok(None, "smtp"))   # still never checked
