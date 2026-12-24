"""The camera proof's clock — on the server and on the page.

2026-12-24: night-shift proofs were stamped «17:00:00» the evening before.
The camera page set its clock from the session answer it READ, and the device
keeps every query's last answer, so a task opened a second time ran on
yesterday's server instant until today's answer landed. A shot in that gap
claimed a day-old time, and the server pulled the impossible claim up to the
checklist day's first instant — a time nobody claimed, burnt onto the evidence.

Two rules are held here so neither half can slide back:

* the server answers an impossible claim with its OWN clock, never the floor;
* the page anchors its clock where the answer ARRIVES, and its session is never
  served from the device or from memory.
"""
from __future__ import annotations

import os
import re
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

os.environ.setdefault("DATABASE_URL", "postgresql://u:p@127.0.0.1:1/none")

ROOT = Path(__file__).resolve().parents[2]
PAGE = ROOT / "frontend" / "src" / "pages" / "ProofCamera.jsx"
ROUTER = ROOT / "backend" / "app" / "routers" / "leader_proof.py"

UTC = timezone.utc
TASHKENT = timezone(timedelta(hours=5))


def _ms(dt: datetime) -> int:
    return int(dt.timestamp() * 1000)


class SettleClock(unittest.TestCase):
    """`leader_proof.settle_clock` — the one rule both photo endpoints use."""

    def setUp(self):
        from app.services import leader_proof
        self.settle = leader_proof.settle_clock
        # A night shift: the day opened at 17:00 on the 18th, the photo is sent
        # at 03:20 on the 19th — inside the task's 03:00–05:00 window.
        self.floor = datetime(2026, 12, 18, 17, 0, tzinfo=TASHKENT).astimezone(UTC)
        self.now = datetime(2026, 12, 19, 3, 20, tzinfo=TASHKENT).astimezone(UTC)

    def test_an_honest_claim_stands(self):
        claimed = self.now - timedelta(seconds=4)
        at, dropped = self.settle(_ms(claimed), self.now, self.floor)
        self.assertEqual(at, claimed)
        self.assertFalse(dropped)

    def test_a_shot_delivered_later_keeps_its_own_time(self):
        # no signal at 03:05, sent at 03:20 — the offline queue, not a fault
        claimed = self.now - timedelta(minutes=15)
        at, dropped = self.settle(_ms(claimed), self.now, self.floor)
        self.assertEqual(at, claimed)
        self.assertFalse(dropped)

    def test_a_day_old_claim_is_stamped_with_the_receipt_time(self):
        # the page ran on yesterday's session: the claim is ~24 h behind
        claimed = self.now - timedelta(hours=24)
        at, dropped = self.settle(_ms(claimed), self.now, self.floor)
        self.assertEqual(at, self.now)
        self.assertTrue(dropped)

    def test_an_impossible_claim_never_lands_on_the_days_first_second(self):
        for claimed_ms in (0, _ms(self.floor) - 1, _ms(self.now - timedelta(days=3))):
            at, dropped = self.settle(claimed_ms, self.now, self.floor)
            self.assertNotEqual(at, self.floor, claimed_ms)
            self.assertEqual(at, self.now, claimed_ms)
            self.assertTrue(dropped, claimed_ms)

    def test_the_floor_itself_is_a_possible_time(self):
        at, dropped = self.settle(_ms(self.floor), self.now, self.floor)
        self.assertEqual(at, self.floor)
        self.assertFalse(dropped)

    def test_a_claim_ahead_of_the_server_is_the_servers_now(self):
        at, dropped = self.settle(_ms(self.now + timedelta(hours=2)), self.now, self.floor)
        self.assertEqual(at, self.now)
        self.assertFalse(dropped)

    def test_no_floor_judges_only_the_future(self):
        claimed = self.now - timedelta(days=2)
        at, dropped = self.settle(_ms(claimed), self.now, None)
        self.assertEqual(at, claimed)
        self.assertFalse(dropped)

    def test_a_number_that_is_no_time_is_the_servers_now(self):
        at, dropped = self.settle(10 ** 18, self.now, self.floor)
        self.assertEqual(at, self.now)
        self.assertTrue(dropped)
        at, dropped = self.settle(-5, self.now, self.floor)
        self.assertEqual(at, self.now)
        self.assertTrue(dropped)

    def test_the_answer_is_aware_utc(self):
        at, _ = self.settle(_ms(self.now - timedelta(seconds=1)), self.now, self.floor)
        self.assertEqual(at.utcoffset(), timedelta(0))


class BothEndpointsUseIt(unittest.TestCase):
    """Neither photo endpoint may clamp a claim by hand again."""

    def test_no_endpoint_pulls_a_claim_up_to_the_floor(self):
        src = ROUTER.read_text(encoding="utf-8")
        self.assertEqual(src.count("leader_proof.settle_clock("), 2,
                         "the ordinary and the late photo endpoint both settle the clock")
        self.assertIsNone(re.search(r"captured\s*=\s*(day_)?floor\b", src),
                          "a claim is never replaced by the day's first instant")


class ThePageAnchorsOnArrival(unittest.TestCase):
    """`ProofCamera.jsx` — the clock is set where an answer arrives."""

    def setUp(self):
        self.src = PAGE.read_text(encoding="utf-8")

    def _session_query(self) -> str:
        i = self.src.index('queryKey: ["proof-session"')
        return self.src[i:self.src.index("\n  });", i)]   # the useQuery call's own close

    def test_the_session_is_never_kept(self):
        q = self._session_query()
        self.assertIn("meta: { persist: false }", q,
                      "the device must not hand the page yesterday's session")
        self.assertIn("gcTime: 0", q, "nor may memory")
        self.assertIn('refetchOnMount: "always"', q)

    def test_the_anchor_is_set_in_the_fetch_not_from_data(self):
        self.assertIn("anchor(r.data?.server?.ms, epoch)", self._session_query())
        # the old shape: an effect on `data` anchoring a cached answer's instant
        self.assertIsNone(
            re.search(r"offsetRef\.current\s*=\s*data\b", self.src),
            "the clock must never be anchored from `data` — it may be a cached answer")
        sets = re.findall(r"offsetRef\.current\s*=\s*[^=]", self.src)
        self.assertEqual(len(sets), 1, "ONE place sets the clock: `anchor`")

    def test_no_shot_without_a_clock_of_the_pages_own(self):
        self.assertRegex(self.src, r"const shutterOff = [^\n]*!synced")
        i = self.src.index("const capture = useCallback(")
        body = self.src[i:self.src.index("const ms = serverNow();", i)]
        self.assertIn("if (!syncedRef.current || !clockHeld()) return;", body)


if __name__ == "__main__":
    unittest.main()
