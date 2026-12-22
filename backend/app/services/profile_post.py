"""A profile's position and department AS VERIFIX LISTS THEM (2026-12-22).

The operator typed them by hand, as special roles that carry no permission
(«HR Specialist», «Kaizen Specialist»): «take these 2 info from Verifix and put
that for the profiles in Guests». READ from the org the sync stores every 10
minutes (`verifix_org.stored`), never copied onto a row — so a job or a
department changed in Verifix is on the next read, and nothing is written.

WHO a profile is, in this order: its tie (`role_profiles.vfx_employee_id`),
then — a profile tied to nobody, and not one a person UNTIED by hand — the
strict name match of `verifix_org.match` against the WORKING people, either
word order («Nafisa Sherkulova» / «SHERKULOVA NAFISA …»). One person only: two
namesakes are nobody. A match by name is not a tie: it is said as such on the
page, and «Verifix sinxron» is where a person ties the right one.

THE DEPARTMENT is the employee's `division_id`, what Verifix itself files as
one and what «Oshxona» counts by; `org_unit_id`, the seat, stands in for it
where there is none and is given beside it where it says more. A seat that is a
coded cell is its CODE, like everywhere on the platform.
"""
from __future__ import annotations

import threading
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from app.models import RoleProfile, VerifixTie
from app.services import verifix_org
from app.services.name_map import _name_tokens

# The match's answers that name ONE person with no cell to narrow by.
NAMED_HOW = ("full", "two", "swap")

_lock = threading.Lock()
_index: dict = {"at": None, "val": None}      # one org read's name index


def _people_index(org: dict, at) -> tuple:
    """(working, gone, working rows) for `verifix_org.match` — once per read."""
    with _lock:
        if at is not None and _index["at"] == at:
            return _index["val"]
    toks = verifix_org.emp_tokens(org, at)
    work, gone = [], []
    for eid, e in (org.get("emps") or {}).items():
        tk = toks.get(eid) or []
        row = {"id": eid, "toks": tk, "full": " ".join(tk), "two": " ".join(tk[:2]), "cell": None}
        (work if (e.get("status") or "W") == "W" else gone).append(row)
    val = (verifix_org.index(work), verifix_org.index(gone), work)
    with _lock:
        _index.update(at=at, val=val)
    return val


def _place(divs: dict, did: Optional[str]) -> Optional[str]:
    d = divs.get(did or "") or {}
    return d.get("raw_code") or d.get("name") or None


def post_of(org: dict, eid: str) -> Optional[dict]:
    """{name, job, dept, seat, left} of one Verifix person, or None."""
    e = (org.get("emps") or {}).get(str(eid))
    if not e:
        return None
    divs = org.get("divs") or {}
    job = ((org.get("jobs") or {}).get(e.get("job") or "") or {}).get("name")
    dept, seat = _place(divs, e.get("div")), _place(divs, e.get("unit"))
    return {"name": e.get("name"), "job": job or None, "dept": dept or seat,
            "seat": seat if dept and seat != dept else None,
            "left": (e.get("dismissed") or True) if e.get("status") == "D" else None}


def posts(db: Session, profiles: Iterable[RoleProfile]) -> dict[int, dict]:
    """{profile id: post} — `by`: "tie" | "name"; a profile with none carries
    `why`: no_read · untied · ambiguous · not_working · not_found. Never raises
    for a person missing from the read; asks Verifix nothing."""
    profiles = list(profiles)
    if not profiles:
        return {}
    org, at = verifix_org.stored(db)
    if verifix_org.guard(org):
        return {p.id: {"why": "no_read"} for p in profiles}
    held = {t.our_id for t in db.query(VerifixTie).filter(
        VerifixTie.kind == "profile", VerifixTie.vfx_id == "").all()}
    out: dict[int, dict] = {}
    for p in profiles:
        if p.vfx_employee_id:
            hit = post_of(org, p.vfx_employee_id)
            out[p.id] = {**hit, "by": "tie"} if hit else {"why": "not_found"}
            continue
        if p.id in held:
            out[p.id] = {"why": "untied"}
            continue
        working, gone, rows = _people_index(org, at)
        toks = _name_tokens(p.name)
        m = verifix_org.match(toks, set(), set(), working, gone, rows)
        if m.get("reason") == "not_found":
            # Typed first name first: the match itself takes that order only
            # where ONE working person answers — ask again for the reason.
            m = verifix_org.match([toks[1], toks[0], *toks[2:]], set(), set(), working, gone, rows)
        if m.get("emp") and m.get("how") in NAMED_HOW:
            out[p.id] = {**post_of(org, m["emp"]["id"]), "by": "name"}
        else:
            why = {"ambiguous": "ambiguous", "not_working": "not_working"}.get(m.get("reason"))
            out[p.id] = {"why": why or "not_found"}
    return out
