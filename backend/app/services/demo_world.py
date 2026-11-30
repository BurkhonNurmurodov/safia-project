"""The demo world's schema: built, seeded, read and removed (app/demo_mode.py is
the why; docs/demo-brigadir.md the record).

`rebuild` is the whole build, and it runs ONLY inside a demo process — the CLI
below, started by `run_rebuild` with the demo child's environment, so its every
connection already reads `demo` and it can neither send nor fetch anything:

  1. `DROP SCHEMA demo CASCADE` and `CREATE SCHEMA demo` — always the schema
     named in `demo_mode.SCHEMA`, asserted not to be `public`;
  2. every `public` table's SHAPE copied: `CREATE TABLE demo.t (LIKE public.t
     INCLUDING ALL)` — columns, defaults (their `public` sequences, so demo ids
     never repeat a real id), constraints, indexes; no row;
  3. a short WHITELIST of reference rows copied (`REFERENCE`): the role × page
     matrix, role-level access roles, the checklist's task definitions,
     translations, lessons and the threshold bands — nothing with a secret or a
     person in it;
  4. the invented world seeded (`services/demo_seed.py`), dated from today;
  5. the schema's COMMENT stamped with the `public` catalog's fingerprint and
     `SEED_VERSION`, so `ensure` (a boot step of the real worker) rebuilds when
     either changed — a column added to production reaches the demo world on
     the next deploy.

There is no partial reset and no column diffing: the demo world holds nothing
worth keeping, so a rebuild is always the whole thing.
"""
from __future__ import annotations

import json
import logging
import subprocess
import sys
import threading
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import text
from sqlalchemy.orm import Session

from app import demo_mode

log = logging.getLogger("app.demo_world")

SCHEMA = demo_mode.SCHEMA
assert SCHEMA != "public"

# Bump when the seed changes what it writes: the next boot rebuilds.
SEED_VERSION = 3
# The build's advisory lock (arbitrary; distinct from every other key in use).
LOCK_KEY = 8_140_573_112_009_211

# Reference rows the demo world needs to behave like production. Tables copied
# whole, and the app_settings keys copied one by one.
REFERENCE_TABLES = ("access_roles", "access_role_perms", "leader_task_defs",
                    "translations", "languages", "education_lessons")
REFERENCE_SETTINGS = (
    "page_access", "default_factory_id",
    "cell_hours_shift_1", "cell_hours_shift_2",
    "heatmap_segments", "heatmap_eff_segments", "heatmap_fulfil_segments",
    "comparison_p_segments", "comparison_diff_segments",
    "comparison_simple_p_segments", "comparison_simple_diff_segments",
    "comparison_full90_p_segments", "comparison_full90_diff_segments",
    "turnover_rule", "pp_efficiency_base_480", "hr_contact",
)
LOGIN_USERNAME = demo_mode.LOGIN_PREFIX + "brigadir"

# Names and types only: a default or an index definition PRINTS differently
# under the demo process's search path (`nextval('public.…')`), and the
# fingerprint must read the same from both processes.
_FP_SQL = """
SELECT md5(
  coalesce((SELECT string_agg(table_name || '.' || column_name || ':' || data_type || ':'
                              || is_nullable, ',' ORDER BY table_name, ordinal_position)
            FROM information_schema.columns WHERE table_schema = 'public'), '')
  || '|' ||
  coalesce((SELECT string_agg(indexname, ',' ORDER BY indexname)
            FROM pg_indexes WHERE schemaname = 'public'), ''))
"""


def fingerprint(db: Session) -> str:
    return db.execute(text(_FP_SQL)).scalar() or ""


def _stamp(fp: str) -> str:
    return json.dumps({"fp": fp, "seed": SEED_VERSION,
                       "built_at": datetime.now(timezone.utc).isoformat(timespec="seconds")})


def _comment(db: Session) -> Optional[dict]:
    if not db.execute(text("SELECT to_regnamespace(:s)"), {"s": SCHEMA}).scalar():
        return None
    raw = db.execute(text("SELECT obj_description(to_regnamespace(:s), 'pg_namespace')"),
                     {"s": SCHEMA}).scalar()
    try:
        return json.loads(raw or "{}")
    except ValueError:
        return {}


# ── the build (demo process only) ────────────────────────────────────────────

def rebuild() -> dict:
    """Drop, re-create and seed the demo world. Demo process only."""
    if not demo_mode.PROCESS:
        raise RuntimeError("the demo world is built only inside a demo process")
    from app.database import SessionLocal
    from app.services import demo_seed

    db = SessionLocal()
    try:
        # One build at a time across processes too (two workers during a swap).
        if not db.execute(text("SELECT pg_try_advisory_lock(:k)"), {"k": LOCK_KEY}).scalar():
            return {"ok": False, "error": "busy"}
        db.execute(text("SET LOCAL lock_timeout = '10s'"))
        fp = fingerprint(db)
        tables = [r[0] for r in db.execute(text(
            "SELECT table_name FROM information_schema.tables "
            "WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name"))]
        db.execute(text(f'DROP SCHEMA IF EXISTS "{SCHEMA}" CASCADE'))
        db.execute(text(f'CREATE SCHEMA "{SCHEMA}"'))
        for t in tables:
            db.execute(text(f'CREATE TABLE "{SCHEMA}"."{t}" (LIKE public."{t}" INCLUDING ALL)'))
        for t in REFERENCE_TABLES:
            if t in tables:
                db.execute(text(f'INSERT INTO "{SCHEMA}"."{t}" SELECT * FROM public."{t}"'))
        db.execute(text(f'INSERT INTO "{SCHEMA}".app_settings SELECT * FROM public.app_settings '
                        "WHERE key = ANY(:keys)"), {"keys": list(REFERENCE_SETTINGS)})
        db.commit()

        summary = demo_seed.seed(db)
        db.execute(text(f'COMMENT ON SCHEMA "{SCHEMA}" IS ' + "'" +
                        _stamp(fp).replace("'", "''") + "'"))
        db.commit()
        return {"ok": True, "tables": len(tables), **summary}
    finally:
        try:
            db.rollback()
            db.execute(text("SELECT pg_advisory_unlock_all()"))
            db.commit()
        except Exception:  # noqa: BLE001 — the connection closing releases it anyway
            pass
        db.close()


# ── the real worker's side ───────────────────────────────────────────────────

_busy = threading.Lock()


def run_rebuild(timeout: int = 240) -> dict:
    """Rebuild in a demo process of its own (stopping the demo child first, so
    nothing holds the old schema). One at a time; never raises."""
    if not _busy.acquire(blocking=False):
        return {"ok": False, "error": "busy"}
    try:
        return _run_rebuild(timeout)
    finally:
        _busy.release()


def _run_rebuild(timeout: int) -> dict:
    from app import demo_world_proc
    demo_world_proc.stop()
    try:
        out = subprocess.run(
            [sys.executable, "-m", "app.services.demo_world", "rebuild"],
            cwd=demo_world_proc.BACKEND_DIR, env=demo_world_proc._child_env(),
            capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        log.error("DEMO-WORLD rebuild timed out after %ss", timeout)
        return {"ok": False, "error": "timeout"}
    last = (out.stdout or "").strip().splitlines()[-1:] or [""]
    try:
        result = json.loads(last[0])
    except ValueError:
        result = {"ok": False, "error": "no_result"}
    if out.returncode != 0 or not result.get("ok"):
        log.error("DEMO-WORLD rebuild failed | code=%s | %s", out.returncode,
                  (out.stderr or "")[-2000:])
        result.setdefault("ok", False)
        result.setdefault("error", "failed")
    else:
        log.info("DEMO-WORLD rebuilt | %s", result)
    return result


def status(db: Session) -> dict:
    """What the admin card shows. Reads `demo` by qualified name from a real
    session; never raises on a missing schema."""
    stamp = _comment(db)
    people = [{"telegram_id": int(k), **v} for k, v in members(db).items()]
    people.sort(key=lambda m: (m.get("status") != "pending", m.get("at") or ""))
    if stamp is None:
        return {"exists": False, "members": people}
    from app import demo_world_proc, web_auth
    row = db.execute(text(f'SELECT username, password_enc FROM "{SCHEMA}".web_credentials '
                          "WHERE username = :u"), {"u": LOGIN_USERNAME}).first()
    current = stamp.get("fp") == fingerprint(db) and stamp.get("seed") == SEED_VERSION
    return {
        "exists": True,
        "built_at": stamp.get("built_at"),
        "current": current,
        "username": row[0] if row else None,
        "password": web_auth.open_password(row[1]) if row else None,
        "running": demo_world_proc.running(),
        "members": people,
    }


def remove(db: Session) -> None:
    """The off switch: the child stopped, the schema dropped. Caller commits."""
    from app import demo_world_proc
    with _busy:
        demo_world_proc.stop()
        db.execute(text("SET LOCAL lock_timeout = '10s'"))
        db.execute(text(f'DROP SCHEMA IF EXISTS "{SCHEMA}" CASCADE'))


def ensure() -> None:
    """Boot step of the real worker (`later`): build the demo world when it is
    missing, or when production's tables or the seed changed since it was."""
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        stamp = _comment(db)
        fp = fingerprint(db)
    finally:
        db.close()
    if stamp and stamp.get("fp") == fp and stamp.get("seed") == SEED_VERSION:
        return
    run_rebuild()


# ── who opens the demo from Telegram ─────────────────────────────────────────
# A Telegram account asks for the demo brigadir on the sign-in page, an admin
# approves it in the bot, and from then on the real worker routes that
# account's launches into the demo process (`demo_world_proc`). The list lives
# in ONE `public` setting — no user or role row in `public`, so no Users list,
# switcher, broadcast or KPI ever sees it; the account's own user and role
# rows are made inside `demo` (`ensure_member`), again after every rebuild.
MEMBERS_KEY = "demo_world_members"


def exists(db: Session) -> bool:
    return _comment(db) is not None


def members(db: Session) -> dict:
    """{telegram id (str): {status: pending | approved, name, username, at}}."""
    from app.models import AppSetting
    row = db.get(AppSetting, MEMBERS_KEY)
    try:
        return json.loads(row.value) if row else {}
    except ValueError:
        return {}


def set_member(db: Session, telegram_id: int, entry: Optional[dict]) -> Optional[dict]:
    """Write one account's entry (None drops it) and commit; the entry it had."""
    from app.models import AppSetting
    row = db.query(AppSetting).filter_by(key=MEMBERS_KEY).with_for_update().first()
    try:
        data = json.loads(row.value) if row else {}
    except ValueError:
        data = {}
    before = data.pop(str(telegram_id), None)
    if entry is not None:
        data[str(telegram_id)] = entry
    if row:
        row.value = json.dumps(data, ensure_ascii=False)
    else:
        db.add(AppSetting(key=MEMBERS_KEY, value=json.dumps(data, ensure_ascii=False)))
    db.commit()
    return before


def has_real_account(db: Session, telegram_id: int) -> bool:
    """An admin, or an approved role on a real profile: the account has a
    profile of its own to go back to from the demo."""
    from app.models import Admin, TelegramUserRole
    return bool(db.query(Admin.id).filter_by(telegram_id=telegram_id).first()
                or db.query(TelegramUserRole.id).filter_by(telegram_id=telegram_id,
                                                           status="approved").first())


def member_route(telegram_id: int) -> Optional[str]:
    """Where this account's Telegram sign-in goes: "demo", "pending", or None —
    the real sign-in. The demo is one more profile of the account: an account
    with a profile of its own enters it from the switcher (`active`, set by
    `enter`) and leaves the same way; an account with none is always in it."""
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        entry = members(db).get(str(telegram_id)) or {}
        if entry.get("status") not in ("approved", "pending"):
            return None
        real = has_real_account(db, telegram_id)
        if entry["status"] == "pending":
            return None if real else "pending"
        if (entry.get("active") or not real) and exists(db):
            return "demo"
        return None
    finally:
        db.close()


def enter(telegram_id: int) -> bool:
    """«Demo brigadir» picked in the switcher: the next sign-in opens the demo."""
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        entry = members(db).get(str(telegram_id))
        if not entry or entry.get("status") != "approved" or not exists(db):
            return False
        set_member(db, telegram_id, {**entry, "active": True})
        return True
    finally:
        db.close()


def leave(telegram_id: int, role_ref: Optional[int]) -> None:
    """One of the account's own profiles picked in the demo's switcher: the
    next sign-in is that profile (when it is really the account's)."""
    from app.database import SessionLocal
    from app.models import Admin, TelegramUser, TelegramUserRole
    db = SessionLocal()
    try:
        entry = members(db).get(str(telegram_id))
        if entry:
            set_member(db, telegram_id, {**entry, "active": False})
        user = db.query(TelegramUser).filter_by(telegram_id=telegram_id).first()
        ok = (role_ref == 0 and db.query(Admin.id).filter_by(telegram_id=telegram_id).first()) or \
            (role_ref and db.query(TelegramUserRole.id).filter_by(
                id=role_ref, telegram_id=telegram_id, status="approved").first())
        if user and ok:
            user.active_role_ref = role_ref
            db.commit()
    finally:
        db.close()


def drop_member(telegram_id: int) -> None:
    """«Chiqish» on «Demo brigadir»: the account no longer holds the demo."""
    from app.database import SessionLocal
    db = SessionLocal()
    try:
        set_member(db, telegram_id, None)
    finally:
        db.close()


def ensure_member(db: Session, telegram_id: int, username: Optional[str],
                  tg_name: Optional[str]) -> None:
    """Demo process: the account the real worker routed here as an approved
    member holds the demo brigadir — its user and role rows live in `demo`."""
    from app.models import Manager, TelegramUser, TelegramUserRole, WebCredential
    if not demo_mode.PROCESS:
        return
    if db.query(TelegramUserRole.id).filter_by(telegram_id=telegram_id, status="approved").first():
        return
    cred = db.query(WebCredential).filter_by(username=LOGIN_USERNAME).first()
    role, _, rid = ((cred.profile_key if cred else "") or "").partition(":")
    unit = db.get(Manager, int(rid)) if role == "supervisor" and rid.isdigit() else None
    if not unit:
        return
    now = datetime.now(timezone.utc)
    user = db.query(TelegramUser).filter_by(telegram_id=telegram_id).first()
    if not user:
        db.add(TelegramUser(telegram_id=telegram_id, username=username, full_name=unit.name,
                            tg_name=tg_name, role="supervisor", role_id=unit.id,
                            language="uz", status="approved", approved_at=now))
    db.add(TelegramUserRole(telegram_id=telegram_id, role="supervisor", role_id=unit.id,
                            full_name=unit.name, profile_key=cred.profile_key,
                            status="approved", approved_at=now))
    db.commit()


FRESH_FROM_HOUR = 5   # Tashkent: the morning's rebuild, before any recording


def keep_fresh() -> None:
    """Hourly job of the real worker: a world built on an earlier Tashkent day is
    rebuilt once that day's morning comes — its dates are relative to the build
    day, so every recording day opens on «today» with every day since the 1st of
    last month closed behind it."""
    from zoneinfo import ZoneInfo
    from app.database import SessionLocal
    now = datetime.now(ZoneInfo("Asia/Tashkent"))
    if now.hour < FRESH_FROM_HOUR:
        return
    db = SessionLocal()
    try:
        stamp = _comment(db)
    finally:
        db.close()
    built = (stamp or {}).get("built_at")
    if not built:
        return  # removed on purpose, or never built: `ensure` builds at boot
    built_day = datetime.fromisoformat(built).astimezone(ZoneInfo("Asia/Tashkent")).date()
    if built_day < now.date():
        run_rebuild()


def register_jobs() -> None:
    """Hourly (mirrored in passenger_wsgi.py)."""
    from app.scheduler import schedule_interval
    schedule_interval("demo-world-fresh", keep_fresh, minutes=60)


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "rebuild":
        try:
            print(json.dumps(rebuild(), default=str))
        except Exception as exc:  # noqa: BLE001 — the parent reads the last line
            log.exception("DEMO-WORLD rebuild failed")
            print(json.dumps({"ok": False, "error": type(exc).__name__}))
            sys.exit(1)
