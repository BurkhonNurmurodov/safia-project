"""«API» access per profile and per ENDPOINT (routers/api_tokens.py,
services/api_tokens.py): an owner gives a profile endpoints and makes it a
token; the token reaches only its endpoints the profile is granted; only its
owner copies it."""
from __future__ import annotations

import unittest
from unittest import mock

from fastapi import HTTPException

from tests import pg_scratch


@unittest.skipUnless(pg_scratch.SERVER, "SAFIA_TEST_PG not set")
class ApiAccessFlow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from app.models import Admin, RoleProfile, SuperAdmin, TelegramUserRole
        from app.services import admin_guard, api_tokens
        cls.at = api_tokens
        cls.pg = pg_scratch.ScratchDB()
        cls.db = cls.pg.Session()
        admin_p = RoleProfile(role="admin", name="Admin One")
        reg_p = RoleProfile(role="admin", name="Admin Two")
        tm = RoleProfile(role="top-manager", name="Azizxon Yoqutxonov")
        cls.db.add_all([admin_p, reg_p, tm])
        cls.db.flush()
        cls.db.add(Admin(telegram_id=100, profile_id=admin_p.id))       # an owner
        cls.db.add(Admin(telegram_id=300, profile_id=reg_p.id))         # a regular admin
        cls.db.add(SuperAdmin(telegram_id=100))
        cls.owner_key, cls.reg_key = f"admin:{admin_p.id}", f"admin:{reg_p.id}"
        cls.db.add(TelegramUserRole(telegram_id=200, role="top-manager", role_id=tm.id,
                                    status="approved", full_name="Azizxon Yoqutxonov",
                                    profile_key=f"top-manager:{tm.id}"))
        cls.db.commit()
        cls.tm_key = f"top-manager:{tm.id}"
        cls.admin = {"sub": "100", "role": "admin", "full_name": "Admin One"}
        cls.tm = {"sub": "200", "role": "top-manager", "role_id": tm.id, "full_name": "Azizxon Yoqutxonov"}
        cls.reg = {"sub": "300", "role": "admin", "full_name": "Admin Two"}
        api_tokens.forget_access()
        admin_guard.forget()

    @classmethod
    def tearDownClass(cls):
        cls.db.close()
        cls.pg.drop()
        cls.at.forget_access()

    def test_flow(self):
        from app.routers import api_tokens as r
        db, at = self.db, self.at
        with mock.patch.object(r.action_log, "enrich"):
            # an owner makes the profile a token for /cells only — the profile gets /cells alone
            made = r.create_token(r.TokenIn(name="3D", days=0, endpoints=["cells"],
                                            profiles=[self.tm_key], tabs=["production"]),
                                  payload=self.admin, db=db)
            self.assertEqual(len(made["made"]), 1)
            self.assertEqual(at.endpoints_for_key(db, self.tm_key), ("cells",))
            self.assertEqual(at.tabs_for_key(db, self.tm_key), ("production",))
            row = db.get(r.ApiToken, made["made"][0]["id"])
            self.assertEqual(at.endpoints_of(row), ("cells",))
            self.assertTrue(at.owner_ok(db, row))
            self.assertTrue(at.reaches(db, row, "cells"))
            self.assertFalse(at.reaches(db, row, "production"))

            # the profile sees its own token and copies it; the admin cannot copy it
            mine = r.list_tokens(payload=self.tm, db=db)
            self.assertEqual([t["id"] for t in mine["tokens"]], [row.id])
            self.assertTrue(mine["tokens"][0]["copyable"])
            self.assertEqual((mine["tabs"], mine["endpoints"]), (["production"], ["cells"]))
            self.assertTrue(r.reveal_token(row.id, payload=self.tm, db=db)["token"].startswith("sfx_"))
            with self.assertRaises(HTTPException):
                r.reveal_token(row.id, payload=self.admin, db=db)
            with self.assertRaises(HTTPException):
                r.reveal_token(row.id, payload={**self.tm, "imp": {"by": "x"}}, db=db)

            # the profile makes its own token, but only within its endpoints
            own = r.create_token(r.TokenIn(name="mine", days=30, endpoints=["equipment", "attendance", "cells"]),
                                 payload=self.tm, db=db)
            self.assertEqual(own["endpoints"], ["cells"])
            with self.assertRaises(HTTPException):
                r.list_access(payload=self.tm, db=db)                 # «Profillar» is the admins'

            # «Profillar»: the endpoint taken away stops it; given back, it returns
            r.put_access(r.AccessIn(profiles=[self.tm_key], endpoints=["equipment"], mode="set"),
                         payload=self.admin, db=db)
            self.assertFalse(at.reaches(db, row, "cells"))
            r.put_access(r.AccessIn(profiles=[self.tm_key], endpoints=["cells"], mode="add"),
                         payload=self.admin, db=db)
            self.assertTrue(at.reaches(db, row, "cells"))
            listed = r.list_access(payload=self.admin, db=db)["profiles"]
            self.assertEqual((listed[0]["endpoints"], listed[0]["tabs"]), (["cells", "equipment"], ["production", "equipment"]))
            self.assertEqual(listed[0]["tokens"], 2)
            # a tab from before 1 Dec still sends APIs: every endpoint of them joins
            r.put_access(r.AccessIn(profiles=[self.tm_key], tabs=["production"], mode="add"),
                         payload=self.admin, db=db)
            self.assertEqual(at.endpoints_for_key(db, self.tm_key),
                             ("cells", "teams", "production", "attendance", "equipment"))
            r.remove_access(self.tm_key, payload=self.admin, db=db)
            self.assertFalse(at.owner_ok(db, row))

            # an owner already has every API; a regular admin has none until an owner gives one
            with self.assertRaises(HTTPException):
                r.put_access(r.AccessIn(profiles=[self.owner_key], endpoints=["cells"]), payload=self.admin, db=db)
            from app.capabilities import caller_denied_pages
            self.assertFalse(at.manages(db, self.reg))
            self.assertIn("api", caller_denied_pages(db, self.reg))
            self.assertNotIn("api", caller_denied_pages(db, self.admin))
            with self.assertRaises(HTTPException):
                r.list_access(payload=self.reg, db=db)
            r.put_access(r.AccessIn(profiles=[self.reg_key], endpoints=["equipment"]), payload=self.admin, db=db)
            self.assertNotIn("api", caller_denied_pages(db, self.reg))
            self.assertEqual(at.tabs_for(db, self.reg), ("equipment",))

    def test_profile_that_left(self):
        """A profile that ended (a leader Verifix dismissed) or an archived unit
        stops its tokens; «Profillar» still lists it; a return brings them back."""
        from datetime import date
        from app.models import Manager, RoleProfile
        db, at = self.db, self.at
        lp = RoleProfile(role="leader", name="Lider Bir")
        unit = Manager(id=9101, name="Brigada", shift=1)
        db.add_all([lp, unit])
        db.commit()
        keys = (f"leader:{lp.id}", "supervisor:9101")
        for key in keys:
            at.set_access(db, key, ["cells"], by="test")
        _, row = at.mint(db, self.tm, "x", 0, ["cells"], owner_key=keys[0], owner_name="Lider Bir")
        _, unit_row = at.mint(db, self.tm, "y", 0, ["cells"], owner_key=keys[1], owner_name="Brigada")
        self.assertTrue(at.owner_ok(db, row) and at.owner_ok(db, unit_row))
        lp.ended_on, unit.archived = date.today(), True
        db.commit()
        at.forget_access()
        self.assertFalse(at.owner_ok(db, row))
        self.assertFalse(at.reaches(db, unit_row, "cells"))
        self.assertIn(keys[0], at.access_rows(db, every=True))
        lp.ended_on = None
        db.commit()
        at.forget_access()
        self.assertTrue(at.reaches(db, row, "cells"))


if __name__ == "__main__":
    unittest.main()
