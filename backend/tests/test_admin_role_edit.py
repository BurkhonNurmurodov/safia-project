"""PATCH /admin/users/{id}/roles/{ref} on a role row whose role is `admin`: an
owner may change it, everybody else meets the guards' 403. From 27 Nov to
23 Dec 2026 the guards were handed a name the function does not have, and
every such edit answered 500.

    ./venv/bin/python -m unittest tests.test_admin_role_edit
"""
from __future__ import annotations

import os
import unittest

os.environ.setdefault("DATABASE_URL", "postgresql://nobody@127.0.0.1:1/none")

from fastapi import FastAPI  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.database import get_db  # noqa: E402
from app.models import Admin, AdminBlock, SuperAdmin, TelegramUser, TelegramUserRole  # noqa: E402
from app.routers import admin as admin_router  # noqa: E402
from app.routers.auth import create_jwt  # noqa: E402
from app.services import admin_guard  # noqa: E402

OWNER, OTHER_OWNER, REGULAR, TARGET, PLAIN = 1, 2, 3, 4, 5


class AdminRoleEdit(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False},
                               poolclass=StaticPool)
        self.addCleanup(engine.dispose)
        for model in (TelegramUser, TelegramUserRole, Admin, SuperAdmin, AdminBlock):
            model.__table__.create(engine)
        self.Session = sessionmaker(bind=engine)
        with self.Session() as db:
            for tid in (OWNER, OTHER_OWNER, REGULAR, TARGET):
                db.add(Admin(telegram_id=tid, profile_id=10 + tid))
            db.add_all([SuperAdmin(telegram_id=OWNER), SuperAdmin(telegram_id=OTHER_OWNER)])
            for tid, role in ((OTHER_OWNER, "admin"), (TARGET, "admin"), (PLAIN, "supervisor")):
                db.add(TelegramUser(id=tid, telegram_id=tid, full_name=f"User {tid}", role=role))
                db.add(TelegramUserRole(id=100 + tid, telegram_id=tid, role=role, role_id=1,
                                        full_name=f"User {tid}", status="approved"))
            db.commit()
        # the guards keep their answers for 30 s in the process
        admin_guard.forget()
        self.addCleanup(admin_guard.forget)

        app = FastAPI()
        app.include_router(admin_router.router)

        def _db():
            db = self.Session()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = _db
        # a crash in the handler is a 500 here, as it is in production
        self.client = TestClient(app, raise_server_exceptions=False)

    def patch(self, caller, target, **body):
        path = next(r.path for r in admin_router.router.routes
                    if getattr(r, "endpoint", None) is admin_router.update_user_role)
        token = create_jwt(caller, "admin", f"Admin {caller}")
        return self.client.patch(path.format(user_id=target, role_ref=100 + target), json=body,
                                 headers={"Authorization": f"Bearer {token}"})

    def row(self, target):
        with self.Session() as db:
            r = db.get(TelegramUserRole, 100 + target)
            return r.role, r.role_id

    def test_an_owner_changes_an_admin_row(self):
        r = self.patch(OWNER, TARGET, role="supervisor", role_id=7)
        self.assertEqual((r.status_code, r.json()), (200, {"ok": True}))
        self.assertEqual(self.row(TARGET), ("supervisor", 7))

    def test_a_regular_admin_is_refused(self):
        r = self.patch(REGULAR, TARGET, role="supervisor", role_id=7)
        self.assertEqual(r.status_code, 403, r.text)
        self.assertEqual(self.row(TARGET), ("admin", 1))

    def test_an_owner_is_refused_on_another_owner(self):
        # passes guard_make_admin, so this is the second guard's own answer
        r = self.patch(OWNER, OTHER_OWNER, role="supervisor")
        self.assertEqual((r.status_code, r.json()["detail"]), (403, admin_guard.REFUSAL))
        self.assertEqual(self.row(OTHER_OWNER), ("admin", 1))

    def test_nobody_is_made_an_admin_here(self):
        self.assertEqual(self.patch(REGULAR, PLAIN, role="admin").status_code, 403)
        self.assertEqual(self.patch(OWNER, PLAIN, role="admin").status_code, 400)
        self.assertEqual(self.row(PLAIN), ("supervisor", 1))


if __name__ == "__main__":
    unittest.main()
