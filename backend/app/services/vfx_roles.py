"""Special roles MADE FROM VERIFIX — a guest's position is their special role,
its department the group it stands in (2026-12-23). A cause owner's too
(«Kutish mas'ullari», the same day — the operator: «give them special roles
through Verifix as you did for the guests») and, from 2026-12-25, a
top-manager's («Top Managementga ham Mexmonlarga qilganingdek Special role
berib chiq Verifix orqali»): `ROLES` is who it covers. Whatever the category,
the role only ADDS to what the profile's own role already opens.

The operator: «Special roles going to have departments as groups. Their
position from Verifix is going to be their special role name.» So on «Maxsus
rollar» a role is a (department, position) pair of Verifix that a guest holds
(`special_roles.vfx_key` = «<division id>:<job id>», `dept` its department's
name), and its holders are whoever `profile_post.posts` places there: nobody
types either. An admin decides only what the role MAY do — its capabilities —
and they reach every guest in that position, now and later.

:func:`sync` writes the difference between that and what is stored — after
every org read (`verifix_sync.run_job`, 10 minutes) and when the tab is read,
so a tie made a moment ago is already there. A role nobody holds any more goes,
unless it carries capabilities: those are an admin's work and wait for the next
person in the position. A cut org read changes nothing.

A guest found by NAME alone is listed and called by the position, but
`by_name` keeps the role's capabilities from them (`special_roles.by_profile`)
until a person ties them on «Verifix sinxron»: a typed name opens nothing.
"""
from __future__ import annotations

import logging

from sqlalchemy import text
from sqlalchemy.orm import Session

from app import test_world
from app.models import RoleProfile, SpecialRole, SpecialRoleCap, SpecialRoleMember
from app.services import profile_post, verifix_org

log = logging.getLogger(__name__)
LOCK = 812231223          # one writer at a time across the workers
# The profile categories whose special role is their Verifix position.
ROLES = ("guest", "idle-owner", "top-manager")


def role_key(post: dict | None) -> str | None:
    """«<division>:<job>» of a working person with a position, or None."""
    if not post or post.get("why") or post.get("left") or not post.get("job"):
        return None
    return f"{post.get('dept_id') or ''}:{post['job_id']}"


def _wanted(db: Session) -> tuple[dict, list] | None:
    """({vfx_key: {name, dept, members: {profile_key: by_name}}}, the profiles
    with no role and why) — or None while Verifix has no read to act on."""
    org, _at = verifix_org.stored(db)
    if verifix_org.guard(org):
        return None
    guests = db.query(RoleProfile).filter(RoleProfile.role.in_(ROLES)).order_by(RoleProfile.name).all()
    posts = profile_post.posts(db, guests)
    roles: dict[str, dict] = {}
    without = []
    for p in guests:
        post, pkey = posts.get(p.id) or {}, f"{p.role}:{p.id}"
        key = role_key(post)
        if key is None:
            why = post.get("why") or ("not_working" if post.get("left") else "blank")
            without.append({"profile_key": pkey, "name": p.name, "role": p.role, "why": why})
            continue
        r = roles.setdefault(key, {"name": " ".join(post["job"].split()),
                                   "dept": post.get("dept"), "members": {}})
        r["members"][pkey] = post.get("by") == "name"
    return roles, without


def without_role(db: Session) -> list[dict]:
    """The profiles of `ROLES` Verifix gives no position, each with why —
    listed on the tab."""
    want = _wanted(db)
    return want[1] if want else []


def _diff(db: Session, roles: dict) -> list[tuple]:
    have = {r.vfx_key: r for r in
            db.query(SpecialRole).filter(SpecialRole.vfx_key.isnot(None)).all()}
    ids = [r.id for r in have.values()]
    members: dict[int, dict] = {i: {} for i in ids}
    with_caps: set[int] = set()
    if ids:
        for m in db.query(SpecialRoleMember).filter(SpecialRoleMember.role_id.in_(ids)).all():
            members[m.role_id][m.profile_key] = m
        with_caps = {i for (i,) in db.query(SpecialRoleCap.role_id)
                     .filter(SpecialRoleCap.role_id.in_(ids)).distinct().all()}
    out: list[tuple] = []
    for key, w in roles.items():
        r = have.get(key)
        if r is None:
            out.append(("new", key, w))
            continue
        if (r.name, r.dept) != (w["name"], w["dept"]):
            out.append(("rename", r, w))
        for pkey, by_name in w["members"].items():
            m = members[r.id].get(pkey)
            if m is None:
                out.append(("join", r, pkey, by_name))
            elif bool(m.by_name) != by_name:
                out.append(("how", r, m, by_name))
        out += [("leave", r, m) for k, m in members[r.id].items() if k not in w["members"]]
    for key, r in have.items():
        if key not in roles:
            out += [("leave", r, m) for m in members[r.id].values()]
            if r.id not in with_caps:
                out.append(("drop", r))
    return out


def sync(db: Session) -> int:
    """Store what Verifix says now; how many changes it took. Commits."""
    if test_world.mode() == "test":
        return 0                # the test world sees none of the real guests
    want = _wanted(db)
    if want is None or not _diff(db, want[0]):
        return 0
    db.rollback()
    db.execute(text("SELECT pg_advisory_xact_lock(:k)"), {"k": LOCK})
    db.expire_all()
    want = _wanted(db)
    if want is None:
        db.rollback()
        return 0
    todo = _diff(db, want[0])
    moved = []                  # (action, role id, role name, profile key, vfx key) — what Jurnal is told
    for step in todo:
        kind, r = step[0], step[1]
        if kind == "new":
            _, key, w = step
            r = SpecialRole(name=w["name"], dept=w["dept"], vfx_key=key, created_by="Verifix")
            db.add(r)
            db.flush()
            for pkey, by_name in w["members"].items():
                db.add(SpecialRoleMember(role_id=r.id, profile_key=pkey, by_name=by_name,
                                         granted_by="Verifix"))
                if not by_name:     # a new position may stand in a department that gives rights
                    moved.append(("identity.special_member_set", r.id, r.name, pkey, key))
        elif kind == "rename":
            r.name, r.dept = step[2]["name"], step[2]["dept"]
        elif kind == "join":
            db.add(SpecialRoleMember(role_id=r.id, profile_key=step[2], by_name=step[3],
                                     granted_by="Verifix"))
            moved.append(("identity.special_member_set", r.id, r.name, step[2], r.vfx_key))
        elif kind == "how":
            step[2].by_name = step[3]
            moved.append(("identity.special_member_set" if not step[3]
                          else "identity.special_member_removed", r.id, r.name,
                          step[2].profile_key, r.vfx_key))
        elif kind == "leave":
            moved.append(("identity.special_member_removed", r.id, r.name,
                          step[2].profile_key, r.vfx_key))
            db.delete(step[2])
        elif kind == "drop":
            db.flush()
            db.delete(r)
    db.commit()
    log.info("special roles: %d changes from Verifix", len(todo))
    _tell(db, moved)
    return len(todo)


def _tell(db: Session, moved: list[tuple]) -> None:
    """Jurnal and the bot menus — only where the role or its department carries
    capabilities: there a move in Verifix changed what somebody may do."""
    from app import identity
    from app.capabilities import _menus_follow
    from app.services import action_log, special_roles
    depts = special_roles.all_dept_caps(db) if moved else {}
    for action, rid, name, pkey, vfx in moved:
        # (a role dropped in this pass has no rows left; its department's still count)
        caps = special_roles.merge(special_roles.role_caps(db, rid),
                                   depts.get(special_roles.dept_key(vfx) or ""))
        if not caps:
            continue
        _menus_follow(caps)
        action_log.record_system("identity", action, target_kind="special_role",
                                 target_id=rid, target_name=name,
                                 details=[("name", name),
                                          ("profile", identity.profile_display_name(db, pkey))])


def sync_quietly(db: Session) -> None:
    """`sync` where it is a courtesy (reading the tab): a failure is logged."""
    try:
        sync(db)
    except Exception:  # noqa: BLE001 — the job runs it again
        db.rollback()
        log.exception("special roles: the Verifix pass failed")


def caps_with_tie(db: Session, our_id: int) -> dict[str, str]:
    """What tying profile ``our_id`` to its Verifix person hands it: the
    capabilities of the role standing at that position and of its department
    (none for a category `ROLES` leaves out)."""
    from app.services import special_roles
    p = db.get(RoleProfile, our_id)
    if p is None or p.role not in ROLES or not p.vfx_employee_id:
        return {}
    org, _at = verifix_org.stored(db)
    key = role_key(profile_post.post_of(org or {}, p.vfx_employee_id))
    if not key:
        return {}
    row = db.query(SpecialRole.id).filter(SpecialRole.vfx_key == key).first()
    return special_roles.merge(special_roles.role_caps(db, row[0]) if row else {},
                               special_roles.dept_caps(db, special_roles.dept_key(key)))
