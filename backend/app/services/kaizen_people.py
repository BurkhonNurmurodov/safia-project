"""Who the Kaizen app's people ARE on the platform (docs/kaizen.md «The people of
a project are tied to Verifix and to their profile»).

The Kaizen app names a person by NAME alone — the full name Verifix keeps
(«ALIYEVA NODIRA RUSTAMOVNA»), in three spellings, with no id of any kind.
Here every name is tied to the Verifix employee it belongs to and, through that
id, to the person's own IMS profile:

    name ──fold──▶ ONE Verifix employee ──vfx_employee_id──▶ their profile

* **Never a guess.** A name ties when it folds (`kelish.worker_key`, the
  platform's worker identity) to EXACTLY one person of the directory, whatever
  their status — somebody who left keeps their card. A name written without a
  patronymic («Salimova Dilnoza») ties to the one person whose surname and
  first name it is. Two people under one name tie to nobody: an admin settles
  it by hand on the «Kaizen ilovasi» card (`kaizen_person_ties`), and a hand
  tie wins over the fold.
* **The profile is read through Verifix, never by name** — the standing
  profiles carrying that Verifix id (`equipment_clean_day.profiles_by_vid`).
  Of several, the one whose photo is on file, then the role the projects name
  the person in.
* **Nobody is dropped.** A person tied to nothing stays on the page exactly as
  before — initials, and a name that opens the name search; the card lists
  them and says why.

Checked against production on 2026-12-28: of the 118 people the 508 projects
name, 116 fold to one Verifix person by the whole name, one by surname and
first name, one to nobody; 113 of the 117 hold a profile.
"""
from __future__ import annotations

import threading
import time
from collections import defaultdict
from datetime import datetime, timezone
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from app.models import KaizenPersonTie, ProfilePhoto
from app.services.kelish import worker_key

# The fields of a project that name ONE person (Retail writes several in one,
# comma-joined); `trackers` is a list of them.
FIELDS = ("responsible", "co_leader", "orderer", "supervisor", "shift_manager")
TRACKERS = "trackers"
# The profile a field's person is expected to hold — which of several to draw.
_FIELD_ROLE = {"responsible": "leader", "co_leader": "leader", "supervisor": "supervisor",
               "shift_manager": "shift-manager"}
_ROLE_ORDER = ("supervisor", "shift-manager", "top-manager", "leader", "admin", "idle-owner", "guest")

TTL_S = 300
SEARCH_MAX = 30

_lock = threading.Lock()
_page: dict = {"at": 0.0, "stamp": None, "data": None, "ids": frozenset()}
_short_idx: dict = {"rows": None, "short": {}}


# ── who is named ──────────────────────────────────────────────────────────────

def names_of(o) -> list[str]:
    """The people one field names, each as the Kaizen app spells them in Latin
    — the key the page looks a person up by."""
    uz = o.get("uz") if isinstance(o, dict) else None
    if not isinstance(uz, str):
        return []
    return [n for n in (x.strip() for x in uz.split(",")) if n]


def named(projects: Iterable[dict]) -> dict[str, dict]:
    """Every person the projects name → {"fields": {field: projects}, "projects": n}."""
    out: dict[str, dict] = {}
    for p in projects:
        seen = set()
        fields = [(f, p.get(f)) for f in FIELDS]
        trackers = p.get(TRACKERS)
        fields += [(TRACKERS, t) for t in (trackers if isinstance(trackers, list) else [])]
        for f, o in fields:
            for name in names_of(o):
                rec = out.setdefault(name, {"fields": {}, "projects": 0})
                rec["fields"][f] = rec["fields"].get(f, 0) + 1
                if name not in seen:
                    seen.add(name)
                    rec["projects"] += 1
    return out


# ── the fold ──────────────────────────────────────────────────────────────────

def short_index(rows: list[dict]) -> dict[str, list[str]]:
    """{surname + first name, folded: [employee ids]} of the directory."""
    short: dict[str, list[str]] = defaultdict(list)
    for r in rows:
        toks = r["key"].split()
        if len(toks) >= 2:
            short[" ".join(toks[:2])].append(r["employee_id"])
    return dict(short)


def _short(dirx: dict) -> dict[str, list[str]]:
    """`short_index` of the directory, built once per read of it."""
    with _lock:
        if _short_idx["rows"] is dirx["rows"]:
            return _short_idx["short"]
    short = short_index(dirx["rows"])
    with _lock:
        _short_idx.update(rows=dirx["rows"], short=short)
    return short


def match(name: str, by_key: dict, short: dict) -> tuple[Optional[str], str]:
    """(Verifix employee id, how). `exact`: the whole name is one person's.
    `short`: a name written without a patronymic is one person's surname and
    first name. Else no id, and why — `namesakes` (several people answer to
    it) or `unknown` (nobody does)."""
    key = worker_key(name)
    hits, how = by_key.get(key) or [], "exact"
    if not hits and len(key.split()) == 2:
        hits, how = short.get(key) or [], "short"
    if len(hits) == 1:
        return hits[0], how
    return None, ("namesakes" if hits else "unknown")


def pick_profile(profiles: list[dict], fields: dict, versions: dict) -> Optional[dict]:
    """Of a person's standing profiles, the one to draw: a photo on file
    first, then the role the projects mostly name them in, then seniority."""
    if not profiles:
        return None
    lead = max(fields, key=lambda f: fields[f]) if fields else None
    want = _FIELD_ROLE.get(lead)
    order = {r: i for i, r in enumerate(_ROLE_ORDER)}
    return min(profiles, key=lambda p: (0 if versions.get(p["key"]) else 1,
                                        0 if p["role"] == want else 1,
                                        order.get(p["role"], len(order))))


# ── tying ─────────────────────────────────────────────────────────────────────

def _directory(db: Session) -> dict:
    from app.services import people as people_svc
    try:
        return people_svc.directory(db)
    except Exception:  # noqa: BLE001 — no directory read yet (a fresh box)
        return {"rows": [], "by_id": {}, "by_key": {}}


def resolve(db: Session, projects: Iterable[dict]) -> dict[str, dict]:
    """Every named person with what they are tied to: `id` (Verifix employee id
    or None), `how` (exact · short · hand · namesakes · unknown) and, for a
    tied one, `employee` · `status` · `job` · `code` (as Verifix has them),
    `photo` (Verifix holds a face), `profile` (their profile key or None) and
    `ver` (that profile's photo version or None)."""
    from app.services import verifix_org
    from app.services.equipment_clean_day import profiles_by_vid

    people = named(projects)
    if not people:
        return people
    dirx = _directory(db)
    short = _short(dirx)
    hand = {t.name_key: t.employee_id for t in db.query(KaizenPersonTie).all()}
    for name, rec in people.items():
        eid = hand.get(worker_key(name)[:240])
        if eid and eid in dirx["by_id"]:
            how = "hand"
        else:
            eid, how = match(name, dirx["by_key"], short)
        rec.update(id=eid, how=how)

    eids = sorted({r["id"] for r in people.values() if r["id"]})
    profiles = profiles_by_vid(db, eids)
    keys = [p["key"] for ps in profiles.values() for p in ps]
    versions = ({k: (int(ts.timestamp()) if ts else 1) for k, ts in
                 db.query(ProfilePhoto.profile_key, ProfilePhoto.updated_at)
                 .filter(ProfilePhoto.profile_key.in_(keys))} if keys else {})
    try:
        emps = ((verifix_org.stored(db)[0] or {}).get("emps")) or {}
    except Exception:  # noqa: BLE001 — no org read: no Verifix faces, the ties stand
        emps = {}
    for rec in people.values():
        eid = rec["id"]
        if not eid:
            continue
        d = dirx["by_id"][eid]
        best = pick_profile(profiles.get(eid) or [], rec["fields"], versions)
        rec.update(employee=d["name"], status=d["status"], job=d["job"], code=d["code"],
                   photo=bool((emps.get(str(eid)) or {}).get("photo")),
                   profile=best["key"] if best else None,
                   ver=versions.get(best["key"]) if best else None)
    return people


def for_page(db: Session, snap: dict) -> dict[str, dict]:
    """What `/api/kaizen/projects` adds as `people`: the TIED people alone,
    {name: {id, photo, profile, ver}} — kept `TTL_S`, or until the copy is read
    again or a tie is made by hand (`forget`)."""
    stamp, now = snap.get("read_at"), time.monotonic()
    with _lock:
        if _page["data"] is not None and _page["stamp"] == stamp and now - _page["at"] < TTL_S:
            return _page["data"]
    data = {name: {"id": r["id"], "photo": r["photo"], "profile": r["profile"], "ver": r["ver"]}
            for name, r in resolve(db, snap.get("projects") or []).items() if r["id"]}
    with _lock:
        _page.update(at=now, stamp=stamp, data=data, ids=frozenset(str(r["id"]) for r in data.values()))
    return data


def forget() -> None:
    with _lock:
        _page["data"] = None


def face_ids(db: Session) -> frozenset:
    """The Verifix ids whose face the page may ask for: the tied people's.
    Answered from the page's kept answer while that is fresh — a face is asked
    once per avatar, and the copy is far too big to read for each of them."""
    with _lock:
        if _page["data"] is not None and time.monotonic() - _page["at"] < TTL_S:
            return _page["ids"]
    from app.services import kaizen_app
    return frozenset(str(r["id"]) for r in for_page(db, kaizen_app.snapshot(db)).values())


# ── the card ──────────────────────────────────────────────────────────────────

# A name the fold could not settle stays in the top group once tied by hand,
# so a tie made on the card never moves its row.
_BY_HAND = ("unknown", "namesakes", "hand")


def report(db: Session) -> dict:
    """The «Kaizen ilovasi» card's «Odamlar»: how many people the projects
    name, how many are tied to Verifix and to a profile, and EVERY one who is
    not fully tied or was tied by hand — nobody is left out of it."""
    from app.services import kaizen_app

    people = resolve(db, kaizen_app.snapshot(db)["projects"])
    rows = [{"name": name, "fields": r["fields"], "projects": r["projects"], "how": r["how"],
             "employee_id": r["id"], "employee": r.get("employee"), "status": r.get("status"),
             "job": r.get("job"), "code": r.get("code"), "profile": bool(r.get("profile"))}
            for name, r in people.items()
            if not r["id"] or r["how"] == "hand" or not r.get("profile")]
    rows.sort(key=lambda r: (0 if r["how"] in _BY_HAND else 1, r["name"]))
    return {"total": len(people),
            "verifix": sum(1 for r in people.values() if r["id"]),
            "profiles": sum(1 for r in people.values() if r.get("profile")),
            "rows": rows}


def search(db: Session, q: str) -> list[dict]:
    """The directory's people whose name holds every word of `q` — any status,
    for a project may name somebody who has left — the working ones first."""
    from app.services import people as people_svc

    words = [w for w in people_svc.fold_name(q).split(" ") if w]
    if sum(len(w) for w in words) < 2:
        return []
    hits = [r for r in _directory(db)["rows"] if all(w in r["folded"] for w in words)]
    hits.sort(key=lambda r: (0 if r["status"] == "W" else 1,
                             0 if r["folded"].startswith(words[0]) else 1, r["folded"]))
    return [{"employee_id": r["employee_id"], "name": r["name"], "job": r["job"],
             "code": r["code"], "status": r["status"]} for r in hits[:SEARCH_MAX]]


def tie(db: Session, name: str, employee_id: Optional[str], by: Optional[str]) -> Optional[str]:
    """Tie `name` to a Verifix employee by hand, or take the hand tie away
    (`employee_id` None). Returns the failure's code, None when done; commits."""
    from app.services import kaizen_app

    name = (name or "").strip()
    if name not in named(kaizen_app.snapshot(db)["projects"]):
        return "not_named"
    key = worker_key(name)[:240]
    row = db.get(KaizenPersonTie, key)
    if not employee_id:
        if row is not None:
            db.delete(row)
    else:
        if str(employee_id) not in _directory(db)["by_id"]:
            return "no_employee"
        if row is None:
            row = KaizenPersonTie(name_key=key)
            db.add(row)
        row.name, row.employee_id, row.set_by_name = name[:240], str(employee_id), (by or None)
        row.set_at = datetime.now(timezone.utc)
    db.commit()
    forget()
    return None
