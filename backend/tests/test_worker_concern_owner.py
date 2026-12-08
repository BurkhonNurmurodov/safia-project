"""A WORKER's concern is owned by the worker, never by the leader whose
session the shop-floor PC stands open on (`startup.backfill_concern_owner`).

Pinned 2026-12-08 (the operator: «Owner should show who wrote»): a filing from
/cell-concerns carries `worker_name` and NO owner profile, and its
`created_by` is the LEADER's account. The boot-time owner backfill read that
account as «the concern's own leader wrote it» and stamped the leader as
owner, so /concerns printed «<leader> · Leader» over every worker's filing —
again on every boot. What is pinned: a stamped worker row is given back, an
unstamped one is left alone, and a concern the leader really wrote on
/concerns still gets its owner. The database half runs where `SAFIA_TEST_PG`
names a server.
"""
import unittest
from datetime import date
from unittest import mock

try:
    from tests.pg_scratch import SERVER, ScratchDB
except ImportError:  # run from inside tests/
    from pg_scratch import SERVER, ScratchDB

from app import startup
from app.models import LeaderConcern, Manager, RoleProfile, TelegramUserRole

LEADER_TG = 7001


@unittest.skipUnless(SERVER, "SAFIA_TEST_PG not set")
class WorkerConcernOwnerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pg = ScratchDB()
        db = cls.pg.Session()
        db.add(Manager(id=101, name="Unit A", shift=1))
        db.flush()
        db.add(RoleProfile(id=31, role="leader", name="Leader One", manager_id=101))
        db.add(TelegramUserRole(telegram_id=LEADER_TG, role="leader", role_id=101,
                                full_name="Leader One", status="approved"))
        db.flush()

        def concern(i, **kw):
            return LeaderConcern(id=i, seq=i, leader_profile_id=31, leader_name="Leader One",
                                 brigadir_manager_id=101, cell_code="6668", category="ars",
                                 concern_text="text", status="todo", entry_date=date(2026, 12, 7),
                                 level="supervisor", created_by=LEADER_TG, **kw)

        db.add_all([
            # a worker's filing the old backfill had stamped with the leader
            concern(1, worker_name="PARDAYEVA MASTURA", concern_owner="PARDAYEVA MASTURA",
                    owner_role="leader", owner_profile_id=31),
            # a worker's filing still unstamped — the backfill must leave it so
            concern(2, worker_name="SOBIROVA ZUBAYDA", concern_owner="SOBIROVA ZUBAYDA"),
            # a legacy row the leader wrote themself on /concerns
            concern(3, concern_owner="Leader One"),
        ])
        db.commit()
        db.close()
        with mock.patch.object(startup, "SessionLocal", cls.pg.Session):
            startup.backfill_concern_owner()
            startup.backfill_concern_owner()     # idempotent: a second boot changes nothing

    @classmethod
    def tearDownClass(cls):
        cls.pg.drop()

    def _owner(self, i):
        db = self.pg.Session()
        try:
            c = db.query(LeaderConcern).filter_by(id=i).one()
            return c.owner_role, c.owner_profile_id, c.concern_owner
        finally:
            db.close()

    def test_a_stamped_worker_filing_is_given_back(self):
        self.assertEqual(self._owner(1), (None, None, "PARDAYEVA MASTURA"))

    def test_an_unstamped_worker_filing_stays_the_workers(self):
        self.assertEqual(self._owner(2), (None, None, "SOBIROVA ZUBAYDA"))

    def test_the_leaders_own_concern_still_gets_its_owner(self):
        self.assertEqual(self._owner(3), ("leader", 31, "Leader One"))


if __name__ == "__main__":
    unittest.main()
