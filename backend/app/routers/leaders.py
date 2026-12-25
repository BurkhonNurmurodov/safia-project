import json
import logging
import random
import re
import threading
from collections import Counter
from datetime import datetime, time, timedelta, timezone
from decimal import Decimal
from time import monotonic, sleep as _sleep
from urllib.parse import urlparse

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request
from fastapi.responses import Response
from starlette.datastructures import UploadFile as StarletteUploadFile
from sqlalchemy import Text, cast, func
from sqlalchemy.orm import Session

from app.database import SessionLocal, get_db
from app.models import (
    AppSetting, Cell, LeaderAiDispute, LeaderAiReview, LeaderChecklist,
    LeaderLateProof, LeaderLateProofMedia, LeaderLateRequest, LeaderSyncMeta,
    LeaderTaskDay, LeaderTaskOverride, Manager,
)
from app.capabilities import leaders_admin, page_scope_is_all
from app.permissions import page_allowed, require_page
from app.security import require_auth
from app import identity
from app.models import RoleProfile
from app.services import factory_scope
from app.services import (
    leader_owes, gc_pause,
    action_log, leader_ai, leader_appeal_chat, leader_bot, leader_cells,
    leader_cutoffs, leader_dispute, leader_exclusions, leader_follow, leader_late_proof,
    leader_load,
    leader_register, leader_reports, leader_rule_eras, leader_unit_report)
from app.services.name_map import (
    _name_tokens,
    leader_is,
    leader_match,
    relabel_supervisor,
    supervisor_match,
    unit_display_names,
)
from app.translit import transliterate

router = APIRouter(prefix="/api", tags=["leaders"])

logger = logging.getLogger(__name__)


# Leaders-form supervisor relabels: the checklist form tags some rows with a
# person's name that doesn't match the supervisor unit those rows belong to,
# and they're corrected on read so the dashboard groups, scopes and ranks them
# under the right unit (no re-sync needed). The table itself lives in
# services/name_map.py — the AI proof reviewer resolves the same rows to a unit
# and must not diverge from this one.
_relabel = relabel_supervisor


# ── The register's wire shape ────────────────────────────────────────────────
# `/api/leaders` is the whole history in one response — every report ever
# filed, because the period/leader filtering is client-side (see get_leaders).
# What made that response 10 MB (3.7 MB gzipped, and mostly incompressible) was
# not the rows: it was every task's `photo` field, a comma-joined list of
# ~250-character signed S3 URLs — 7.6 MB of the 10, for links nobody sees until
# ONE report's modal is opened. So the register ships a per-task COUNT instead,
# and the modal fetches the URLs for the one report it opens from
# `/api/leaders/report/{uid}` (row-scoped, and the same row the DM links to).
# The day report, the report DM and the AI reviewer read the source row through
# build_report_row() and keep the URLs — only the bulk feed is projected.

def _photo_count(photo) -> int:
    """How many proof links a sheet task carries — the same rule the client
    used to apply to the raw field (comma-split, keep the http ones)."""
    if not photo:
        return 0    # every bot task, and a sheet task with no link
    return sum(1 for p in str(photo).split(",") if "http" in p)


def _wire_task(t: dict) -> dict:
    """A task as the register feed ships it: the source dict minus the URL
    string, plus its count. A NEW dict — the source list belongs to the ORM
    row and the overlays already mutate it in place; the projection must not
    also strip it, or a later reader of the same row would find no photos."""
    out = dict(t)
    out["photos"] = _photo_count(out.pop("photo", None))
    return out


# ── "is this row mine?", for a leader reading their own register ─────────────
# A leader is scoped by PROFILE id: the row's «Лидер ФИО» is resolved to a
# leader profile (leader_match) and only their own id counts. That is right for
# a row the register DID resolve — two leaders spelled alike in different units
# must never read each other — and wrong for a row it resolved to NOBODY.
#
# Unresolved is common and not the leader's doing: the sheet's spelling has to
# reach a profile inside the unit its «Бригадир ФИО» matched, so a leader whose
# profile sits under a different unit than the one the form files them under —
# or who has no profile yet — carries a null `leader_id`. On the snapshot this
# was ~18% of all rows (16 leaders). Their brigadir and every admin saw those
# reports; the one person who could not was the leader who filed them, whose
# own page said «Ma'lumot yo'q».
#
# So: a row that belongs to a profile is matched by id, exactly as before. A row
# that belongs to NO profile falls back to the name test — the same fuzzy
# `leader_is` the pid-less branch has always used, and it cannot hand over
# another profile's rows, because the row is attributed to no profile at all.
#
# One case is left, and it is the one that keeps a leader off their own page
# after all of the above: the row resolved to a DIFFERENT profile of the SAME
# person. One human commonly owns several leader profiles here — the seeded
# passport-form one ("Bozorova Moxinur Safarali Qizi") and a short one an admin
# created later ("Bozorova Moxinur") — and the register resolves each sheet
# spelling to whichever of them it matches, while the session holds the other.
# `_same_person` is the tie-break, and it is deliberately STRICTER than
# `leader_is`: the surname and the first name must fold IDENTICALLY, no fuzzy
# score, no prefix. Across the whole 93-profile roster that pair is unique to
# one person (the only fuzzy collision, Babayeva / Xadjibayeva Sevara, fails it
# on the surname), so it can only ever join two records of the same human — and
# where two leaders really did share both names, the sheet could not tell them
# apart either and neither could the register.
def _self_names(db: Session, payload: dict, my_pid: int | None) -> set[str]:
    """Every spelling of the viewer's own name worth matching a sheet row
    against: their profile's canonical name (which survives a rename of the
    JWT's copy) plus the name the token was issued with. Names too short to
    identify anyone are dropped — `leader_is` needs two tokens."""
    names = {payload.get("full_name") or ""}
    if my_pid:
        prof = db.query(RoleProfile).filter_by(id=my_pid, role="leader").first()
        if prof:
            names.add(prof.name or "")
    return {n for n in names if len(_name_tokens(n)) >= 2}


def _names_viewer(sheet_name: str | None, names: set[str]) -> bool:
    """Does this sheet spelling name the viewer? Fuzzy — the register's own
    scorer, used only where the row belongs to no profile at all."""
    return bool(sheet_name) and any(leader_is(sheet_name, n) for n in names)


def _same_person(sheet_name: str | None, names: set[str]) -> bool:
    """Is this sheet spelling the SAME person as the viewer, strictly?

    Surname and first name must fold to the same two tokens; anything the
    passport form adds after them (patronymic, «qizi») is ignored, which is
    exactly the difference between one person's two profiles. Used only to
    join a row the register gave to another profile — see the note above.
    """
    tok = _name_tokens(sheet_name or "")
    if len(tok) < 2:
        return False
    key = tuple(tok[:2])
    return any(len(t) >= 2 and tuple(t[:2]) == key
               for t in (_name_tokens(n) for n in names))


def _json_default(o):
    if isinstance(o, datetime):
        return o.isoformat()
    if hasattr(o, "isoformat"):            # date / time
        return o.isoformat()
    if isinstance(o, Decimal):
        return float(o)
    if isinstance(o, (set, frozenset)):
        return sorted(o)
    raise TypeError(f"not JSON serialisable: {type(o).__name__}")


def _json_response(payload) -> Response:
    """Serialise the register straight to bytes.

    Returning a plain dict hands it to FastAPI's `jsonable_encoder`, which walks
    every one of the ~150k nested values (rows × tasks × keys) in Python — and
    does so on the EVENT LOOP, not in the threadpool the handler ran in, so for
    the duration every other request on the single worker waits behind it. The
    dict is already JSON-native (dates pre-formatted, Decimals cast), so the C
    encoder does the whole job in a few tens of ms; `separators` drops the
    whitespace the default renderer would add to every one of those values."""
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"),
                      default=_json_default).encode("utf-8")
    return Response(content=body, media_type="application/json")


# ── Submission windows ────────────────────────────────────────────────────────
# Policy (user, 2026-08-06 for shift 1, 2026-08-11 for shift 2): a leader files
# the day's checklist inside their own shift's hours. A row that arrives outside
# them — or with no readable timestamp at all — is not a submission. It still
# travels to the page and still shows in the register, flagged, but it scores as
# the missed day it is.
#
#   * shift 1 files DURING the day it reports on, 08:00 → 20:00.
#   * shift 2 works and files across midnight, 17:00 on its own day → 09:00 the
#     next morning. Both dated halves are on time; 09:00 is the deadline, so a
#     night report filed at 11:00 is late exactly like an 07:00 shift-1 one.
#
# Shift 2's open was 21:00 until 2026-08-22 (user) — an hour that was never the
# crew's. They are on the floor from 17:00, so the first four hours of every
# night were filed into a window that had not opened yet and the day scored 0
# for paperwork that was in fact early. This is the same correction the AI photo
# window took on 2026-08-14 (services/leader_ai.SHIFT_WINDOW) and the hour the
# day boundary itself turns at (leader_tasks.SHIFT2_START_HOUR): three rules
# that all answer "when does a shift-2 night begin", now saying one thing.
# Nothing is stored — the verdict is derived per request — so every past night
# re-reads under the new hours, and it can only ever move one way: a day voided
# for an 18:00 filing counts again, and no day that counted can start failing.
#
# Deliberately narrow, so the rule can only ever bite where it was meant to:
#   * only days from that shift's WINDOW_FROM onwards — every earlier day keeps
#     the score it has always had, whenever its row happens to have been filed;
#   * only rows whose supervisor RESOLVED to a unit. An unmatched name carries a
#     null shift (see sup_shift below), and a name-matching miss must never cost
#     a leader a day's score.
# The timestamp is the sheet's own wall clock — Tashkent, no DST — which is what
# the leader who filed it and the brigadir reading it both see on the form.
#
# The DAY a row belongs to is settled before this rule ever sees it, at sync
# time, by services/leader_tasks.filed_date — a shift-2 row filed at 06:00 is
# attributed to the night that started at 17:00, not to the calendar date the
# form stamped on it. Lateness is judged against that day, never against the
# stamp, or a report would be voided for the very thing it was re-dated for.
WINDOW_FROM = {1: "2026-08-06", 2: "2026-08-11"}   # first REPORTED day judged
WINDOW = {
    # shift: (open, close, crosses_midnight)
    1: (time(8, 0), time(20, 0), False),   # both ends inclusive: 20:00:00 counts
    2: (time(17, 0), time(9, 0), True),    # 17:00 → 09:00 next morning
}
# The CLOSE carries a wrap-up allowance; the open does not (user, 2026-08-11).
# A leader filling the last answers as the shift hands over lands a minute or ten
# past the hour — a real 20:09 report was voided for it — while a leader filing
# BEFORE their shift opens has not done the work yet, which is the asymmetry the
# user chose, and it is unchanged by the open moving to 17:00. Deliberately not
# folded into WINDOW: 20:00 stays the deadline everyone is told, and this is the
# slack behind it, not a later one to aim at.
CLOSE_GRACE = timedelta(minutes=15)


def _in_window(date_iso: str, shift: int | None,
               submitted_at: datetime | None) -> bool:
    """Did this row arrive inside its shift's filing window for the day it
    reports on? For shift 2 that window ends on the NEXT calendar date, so the
    comparison is made on the full timestamp rather than on a time-of-day inside
    one date — a 02:00 report carries tomorrow's date and is still on time."""
    if submitted_at is None:
        return False
    opens, closes, overnight = WINDOW[shift]
    try:
        day = datetime.strptime(str(date_iso)[:10], "%Y-%m-%d")
    except ValueError:
        return False
    start = day.replace(hour=opens.hour, minute=opens.minute)
    end = day.replace(hour=closes.hour, minute=closes.minute) + CLOSE_GRACE
    if overnight:
        end += timedelta(days=1)
    return start <= submitted_at <= end


def _rejected(date_iso: str, shift: int | None, submitted_at: datetime | None) -> bool:
    """Whether the window rule voids this row. False for every day, shift and
    unresolved unit the rule does not cover — so it can only ever subtract from
    what the page already scored, never rewrite history."""
    if shift not in WINDOW or str(date_iso)[:10] < WINDOW_FROM[shift]:
        return False
    return not _in_window(date_iso, shift, submitted_at)


# ── Opening a voided day (supervisor requests → admin approves) ───────────────
# A voided day is not final: the unit's own brigadir can ask for it to count, an
# admin decides, and an approved day counts at its FULL checklist score while
# staying flagged as late for good. The decision is keyed by (leader, day) —
# never by checklist row — because leader_checklists is wiped and reloaded on
# every sheet refresh; see the LeaderLateRequest docstring.

LATE_STATES = ("pending", "approved", "rejected")


def _late_key(leader_id: int | None, leader_name: str | None, date_iso: str) -> str:
    """Identity of one leader-day. The profile id when the sheet name resolved to
    a person (so a re-spelled name keeps its decision), else the folded raw name."""
    who = f"p{leader_id}" if leader_id else f"n{(leader_name or '').strip().lower()}"
    return f"{who}|{str(date_iso)[:10]}"


def _late_map(db: Session) -> dict[str, LeaderLateRequest]:
    """Every live request by leader-day. Newest wins, so a re-filed request after
    a rejection is the one that counts."""
    out: dict[str, LeaderLateRequest] = {}
    for r in db.query(LeaderLateRequest).order_by(LeaderLateRequest.id).all():
        out[_late_key(r.leader_profile_id, r.leader_name, r.date)] = r
    return out


def _may_decide(db: Session, payload: dict) -> bool:
    """Only an admin opens a day — or a holder of «Lider nazorati — admin»
    (`capabilities.leaders_admin`, 2026-10-29). Never a page grant: the whole
    point of the flow is that the brigadir who wants the day open is not the
    one who opens it."""
    return leaders_admin(db, payload)


def _may_request_for(db: Session, payload: dict, manager_id: int | None) -> bool:
    """Who may ask for a day to be opened: the unit's own supervisor, or an admin
    (who then does not need to ask at all — see _open_day). A "see all" page grant
    deliberately does NOT widen this; it widens reading, never authority."""
    if leaders_admin(db, payload):
        return True
    return (
        payload.get("role") == "supervisor"
        and manager_id is not None
        and payload.get("role_id") == manager_id
    )


# ── Daraja tier cutoffs ───────────────────────────────────────────────────────
# The standings grade (Chempion / A'lo / O'rta / Past) cuts on the metric the
# list is ranked by. Stored GLOBALLY, not per viewer: a grade has to mean the
# same thing to the admin, the supervisor and the leader looking at their own
# row, so an admin edit is org policy rather than a personal lens.
#
# Defaults are tuned to the metric's real ceiling — every calendar day in the
# picked range counts, so a leader filing perfectly six days a week tops out
# near 87% and a 95 cutoff would make Chempion unreachable.
#
# The "top" cut is a FLOOR, not the whole rule: the client hands the Chempion
# chip only to place 1 (shared where the dense ranking ties), so passing this
# cutoff without leading the board reads as A'lo. Kept here as a cutoff because
# the place is a property of the list on screen — which metric it is ranked by,
# which shift and unit it is filtered to — and only the client knows that.
TIER_KEY = "leader_tier_cuts"
TIER_DEFAULTS = {"top": 85, "good": 65, "mid": 40}


def _read_tiers(db: Session) -> dict:
    row = db.query(AppSetting).filter_by(key=TIER_KEY).first()
    if not row:
        return dict(TIER_DEFAULTS)
    try:
        saved = json.loads(row.value)
    except (ValueError, TypeError):
        return dict(TIER_DEFAULTS)
    if not isinstance(saved, dict):
        return dict(TIER_DEFAULTS)
    # Merge over the defaults so a partial/older blob still yields three cuts.
    return {k: saved.get(k, v) for k, v in TIER_DEFAULTS.items()}


@router.get("/leader-tiers")
def get_leader_tiers(
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("leaders")),
):
    """The active cutoffs. Readable by anyone who can open the page — everyone
    has to render the same chips — while writing stays admin-only (or
    «Lider nazorati — admin»)."""
    return {**_read_tiers(db), "can_edit": leaders_admin(db, payload)}


@router.put("/leader-tiers")
def put_leader_tiers(
    body: dict = Body(...),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("leaders")),
):
    if not leaders_admin(db, payload):
        raise HTTPException(status_code=403, detail="Admins only")

    cuts = {}
    for k in TIER_DEFAULTS:
        try:
            cuts[k] = int(body[k])
        except (KeyError, TypeError, ValueError):
            raise HTTPException(status_code=400, detail=f"Bad value for '{k}'")
        if not 0 <= cuts[k] <= 100:
            raise HTTPException(status_code=400, detail=f"'{k}' must be 0-100")
    # Strictly descending, else a band would be unreachable (a value can never
    # land in "good" if its floor sits at or above the "top" floor).
    if not cuts["top"] > cuts["good"] > cuts["mid"]:
        raise HTTPException(status_code=400, detail="Cutoffs must be strictly descending")

    row = db.query(AppSetting).filter_by(key=TIER_KEY).first()
    # The cutoffs in force until this request — already in hand, so the register
    # can say which band moved rather than only where it landed.
    try:
        prev = json.loads(row.value) if row is not None and row.value else {}
    except (TypeError, ValueError):
        prev = {}
    if row is None:
        row = AppSetting(key=TIER_KEY, value="")
        db.add(row)
    row.value = json.dumps(cuts)
    db.commit()
    action_log.enrich(
        target_kind="tier", target_id=TIER_KEY,
        details=[("threshold",
                  ", ".join(f"{k} {cuts[k]}" for k in TIER_DEFAULTS))],
        changes=[(k, prev.get(k), cuts[k]) for k in TIER_DEFAULTS
                 if prev.get(k) != cuts[k]],
    )
    return {**cuts, "can_edit": True}


def _la_hides(payload: dict) -> bool:
    from app.services import leader_auto
    return leader_auto.hides_target(payload)


def _la_hide(obj):
    from app.services import leader_auto
    return leader_auto.hide_targets(obj)


@router.get("/leaders")
def get_leaders(
    request: Request,
    since: str | None = Query(None, alias="from"),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("leaders")),
):
    """All leader checklist submissions. Period/leader filtering is done
    client-side, mirroring the original Apps Script dashboard. A supervisor is
    scoped server-side to their own unit's rows so they can never read another
    brigadir's data via the raw API; a leader is likewise scoped to their own
    checklist rows; admins / shift-managers / top-managers see everything — as
    does anyone holding a personal ``page.view.leaders`` grant at "all".

    **Two collection layers.** A (leader, date) with a CLOSED bot day that the
    merge rule carries is served from the bot and its sheet row is dropped;
    every other day comes from the Google Form sheet, which keeps the whole
    history. The rule is the ROW, not the viewer, so one (leader, date) reads
    the same to everybody. It is shift 2 — which files in the bot — plus units
    enrolled in in-app camera capture, from the day that shipped. See
    `leader_bot.merges`.

    **Wire shape.** Every task ships `photos` (a count), never the URL string
    the source row holds — see `_wire_task`. The modal that needs the links
    fetches them for its ONE report from `/api/leaders/report/{uid}`.

    **`?from=YYYY-MM-DD`** (2026-10-24) sends only the rows of that day and
    later — the Monitoring page asks for the weeks its period needs, not the
    history since April (~20 MB). `data_min` / `data_max` always name the
    whole register's span. Without it the answer is the whole history, as
    before (the exclusion and cutoff tabs)."""
    since = _since(since)
    # A personal "see all" page grant lifts both scoping passes below. The
    # reported `role` stays the caller's own — it drives the page's layout, not
    # its data — so a granted supervisor keeps their own view, widened.
    sees_all = page_scope_is_all(db, payload, "leaders")
    # Only a supervisor or a leader without «see all» gets a SCOPED build;
    # every other viewer's build is the whole register and differs from the
    # admin's by its header alone — so it is answered from the KEPT one
    # (`leader_register`), rebuilt only when something it read has changed.
    # A LEADER's copy is rewritten in place (`_la_hide`), so it is never one
    # another viewer shares.
    scoped = ((payload.get("role") in ("supervisor", "leader") and not sees_all)
              or factory_scope.plant_bound(db, payload))
    if not scoped and not _la_hides(payload):
        return _assemble(db, leader_register.get(db, payload, _build_shared,
                                                 scope=request.scope), payload, since)
    # A scoped build is KEPT too, one per viewer scope, under the same rules
    # (the 13 Oct «Server was slow» DM: /api/leaders ×10, median 5.8 s — every
    # one a supervisor's or a leader's own build). The key is everything in the
    # payload a scoped build reads; the tables are the fingerprint's.
    view = {k: payload.get(k) for k in _SCOPED_KEYS}
    key = ("scoped", sees_all, _la_hides(payload), *view.values(),
           factory_scope.viewer_factory_id(db, payload))
    b = leader_register.get(db, payload, lambda s: _build_scoped(s, view, sees_all), key=key,
                            scope=request.scope)
    if b.days is None:
        return PartsResponse(b.data)
    return PartsResponse((b.head, *b.window(since), b.tail))


# ── one build for everybody ──────────────────────────────────────────────────
# The whole-platform register is the same for every unscoped viewer bar four
# header fields and a cutoff's reason, and it is the platform's heaviest read.
# `services/leader_register.py` KEEPS the last build and decides, per request,
# whether it may still be served (its inputs unchanged — an exact fingerprint —
# or young enough while a new one is built behind it, and never to a viewer
# who wrote something since it started). This router only says what a build
# IS (`_build_shared`) and how a viewer's answer is cut from it (`_assemble`).

_ADMIN_BUILD = {"role": "admin"}     # nothing else in an unscoped build reads the payload
_JSON = dict(ensure_ascii=False, separators=(",", ":"), default=_json_default)
# One encoder for the row-by-row encode (`leader_register.encode_list`): the
# same output `json.dumps(…, **_JSON)` gives, without building an encoder per row.
_ENC = json.JSONEncoder(**_JSON)


class PartsResponse(Response):
    """A JSON answer held as byte PIECES, sent one after another — never
    joined into one buffer. Gluing the 20 MB register to its header was a
    single C copy per request that held every other thread meanwhile (19 Oct
    2026 DM), and a 20 MB body handed to the transport in one write is copied
    into its buffer on the event loop. Each piece here is a short send the
    transport can pace; the length is known, so it still goes out with a
    Content-Length, not chunked."""
    media_type = "application/json"

    def __init__(self, parts, status_code: int = 200):
        self.parts = tuple(p for p in parts if p)
        super().__init__(None, status_code=status_code,
                         headers={"content-length": str(sum(len(p) for p in self.parts))})

    async def __call__(self, scope, receive, send) -> None:
        await send({"type": "http.response.start", "status": self.status_code,
                    "headers": self.raw_headers})
        last = len(self.parts) - 1
        if last < 0:
            await send({"type": "http.response.body", "body": b""})
        for i, p in enumerate(self.parts):
            await send({"type": "http.response.body", "body": p, "more_body": i < last})


def _build_shared(db: Session) -> leader_register.Build:
    """`_leaders_feed(db, ADMIN, True)`, its rows already encoded — the 20 MB
    half of the answer is bytes once per build, not a dict per request; in
    pieces, row by row, so no single call holds the GIL for the whole of it."""
    # The exemption set has its own 60 s memory; a build that is going to be
    # KEPT must compute it fresh, or a leader's first October filing would be
    # read as absent until the next unrelated change.
    leader_load.forget()
    feed = _leaders_feed(db, _ADMIN_BUILD, True)
    rows = feed["data"]
    days = leader_register.encode_days(rows, _ENC.encode, _row_day)
    return leader_register.Build(
        data=leader_register.list_parts(days),
        roster=feed["roster"], cutoffs=feed["cutoffs"], cut_units=feed["cutUnits"],
        last_synced=feed["last_synced"], rows=len(rows),
        days=days, span=_span(rows))


def _row_day(r: dict) -> str:
    """A register row's day as the "YYYY-MM-DD" the rows are sorted by."""
    return str(r.get("date") or "")[:10]


def _span(rows: list) -> tuple:
    """(oldest, newest) day of rows sorted newest first — the whole register's
    span, which a windowed answer (`?from=`) would otherwise hide."""
    days = [d for d in (_row_day(r) for r in (rows[0], rows[-1])) if d] if rows else []
    return (min(days), max(days)) if days else (None, None)


def _since(value: str | None) -> str | None:
    """`?from=` read as a day ("YYYY-MM-DD"), else no window at all."""
    if not value:
        return None
    try:
        return datetime.fromisoformat(value[:10]).date().isoformat()
    except ValueError:
        return None


# What a SCOPED build reads off the payload: the scoping passes (`role`,
# `role_id`) and who a leader viewer is (`identity.viewer_leader_profile_ids`
# — the account, the registration the token names, the name it was issued
# under; `_self_names`), plus `_la_hides`' own input. Nothing else.
_SCOPED_KEYS = ("role", "role_id", "role_ref", "sub", "full_name")


def _build_scoped(db: Session, view: dict, sees_all: bool) -> leader_register.Build:
    """One viewer's scoped register, encoded whole — what `get_leaders` used to
    build on every request."""
    leader_load.forget()            # a kept build computes the exemptions fresh
    feed = _leaders_feed(db, view, sees_all)
    if _la_hides(view):
        _la_hide(feed)
    rows = feed.get("data") or []
    feed["data_min"], feed["data_max"] = _span(rows)
    head, tail = leader_register.encode_dict_around(feed, _ENC.encode, "data")
    return leader_register.Build.around(
        head, leader_register.encode_days(rows, _ENC.encode, _row_day), tail)


def _assemble(db: Session, b: leader_register.Build, payload: dict,
              since: str | None = None) -> Response:
    """A kept build with THIS viewer's header — the same keys in the same order
    `_leaders_feed` returns them — and, for anybody but an admin, the roster
    without a cutoff's reason and author, exactly as their own build would
    have left it. The rows are shared and read-only."""
    role = payload.get("role")
    roster = b.roster
    if not leaders_admin(db, payload):
        roster = [
            {**p, "cutoff_reason": None, "cutoff_by": None}
            if (p.get("cutoff_reason") is not None or p.get("cutoff_by") is not None)
            else p
            for p in roster]
    head = json.dumps({"role": role, "last_synced": b.last_synced,
                       "data_min": b.span[0], "data_max": b.span[1]}, **_JSON)
    tail = json.dumps({
        "roster": roster,
        "cutoffs": b.cutoffs,
        "cutUnits": b.cut_units,
        "can_request_late": role == "supervisor" or _may_decide(db, payload),
        "can_decide_late": _may_decide(db, payload),
    }, **_JSON)
    rows = b.window(since) if b.days is not None else b.data
    return PartsResponse((head[:-1].encode("utf-8") + b',"data":', *rows,
                          b"," + tail[1:].encode("utf-8")))


def _cells_gone_from(cells: list) -> str | None:
    """The first day none of these cells exists any more — the day after the
    last archive day — when EVERY one of them is archived; None otherwise
    (`cell_archive`)."""
    if not cells:
        return None
    from app.services import cell_archive
    # The OPEN archived span of each (from 2026-10-12 a restore closes a span
    # instead of clearing the past); a cell with no span reads `archived_at`.
    spans = cell_archive.spans()
    firsts = []
    for c in cells:
        sp = spans.get(getattr(c, "id", None)) or []
        open_ = [f for f, t in sp if t is None]
        if open_:
            firsts.append(max(open_))
            continue
        if sp:
            return None
        d = cell_archive.archived_day(c)
        if d is None:
            return None
        firsts.append(d + timedelta(days=1))
    return max(firsts).isoformat()


def _gone_rows(roster: list, roster_cells: dict, data: list) -> list[dict]:
    """Register rows for the days a per-cell leader's cells were ALL archived,
    over spans a restore has since closed (`cell_archive`, 2026-10-12: archived
    days stay archived). One row per such day the leader filed nothing on,
    `excluded` with `gone: true` so the exclusions tab leaves it alone."""
    from app.services import cell_archive
    spans = cell_archive.spans()
    today = cell_archive.today()
    have = {(r.get("leader"), str(r.get("date"))[:10]) for r in data}
    out: list[dict] = []
    for e in roster:
        if not e.get("cell_from"):
            continue
        cells = roster_cells.get(e["id"]) or []
        if not cells:
            continue
        dead = None                            # the days EVERY cell was dead: [from, to)
        for c in cells:
            mine = [(f, t or today + timedelta(days=1)) for f, t in (spans.get(c.id) or [])]
            if not mine:
                dead = []
                break
            if dead is None:
                dead = mine
                continue
            dead = [(max(a, f), min(b, t)) for a, b in dead for f, t in mine
                    if max(a, f) < min(b, t)]
            if not dead:
                break
        if not dead:
            continue
        floor = datetime.fromisoformat(str(e["cell_from"])[:10]).date()
        # From an OPEN span on, `cells_gone_from` speaks for the days (a floor
        # on the roster); everything before it — a closed span, one whose
        # restore lands tomorrow included — is emitted here, up to today.
        gone = _cells_gone_from(cells)
        gone_d = datetime.fromisoformat(gone).date() if gone else None
        for a, b in dead:
            end = min(b, today + timedelta(days=1))
            if gone_d is not None:
                end = min(end, gone_d)
            d = max(a, floor)
            while d < end:
                iso = d.isoformat()
                if (e["name"], iso) not in have:
                    out.append({
                        "uid": f"gone-{e['id']}-{iso}", "source": "none", "missing": True,
                        "date": iso, "submitted_at": None,
                        "supervisor": e.get("supervisor"), "shift": e.get("shift"),
                        "rejected": False, "late_state": None, "late_by": None,
                        "late_at": None, "late_reason": None,
                        "excluded": {"reason": "cells_archived", "by": None, "at": None,
                                     "score": None, "gone": True},
                        "leader_id": e["id"], "leader": e["name"],
                        "manager_id": e.get("manager_id"),
                        "completion": 0.0, "tasks": [],
                    })
                d += timedelta(days=1)
    return out


def _leaders_feed(db: Session, payload: dict, sees_all: bool, *,
                  lite: bool = False) -> dict:
    """The register `get_leaders` serves, built for one viewer.

    `sees_all` lifts both scoping passes: the page grant decides it for the
    register, and the «Mening o'rnim» pool (`_standing_pool`) passes True,
    because a place is a statement about everybody. `lite` skips what only the
    register's own screen reads — the per-row AI state and the wire copy of
    every task — and adds the one thing the pool needs besides the rows: every
    unit's label and shift (`_units`). The scores are the same either way:
    `_apply_overlays` runs in both."""
    role = payload.get("role")

    # Read as COLUMNS, not entities: ~12k rows whose JSON task lists are the
    # bulk of the register, and building each as an ORM object (identity map,
    # state, weakrefs) cost more than the query. A Row answers `r.date`,
    # `r.tasks` … exactly as the object did; nothing here writes one back.
    rows = (
        db.query(LeaderChecklist.id, LeaderChecklist.date, LeaderChecklist.supervisor,
                 LeaderChecklist.leader, LeaderChecklist.completion, LeaderChecklist.tasks,
                 LeaderChecklist.submission_id, LeaderChecklist.submitted_at)
        .order_by(LeaderChecklist.date.desc(), LeaderChecklist.id.desc())
        .all()
    )

    # Each row's (relabeled) supervisor resolves to a unit via the Manager table.
    # The leaders sheet's «Бригадир ФИО» column is a FULL passport-form name in
    # either alphabet ("XAKIMOV RUSLAN ..."), while Manager.name is the short
    # canonical unit name ("Хакимов Руслан") — so the fuzzy supervisor_match (the
    # same matcher the QA register uses) is what bridges the alphabet + short-vs-
    # full-form gap. Both the supervisor scoping below and the shift tagging hang
    # off this one map; a short-name matcher like sheet_alias_map only catches the
    # few rows already in short form. Lets the client offer a shift filter without
    # a separate, auth-gated /api/staff/supervisors round-trip (top-managers can't
    # call it). Unmatched names carry a null shift.
    managers = db.query(Manager).all()
    sup_match = supervisor_match(
        managers, {_relabel(r.supervisor) for r in rows if r.supervisor}
    )

    # unit id → the spelling the SHEET rows print for it (the most frequent one
    # when the form collected several). Bot rows adopt it, because a unit that
    # answered under two different names splits its own supervisor picker entry
    # and its own standings row. Built before the scoping pass so the label a
    # unit carries never depends on who is looking. Units the sheet never named
    # fall back to Manager.name inside dashboard_rows(). The census itself is
    # `name_map.unit_display_names`, shared with the AI queue's `_project`,
    # which has to label a bot row with the SAME string the picker holds.
    sup_display = unit_display_names(
        sup_match, Counter(r.supervisor for r in rows).items()
    )

    def _unit_of(r):
        return (sup_match.get(_relabel(r.supervisor)) or {}).get("id")

    # Resolve every row's «Лидер ФИО» to a leader PROFILE — the person. The sheet
    # spells people freely, so identity-by-name split one leader's score across
    # two spellings and merged two same-named leaders from different units; the
    # matched unit disambiguates. Unmatched rows keep their raw spelling.
    #
    # Built BEFORE the scoping pass, over EVERY row — exactly as `sup_display`
    # above is, and for the same reason. Whether a standings key has been cut
    # off in full is a fact about that key, not about who is looking, and the
    # census further down has to see every leader the register groups under it:
    # a leader viewer holds only their OWN rows, so a census taken after the
    # scoping would report their whole unit as gone on the strength of the one
    # leader in it they can see. Widening the input cannot change any single
    # answer — `leader_match` resolves each (name, unit) pair on its own — it
    # only asks more of them.
    all_rows = rows
    lead_match = leader_match(
        db.query(RoleProfile).filter(RoleProfile.role == "leader").all(),
        {(r.leader, _unit_of(r)) for r in all_rows if r.leader},
    )

    def _leader_of(r):
        return lead_match.get((r.leader, _unit_of(r)))

    if role == "supervisor" and not sees_all:
        # Scope by the matched unit id, not name equality: the sheet name never
        # string-equals the JWT/Manager short canonical name (alphabet + patronymic
        # + spelling drift), which used to drop every row for supervisors.
        rows = [r for r in rows if _unit_of(r) == payload.get("role_id")]

    # A top-manager pinned to one plant (`factory_scope.viewer_unit_ids`,
    # 2026-11-26) reads that plant's units only — every layer below is cut by
    # the same set: sheet rows, bot days, orphan rows, the roster.
    plant = factory_scope.viewer_unit_ids(db, payload)
    plant_set = set(plant) if plant is not None else None
    if plant_set is not None:
        rows = [r for r in rows if _unit_of(r) in plant_set]

    # Every leader profile record that IS this viewer (see
    # `identity.viewer_leader_profile_ids`) — the set both halves of the
    # register scope by, so a person entered twice reads one history.
    my_pids: set[int] = set()

    if role == "leader" and not sees_all:
        # Scope a leader to their OWN rows by profile identity — from any of
        # their logins, and immune to the sheet's spelling of their name.
        # A row the register attributed to a profile is matched by id: any of
        # this person's own records counts, another person's never does. A row
        # it attributed to NO profile falls back to the name (see `_self_names`
        # above) — it belongs to nobody, so matching it by name takes it from
        # no one, and refusing it hid a leader from reports they filed
        # themselves.
        my_pid = identity.viewer_leader_profile_id(db, payload)
        my_pids = set(identity.viewer_leader_profile_ids(db, payload))
        me = _self_names(db, payload, my_pid)

        def _is_mine(r) -> bool:
            pid = (_leader_of(r) or {}).get("id")
            if not pid or not my_pids:
                return _names_viewer(r.leader, me)
            return pid in my_pids or _same_person(r.leader, me)

        rows = [r for r in rows if _is_mine(r)]

    sup_shift = {name: info["shift"] for name, info in sup_match.items()}

    def _shift_of(r):
        return sup_shift.get(_relabel(r.supervisor))

    meta = db.query(LeaderSyncMeta).filter_by(id=1).first()
    late = _late_map(db)
    # Days an admin took out of the results entirely. Loaded here, once, and
    # stamped per row: the client scores this feed, so a day it is not told
    # about is a day it counts.
    excl = leader_exclusions.load(db)
    # …and the leaders who stopped counting from a date on. Loaded beside the
    # day exclusions and stamped onto the SAME `excluded` field, because it is
    # the same arithmetic — the day leaves both sides of the average — and the
    # client already knows what an excluded row is. A second field would mean a
    # second denominator rule on the client, which is how two readings of one
    # ranking start disagreeing.
    cuts = leader_cutoffs.load(db)
    # Leaders with no cell in the загрузка who filed nothing since 1 October
    # (`services/leader_load.py`): they owe nothing from that day on. They
    # travel on the roster (`no_load_from`, folded by the client like a
    # cutoff) and into the census below through `census_cuts`; no row needs
    # stamping, because by definition they filed nothing from that day.
    load_free = leader_load.exempt_ids(db)
    census_cuts = leader_load.with_cuts(cuts, load_free)

    sheet_data = []
    # Every leader-day the two FILED layers account for. An exclusion whose key
    # is not in here has no row to carry it — `orphan_rows` builds one, because
    # the client drops a day from its denominator only when handed a row saying
    # so, and a day nobody filed already costs its leader a full slot.
    covered: set[str] = set()
    for r in rows:
        prof = _leader_of(r) or {}
        excl_key = leader_exclusions.key(prof.get("id"), r.leader, r.date)
        covered.add(excl_key)
        voided = _rejected(r.date, _shift_of(r), r.submitted_at)
        # An APPROVED request un-voids the day — it counts at its own score again
        # — but `late_state` survives on the row for good, so the dashboard can
        # keep flagging it as a late day. Opened, not laundered.
        req = late.get(_late_key(prof.get("id"), r.leader, r.date)) if voided else None
        opened = bool(req and req.status == "approved")
        sheet_data.append({
            # The form's submission id when we have it — unlike the row id it
            # survives the wipe-and-reload of every sheet refresh.
            "uid": r.submission_id or f"row-{r.id}",
            "source": "sheet",
            "date": r.date,
            "submitted_at": r.submitted_at.isoformat() if r.submitted_at else None,
            "supervisor": _relabel(r.supervisor),
            "shift": _shift_of(r),
            # Voided by the shift-1 submission window: the client still lists the
            # row (flagged) but scores the day as missed. Computed here, not on
            # the client, so every consumer of this feed reads one verdict.
            "rejected": voided and not opened,
            # Where the day sits in the open-it flow: null when the window never
            # touched it, else pending | approved | rejected. Distinct from the
            # `rejected` boolean above, which is only ever "does this day count".
            "late_state": req.status if req else ("void" if voided else None),
            "late_by": req.decided_by_name if opened else None,
            "late_at": req.decided_at.isoformat() if opened and req.decided_at else None,
            "late_reason": req.reason if req else None,
            # OUT of the results — not 0%, absent. Outranks `rejected`: an
            # exclusion is a person's explicit answer about this exact day and
            # the void is a rule about all of them, the same precedence
            # `LeaderDaySource` has over `merges()`.
            #
            # Two decisions land here and the DAY's own wins, for the same
            # reason: it names this exact night, while the cutoff is a rule
            # about every day after a date. `wire_in` is where that precedence
            # lives, shared with the day report's `wire_for`.
            "excluded": leader_exclusions.wire_in(
                excl, cuts, prof.get("id"), r.leader, r.date),
            # The PERSON: a stable profile id plus their canonical profile
            # name, so every spelling of one leader groups as one person.
            "leader_id": prof.get("id"),
            "leader": prof.get("name") or r.leader,
            "completion": float(r.completion or 0),
            "tasks": r.tasks or [],
        })

    # ── the bot layer (shift 2 only) ──────────────────────────────────────────
    # Scoped exactly like the sheet rows above. A bot day is keyed by profile
    # id and carries no name of its own, so there is nothing here to match
    # loosely — but it is keyed by ONE record of a person who may hold several,
    # which is why the scope is the viewer's whole record set rather than the
    # single id their token names. A viewer we cannot resolve to any leader
    # record still gets no bot rows: with no id there is nothing to ask for.
    bot_rows = []
    skip_bot = False
    bot_manager_id = None
    bot_leader_ids: list[int] | None = None
    if not sees_all:
        if role == "supervisor":
            bot_manager_id = payload.get("role_id")
        elif role == "leader":
            bot_leader_ids = sorted(my_pids)
            skip_bot = not bot_leader_ids
    if not skip_bot:
        bot_days = leader_bot.closed_days(db, manager_id=bot_manager_id, leader_id=bot_leader_ids)
        if plant_set is not None:
            bot_days = [d for d in bot_days if d.manager_id in plant_set]
        bot_rows = leader_bot.dashboard_rows(
            db,
            bot_days,
            sup_display=sup_display,
            # What the in-app camera recorded per shot is read by the day
            # report and the appeal page, which fetch their one report; no
            # reader of the register's rows looks at it.
            captures=False,
        )
        # The filing-window rule judges SHEET rows: a bot day is filed by being
        # closed, and the close is already refused once the window has shut. The
        # keys are set anyway so both layers hand the client one shape.
        for b in bot_rows:
            b["rejected"] = False
            b["late_state"] = None
            bot_key = leader_exclusions.key(b.get("leader_id"), None, b["date"])
            covered.add(bot_key)
            # The NAME goes in as well, unlike the exclusion key above: a bot
            # day can only ever carry a profile-keyed exclusion, but a CUTOFF
            # may have been written under a sheet spelling that never resolved,
            # and that leader can still hold bot days.
            b["excluded"] = leader_exclusions.wire_in(
                excl, cuts, b.get("leader_id"), b.get("leader"), b["date"],
                b.get("cell_id"))

    # A closed bot day REPLACES the sheet row for the same person and date —
    # the leader answered twice through two channels, and the bot is the live
    # one. Sheet rows the bot never covered stay as history.
    # A closed bot day displaces the sheet row for its (leader, date). On a
    # per-cell unit several bot rows share that pair — the sheet row is
    # displaced once, by all of them together, which is what «the bot is the
    # live layer for this day» means when the day is filed cell by cell.
    filed = {(b["leader_id"], b["date"]) for b in bot_rows}
    data = [r for r in sheet_data if (r["leader_id"], r["date"]) not in filed] + bot_rows

    # A THIRD kind of row: a day an admin excluded that neither layer ever
    # carried. It exists only because somebody recorded a decision about that
    # exact day — the register still invents nothing — and it is scoped exactly
    # as the filed layers are, because it moves the denominator: a viewer not
    # handed it would read a different mean for a leader than everyone else
    # reads for that same leader.
    # Named once because the cutoff maps further down are scoped by the very
    # same rule, and for the very same reason.
    manager_ids = ({payload.get("role_id")}
                   if role == "supervisor" and not sees_all else plant_set)
    leader_ids = my_pids if role == "leader" and not sees_all else None

    data += leader_exclusions.orphan_rows(
        db, excl, covered,
        sup_display=sup_display,
        manager_ids=manager_ids,
        leader_ids=leader_ids,
    )
    data.sort(key=lambda r: str(r["date"]), reverse=True)

    _apply_overlays(db, data, narrow=not sees_all)

    # What verification has done to each report, so the register can print the
    # state beside the score. Stamped on the row rather than fetched beside it
    # — the header's numbers and the table's rows then come out of one read and
    # cannot describe different sets.
    #
    # Served to EVERY viewer since the automatic regime shipped, not just
    # admins: a rejection now moves the score of the brigadir and the leader
    # reading this, and hiding the reason from the two people it costs would
    # leave them with a number that dropped for no visible cause. It stays one
    # aggregated query scoped to the dates already on screen.
    if not lite:
        ai_stats = leader_ai.stats_by_uid(
            db, {str(r["date"]) for r in data},
            uids=None if sees_all else {r["uid"] for r in data})
        for row in data:
            hit = ai_stats.get(row["uid"])
            if hit:
                row["ai"] = hit
            # LAST, after every overlay has stamped the source tasks: the wire
            # copy carries the count, not the links (see _wire_task). A bot
            # day's tasks were built for this request (`leader_bot.dashboard_rows`)
            # and nothing else holds them, so they are projected in place —
            # the same keys in the same order, without a copy per task.
            if row.get("source") == "bot":
                for t in row.get("tasks") or []:
                    t["photos"] = _photo_count(t.pop("photo", None))
            else:
                row["tasks"] = [_wire_task(t) for t in (row.get("tasks") or [])]

    # The per-cell floors and each leader's cells, for the roster below: on a
    # switched unit a leader owes one checklist PER CELL, and a "not filed" view
    # built on one-per-leader would understate exactly the units that changed.
    cell_floors = leader_cells.floors(db)
    roster_cells: dict[int, list] = {}
    if cell_floors:
        for c in (db.query(Cell)
                  .filter(Cell.leader_id.isnot(None))
                  .order_by(Cell.verifix_code).all()):
            roster_cells.setdefault(c.leader_id, []).append(c)

    # Who was SUPPOSED to file. The feed above answers "what was submitted", and
    # nothing on the platform answered "by whom, on a day where the answer was
    # nothing". Two readers need that now: the exclusions tab, which builds a
    # missing day from it, and the dashboard's SUPERVISOR ranking, whose unit
    # day is the mean over everyone who owed a checklist — a leader who filed
    # nothing leaves no row, so without this a unit where one of three leaders
    # filed read 100% on both columns. The supervisor spelling is `sup_display`,
    # the same one the rows carry, so a leader named here lands in the unit
    # bucket their filed days land in.
    #
    # **Scoped EXACTLY like the rows above**, and that is load-bearing rather
    # than merely tidy: the client counts a roster member with no row as a miss,
    # so a roster wider than the feed it is read against invents missing days
    # for people whose submissions this viewer was never handed. A supervisor
    # gets their own unit, a leader gets themselves, and everyone the row pass
    # leaves alone (admin, shift-manager, top-manager, a «see all» grantee) gets
    # the platform, exactly as before.
    by_unit = {m.id: m for m in managers}
    leader_profiles = (db.query(RoleProfile)
                       .filter(RoleProfile.role == "leader",
                               RoleProfile.manager_id.isnot(None))
                       .order_by(RoleProfile.name).all())

    # Every leader's units over time (`leader_follow`): a leader who moved
    # carries the spans, so neither brigadir owes their days from the other
    # side of the move. Empty for everybody who never moved.
    unit_moves = leader_follow.moves_by_leader(db)

    def _segments(p) -> list:
        return leader_follow.segments(p.manager_id, unit_moves.get(p.id))

    scoped_profiles = leader_profiles
    if role == "supervisor" and not sees_all:
        # …and a brigadir's roster keeps a leader who moved AWAY, so the span
        # they owed this unit travels with the rows they filed here.
        scoped_profiles = [p for p in leader_profiles
                           if p.manager_id == payload.get("role_id")
                           or any(sg["unit"] == payload.get("role_id")
                                  for sg in _segments(p))]
    elif role == "leader" and not sees_all:
        scoped_profiles = [p for p in leader_profiles if p.id in my_pids]
    elif plant_set is not None:
        scoped_profiles = [p for p in leader_profiles if p.manager_id in plant_set]

    is_admin = leaders_admin(db, payload)

    roster = []
    for p in scoped_profiles:
        unit = by_unit.get(p.manager_id)
        # An archived unit keeps its history and leaves every picker — a
        # leader nobody can file for is not a leader with missing days.
        if unit is None or unit.archived:
            continue
        # The decision that stopped this leader counting, if there is one.
        # Flattened onto the entry rather than nested, because the tab that
        # reads it renders three plain table columns and every other roster
        # field is flat. Only the admin tab WRITES one; the supervisor
        # ranking reads it to know which days a cut leader no longer owed.
        cut = (cuts.get(leader_cutoffs.person_key(p.id, None))
               or cuts.get(leader_cutoffs.person_key(None, p.name)))
        segs = [sg for sg in _segments(p) if sg["unit"] in by_unit]
        if role == "supervisor" and not sees_all:
            # A brigadir is handed only THEIR unit's span: their rows are their
            # unit's alone, so the other side of the move is no day of theirs.
            segs = [sg for sg in segs if sg["unit"] == payload.get("role_id")]
        roster.append({
            "id": p.id,
            "name": p.name,
            "manager_id": p.manager_id,
            # The leader's plant: Monitoring owes a plant's OWN task only to
            # that plant's leaders (`taskStats`).
            "factory_id": unit.factory_id,
            "supervisor": sup_display.get(p.manager_id) or unit.name,
            "shift": unit.shift,
            # Only for a leader who MOVED: the unit they counted in over time
            # (`from` inclusive, `to` exclusive, null = open), in the spelling
            # the rows carry — the client owes each unit only its own span.
            **({"units": [{"supervisor": sup_display.get(sg["unit"]) or by_unit[sg["unit"]].name,
                           "shift": by_unit[sg["unit"]].shift,
                           "from": sg["from"], "to": sg["to"]} for sg in segs]}
               if segs else {}),
            # What this leader OWES on a day their unit files per cell:
            # one checklist per cell, so «Topshirilmagan» counts the cells
            # they did not file rather than a single missing day. The floor
            # travels with it because the answer changes on that date and
            # the client scores whole periods — a leader owed one checklist
            # on Monday and three from Tuesday.
            "cell_from": cell_floors.get(p.manager_id) or None,
            "cells": [{"id": c.id, "code": c.verifix_code}
                      for c in roster_cells.get(p.id, [])],
            # Every cell of theirs ARCHIVED: from the day after the last
            # archive day they own no cell and, on a per-cell unit, owe
            # nothing (`cell_archive`) — the client folds it like `cell_from`
            # with no cells.
            "cells_gone_from": _cells_gone_from(roster_cells.get(p.id, [])),
            "cutoff": str(cut.from_date)[:10] if cut else None,
            # No cell in the загрузка and nothing filed since 1 October: from
            # this day on the leader owes nothing (`leader_load`). Not a
            # cutoff — nobody wrote it and nobody can lift it but the cells
            # register — so it is a field of its own the admin tab leaves be.
            "no_load_from": leader_load.FROM if p.id in load_free else None,
            # The first day this profile OWES (`leader_owes`: the claim / pick
            # day, the creation floor) — None: no floor. «9999-12-31» = nobody
            # claimed it yet. Folded on the client like a cutoff, the other way.
            "owes_from": leader_owes.iso(p),
            # The WHY and the WHO of the decision are the admin tab's own
            # columns. Every other reader needs only to know that this
            # leader stopped owing reports and from when: a free-text note
            # an admin wrote about a person is not something a ranking
            # needs in order to count days.
            "cutoff_reason": (cut.reason or "") if cut and is_admin else None,
            "cutoff_by": (cut.set_by or None) if cut and is_admin else None,
        })

    # A per-cell leader whose EVERY cell stood archived over a span a restore
    # later CLOSED owed nothing on those days (the server's own
    # `leader_cells.expected_days`), while `cells_gone_from` speaks only for an
    # archive still open — so each such day travels as a row of its own,
    # excluded and named, exactly as an unfiled excluded day does
    # (`leader_exclusions.orphan_rows`): the client already takes it off.
    gone = _gone_rows(roster, roster_cells, data)
    if gone:
        data += gone
        data.sort(key=lambda r: str(r["date"]), reverse=True)

    # ── who stopped counting, and from when ──────────────────────────────────
    # THE load-bearing half of the cutoff, and the one thing rows cannot carry.
    # Stamping `excluded` above only reaches days the leader FILED after their
    # cutoff; every day after it that nobody filed leaves no row anywhere, and
    # the client shrinks a denominator only when handed a row saying so. So the
    # DECISION itself travels — one entry per cut leader, not one per day — and
    # the client expands it over whichever window it happens to be scoring.
    #
    # Keyed by the DISPLAY NAME, because that is what `slotsBy` groups by: a
    # leader is `prof.name or r.leader` on every row, a unit is its sheet
    # spelling. Resolving a person from a name is the server's job; the client
    # must never do it twice and get two answers.

    # What the register actually groups under one key, taken over EVERY row and
    # not the viewer's slice (see `_leader_of` above). A "person" here is the
    # same identity a cutoff is keyed by — the profile where the sheet name
    # resolved to one, the raw spelling where it did not.
    name_people: dict[str, set[tuple[int | None, str | None]]] = {}
    # …and, per unit, every identity that ever filed in it with the NEWEST day it
    # did. That last date is what lets a leader who left long ago be left out of
    # the question below without leaving out the one who is still there.
    #
    # Sheet rows only, deliberately: a bot day is keyed by leader PROFILE, so
    # everybody who can file one is already on the unit's roster, while an
    # unlinked leader — the whole reason this census exists — can only ever
    # appear in the sheet layer.
    unit_filers: dict[int, dict[tuple[int | None, str | None], str]] = {}
    # …and every SPELLING that unit's rows print for it. `sup_display` is only
    # the most frequent one, and a sheet row carries its OWN (`_relabel`) while
    # a bot row adopts the majority — so a unit the form collected under two
    # names is genuinely two standings keys, and a cutoff written against the
    # majority alone left the other one counting.
    unit_labels: dict[int, set[str]] = {}
    for r in all_rows:
        prof = _leader_of(r) or {}
        who = (prof.get("id"), r.leader)
        label = prof.get("name") or r.leader
        if label:
            name_people.setdefault(label, set()).add(who)
        unit = _unit_of(r)
        if unit:
            # A row naming nobody is nobody: it can never carry a cutoff, so
            # counting it as a filer would make its unit permanently un-cuttable
            # for a reason no operator could see.
            if who[0] or who[1]:
                seen = unit_filers.setdefault(int(unit), {})
                d = str(r.date)[:10]
                if d > seen.get(who, ""):
                    seen[who] = d
            spelling = _relabel(r.supervisor)
            if spelling:
                unit_labels.setdefault(int(unit), set()).add(spelling)

    # The BOT layer's people too — `all_rows` above is the SHEET, and the client
    # groups leaders over the MERGED feed. A census taken off the sheet alone
    # misses every leader who files only in the bot, which on SHIFT 2 is all of
    # them: no `cutoffs` entry would be written for them at all, so the days they
    # filed after a cutoff would still be stamped row by row while the unfiled
    # ones — the whole reason the decision has to travel — went on counting. A
    # bot row is labelled `prof.name` (`leader_bot.dashboard_rows`), which is the
    # same key `name_people` is built on.
    #
    # `unit_filers` deliberately does NOT need this: a bot day is keyed by leader
    # PROFILE, so everybody who can file one is already on the unit's roster.
    bot_filed = {int(lid) for (lid,) in
                 db.query(LeaderTaskDay.leader_id)
                 .filter(LeaderTaskDay.leader_id.isnot(None),
                         LeaderTaskDay.closed_at.isnot(None)).distinct().all()}
    for p in leader_profiles:
        if p.id in bot_filed and p.name:
            name_people.setdefault(p.name, set()).add((p.id, p.name))

    # A display NAME leaves the results only when EVERY person the register
    # merges into it is cut — and then from the LAST of their floors.
    #
    # Both halves are load-bearing. `slotsBy` groups leaders by the name printed
    # on the row, and two profiles in two units may legitimately carry one name
    # (`RoleProfile` enforces uniqueness per unit, not per platform), so keying
    # this off the cutoff RECORD meant a decision about X shrank the denominator
    # of the row X shares with an uncut namesake Y: Y's missed days left the
    # average on the strength of a decision about somebody else. And the floor
    # has to be the last, not the first — between an earlier and a later floor
    # the key still has an active person filing under it.
    cut_leaders: dict[str, dict] = {}
    for name, people in name_people.items():
        recs = [leader_cutoffs.record(census_cuts, lid, nm) for lid, nm in people]
        if not recs or any(c is None for c in recs):
            continue
        # The reason and the author shown are the ones belonging to the floor
        # actually being applied — a different person's words against this date
        # is worse than none.
        src = max(recs, key=lambda c: str(c.from_date)[:10])
        cut_leaders[name] = {
            "from": str(src.from_date)[:10],
            "reason": src.reason or "",
            "by": src.set_by or None,
            "at": src.set_at.isoformat() if src.set_at else None,
        }

    # A UNIT leaves its own denominator only when EVERY leader it has is cut —
    # and then from the LAST of their floors, because the unit is only gone once
    # the last of them is. One leader of three leaving takes nothing away from
    # the unit: its day still stands on the two who file, which is what the
    # client's "a date with a real slot is not off" pass already says.
    #
    # Computed here and not on the client because it cannot be: the roster
    # served above is SCOPED to the viewer, and this census has to be taken
    # over every leader and every row — a leader viewer holding one row of
    # their unit must not read their whole unit as gone. It also folds in
    # `unit_filers` below, i.e. people who file but resolve to no profile at
    # all, whom no roster can see.
    unit_members: dict[int, list] = {}
    for p in leader_profiles:
        unit = by_unit.get(p.manager_id)
        if unit is None or unit.archived:
            continue
        unit_members.setdefault(int(p.manager_id), []).append(p)
    cut_units: dict[str, dict] = {}
    # Per UNIT first — an absent key is a unit still counting.
    unit_floor: dict[int, str] = {}
    for uid_, members in unit_members.items():
        floors = [leader_cutoffs.stopped_from(census_cuts, p.id, p.name) for p in members]
        if not floors or any(f is None for f in floors):
            continue
        frm = max(floors)
        # …and so is everybody the PROFILE TABLE does not carry who was still
        # filing here at that point. `unit_members` is the roster, and ~18% of
        # the register's leader names never resolve to a profile at all — a
        # leader who cannot be cut is also a leader the roster cannot see, so
        # the roster on its own declared a unit gone while an unlinked leader
        # went on working in it, and every day THEY missed then left the unit's
        # denominator.
        #
        # Only people whose LAST row falls on or after the roster's floor are
        # asked about: somebody who left years ago must not be able to block a
        # decision about today. Their own floors then raise the unit's, because
        # the unit is gone only once the last person in it is — which also makes
        # the check self-closing, since every row dated on or after the final
        # floor now belongs to somebody already cut by then.
        active = [who for who, last in unit_filers.get(uid_, {}).items()
                  if last >= frm]
        extra = [leader_cutoffs.record(census_cuts, lid, nm) for lid, nm in active]
        if any(c is None for c in extra):
            continue
        if extra:
            frm = max([frm] + [str(c.from_date)[:10] for c in extra])
        unit_floor[uid_] = frm

    # …and only THEN by label, because a label is what the client keys on and
    # two units can answer to one. Every spelling a unit's rows print is its own
    # standings key, so a cutoff written against `sup_display`'s majority alone
    # left the others counting — and where two units share a label (the
    # `Manager.name` fallback, which carries no unique constraint) the key is cut
    # only when BOTH are, from the later floor. The same "everybody merged into
    # this key" rule as `cut_leaders`, in the currency units are grouped by.
    label_units: dict[str, set[int]] = {}
    for uid_ in unit_members:
        labels = set(unit_labels.get(uid_, ()))
        head = sup_display.get(uid_) or (by_unit[uid_].name if uid_ in by_unit else None)
        if head:
            labels.add(head)
        for label in labels:
            label_units.setdefault(label, set()).add(uid_)

    for label, uids in label_units.items():
        floors = [unit_floor.get(u) for u in uids]
        if not floors or any(f is None for f in floors):
            continue
        cut_units[label] = {"from": max(floors)}

    # Scoped to the keys this viewer's own rows carry. A cutoff is only ever
    # applied to a standings key, and the client builds those keys from the rows
    # in this payload — so a key the payload does not contain can move no number
    # and is a name the viewer must not be handed. Replaces the per-record
    # profile/unit filtering the two loops above used to do, which asked about
    # the DECISION's unit where the question is about the ROW's.
    if not sees_all and role in ("supervisor", "leader"):
        seen_names = {r.get("leader") for r in data if r.get("leader")}
        seen_units = {r.get("supervisor") for r in data if r.get("supervisor")}
        cut_leaders = {k: v for k, v in cut_leaders.items() if k in seen_names}
        cut_units = {k: v for k, v in cut_units.items() if k in seen_units}

    if lite:
        return {
            "data": data,
            "roster": roster,
            "cutoffs": cut_leaders,
            "cutUnits": cut_units,
            # Every unit's label — the spelling its rows and roster entries
            # carry, `sup_display` first exactly as the roster reads it — and
            # its shift, so the pool can name a brigadir's own unit even when
            # none of its leaders is on the roster.
            "_units": {int(m.id): (sup_display.get(m.id) or m.name, m.shift)
                       for m in managers},
        }

    return {
        "role": role,
        "last_synced": meta.last_synced.isoformat() if meta and meta.last_synced else None,
        "data": data,
        "roster": roster,
        # Leaders (and whole units) whose results stopped counting from a date
        # on. One entry per DECISION, expanded by the client over whichever
        # window it is scoring — see the block that builds them.
        "cutoffs": cut_leaders,
        "cutUnits": cut_units,
        # Whether this viewer can act in the open-a-day flow at all. The client
        # shows the «Late reports» tab off these, so authority is never a guess
        # made from the role string on the client.
        "can_request_late": role == "supervisor" or _may_decide(db, payload),
        "can_decide_late": _may_decide(db, payload),
    }


# ── «Mening o'rnim»: where the viewer stands ─────────────────────────────────
# A leader and a brigadir are handed only their own rows by the register, so
# the board that would tell them their place is the one board they cannot read.
# This is the pool that board is built from — every leader-day of the period,
# the roster and the two cutoff maps — with every PERSON and every UNIT renamed
# by an opaque code that is drawn afresh on every request. The client runs it
# through the very functions the board is scored with (`boardScores` +
# `rankPlaces` in Leaders.jsx), so the place a leader is told is the place an
# admin reads off the board for the same scope and window. The only codes named
# back to the viewer are their own (`me`).
#
# What never travels: a name, a unit's name, a task, a proof, a report id, an
# exclusion's reason or author. What does: each leader-day's score and flags,
# because a ranking cannot be computed from less — and a ranking computed a
# second time in Python would be a second rule that drifts from the board.

_STANDING_TTL = 60.0              # seconds one unscoped build is fresh
_STANDING_STALE = 3 * 3600.0      # …and how long it still answers while a new one is made
_STANDING_WARM_S = 45.0           # a fresh process builds one this long after it starts
_standing_lock = threading.Lock()
_standing_build = threading.Lock()
_standing_cache: dict = {"at": 0.0, "pool": None}
_ISO_DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_TOK_DROP = re.compile(r"[ʻʼ'`‘’]")
_TOK_SPLIT = re.compile(r"[^a-z0-9]+")


def _standing_cached() -> tuple[dict | None, float]:
    """The last pool built and its age in seconds (inf when there is none)."""
    with _standing_lock:
        pool = _standing_cache["pool"]
        age = monotonic() - _standing_cache["at"] if pool is not None else float("inf")
    return pool, age


def _standing_fresh() -> dict | None:
    pool, age = _standing_cached()
    return pool if age < _STANDING_TTL else None


def _standing_refresh() -> None:
    """Build a new pool on a thread of its own, unless one is being built."""
    if not _standing_build.acquire(blocking=False):
        return

    def run():
        try:
            if _standing_fresh() is None:
                with SessionLocal() as db:
                    _store_standing(_build_standing(db))
        except Exception:
            logger.exception("standing pool: background rebuild failed")
        finally:
            _standing_build.release()

    try:
        threading.Thread(target=run, name="standing-pool", daemon=True).start()
    except Exception:
        _standing_build.release()
        logger.exception("standing pool: could not start the background rebuild")


def warm_standing() -> None:
    """Build the pool in the background shortly after the process starts, so
    the first «Mening o'rnim» after a deploy does not wait for it (4.8 s in the
    9 Oct «Server was slow» DM). Late enough to stay out of the boot's way.

    The unscoped register is warmed the same way, once the pool is in — one
    heavy build at a time — so the first Monitoring after a deploy is served a
    kept build (7.4 s, «none kept yet», in the 19 Oct DM)."""
    def later():
        _sleep(_STANDING_WARM_S)
        if _standing_fresh() is None:
            _standing_refresh()
        with _standing_build:          # waits out the pool's own build
            pass
        try:
            leader_register.warm(_build_shared)
        except Exception:
            logger.exception("leader register: warm-up failed")
    threading.Thread(target=later, name="standing-warm", daemon=True).start()


def _standing_pool(db: Session) -> dict:
    """The unscoped register, cut down to what a ranking reads.

    One build answers every leader and brigadir: the pool is the same for all
    of them — who is asking decides only which codes are theirs. It is fresh
    for a minute; after that the request still answers AT ONCE from the last
    build (up to `_STANDING_STALE` old) while a new one is made on a thread of
    its own. A build is the whole checklist history (~5 s on production), and
    with a plain one-minute expiry somebody paid it every minute — nine of the
    slow requests in the 8 Oct 2026 «Server was slow» report were this, at a
    median of 5.1 s, for a place that moves once a day. The process builds one
    shortly after it starts (`warm_standing`) and a stored one answers for
    `_STANDING_STALE` (3 h), so only a request after three quiet hours, or in
    the first minute of a process, waits for a build; the build lock makes a
    second such caller wait for that one's answer."""
    pool, age = _standing_cached()
    if pool is not None and age < _STANDING_TTL:
        return pool
    if pool is not None and age < _STANDING_STALE:
        _standing_refresh()
        return pool
    with _standing_build:
        pool = _standing_fresh()
        if pool is not None:
            return pool
        pool = _build_standing(db)
        _store_standing(pool)
        return pool


def _store_standing(pool: dict) -> None:
    with _standing_lock:
        _standing_cache["pool"] = pool
        _standing_cache["at"] = monotonic()


def _build_standing(db: Session) -> dict:
    # No role, so nothing in the builder reads as a viewer: no scoping pass
    # runs (`sees_all`), and no admin-only field (a cutoff's reason and
    # author) is filled in. The collector paused, as for the register's own
    # build (`gc_pause`).
    with gc_pause.paused():
        return _standing_from(_leaders_feed(db, {"role": None}, True, lite=True))


def _standing_from(feed: dict) -> dict:
    """The pool a ranking reads, cut from an unscoped `lite` feed."""
    rows, filed = [], set()
    for r in feed["data"]:
        leader = r.get("leader") or ""
        if leader and not r.get("missing"):
            filed.add(leader)
        ex = r.get("excluded")
        rows.append((
            str(r["date"])[:10],
            leader,
            1 if r.get("leader_id") else 0,
            r.get("supervisor") or "",
            r.get("shift"),
            float(r.get("completion") or 0),
            # 1 = this day was excluded, 2 = the leader's cutoff reached
            # it — `slotsBy` treats the two differently.
            (2 if ex.get("cutoff") else 1) if ex else 0,
            1 if r.get("rejected") else 0,
            1 if r.get("missing") else 0,
        ))
    return {
        "rows": rows,
        "filed": filed,
        "roster": [(p["id"], p["name"], p["supervisor"], p["shift"],
                    p["cutoff"], p["cell_from"], len(p["cells"]),
                    p.get("no_load_from"), p.get("cells_gone_from"), p.get("owes_from"),
                    # A moved leader's units over time — [unit, shift, from, to]
                    # (`leader_follow`); None for everybody who never moved.
                    [(u["supervisor"], u["shift"], u["from"], u["to"]) for u in p["units"]]
                    if p.get("units") else None)
                   for p in feed["roster"]],
        "cutoffs": {k: v["from"] for k, v in feed["cutoffs"].items()},
        "cutUnits": {k: v["from"] for k, v in feed["cutUnits"].items()},
        "units": feed["_units"],
    }


def _name_toks(name: str) -> list[str]:
    """The words a name is compared by — the twin of `nameToks` in Leaders.jsx:
    Uzbek Latin, lower case, apostrophes dropped. The codes keep this word
    structure because `rosterFold` on the client matches an unlinked sheet
    spelling to a profile by its first two words; a code per whole name would
    quietly change who the board counts as having filed nothing."""
    s = _TOK_DROP.sub("", (transliterate(name, "uz") or "").lower())
    return [t for t in _TOK_SPLIT.split(s) if t]


def _pool_codes(names: set, units: set) -> tuple[dict, dict]:
    """Fresh opaque codes for every person and unit in the pool.

    A person becomes one code per WORD of their name (`w…`, shared wherever two
    names share a word) plus a code of their own (`p…`), so two spellings of
    one name stay two keys, exactly as they are on the board. Drawn in a random
    order on every call, so neither a code nor its position says anything about
    the name behind it, and two responses cannot be joined into one history.
    «N/A» and blanks are the page's own "nobody" and pass through unchanged."""
    rnd = random.SystemRandom()
    people = [n for n in names if n and n != "N/A"]
    words = list({t for n in people for t in _name_toks(n)})
    rnd.shuffle(words)
    word = {t: f"w{i:x}" for i, t in enumerate(words)}
    rnd.shuffle(people)
    name_of = {n: " ".join([word[t] for t in _name_toks(n)] + [f"p{i:x}"])
               for i, n in enumerate(people)}
    labels = [u for u in units if u and u != "N/A"]
    rnd.shuffle(labels)
    unit_of = {u: f"u{i:x}" for i, u in enumerate(labels)}
    return name_of, unit_of


@router.get("/leaders/standing")
def get_standing(
    date_from: str = Query(..., alias="from"),
    date_to: str = Query(..., alias="to"),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("leaders")),
):
    """The viewer's own place — a leader in their unit, their shift and the
    whole platform; a brigadir's unit in its shift and the whole platform.
    See the block above for what the pool carries and why."""
    role = payload.get("role")
    if role not in ("leader", "supervisor"):
        raise HTTPException(403, "Only a leader or a brigadir has a place of their own")
    if not (_ISO_DAY.match(date_from or "") and _ISO_DAY.match(date_to or "")):
        raise HTTPException(400, "from and to must be YYYY-MM-DD")
    if date_from > date_to:
        date_from, date_to = date_to, date_from
    pool = _standing_pool(db)

    # Who is asking, in the currency the pool is keyed by: a leader is their
    # profile's name (what every row of theirs is grouped under), a brigadir is
    # their unit's label. The roster answers both of a leader's scopes; a
    # leader whose unit is archived has none, and is still placed overall.
    me_name = me_unit = me_shift = None
    if role == "leader":
        pid = identity.viewer_leader_profile_id(db, payload)
        entry = next((p for p in pool["roster"] if p[0] == pid), None) if pid else None
        if entry:
            me_name, me_unit, me_shift = entry[1], entry[2], entry[3]
        elif pid:
            prof = db.get(RoleProfile, pid)
            me_name = prof.name if prof else None
    else:
        try:
            unit = pool["units"].get(int(payload.get("role_id")))
        except (TypeError, ValueError):
            unit = None
        if unit:
            me_unit, me_shift = unit

    rows = [r for r in pool["rows"] if date_from <= r[0] <= date_to]
    roster = list(pool["roster"])
    names = ({r[1] for r in rows} | {p[1] for p in roster}
             | set(pool["cutoffs"]) | ({me_name} if me_name else set()))
    units = ({r[3] for r in rows} | {p[2] for p in roster}
             | {u[0] for p in roster if len(p) > 10 and p[10] for u in p[10]}
             | set(pool["cutUnits"]) | ({me_unit} if me_unit else set()))
    name_of, unit_of = _pool_codes(names, units)
    # The register's order is by date and, within the roster, by NAME — an
    # order that would outlive the codes, so neither list keeps it.
    rnd = random.SystemRandom()
    rnd.shuffle(rows)
    rnd.shuffle(roster)

    return _json_response({
        "me": {
            "kind": "leader" if role == "leader" else "unit",
            # The standings key to look for: a leader's code, or the unit's.
            "key": (name_of.get(me_name) if role == "leader" else unit_of.get(me_unit)),
            "unit": unit_of.get(me_unit),
            "shift": me_shift,
        },
        # [date, leader, linked-to-a-profile, unit, shift, completion,
        #  excluded (0 · 1 day · 2 cutoff), voided, missing]
        "rows": [[r[0], name_of.get(r[1], r[1]), r[2], unit_of.get(r[3], r[3]),
                  r[4], r[5], r[6], r[7], r[8]] for r in rows],
        # [name, unit, shift, cutoff, cell_from, cells owned, filed anything,
        #  owes nothing from (no cell in the загрузка — `leader_load`),
        #  every cell archived from (`cell_archive`), owes from,
        #  a moved leader's units over time [[unit, shift, from, to]…]]
        "roster": [[name_of.get(p[1], p[1]), unit_of.get(p[2], p[2]), p[3],
                    p[4], p[5], p[6], 1 if p[1] in pool["filed"] else 0, p[7],
                    p[8] if len(p) > 8 else None,
                    p[9] if len(p) > 9 else None,
                    [[unit_of.get(u[0], u[0]), u[1], u[2], u[3]] for u in p[10]]
                    if len(p) > 10 and p[10] else None]
                   for p in roster],
        "cutoffs": {name_of.get(k, k): {"from": v} for k, v in pool["cutoffs"].items()},
        "cutUnits": {unit_of.get(k, k): {"from": v} for k, v in pool["cutUnits"].items()},
    })


def _apply_overlays(db: Session, data: list[dict], narrow: bool = True) -> None:
    """Make every human ruling change the number it judged, in place.

    Two overlays, one pass. An upheld AI flag has to cost the day its points,
    or the whole review loop is theatre — the admin rules on a photo and the
    leaderboard goes on showing the score the fake earned. And an admin's own
    done/not-done ruling (LeaderTaskOverride, set from the detail modal) has to
    move the same number the same way. Neither source can be written back (the
    leaders sheet is wipe-and-reloaded, a closed bot day is immutable), so both
    are applied here, at read time, every time.

    The rule is a DELTA, not a re-derivation: a report nobody ruled on is left
    byte-for-byte as it was, and a ruling moves exactly that task's share of
    its own answered weight. Re-deriving every completion from the task list
    would silently restate the sheet's own arithmetic for thousands of rows
    that nobody ruled on.

    Where both overlays hit one task, the admin override wins — it is the
    explicit human statement of the task's state, and printing «AI dalili rad
    etildi» beside an admin's «done» would be a contradiction on screen.

    Deliberately AFTER the merge and sort, so it sees the rows the client will
    actually score — a sheet row a bot day replaced must not be penalised for a
    verdict on a task nobody ends up reading.
    """
    dates = {str(r["date"]) for r in data}
    # `narrow`: read only THESE rows' verdicts — a unit's register, one day
    # report. The whole register (a «see all» build) reads every date anyway.
    rejected = leader_ai.rejected_by_uid(
        db, dates, uids={r["uid"] for r in data} if narrow else None)
    overrides: dict[str, dict[int, LeaderTaskOverride]] = {}
    if dates:
        for o in (db.query(LeaderTaskOverride)
                  .filter(LeaderTaskOverride.date.in_(dates)).all()):
            overrides.setdefault(o.uid, {})[o.task_id] = o
    if not rejected and not overrides:
        return
    base = leader_ai.task_weights(db)
    # A bot day of a unit whose weight of a task was changed from a day on
    # (`leader_rule_eras.date_weight`) is ruled on at the weight it was asked at.
    dated = leader_rule_eras.unit_weights(db)
    unit_of: dict[str, int] = {}
    if dated:
        first = min(f for hist in dated.values() for f, _w in hist)
        ids = [int(u[4:]) for u in {r["uid"] for r in data if str(r["date"])[:10] >= first
                                    and (r["uid"] in rejected or r["uid"] in overrides)}
               if u.startswith("bot-") and u[4:].isdigit()]
        for k in range(0, len(ids), 1000):
            unit_of.update({f"bot-{i}": mid for i, mid in db.query(
                LeaderTaskDay.id, LeaderTaskDay.manager_id)
                .filter(LeaderTaskDay.id.in_(ids[k:k + 1000])).all()})

    for row in data:
        weights = base
        mid = unit_of.get(row["uid"])
        if mid is not None:
            own = {tid: w for (m, tid), hist in dated.items() if m == mid
                   for f, w in hist if str(row["date"])[:10] >= f}
            weights = {**base, **own} if own else base
        hit = rejected.get(row["uid"]) or set()
        ovs = overrides.get(row["uid"]) or {}
        if not hit and not ovs:
            continue
        tasks = row.get("tasks") or []
        # Denominator = the weight this report actually put in front of the
        # leader. A question the form never asked (`answered: False`) was never
        # theirs to fail, so it cannot dilute the penalty either.
        total = sum(weights.get(int(t.get("id") or 0), 0)
                    for t in tasks if t.get("answered") is not False)
        if total <= 0:
            continue
        delta = 0
        for t in tasks:
            tid = int(t.get("id") or 0)
            ov = ovs.get(tid)
            # An unasked question was never the leader's to pass or fail, so it
            # is not the admin's to rule on either — the modal offers no control
            # there, and a stray API call must not mint weight out of thin air.
            if ov is not None and t.get("answered") is not False:
                # Stamped on the row so the modal can show the ruling, who made
                # it and when — to the leader too, whose score it just moved.
                t["admin_done"] = bool(ov.done)
                t["admin_by"] = ov.set_by
                t["admin_at"] = ov.set_at.isoformat() if ov.set_at else None
                if ov.done and not t.get("done"):
                    delta += weights.get(tid, 0)
                elif not ov.done and t.get("done"):
                    delta -= weights.get(tid, 0)
                continue    # the override supersedes the AI ruling for this task
            if tid not in hit:
                continue
            # Flagged on the row itself so the detail modal can say WHY the task
            # reads as failed while the leader's own answer still says «Ha».
            t["ai_rejected"] = True
            # Only a task that was counting as done has anything to take away.
            if t.get("done"):
                delta -= weights.get(tid, 0)
        if delta:
            row["completion"] = min(100.0, max(0.0, row["completion"] + delta / total * 100))


def build_report_row(db: Session, uid: str, *,
                     allow_open: bool = False) -> dict | None:
    """ONE report, shaped exactly as `/api/leaders` ships it — same matchers,
    same window verdict, same overlays, same keys. None when the uid names
    nothing (a deleted bot day, a sheet row the register no longer carries).

    `allow_open` serves a bot day that has NOT closed yet — which is otherwise
    None, because an open day is a leader mid-checklist and not a submission.
    Only three readers pass it, all for one reason: on a unit that submits task
    by task, a task is reviewed minutes after it is submitted while its DAY runs
    on until evening, and from 2026-09-28 the leader may object to that verdict
    right away (the «Chek-list» tab). The objection endpoint, the appeal chat's
    evidence and the photo scope behind it must therefore be able to read the
    day the objection is about. The report PAGE, the DMs, the digests and the
    register never pass it: an unfinished day has no score to print.

    The day-report page and the report DM both read the day through this, so a
    score can never differ between the register, the page and the message. The
    alternative — re-deriving a completion in the notifier — is how three
    surfaces end up printing three numbers for one day, which is exactly the
    thing this feature exists to avoid.

    Narrowed to one row rather than reusing get_leaders(): the matchers are
    fuzzy and cost real time over the whole table, and `queue_report` already
    matches a single row this way.
    """
    uid = str(uid or "").strip()
    if not uid:
        return None

    if uid.startswith("bot-"):
        try:
            day_id = int(uid[4:])
        except ValueError:
            return None
        day = db.query(LeaderTaskDay).filter_by(id=day_id).first()
        if day is None or (day.closed_at is None and not allow_open):
            return None
        rows = leader_bot.dashboard_rows(db, [day])
        if not rows:
            return None
        row = rows[0]
        row["rejected"] = False
        row["late_state"] = None
        # dashboard_rows names the unit; the scope check needs its id.
        row["manager_id"] = day.manager_id
        row["raw_completion"] = row["completion"]
        _apply_overlays(db, [row])
        return row

    q = db.query(LeaderChecklist)
    src = (q.filter_by(id=int(uid[4:])).first()
           if uid.startswith("row-") and uid[4:].isdigit()
           else q.filter_by(submission_id=uid).first())
    if src is None:
        return None

    name = _relabel(src.supervisor)
    info = (supervisor_match(db.query(Manager).all(), {name}) or {}).get(name) or {}
    prof = {}
    if src.leader:
        prof = (leader_match(
            db.query(RoleProfile).filter(RoleProfile.role == "leader").all(),
            {(src.leader, info.get("id"))},
        ) or {}).get((src.leader, info.get("id"))) or {}

    shift = info.get("shift")
    voided = _rejected(src.date, shift, src.submitted_at)
    req = None
    if voided:
        req = _late_map(db).get(_late_key(prof.get("id"), src.leader, src.date))
    opened = bool(req and req.status == "approved")

    row = {
        "uid": leader_ai.row_uid(src),
        "source": "sheet",
        "date": src.date,
        "submitted_at": src.submitted_at.isoformat() if src.submitted_at else None,
        "supervisor": name,
        "manager_id": info.get("id"),
        "shift": shift,
        "rejected": voided and not opened,
        "late_state": req.status if req else ("void" if voided else None),
        "late_by": req.decided_by_name if opened else None,
        "late_reason": req.reason if req else None,
        "leader_id": prof.get("id"),
        "leader": prof.get("name") or src.leader,
        "completion": float(src.completion or 0),
        "tasks": src.tasks or [],
    }
    # What the leader's own answers added up to, before any overlay moved it.
    # The page and the DM both print the pair — a score that dropped without
    # showing what it dropped from reads as an error, not a verdict.
    row["raw_completion"] = row["completion"]
    _apply_overlays(db, [row])
    return row


def report_scope_ok(db: Session, payload: dict, row: dict) -> bool:
    """May this viewer read this one report? Mirrors the row scoping in
    `get_leaders` exactly — admins, shift- and top-managers see every report,
    a supervisor their own unit's, a leader their own, a guest whatever the
    page shows them.

    The day report is reachable straight from a Telegram DM, so it is
    auth-only rather than page-gated (like `/cells/:id`): a brigadir who was
    never granted the `/leaders` page still has to be able to open the report
    about their own unit that the bot just sent them. Authority to READ is the
    row scope; authority to ACT is checked separately.
    """
    role = payload.get("role")
    plant = factory_scope.viewer_unit_ids(db, payload)
    if plant is not None:       # a top-manager pinned to one plant (2026-11-26)
        return row.get("manager_id") in set(plant)
    if role in ("admin", "shift-manager", "top-manager"):
        return True
    if page_scope_is_all(db, payload, "leaders"):
        return True
    if role == "guest":
        # A guest has no unit and no rows of their own, so `get_leaders` scopes
        # nothing for them: holding the page IS the whole scope, and a guest
        # who was given it reads the register whole — rows, photos, verdicts.
        # Without this clause the same guest could open every row in the table
        # and none of the day reports (or verdicts) behind them. A guest with
        # no page grant still reads nothing here.
        return page_allowed(db, payload, "leaders")
    if role == "supervisor":
        return row.get("manager_id") is not None and \
            row.get("manager_id") == payload.get("role_id")
    if role == "leader":
        # The SAME three-way rule as get_leaders, and it has to stay the same
        # three-way rule: this door opens exactly what that page lists, or a
        # report the leader can see turns into a 404 the moment they tap it.
        # Profile id decides a row the register resolved; the fuzzy name test
        # only ever reaches a row resolved to nobody; `_same_person` (surname
        # and first name folding identically) joins a row the register gave to
        # this person's other profile. What is still refused is what always
        # was: a row belonging to a profile whose person is somebody else.
        my_pid = identity.viewer_leader_profile_id(db, payload)
        my_pids = set(identity.viewer_leader_profile_ids(db, payload))
        me = _self_names(db, payload, my_pid)
        pid = row.get("leader_id")
        if not pid or not my_pids:
            return _names_viewer(row.get("leader"), me)
        return pid in my_pids or _same_person(row.get("leader"), me)
    return False


# ── the day report (one leader, one day, every verdict) ──────────────────────
# Reached from the Telegram DM the automatic regime sends, so it is AUTH-ONLY
# and row-scoped rather than page-gated: the brigadir being told their unit's
# score is often someone no admin ever granted the /leaders page to, and a
# notification that lands on a "no access" screen is worse than no
# notification. Reading is the row scope; acting is checked per action below.

@router.get("/leaders/report/{uid}")
def get_day_report(
    uid: str,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_auth),
):
    row = leader_reports.day_report(db, uid)
    if row is None:
        raise HTTPException(status_code=404, detail="No such report")
    if not report_scope_ok(db, payload, {
        "manager_id": row["managerId"], "leader_id": row["leaderId"],
        "leader": row["leader"],
    }):
        # 404, not 403: a supervisor probing ids must not learn which ones name
        # a real report in another unit.
        raise HTTPException(status_code=404, detail="No such report")

    if _la_hides(payload):
        _la_hide(row)
    return _stamp_report_rights(db, payload, row)


def unit_scope_ok(db: Session, payload: dict, manager_id: int | None) -> bool:
    """May this viewer read one UNIT's day — every leader of it at once?

    `report_scope_ok` for a whole unit, with one difference: a LEADER may not.
    A leader's register is their own rows, and the unit page sets every
    colleague's score beside theirs; reading that is the brigadir's view,
    whatever the single day report above lets a leader open about themselves.
    """
    role = payload.get("role")
    plant = factory_scope.viewer_unit_ids(db, payload)
    if plant is not None:       # a top-manager pinned to one plant (2026-11-26)
        return manager_id is not None and int(manager_id) in set(plant)
    if role in ("admin", "shift-manager", "top-manager"):
        return True
    if page_scope_is_all(db, payload, "leaders"):
        return True
    if role == "guest":
        return page_allowed(db, payload, "leaders")
    if role == "supervisor":
        return (manager_id is not None
                and int(payload.get("role_id") or 0) == int(manager_id))
    return False


# ── the unit's day (every leader of one brigadir, one day) ───────────────────
# Where the brigadir's day digest lands (`services/leader_unit_report.py`).
# Auth-only and scoped for the reason the day report is: the brigadir it was
# DMed to is often somebody nobody granted the /leaders page to.

@router.get("/leaders/report/{uid}/staff-list")
def get_report_staff_list(
    uid: str,
    task: int | None = None,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_auth),
):
    """The «Ish grafigi» list(s) a task-#11 automatic verdict on this report
    judged — as they stood at the check and as they stand now, one row per
    worker (`leader_auto.staff_list_snapshot`). Row-scoped exactly as the
    report is; 404 for a report the viewer may not read and for a day with no
    such verdict, so an id cannot be probed."""
    from app.services import leader_auto
    row = build_report_row(db, uid, allow_open=True)
    if row is None or not report_scope_ok(db, payload, row):
        raise HTTPException(status_code=404, detail="No such report")
    snap = leader_auto.staff_list_snapshot(db, uid, task)
    if snap is None:
        raise HTTPException(status_code=404, detail="No staff-list check on this report")
    return snap


@router.get("/leaders/unit-report/{manager_id}/{day}")
def get_unit_report(
    manager_id: int,
    day: str,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_auth),
):
    try:
        day = datetime.strptime(day, "%Y-%m-%d").strftime("%Y-%m-%d")
    except ValueError:
        raise HTTPException(status_code=404, detail="No such report")
    # 404, not 403, out of scope too: a supervisor probing unit ids must not
    # learn which ones exist.
    if not unit_scope_ok(db, payload, manager_id):
        raise HTTPException(status_code=404, detail="No such report")
    rep = leader_unit_report.build(db, manager_id, day)
    if rep is None:
        raise HTTPException(status_code=404, detail="No such report")
    return rep


def _stamp_report_rights(db: Session, payload: dict, row: dict) -> dict:
    """What THIS viewer may do on this report — stamped in one place, because
    the page draws its buttons from it and the endpoints re-check the same
    rules. Two spellings would grow a button that answers 403.

    `canAct` is per TASK, not per page: which of the chain's two rulings is
    available depends on the stage that objection is actually at, and the page
    must never offer the other one.
    """
    role = payload.get("role")
    # Objecting is the LEADER's door first — `_may_dispute_for`, not the
    # late-DAY flow's `_may_request_for`, which answers a different question
    # about a different table. A day before `leader_dispute.APPEALS_FROM` offers
    # no button at all: `file_dispute` refuses it, and a button that answers
    # 409 is worse than none.
    row["canDispute"] = (_may_dispute_for(db, payload, row)
                         and leader_dispute.appealable(row.get("date")))
    sup_ok = leaders_admin(db, payload) or (
        role == "supervisor" and row.get("managerId") is not None
        and payload.get("role_id") == row["managerId"])
    adm_ok = _may_decide(db, payload)
    row["canSupervise"] = sup_ok
    row["canDecide"] = adm_ok
    row["viewerRole"] = role
    for t in (row.get("tasks") or []):
        d = t.get("dispute")
        if not d:
            continue
        # Stage 1 is answered against the OBJECTION's own unit, never the
        # report's. They are the same value at filing time, but a sheet report
        # re-resolves `managerId` on every read from a supervisor name the next
        # Refresh may respell — and `_dispute_stage_rights`, which the write
        # re-checks, reads the row. Two sources here is a button that 403s.
        d_sup = adm_ok or (
            role == "supervisor" and d.get("managerId") is not None
            and int(payload.get("role_id") or 0) == int(d["managerId"]))
        d["canAct"] = bool(
            (d.get("status") == leader_dispute.SUPERVISOR and d_sup)
            or (d.get("status") == leader_dispute.ADMIN and adm_ok))
    return row


def _may_dispute_for(db: Session, payload: dict, report: dict) -> bool:
    """Who may OBJECT to an automatic rejection on this report.

    The leader the verdict judged, their unit's brigadir, or an admin — the
    three people the chain is built out of, and nobody else. A "see all" page
    grant deliberately does NOT widen it: it widens reading, never authority.

    The LEADER is the point of the whole flow — they read the verdict on their
    own day report and are the only person who was there — but the brigadir
    keeps the door they already had, because about 18% of leader rows never
    resolve to a profile (`leader-register-unlinked-rows`) and for those
    leaders the brigadir is the only person who can raise the objection at all.
    Where they file it lands is decided by `leader_dispute.entry_stage`, not by
    this predicate: a supervisor's own filing is their uplift.

    Deliberately NOT `_may_request_for`, which answers the same question for
    opening a voided DAY. Two flows that happen to agree today are two flows.
    """
    role = payload.get("role")
    if leaders_admin(db, payload):
        return True
    if role == "supervisor":
        return (report.get("managerId") is not None
                and payload.get("role_id") == report["managerId"])
    if role == "leader":
        lid = report.get("leaderId")
        return bool(lid) and int(lid) in set(
            identity.viewer_leader_profile_ids(db, payload) or [])
    return False


def _dispute_stage_rights(db: Session, payload: dict, d: LeaderAiDispute) -> tuple[bool, bool]:
    """(may rule at stage 1, may rule at stage 2) for this caller on this row.

    Authority is per ROW, not per page: a brigadir owns their own unit's
    objections and nobody else's, and only an admin can put a point back. The
    same shape — and the same reason — as `_lp_stage_rights` next door: a
    supervisor holding the leaders page at scope «all» is served every unit's
    rows, and "you are a brigadir" is not "you are THIS unit's brigadir".
    «Lider nazorati — admin» rules both stages, as an admin does.
    """
    if leaders_admin(db, payload):
        return True, True
    is_sup = (payload.get("role") == "supervisor"
              and d.manager_id is not None
              and int(payload.get("role_id") or 0) == int(d.manager_id))
    return is_sup, False


async def appeal_body(request: Request) -> dict:
    """The body of an appeal write, whichever shape it came in.

    The chat composer posts multipart (its text plus any files); a tab still
    open on an older bundle posts JSON. Parsed HERE, in an async dependency, so
    the endpoints themselves stay sync — they send Telegram messages and relay
    files, and on the single uvicorn worker a blocking call inside an `async
    def` would stall every other request for as long as it took.

    Files are returned as the UploadFile objects themselves (spooled to disk by
    Starlette past 1 MB), never read into memory here: `relay_uploads` reads
    them one at a time, so ten 20 MB files never sit in RAM at once.
    """
    ct = (request.headers.get("content-type") or "").lower()
    if ct.startswith("multipart/form-data"):
        form = await request.form(max_files=leader_appeal_chat.MAX_FILES + 5,
                                  max_fields=50)
        fields: dict = {}
        files: list = []
        for k, v in form.multi_items():
            if isinstance(v, StarletteUploadFile):
                if v.filename:
                    files.append(v)
            else:
                fields[k] = v
        return {"fields": fields, "files": files}
    if ct.startswith("application/json"):
        try:
            data = await request.json()
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid JSON body")
        return {"fields": data if isinstance(data, dict) else {}, "files": []}
    return {"fields": {}, "files": []}


def relay_uploads(uploads: list) -> list[dict]:
    """Validate and store a message's files in the archive channel, in order.

    EVERY file's size is checked before ANY is relayed, so one file over 20 MB
    refuses the whole message instead of posting it half-attached. A relay
    Telegram refuses fails the message too (502) — a message that went out
    without the file its text refers to is worse than asking to send it again.
    """
    from app.upload_guard import CHAT_FILE_MAX, validate_chat_attachment
    if len(uploads) > leader_appeal_chat.MAX_FILES:
        raise HTTPException(
            status_code=400,
            detail=f"At most {leader_appeal_chat.MAX_FILES} files per message")
    for up in uploads:
        size = getattr(up, "size", None)
        if size is None:
            up.file.seek(0, 2)
            size = up.file.tell()
            up.file.seek(0)
        if size > CHAT_FILE_MAX:
            raise HTTPException(
                status_code=413,
                detail=f"'{leader_appeal_chat.safe_name(up.filename)}' is larger than 20 MB")
    out = []
    for up in uploads:
        name = leader_appeal_chat.safe_name(up.filename)
        up.file.seek(0)
        data = up.file.read(CHAT_FILE_MAX + 1)
        mime, _kind = validate_chat_attachment(name, data)
        got = leader_appeal_chat.relay_file(data, name)
        if not got:
            raise HTTPException(
                status_code=502,
                detail=f"'{name}' could not be stored — please send it again")
        out.append({"name": name, "mime": mime, "size": len(data),
                    "file_id": got[0], "message_id": got[1]})
    return out


@router.post("/leaders/report/{uid}/dispute")
def file_dispute(
    uid: str,
    parsed: dict = Depends(appeal_body),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_auth),
):
    """Object to one automatic rejection, with the filer's own account of it.

    A LEADER's objection goes to their unit's brigadir, who reads it and either
    refuses it or makes the case for it to the admins. A SUPERVISOR filing goes
    straight up — their text IS that case. An admin filing one IS the decision,
    the same rule as opening a late day, because it is the same authority
    question. `leader_dispute.entry_stage` owns that placement.

    The task is re-derived from the report the caller can actually read, so
    "is this yours" and "does this rejection exist" are one check.

    From 2026-09-26 the objection is the OPENING MESSAGE of its chat: the text
    is required, files may ride with it (multipart), and the response carries
    the new row's `id` so the page can open the conversation it started.
    """
    body = parsed.get("fields") or {}
    uploads = parsed.get("files") or []
    reason = str(body.get("reason") or "").strip()
    if len(reason) < 3:
        raise HTTPException(status_code=400, detail="A reason is required")
    if len(reason) > leader_dispute.REASON_MAX:
        raise HTTPException(status_code=400, detail="Reason is too long")
    try:
        task_id = int(body.get("task_id"))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="task_id must be an integer")

    # A day the leader NEVER FILED (2026-11-02, the operator: «Per task»): the
    # «Chek-list» tab names it by a stand-in uid, and the day an objection
    # hangs off is created here, closed and unfiled at 0, in THIS filing's
    # transaction — every refusal below rolls it back with the objection
    # (`services.leader_checklist.materialize_unfiled_day`).
    from app.services import leader_checklist as leader_checklist_svc
    unfiled = created_day = None
    parsed_uid = leader_checklist_svc.parse_unfiled_uid(uid)
    if parsed_uid is not None:
        pid, uday, ucell = parsed_uid
        prof = (db.query(RoleProfile)
                .filter(RoleProfile.id == pid, RoleProfile.role == "leader").first())
        if prof is None or not report_scope_ok(db, payload, {
            "manager_id": prof.manager_id, "leader_id": prof.id, "leader": prof.name,
        }):
            raise HTTPException(status_code=404, detail="No such report")
        if not _may_dispute_for(db, payload, {"leaderId": prof.id,
                                              "managerId": prof.manager_id,
                                              "leader": prof.name}):
            raise HTTPException(status_code=403, detail="Not yours to dispute")
        if leader_checklist_svc._day_row(db, prof.id, uday, ucell) is None:
            if not leader_checklist_svc.unfiled_objectable(db, prof, uday, ucell):
                raise HTTPException(status_code=409,
                                    detail="This day can no longer be disputed")
            unfiled = leader_checklist_svc.materialize_unfiled_day(db, prof, uday, ucell)
            created_day = unfiled.id
        else:
            # Created a moment ago by another objection, or a stale tab.
            unfiled = leader_checklist_svc._day_row(db, prof.id, uday, ucell)
            if unfiled.closed_at is None:
                raise HTTPException(status_code=409,
                                    detail="This day is still being filed")
        uid = leader_bot.day_uid(unfiled.id)

    # An OPEN day as well (2026-09-28): on a unit that submits task by task a
    # task is judged minutes after it is submitted, and the leader may argue the
    # verdict right there — from the «Chek-list» tab — rather than wait for a
    # day that ends in the evening to become a report first.
    report = leader_reports.day_report(db, uid, allow_open=True)
    if report is None or not report_scope_ok(db, payload, {
        "manager_id": report["managerId"], "leader_id": report["leaderId"],
        "leader": report["leader"],
    }):
        raise HTTPException(status_code=404, detail="No such report")
    if not _may_dispute_for(db, payload, report):
        raise HTTPException(status_code=403, detail="Not yours to dispute")
    if not leader_dispute.appealable(report.get("date")):
        raise HTTPException(
            status_code=409,
            detail=f"Days before {leader_dispute.APPEALS_FROM} can no longer be disputed")

    task = next((t for t in report["tasks"] if t["id"] == task_id), None)
    if task is None:
        raise HTTPException(status_code=404, detail="No such task on this report")
    # Every rejection can be argued (`day_report`'s `objectable`), whichever of
    # three judges made it: a proof the AI refused, a failed AUTOMATIC check —
    # which has no review row at all, since no photo was ever taken — and an
    # ADMIN's «not done» ruling made by hand (2026-10-14). The chain, the chat
    # and the rulings are the same; only what an approval writes differs
    # (`leader_dispute`).
    # …and, from 2026-10-30, a task the PLATFORM closed unsubmitted when its
    # hour ran out («Muddat o'tib ketdi») — at any time, long after its late
    # door has shut (`leader_reports.objection_kind`).
    if not task.get("objectable"):
        raise HTTPException(status_code=409, detail="This task was not rejected")
    live = task.get("dispute")
    if live and live["status"] in leader_dispute.OPEN_STATES:
        raise HTTPException(status_code=409, detail="Already awaiting a decision")

    judge = task.get("objection_kind") or task.get("rejected_by")
    ref = leader_reports.ref_of_task(db, uid, task_id)
    rev = db.query(LeaderAiReview).filter_by(ref=ref).first() if ref else None
    if rev is None and not (ref and judge in (leader_dispute.KIND_AUTO,
                                              leader_dispute.KIND_ADMIN,
                                              leader_dispute.KIND_DEADLINE)):
        raise HTTPException(status_code=404, detail="No verdict to dispute")
    # A late proof still being ruled on does NOT shut this door (the operator,
    # 2026-10-30: «allow both») — the two appeals run side by side, and an
    # undo of one never takes back the weight the other granted
    # (`leader_dispute._write_auto`, `leader_late_proof.revoke`).

    role = payload.get("role")
    who = payload.get("full_name") or ""
    tid = int(payload["sub"]) if str(payload.get("sub") or "").isdigit() else None
    prof_key = identity.viewer_profile_key(db, payload)
    stored = relay_uploads(uploads)
    d = leader_dispute.create(
        db, ref=ref, review_id=rev.id if rev is not None else None,
        report=report, task_id=task_id,
        reason=reason, role=role, profile=prof_key,
        actor_name=who, actor_telegram=tid, files=stored,
        ruling=({"by": task.get("admin_by"), "at": task.get("admin_at")}
                if judge == leader_dispute.KIND_ADMIN else None))
    db.commit()

    admin_filed = leaders_admin(db, payload)
    if admin_filed:
        # An admin asking themselves for permission is not a flow. Filing IS
        # the decision — the same rule as opening a late day. «Lider nazorati
        # — admin» files the same way, and the thread names their own role.
        leader_dispute.decide_admin(db, d, action="approved", note=None,
                                    actor_name=who, actor_telegram=tid,
                                    actor_profile=prof_key, actor_role=role or "admin")
        db.commit()
    # The cards, the notices and a corrected report are Telegram round trips
    # the leader's answer does not need — sent after it (`tg_later`, in
    # order), as a ruling's already are. The 2 Nov «Server was slow» DM: a
    # filing took 6.0 s, most of it waiting on Telegram (the brigadir's card,
    # a refused rich message retried as plain, each recipient's menu button).
    from app.services import tg_later
    tg_later.run(_dispute_filed_later, d.id, d.status,
                 admin_filed=admin_filed, actor_profile=prof_key, actor_telegram=tid)
    logger.info("leader-dispute: %s filed by %s (%s) on %s task %s (%s)",
                d.status, who, role, uid, task_id, reason[:80])
    # An admin's own filing IS the ruling, so the row says which of the two
    # happened — a stage and an outcome are different events here.
    action_log.enrich(
        target_kind="dispute", target_id=d.id, target_name=d.leader_name,
        unit_id=d.manager_id, day=d.date, reason=reason,
        details=[("leader", d.leader_name), ("task", task_id),
                 ("filed_by", role), ("status", d.status), ("report", uid),
                 ("against", judge)]
        # The unfiled day this filing created to hang off (2026-11-02).
        + ([("unfiled_day", created_day)] if created_day else []),
    )
    fresh = leader_reports.day_report(db, uid, allow_open=True)
    return {"ok": True, "status": d.status, "id": d.id,
            "report": _stamp_report_rights(db, payload, fresh) if fresh else None}


def _dispute_filed_later(dispute_id: int, status: str, *, admin_filed: bool,
                         actor_profile: str | None, actor_telegram: int | None) -> None:
    """What a filing owes the outside world, on a session of its own after the
    answer has gone: an admin's own filing IS the ruling (its notices and the
    corrected report), anybody else's is put in front of whoever rules next. A
    row whose status moved on meanwhile is told nothing — whatever moved it
    sends its own notices."""
    db = SessionLocal()
    try:
        d = db.query(LeaderAiDispute).filter_by(id=dispute_id).first()
        if d is None or d.status != status:
            return
        if admin_filed:
            leader_dispute.notify_decided(db, d, stage="admin", actor_profile=actor_profile,
                                          actor_telegram=actor_telegram)
            db.commit()
            _report_after_ruling(db, d)
        else:
            _dispute_announce(db, d)
        db.commit()
    finally:
        db.close()


def _dispute_announce(db: Session, d: LeaderAiDispute) -> None:
    """Put a freshly filed objection in front of whoever has to rule on it.

    Never fatal: a Telegram outage must not roll back a filing the leader was
    already told went through, and re-pressing would then be refused as a live
    objection while nobody had ever been told about the first one.
    """
    carded: set[int] = set()
    try:
        if d.status == leader_dispute.SUPERVISOR:
            from app.telegram_bot import _ad_send_to_supervisor
            carded = _ad_send_to_supervisor(db, d) or set()
        else:
            from app.approvals import send_leader_dispute_to_admins
            from app.telegram_bot import _admin_ids
            carded = set(_admin_ids()) | (send_leader_dispute_to_admins(db, d) or set())
    except Exception:
        logger.exception("leader-dispute: card failed for %s", d.id)
    # Everybody else in the chat hears about it too — the leader when their
    # brigadir filed it, every admin at every stage (the operator's ruling).
    # Whoever already got the card keeps the bell row and is spared a 2nd DM.
    leader_dispute.notify_filed(db, d, skip_dm=carded)


def _settle_dispute(db: Session, d: LeaderAiDispute, status: str,
                    by_name: str | None, by_telegram: int | None,
                    note: str | None = None) -> bool:
    """An ADMIN's ruling on one objection — the stage-2 core, kept under its
    old name because the inline Telegram card in `approvals.py` runs it and
    cards already sitting in admins' chats must go on working.

    `leader_dispute.decide_admin` is the definition; this only absorbs the
    "already settled" case, which a stale card is exactly how you reach.
    """
    try:
        leader_dispute.decide_admin(db, d, action=status, note=note,
                                    actor_name=by_name, actor_telegram=by_telegram)
    except leader_dispute.Refused:
        return False
    db.commit()
    return True


@router.post("/leaders/disputes/{dispute_id}/decide")
def decide_dispute(
    dispute_id: int,
    body: dict = Body(...),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_auth),
):
    """Rule on one objection. WHICH ruling is decided by the row's own stage.

    One endpoint rather than two, for the same reason `decide_late_proof` is
    one: the stage is a property of the row, so a caller naming the stage could
    name the wrong one — and the answer to "which decision is available here"
    must not be able to differ between the page and the server.

    `status` is accepted as an alias for `action` so a tab still open on the
    one-stage bundle can settle an uplifted row it is looking at, which is the
    only thing that bundle could ever do here anyway.
    """
    d = db.query(LeaderAiDispute).filter_by(id=dispute_id).first()
    if d is None:
        raise HTTPException(status_code=404, detail="No such dispute")
    action = str(body.get("action") or body.get("status") or "").strip()
    note = str(body.get("note") or "").strip()
    sup_ok, adm_ok = _dispute_stage_rights(db, payload, d)
    who = payload.get("full_name") or "—"
    tid = int(payload["sub"]) if str(payload.get("sub") or "").isdigit() else None
    prof_key = identity.viewer_profile_key(db, payload)
    role = payload.get("role")
    was = d.status

    if d.status == leader_dispute.SUPERVISOR:
        if not sup_ok:
            raise HTTPException(status_code=403, detail="Not yours to decide")
        if action not in leader_dispute.SUP_ACTIONS:
            raise HTTPException(status_code=400,
                                detail="action must be rejected or uplifted")
        # BOTH stage-1 rulings need the brigadir's own words (2026-09-26).
        if not note:
            raise HTTPException(
                status_code=400,
                detail=("A comment is required to pass this up"
                        if action == "uplifted" else
                        "A comment is required to refuse this — the leader is told why"))
        try:
            leader_dispute.decide_supervisor(
                db, d, action=action, note=note, actor_name=who,
                actor_telegram=tid, actor_profile=prof_key, actor_role=role)
        except leader_dispute.Refused as e:
            raise HTTPException(status_code=409, detail=str(e))
        db.commit()
        stage = "supervisor"
    elif d.status == leader_dispute.ADMIN:
        if not adm_ok:
            raise HTTPException(status_code=403, detail="Admins only")
        if action not in leader_dispute.ADM_ACTIONS:
            raise HTTPException(status_code=400,
                                detail="action must be approved or rejected")
        # A refusal here is the END of the chain and it is stated to the leader
        # in their notice, so it cannot be made wordlessly. Checked before the
        # core as the uplift guard above is, so the message names what to do
        # rather than surfacing `decide_admin`'s storage word as a 409.
        if action == "rejected" and not note:
            raise HTTPException(
                status_code=400,
                detail="A comment is required to refuse this — the leader is told why")
        try:
            leader_dispute.decide_admin(
                db, d, action=action, note=note or None, actor_name=who,
                actor_telegram=tid, actor_profile=prof_key, actor_role=role)
        except leader_dispute.Refused as e:
            raise HTTPException(status_code=409, detail=str(e))
        db.commit()
        stage = "admin"
    else:
        raise HTTPException(status_code=409, detail="Already decided")

    # The words the ruling answered travel with it: a decision recorded without
    # the objection cannot be read back later.
    action_log.enrich(
        target_kind="dispute", target_id=d.id, target_name=d.leader_name,
        unit_id=d.manager_id, day=d.date, reason=note or d.reason,
        details=[("leader", d.leader_name), ("task", d.task_id)],
        changes=[("status", was, d.status)],
    )
    # The cards, the three parties' notices and a corrected report are all
    # Telegram round trips whose answer this response does not need — sent
    # after it (`tg_later`, in order). The 17 Oct «Server was slow» DM: a
    # ruling took 3.2 s, 57% of it waiting on Telegram. `reported` is no
    # longer known here; nothing reads it.
    from app.services import tg_later
    tg_later.run(_dispute_after_later, d.id, d.status, stage=stage,
                 uplifted=(action == "uplifted"),
                 actor_profile=prof_key, actor_telegram=tid)
    return {"ok": True, "status": d.status, "reported": None}


def _dispute_after_later(dispute_id: int, status: str, **kw) -> None:
    """`_dispute_after` + the report re-send, on a session of their own, after
    the ruling's answer has gone. A row whose status moved on meanwhile (an
    undo pressed while the queue was busy) is told nothing about a ruling that
    no longer stands — the undo sends its own notices."""
    db = SessionLocal()
    try:
        d = db.query(LeaderAiDispute).filter_by(id=dispute_id).first()
        if d is None or d.status != status:
            return
        _dispute_after(db, d, **kw)
        db.commit()
        _report_after_ruling(db, d)
        db.commit()
    finally:
        db.close()


def _dispute_after(db: Session, d: LeaderAiDispute, *, stage: str,
                   uplifted: bool, actor_profile: str | None = None,
                   actor_telegram: int | None = None) -> None:
    """Everything a ruling owes the outside world, and none of it fatal.

    A DM that will not send must never roll back a decision somebody already
    made — re-pressing would then find the row already decided and tell nobody
    at all, which is strictly worse than a missing message.

    The cards the ruling ends are retired; an uplift puts the admins' card out;
    then ALL three parties hear about the ruling (`notify_decided`), the admins
    who just got the card with the bell row alone.
    """
    carded: set[int] = set()
    try:
        from app.approvals import edit_admin_notices
        from app.telegram_bot import _ad_retire, _ad_send_to_admins, _admin_ids
        if stage == "supervisor":
            _ad_retire(db, d, "ad_done_uplifted" if uplifted else "ad_done_rejected")
            if uplifted:
                carded = set(_admin_ids()) | _ad_send_to_admins(db, d)
        else:
            edit_admin_notices("leader_dispute", d.id, d.status, d.decided_by_name)
    except Exception:
        logger.warning("leader-dispute: card retire/forward failed", exc_info=True)
    leader_dispute.notify_decided(db, d, stage=stage, actor_profile=actor_profile,
                                  actor_telegram=actor_telegram, skip_dm=carded)


@router.post("/leaders/disputes/{dispute_id}/undo")
def undo_dispute(
    dispute_id: int,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_auth),
):
    """Take a ruling back and REOPEN the objection — the way out of a decision
    made in error.

    From 2026-09-26 (the operator's ruling) the row goes back to the stage the
    ruling was made at and the SAME chat opens again with that stage's buttons;
    it no longer ends as `cancelled`. It reaches a brigadir's stage-1 refusal
    too: that is final for the brigadir, not for the platform.

    The verdict goes back to `open` when this objection is what wrote it, so in
    the automatic regime the flag costs its weight again until somebody rules;
    the day re-scores and re-DMs itself through `resend_if_changed`, and all
    three parties are told the ruling no longer stands.
    """
    if not _may_decide(db, payload):
        raise HTTPException(status_code=403, detail="Admins only")
    d = db.query(LeaderAiDispute).filter_by(id=dispute_id).first()
    if d is None:
        raise HTTPException(status_code=404, detail="No such dispute")
    if d.status in leader_dispute.OPEN_STATES:
        raise HTTPException(status_code=409, detail="Not decided yet")
    if d.status == leader_dispute.CANCELLED:
        raise HTTPException(status_code=409, detail="Already undone")

    who = payload.get("full_name") or ""
    tid = int(payload["sub"]) if str(payload.get("sub") or "").isdigit() else None
    prof_key = identity.viewer_profile_key(db, payload)
    try:
        was = leader_dispute.undo(db, d, actor_name=who, actor_telegram=tid,
                                  actor_profile=prof_key)
    except leader_dispute.Refused as e:
        raise HTTPException(status_code=409, detail=str(e))
    db.commit()

    action_log.enrich(
        target_kind="dispute", target_id=d.id, target_name=d.leader_name,
        unit_id=d.manager_id, day=d.date, reason=d.reason,
        details=[("leader", d.leader_name), ("task", d.task_id)],
        changes=[("status", was, d.status)],
    )
    leader_dispute.notify_undone(db, d, actor_name=who, actor_profile=prof_key,
                                 actor_telegram=tid)
    logger.info("leader-dispute: %s undone (was %s, reopened at %s) by %s on %s task %s",
                d.id, was, d.status, who, d.date, d.task_id)
    return {"ok": True, "status": d.status, "was": was,
            "reported": _report_after_ruling(db, d)}


def supersede_dispute(db: Session, ref: str, resolution: str | None,
                      by: str | None = None) -> bool:
    """Kept under its old name for `routers/leader_ai`, which imports it from
    here. `leader_dispute.supersede` is the definition."""
    return leader_dispute.supersede(db, ref, resolution, by)


def _report_after_ruling(db: Session, d: LeaderAiDispute) -> bool:
    """A ruling that MOVED the day's score re-sends its report; one that did
    not stays silent. `resend_if_changed` owns that comparison — it is the same
    rule the drain uses, so a correction cannot mean two different things."""
    uid = leader_reports.uid_of_ref(db, d.ref)
    return leader_reports.resend_if_changed(db, uid) if uid else False


# How much SETTLED history of the objection queue one read hands over when the
# page names no period. Decided and cancelled rows accumulate forever; the
# open rows — the work — are never capped (`_appeal_rows`).
DISPUTE_CAP = 300
# The ceiling on settled rows INSIDE a named period: a period is what the queue
# filters to anyway, so this only bounds «Barcha vaqt» on a long-lived box.
APPEAL_PERIOD_CAP = 3000


def _appeal_rows(q, model, open_states, cap: int,
                 date_from: str | None, date_to: str | None) -> list:
    """The rows an appeal queue serves: EVERY open row, plus the settled
    history the page's period asks for, newest first.

    The cap used to bound the whole read, newest first, on the theory that
    what it dropped was always an old settled row. That stopped being true
    once more appeals were filed after the oldest one still waiting than the
    cap holds: on 21 Oct the newest 300 objections held 200 open ones, so an
    objection of 7 Oct waiting on an admin reached its leader and its brigadir
    (their own scoped reads fit under the cap) and no admin at all — and the
    tab badge, counted off the same payload, came up short by the same rows.

    Settled rows are history: those inside the page's period when it names one
    — the queue shows only that period, so a day older than the newest `cap`
    settled rows still has its «Tarix» — else the newest `cap`."""
    open_rows = q.filter(model.status.in_(open_states)).all()
    done_q = q.filter(~model.status.in_(open_states))
    if date_from:
        done_q = done_q.filter(model.date >= date_from)
    if date_to:
        done_q = done_q.filter(model.date <= date_to)
    done_rows = (done_q.order_by(model.id.desc())
                 .limit(APPEAL_PERIOD_CAP if (date_from or date_to) else cap)
                 .all())
    return sorted(open_rows + done_rows, key=lambda r: r.id, reverse=True)


def _unit_labels(db: Session, managers: list) -> dict[int, str]:
    """unit id → the supervisor name the REGISTER prints on that unit's bot
    days: the spelling the leaders sheet uses for it most often
    (`unit_display_names`, over the whole sheet), else Manager.name — the rule
    of `leader_bot.dashboard_rows` and `leader_ai._project`. The page's
    supervisor picker holds exactly these strings, so a queue card labelled
    any other way is one the picker can never reach."""
    census = (db.query(LeaderChecklist.supervisor, func.count(LeaderChecklist.id))
              .group_by(LeaderChecklist.supervisor).all())
    sup_match = supervisor_match(managers, {_relabel(s) for s, _ in census if s})
    shown = unit_display_names(sup_match, census)
    return {m.id: shown.get(m.id) or m.name for m in managers}


def _leader_labels(db: Session, ids) -> dict[int, str]:
    """leader profile id → the name the register prints on a bot day (the
    profile's own)."""
    ids = {i for i in ids if i}
    return dict(db.query(RoleProfile.id, RoleProfile.name)
                .filter(RoleProfile.id.in_(ids)).all()) if ids else {}


def _period(v: str | None) -> str | None:
    """A period edge off the query string — `YYYY-MM-DD` or nothing. The
    column is a 10-character date string, so anything else is ignored rather
    than compared as text."""
    v = str(v or "").strip()[:10]
    return v if re.fullmatch(r"\d{4}-\d{2}-\d{2}", v) else None


def _dispute_items(db: Session, payload: dict,
                   rows: list[LeaderAiDispute]) -> list[dict]:
    """The card for each objection — what the queue lists and what the chat
    page leads with. ONE builder for both, so the card a reader tapped and the
    page it opened can never state two different verdicts or two different
    names for one row.

    Every fact comes off the SAME helpers the day report reads, never
    re-derived here: the AI's flags, its prose and the window it measured
    against. Names are the REGISTER's names (`_project`), so the page's
    supervisor and leader filters reach these rows exactly as they reach the
    dashboard's. `chat` carries the conversation's size, its newest entry and
    how much of it THIS viewer has not read.
    """
    if not rows:
        return []
    uids = leader_reports.uids_of_refs(db, [r.ref for r in rows])

    # The verdict under objection. Local import: routers/leader_ai imports this
    # module back for `supersede_dispute`.
    from app.routers.leader_ai import (
        _as_verdict, _date_check, _date_plus, _day_check, _project, _task_cfg, _time_check,
        _window,
    )
    revs = (db.query(LeaderAiReview)
            .filter(LeaderAiReview.ref.in_({d.ref for d in rows})).all()) if rows else []
    # Loaded off `rows`, not off `revs`: a verdict «stop and clear» deleted
    # leaves its dispute standing, and that card still has to name its task.
    cfg = _task_cfg(db, revs) if rows else None
    verdicts = {r.ref: _as_verdict(r, _window(cfg, r), _date_check(cfg, r),
                                   _time_check(cfg, r), _date_plus(cfg, r),
                                   _day_check(cfg, r))
                for r in revs}
    shifts = {r.ref: r.shift for r in revs}
    proj = _project(db, revs)

    # Task names in all four languages — the card is read by the same people in
    # the same four languages as the report behind it, and a unit that renamed
    # a task must not read its old wording here.
    names = leader_reports.names_for_pairs(
        db, {(d.manager_id, d.leader_id) for d in rows}, (cfg[0] if cfg else {}))
    mgrs_all = db.query(Manager).all() if rows else []
    mgr_shift = {m.id: m.shift for m in mgrs_all}
    # The REGISTER's names for a row `_project` cannot name — an objection to an
    # automatic check has no verdict row — so the page's pickers still reach it.
    unit_lbl = _unit_labels(db, mgrs_all) if rows else {}
    lead_lbl = _leader_labels(db, {d.leader_id for d in rows})

    # An objection to an AUTOMATIC check (#1, #8, #9) has no review row, so
    # `verdicts` has nothing for it: what it argues with is the check's own
    # sentinel on the entry — the hour it was taken and why it went as it did
    # (`leader_dispute.auto_entry`). One query for the whole list.
    from app.models import LeaderTaskEntry
    from app.services import leader_tasks as _lt
    bot_ids = {int(d.ref[4:]) for d in rows
               if str(d.ref).startswith("bot:") and str(d.ref)[4:].isdigit()}
    autos: dict[str, dict] = {}
    missed: dict[str, dict] = {}
    # Whether the DAY behind each objection is still being filed. An objection
    # may be raised the moment a submitted task is judged (the «Chek-list» tab),
    # hours before its day closes and becomes a report — so the chat must send
    # its reader to the checklist, not to a report page that does not exist yet.
    open_ref: set[str] = set()
    if bot_ids:
        for e, closed in (db.query(LeaderTaskEntry, LeaderTaskDay.closed_at)
                          .join(LeaderTaskDay, LeaderTaskDay.id == LeaderTaskEntry.day_id)
                          .filter(LeaderTaskEntry.id.in_(bot_ids)).all()):
            ref = leader_ai.bot_ref(e.id)
            if closed is None:
                open_ref.add(ref)
            got = _lt.read_auto_reason(e.reason) if ref not in verdicts else None
            if got:
                autos[ref] = {"reason": e.reason, "time": got[0], "code": got[1],
                              "eid": e.id}
            elif ref not in verdicts and str(e.reason or "").startswith(_lt.MISSED_PREFIX):
                # A task the platform closed unsubmitted at its hour — what the
                # objection argues with is that closing (2026-10-30).
                missed[ref] = {"reason": e.reason,
                               "time": str(e.reason)[len(_lt.MISSED_PREFIX):] or None}
        # …and what the check was taken on at its hour, printed under it.
        from app.services import leader_auto as _la
        res = _la.results_for(db, [a.pop("eid") for a in autos.values()])
        for ref, a in autos.items():
            a["facts"] = res.get(int(ref[4:])) if ref[4:].isdigit() else None

    # `_project` fills an unresolvable name with an em dash rather than a null,
    # so read it as blank here — otherwise the placeholder wins over the name
    # the dispute row stamped when it was filed.
    def _named(v):
        v = (v or "").strip()
        return v if v and v != "\u2014" else None

    items = []
    for d in rows:
        who = proj.get(d.ref) or {}
        sup_ok, adm_ok = _dispute_stage_rights(db, payload, d)
        # Whether THIS caller may rule on THIS row, by the same predicate the
        # write re-checks. Deriving it from page-level flags is a different
        # question: a supervisor holding the page at scope «all» is served
        # every unit's rows, and every foreign card would grow buttons that
        # answer 403.
        can_act = ((d.status == leader_dispute.SUPERVISOR and sup_ok)
                   or (d.status == leader_dispute.ADMIN and adm_ok))
        items.append({
            "id": d.id, "status": d.status, "date": d.date,
            "canAct": bool(can_act),
            "taskId": d.task_id,
            "taskName": (names.get((d.manager_id, d.leader_id)) or {}).get(d.task_id),
            # The register's spelling first; the row's own stamp is the floor
            # for a verdict whose source row has since been deleted.
            "leader": (_named(who.get("leader")) or lead_lbl.get(d.leader_id)
                       or d.leader_name),
            "leaderId": d.leader_id,
            # An objection to an automatic check has no verdict row for
            # `_project` to read a name off, so it takes the label the register
            # prints for the unit's bot days — never the bare Manager.name,
            # which the picker does not hold when the sheet spells the unit
            # otherwise («Artikova Masuda» vs «Артикова Масуда», 21 Oct).
            "supervisor": (_named(who.get("supervisor"))
                           or unit_lbl.get(d.manager_id)),
            "managerId": d.manager_id,
            "shift": shifts.get(d.ref) or mgr_shift.get(d.manager_id),
            "reason": d.reason,
            "by": d.requested_by_name,
            # WHOSE words the first note is. A row filed by a brigadir — the
            # only route open to a leader who resolves to no profile — must not
            # be printed as the leader's own account of their shift.
            "byRole": (str(d.requested_by_profile or "").split(":")[0] or None),
            "at": d.requested_at.isoformat() if d.requested_at else None,
            # None when the note merely echoes the text the row was FILED with
            # — see `leader_dispute.sup_case`. One sentence must never appear
            # twice as two different people's accounts.
            "sup": {
                "action": d.sup_action, "note": leader_dispute.sup_case(d),
                "by": d.sup_by_name,
                "at": d.sup_at.isoformat() if d.sup_at else None,
            } if d.sup_action else None,
            "decidedBy": d.decided_by_name,
            "decidedAt": d.decided_at.isoformat() if d.decided_at else None,
            "note": d.decision_note,
            "uid": uids.get(d.ref),
            "verdict": verdicts.get(d.ref),
            # Set only for an objection to an AUTOMATIC check, and then instead
            # of `verdict`: the raw sentinel (every page expands it with
            # `showReason`) plus its two halves.
            "auto": autos.get(d.ref),
            # …and for an objection to the platform closing a task unsubmitted
            # at its hour: the sentinel (`showReason` expands it) + the hour.
            "missed": missed.get(d.ref),
            # Which judge this objection argues with — "ai" · "auto" · "admin"
            # · "deadline" — and, for an ADMIN's «not done» ruling, who made it
            # and when.
            "kind": (leader_dispute.KIND_ADMIN if d.admin_ruling
                     else leader_dispute.KIND_AUTO if d.ref in autos
                     else leader_dispute.KIND_DEADLINE if d.ref in missed
                     else leader_dispute.KIND_AI),
            "ruling": leader_dispute.ruling_of(d),
            "dayOpen": d.ref in open_ref,
        })
    _attach_chat(db, payload, leader_appeal_chat.DISPUTE, items)
    # A leader reads their own objection without the check's pass mark.
    if _la_hides(payload):
        _la_hide(items)
    return items


def _attach_chat(db: Session, payload: dict, thread: str, items: list[dict]) -> None:
    """Hang each card's chat summary on it — count, newest entry, unread for
    this PERSON — in three queries for the whole list, never one per card."""
    if not items:
        return
    ids = [it["id"] for it in items]
    summ = leader_appeal_chat.summaries(db, thread, ids)
    unread = leader_appeal_chat.unread(db, thread, ids,
                                       identity.viewer_profile_key(db, payload))
    for it in items:
        s = summ.get(it["id"]) or {"count": 0, "last": None}
        it["chat"] = {**s, "unread": int(unread.get(it["id"], 0))}


@router.get("/leaders/disputes")
def list_disputes(
    status: str | None = Query(None),
    date_from: str | None = Query(None, alias="from"),
    date_to: str | None = Query(None, alias="to"),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_auth),
):
    """The «Norozliklar» queue — every objection to an automatic rejection,
    newest first, with the verdict it argues against carried beside it.

    The ruling used to be reachable from exactly two places: an inline Telegram
    card that scrolls out of the chat, and the day report of the one leader it
    belongs to. An admin who missed the card had no list to work from and no
    way to find the report holding the objection. This is that list.

    It carries the AI's flags, its prose and the window it measured against,
    because a decision made without them is a decision made by opening thirteen
    reports to find the one in question — and every one of those facts comes
    off the SAME helpers the day report reads, never re-derived here. Names are
    the REGISTER's names (`_project`), so the page's supervisor and leader
    filters reach these rows exactly as they reach the dashboard's.

    Scoped like every other read on this page: an admin sees all, a brigadir
    their own unit's. Reading is not deciding — `canDecide` is the admin's
    alone and every write re-checks it.
    """
    role = payload.get("role")
    can_decide = _may_decide(db, payload)
    empty = {"items": [], "canDecide": False, "canSupervise": False,
             "canApprove": False, "todo": 0}
    q = db.query(LeaderAiDispute)
    if status:
        q = q.filter(LeaderAiDispute.status == status)
    if not (can_decide or role in ("shift-manager", "top-manager")
            or page_scope_is_all(db, payload, "leaders")):
        if role == "supervisor":
            q = q.filter(LeaderAiDispute.manager_id == payload.get("role_id"))
        elif role == "leader":
            # A leader reads their OWN objections. The flow asks them to
            # explain themselves, so where the explanation got to has to be
            # visible to them — the same rule the late-proof queue states.
            own = identity.viewer_leader_profile_ids(db, payload)
            if not own:
                return empty
            q = q.filter(LeaderAiDispute.leader_id.in_(own))
        else:
            return empty
    rows = _appeal_rows(q, LeaderAiDispute, leader_dispute.OPEN_STATES,
                        DISPUTE_CAP, _period(date_from), _period(date_to))
    items = _dispute_items(db, payload, rows)
    todo = sum(1 for it in items if it["canAct"])
    return {
        "canDecide": can_decide,
        # What the two stages look like to this caller at all — the row's own
        # `canAct` is the authority; these only decide whether the queue
        # explains itself as a place you rule or a place you watch.
        "canSupervise": can_decide or role == "supervisor",
        "canApprove": can_decide,
        # What the tab badge counts: the rows waiting on THIS caller. A brigadir
        # never carries a badge for an uplifted row only an admin can settle,
        # and an admin never carries one for a row still sitting with a
        # brigadir — a badge counting work you cannot do never clears.
        "todo": todo,
        "items": items,
    }


@router.post("/leaders/task-override")
def set_task_override(
    body: dict = Body(...),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("leaders")),
):
    """Record — or clear — an admin's done/not-done ruling on one task of one
    report, from the detail modal. `done: null` deletes the override, which
    restores the leader's own answer (and any AI ruling) on the next read.

    Idempotent per (uid, task): re-ruling overwrites the previous row and
    re-stamps the actor, so a correction is a normal action, not a DB edit.
    """
    if not leaders_admin(db, payload):
        raise HTTPException(status_code=403, detail="Admins only")
    uid = str(body.get("uid") or "").strip()
    date = str(body.get("date") or "")[:10]
    try:
        task_id = int(body.get("task_id"))
    except (TypeError, ValueError):
        raise HTTPException(status_code=400, detail="task_id must be an integer")
    if not uid or not date:
        raise HTTPException(status_code=400, detail="uid and date are required")
    done = body.get("done")
    if done is not None and not isinstance(done, bool):
        raise HTTPException(status_code=400, detail="done must be true, false or null")

    who = (payload.get("full_name") or payload.get("username")
           or str(payload.get("sub") or "admin"))[:160]
    row = db.query(LeaderTaskOverride).filter_by(uid=uid, task_id=task_id).first()

    leader = str(body.get("leader") or "").strip()[:160] or None
    if done is None:
        was = row.done if row is not None else None
        if row is not None:
            db.delete(row)
            db.commit()
        logger.info("leader-override: %s cleared %s task %s", who, uid, task_id)
        action_log.enrich(
            target_kind="task", target_id=task_id, target_name=leader,
            day=date,
            details=([("leader", leader)] if leader else []) + [
                ("task", task_id), ("report", uid), ("override", "cleared")],
            changes=([("done", was, None)] if was is not None else None),
        )
        return {"ok": True, "override": None}

    was = row.done if row is not None else None
    if row is None:
        row = LeaderTaskOverride(uid=uid, task_id=task_id)
        db.add(row)
    row.date = date
    row.leader = leader
    row.done = done
    row.set_by = who
    row.set_at = datetime.now(timezone.utc)
    db.commit()
    logger.info("leader-override: %s ruled task %s on %s -> %s",
                who, task_id, uid, "done" if done else "not done")
    # An admin overruling the leader's own answer is the one write here that
    # changes a score by hand, so the previous ruling rides with the new one.
    action_log.enrich(
        target_kind="task", target_id=task_id, target_name=leader, day=date,
        details=([("leader", leader)] if leader else []) + [
            ("task", task_id), ("report", uid)],
        changes=[("done", was, done)],
    )
    return {"ok": True, "override": {"done": row.done, "by": row.set_by,
                                     "at": row.set_at.isoformat()}}


# ── «Late reports» — the review queue ────────────────────────────────────────

def _late_queue_items(db: Session, payload: dict) -> list[dict]:
    """Every voided leader-day this viewer has business with, one item per DAY
    (the unit the whole flow is keyed on), newest first.

    Scoped by authority, not by the page's read scope: a supervisor sees their
    own unit's days, an admin sees every unit's. A viewer who can neither ask nor
    decide gets nothing — the queue is a work surface, not a second dashboard.
    """
    role = payload.get("role")
    if role != "supervisor" and not leaders_admin(db, payload):
        return []

    rows = db.query(LeaderChecklist).order_by(LeaderChecklist.date.desc()).all()
    managers = db.query(Manager).all()
    sup_match = supervisor_match(
        managers, {_relabel(r.supervisor) for r in rows if r.supervisor}
    )
    lead_match = leader_match(
        db.query(RoleProfile).filter(RoleProfile.role == "leader").all(),
        {(r.leader, (sup_match.get(_relabel(r.supervisor)) or {}).get("id"))
         for r in rows if r.leader},
    )
    late = _late_map(db)
    mgr_name = {m.id: m.name for m in managers}
    # A day whose leader stopped counting is not a decision anybody has to make:
    # opening it would restore a score to a day that enters no average, and the
    # queue carries a badge asking somebody to do exactly that. One press-worth
    # of work per cut leader per voided day, forever, for nothing.
    cuts = leader_cutoffs.load(db)

    # Collapse the day's rows into one item: the window voids a submission, but
    # the DAY is what gets opened, so a leader who filed twice out of hours is
    # one decision, not two.
    items: dict[str, dict] = {}
    for r in rows:
        info = sup_match.get(_relabel(r.supervisor)) or {}
        mid, shift = info.get("id"), info.get("shift")
        if not _rejected(r.date, shift, r.submitted_at):
            continue
        if role == "supervisor" and mid != payload.get("role_id"):
            continue
        prof = lead_match.get((r.leader, mid)) or {}
        if leader_cutoffs.hit(cuts, prof.get("id"), r.leader, r.date) is not None:
            continue
        key = _late_key(prof.get("id"), r.leader, r.date)
        req = late.get(key)
        it = items.get(key)
        if it is None:
            it = items[key] = {
                "key": key,
                "date": str(r.date)[:10],
                "leader_id": prof.get("id"),
                "leader": prof.get("name") or r.leader,
                "leader_raw": r.leader,
                "supervisor": _relabel(r.supervisor),
                "manager_id": mid,
                "unit": mgr_name.get(mid),
                "shift": shift,
                "completion": 0.0,
                "submitted_at": None,
                "rows": 0,
                "state": req.status if req else "void",
                "request": None,
                "can_request": _may_request_for(db, payload, mid),
                "can_decide": _may_decide(db, payload),
            }
            if req:
                it["request"] = {
                    "id": req.id,
                    "reason": req.reason,
                    "by": req.requested_by_name,
                    "at": req.requested_at.isoformat() if req.requested_at else None,
                    "decided_by": req.decided_by_name,
                    "decided_at": req.decided_at.isoformat() if req.decided_at else None,
                }
        it["rows"] += 1
        # The day's own figure: the mean of its rows, exactly what it would score
        # on the dashboard once opened.
        it["completion"] += (float(r.completion or 0) - it["completion"]) / it["rows"]
        ts = r.submitted_at.isoformat() if r.submitted_at else None
        if ts and (it["submitted_at"] is None or ts > it["submitted_at"]):
            it["submitted_at"] = ts

    return sorted(items.values(), key=lambda i: (i["date"], i["leader"]), reverse=True)


@router.get("/leaders/late")
def get_late_queue(
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("leaders")),
):
    """The «Late reports» tab. Returns the whole queue regardless of the
    dashboard's date filter — a decision waiting on you must not be hidden by a
    period someone happened to pick."""
    items = _late_queue_items(db, payload)
    return {
        "items": items,
        "can_decide": _may_decide(db, payload),
        # What the tab badge counts: whose TURN it is, not what they are allowed
        # to touch. An admin owes decisions on pending requests; a brigadir owes
        # a request on days nobody has raised yet. An admin may open any of those
        # days directly, but it is the unit's turn to ask first — counting them
        # would put every voided day in the factory on the admin's badge.
        "todo": sum(
            1 for i in items
            if (i["state"] == "pending" and i["can_decide"])
            or (i["state"] == "void" and i["can_request"] and not i["can_decide"])
        ),
        # Per shift, because they are different windows and the tab now holds
        # both: a shift-2 supervisor reading "08:00–20:00" would be told their
        # night was late against hours it was never meant to be filed in.
        "windows": {
            str(sh): {"from": WINDOW_FROM[sh],
                      "open": opens.strftime("%H:%M"),
                      "close": closes.strftime("%H:%M"),
                      "grace_min": int(CLOSE_GRACE.total_seconds() // 60),
                      "overnight": overnight}
            for sh, (opens, closes, overnight) in WINDOW.items()
        },
    }


def _day_facts(db: Session, req: LeaderLateRequest) -> dict:
    """What the day actually holds: the score it settles at (the mean of its
    checklist rows, exactly what the dashboard shows once it counts) and the
    clock time it was filed — the fact the whole decision turns on, so the admin
    reads it in the DM instead of taking "it was late" on trust."""
    rows = (
        db.query(LeaderChecklist)
        .filter(LeaderChecklist.date == req.date,
                LeaderChecklist.leader == req.leader_name)
        .all()
    )
    vals = [float(r.completion or 0) for r in rows]
    filed = max((r.submitted_at for r in rows if r.submitted_at), default=None)
    return {
        "score": round(sum(vals) / len(vals)) if vals else 0,
        "filed_at": filed.strftime("%H:%M") if filed else None,
    }


def _day_score(db: Session, req: LeaderLateRequest) -> int:
    return _day_facts(db, req)["score"]


def _notify_leader_opened(db: Session, req: LeaderLateRequest) -> None:
    """Tell the leader their day counts again — bell row + Telegram DM to every
    account holding the profile, each in its own language. A leader whose sheet
    name never resolved to a profile has nobody to tell; the day still counts."""
    if not req.leader_profile_id:
        return
    try:
        from app.routers.staff import notify_profile
        notify_profile(
            db, f"leader:{req.leader_profile_id}", nkey="leader_late_approved",
            subject=("leaders_tab", "monitor"),
            params={
                "date": req.date,
                "decided_by": req.decided_by_name or "—",
                "score": _day_score(db, req),
            },
        )
    except Exception:   # a failed DM must never roll back the decision
        logger.exception("late-open: could not notify leader profile %s", req.leader_profile_id)


def decide_late_request(db: Session, req: LeaderLateRequest, status: str,
                        by_name: str | None, by_telegram: int | None) -> bool:
    """Record an admin decision. THE decision core — the web-app endpoint below
    and the Telegram inline tap both come through here, so a day opened from a
    DM and one opened in the panel are the same event. Returns False when the
    request already sat in that state (a second tap, or a race between admins)."""
    if req.status == status:
        return False
    req.status = status
    req.decided_by_name = by_name
    req.decided_by_telegram = by_telegram
    req.decided_at = datetime.now(timezone.utc)
    db.commit()
    if status == "approved":
        _notify_leader_opened(db, req)
    return True


@router.post("/leaders/late")
def request_late_open(
    body: dict = Body(...),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("leaders")),
):
    """Ask for a voided day to count. The supervisor of the unit files it with a
    reason and every admin gets it as an inline card in their Telegram DM; an
    admin filing the same thing IS the approval, so they are not made to send a
    request to themselves.

    The day is re-derived from the caller's own queue rather than trusted from
    the body: a key that is not in your queue is not yours to open, which makes
    the scope check and the "is it really voided" check the same check."""
    reason = str(body.get("reason") or "").strip()
    key = str(body.get("key") or "")
    if len(reason) < 3:
        raise HTTPException(status_code=400, detail="A reason is required")
    if len(reason) > 1000:
        raise HTTPException(status_code=400, detail="Reason is too long")

    it = {i["key"]: i for i in _late_queue_items(db, payload)}.get(key)
    if it is None:
        raise HTTPException(status_code=404, detail="No such late day in your scope")
    if not it["can_request"]:
        raise HTTPException(status_code=403, detail="Not your unit")
    if it["state"] == "pending":
        raise HTTPException(status_code=409, detail="Already awaiting a decision")
    if it["state"] == "approved":
        raise HTTPException(status_code=409, detail="This day is already open")

    # A rejected request may be re-filed with a better reason; the new one
    # replaces it, so a leader-day never carries two live rows.
    old = _late_map(db).get(key)
    if old is not None:
        db.delete(old)
        db.flush()

    is_admin = leaders_admin(db, payload)
    who = payload.get("full_name") or ""
    tid = int(payload["sub"]) if str(payload.get("sub") or "").isdigit() else None
    req = LeaderLateRequest(
        date=it["date"],
        leader_profile_id=it["leader_id"],
        leader_name=it["leader_raw"],
        manager_id=it["manager_id"],
        status="approved" if is_admin else "pending",
        reason=reason,
        requested_by_profile=identity.viewer_profile_key(db, payload),
        requested_by_name=who,
        requested_by_telegram=tid,
    )
    if is_admin:
        req.decided_by_name = who
        req.decided_by_telegram = tid
        req.decided_at = datetime.now(timezone.utc)
    db.add(req)
    db.commit()
    db.refresh(req)

    # Same rule as a dispute: an admin filing one has approved it, and the row
    # must not read as though a decision were still outstanding.
    action_log.enrich(
        target_kind="day", target_id=key, target_name=it["leader"],
        unit_id=it["manager_id"], unit_name=it.get("unit"), day=it["date"],
        reason=reason,
        details=[("leader", it["leader"]), ("status", req.status)],
    )

    if is_admin:
        _notify_leader_opened(db, req)
    else:
        try:
            from app.approvals import send_leader_late_to_admins
            send_leader_late_to_admins(db, req)
        except Exception:   # the request stands even if Telegram is unreachable
            logger.exception("late-open: could not send request %s to admins", req.id)
    return {"id": req.id, "status": req.status}


@router.post("/leaders/late/{req_id}/decide")
def decide_late_open(
    req_id: int,
    body: dict = Body(...),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("leaders")),
):
    """Approve or reject a request — admins only. Approving an already-approved
    day (or rejecting a rejected one) is a no-op, not an error, so two admins
    tapping at once never produces a contradiction."""
    if not _may_decide(db, payload):
        raise HTTPException(status_code=403, detail="Admins only")
    status = str(body.get("status") or "")
    if status not in ("approved", "rejected"):
        raise HTTPException(status_code=400, detail="status must be approved|rejected")

    req = db.query(LeaderLateRequest).filter_by(id=req_id).first()
    if req is None:
        raise HTTPException(status_code=404, detail="No such request")

    tid = int(payload["sub"]) if str(payload.get("sub") or "").isdigit() else None
    was = req.status
    changed = decide_late_request(db, req, status, payload.get("full_name"), tid)
    # `changed` False = a second admin tapped the same card; the ruling stands
    # and the register says the request was already in that state.
    action_log.enrich(
        target_kind="day", target_id=req.id, target_name=req.leader_name,
        unit_id=req.manager_id, day=req.date, reason=req.reason,
        details=[("leader", req.leader_name), ("status", req.status)]
                + ([] if changed else [("note", "no_change")]),
        changes=[("status", was, status)] if changed else None,
    )
    if changed:
        # Every admin's DM card gets the outcome and loses its buttons, whichever
        # surface the decision came from.
        try:
            from app.approvals import edit_admin_notices
            edit_admin_notices("leader_late", req.id, status, payload.get("full_name"))
        except Exception:
            logger.exception("late-open: could not edit admin notices for %s", req.id)
    return {"id": req.id, "status": req.status, "changed": changed}


@router.delete("/leaders/late/{req_id}")
def cancel_late_open(
    req_id: int,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_page("leaders")),
):
    """Withdraw a request that has not been decided yet. The requester can take
    back their own; an admin can clear any. A decided one stays on the record —
    it is the audit trail for a day that counts (or pointedly does not)."""
    req = db.query(LeaderLateRequest).filter_by(id=req_id).first()
    if req is None:
        raise HTTPException(status_code=404, detail="No such request")
    if req.status != "pending":
        raise HTTPException(status_code=409, detail="Already decided")
    mine = req.requested_by_profile and req.requested_by_profile == identity.viewer_profile_key(db, payload)
    if not (_may_decide(db, payload) or mine):
        raise HTTPException(status_code=403, detail="Not your request")

    # Read off the row before it goes: after the delete these attributes have
    # no row behind them.
    who_for, day_for = req.leader_name, req.date
    unit_for, why = req.manager_id, req.reason
    db.delete(req)
    db.commit()
    action_log.enrich(
        target_kind="day", target_id=req_id, target_name=who_for,
        unit_id=unit_for, day=day_for, reason=why,
        details=[("leader", who_for), ("status", "cancelled")],
    )
    try:
        from app.approvals import edit_admin_notices
        edit_admin_notices("leader_late", req_id, "cancelled", payload.get("full_name"))
    except Exception:
        logger.exception("late-open: could not clear admin notices for %s", req_id)
    return {"ok": True}


# ── Sheet proof photos ────────────────────────────────────────────────────────
# The Fillout form uploads a leader's proof photo to Google Drive and writes the
# SHARE url into the sheet cell. That url is an HTML viewer page, not an image —
# a spreadsheet renders it because Sheets resolves the file itself, but a browser
# <img src> pointed at it loads markup and fires onerror. On top of that the app's
# CSP is img-src 'self' data: blob:, so a foreign image host would be blocked even
# if the url did serve bytes.
#
# So the page fetches proof photos THROUGH here, exactly as bot photos already go
# through /api/leader-tasks/media/…: one origin, no CSP hole, and the Drive-share
# → direct-content rewrite lives in one place (services/leader_ai.fetch_sheet_image,
# which the AI proof reviewer has been reading these same photos with all along).

_PHOTO_HOSTS = {"drive.google.com", "docs.google.com",
                "drive.usercontent.google.com"}


def _photo_allowed(db: Session, url: str) -> bool:
    """The url arrives from the client, so it has to be vouched for — otherwise
    the endpoint is a general-purpose fetcher for anyone with page access
    (fetch_sheet_image blocks internal addresses, not the public web).

    Two ways to vouch. The cheap one is the host: Google's own file hosts, which
    is what the Drive-backed form writes today. Anything else has to be a string
    the SHEET itself put in a checklist row — so if the form is ever repointed at
    another upload host, its photos keep working without a code change here,
    while an arbitrary url still gets nothing."""
    host = (urlparse(url).hostname or "").lower()
    if host in _PHOTO_HOSTS or host.endswith(".googleusercontent.com"):
        return True
    if not url.startswith(("http://", "https://")):
        return False
    return db.query(LeaderChecklist.id).filter(
        cast(LeaderChecklist.tasks, Text).contains(url, autoescape=True)
    ).first() is not None


# Every /api response is Cache-Control: no-store (NoStoreAPIMiddleware), so the
# browser re-asks on each open of the detail modal — and a 20-photo day would be
# 20 fresh Drive round-trips every time. A small server-side TTL cache absorbs
# that: reopening a report is instant and Google sees one fetch per photo.
_PHOTO_TTL = 900.0                    # seconds
_PHOTO_MAX = 48                       # entries
_PHOTO_MAX_BYTES = 4 * 1024 * 1024    # don't cache anything oversized
_photo_cache: dict[str, tuple[float, bytes, str]] = {}
_photo_lock = threading.Lock()


def _photo_cached(url: str) -> tuple[bytes, str] | None:
    now = monotonic()
    with _photo_lock:
        hit = _photo_cache.get(url)
        if not hit:
            return None
        stamp, data, ctype = hit
        if now - stamp > _PHOTO_TTL:
            _photo_cache.pop(url, None)
            return None
        return data, ctype


def _photo_store(url: str, data: bytes, ctype: str) -> None:
    if len(data) > _PHOTO_MAX_BYTES:
        return
    now = monotonic()
    with _photo_lock:
        # drop what expired, then the oldest, so the dict can't grow unbounded
        for k in [k for k, (s, _, _) in _photo_cache.items() if now - s > _PHOTO_TTL]:
            _photo_cache.pop(k, None)
        while len(_photo_cache) >= _PHOTO_MAX:
            _photo_cache.pop(min(_photo_cache, key=lambda k: _photo_cache[k][0]), None)
        _photo_cache[url] = (now, data, ctype)


def photo_scope_ok(db: Session, payload: dict, uid: str | None,
                   in_report) -> bool:
    """May this viewer fetch a proof photo they reached through report `uid`?

    The day report is auth-only by design — the brigadir it is written for
    often has no `leaders` page grant — but its photos hung off endpoints that
    were page-gated, so the score, the verdicts and the windows loaded while
    every thumbnail 403'd. A report that says "the proof does not show the work"
    and then cannot show the proof is an accusation with the evidence removed.

    So a photo is authorised the way the report is: by the ROW it belongs to.
    `in_report(row)` asks the caller's own question — does this report actually
    contain the photo being requested — because scope alone would otherwise let
    anyone name a report they can read and pull any photo on the platform
    through it.
    """
    if not uid:
        return False
    # An OPEN day too: a task submitted this morning can be objected to before
    # its day closes (`build_report_row`), and the appeal chat then shows its
    # photos through this very door.
    row = build_report_row(db, uid, allow_open=True)
    if row is None:
        return False
    if report_scope_ok(db, payload, row):
        return bool(in_report(row))
    # Somebody an admin brought into an objection's chat sees the photos of
    # the task that objection is about — that task only, never the whole day
    # (the report itself is not theirs to read).
    tasks = _member_dispute_tasks(db, payload, uid)
    if not tasks:
        return False
    return bool(in_report({**row, "tasks": [
        t for t in (row.get("tasks") or []) if int(t.get("id") or 0) in tasks]}))


def _member_dispute_tasks(db: Session, payload: dict, uid: str) -> set[int]:
    """The task ids of report `uid` whose objection chats the viewer was
    brought into by an admin."""
    ids = leader_appeal_chat.member_threads(
        db, leader_appeal_chat.DISPUTE, identity.viewer_profile_key(db, payload))
    if not ids:
        return set()
    rows = db.query(LeaderAiDispute).filter(LeaderAiDispute.id.in_(ids)).all()
    from app.services import leader_reports
    uids = leader_reports.uids_of_refs(db, [r.ref for r in rows])
    return {int(r.task_id) for r in rows if uids.get(r.ref) == uid}


@router.get("/leaders/photo")
def get_leader_photo(
    url: str = Query(..., max_length=2000),
    uid: str | None = Query(None, max_length=200),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_auth),
):
    """Stream one sheet proof photo, rewritten from its Drive share url to the
    direct-content host and served from this origin.

    Two doors, because two surfaces show these photos. The register's detail
    modal is behind the `leaders` page, as it always was. The day report is
    auth-only and passes its `uid`, which authorises the photo against that
    report's own row scope — see `photo_scope_ok`.
    """
    if not page_allowed(db, payload, "leaders") and not photo_scope_ok(
        db, payload, uid,
        lambda row: any(url in (t.get("photo") or "")
                        for t in (row.get("tasks") or [])),
    ):
        raise HTTPException(status_code=404, detail="Photo not found")
    if not _photo_allowed(db, url):
        raise HTTPException(status_code=400, detail="Unsupported photo host")

    hit = _photo_cached(url)
    if hit is None:
        from app.services.leader_ai import fetch_sheet_image
        try:
            data, ctype = fetch_sheet_image(url)
        except Exception as exc:
            # 502, not 500: the failure is upstream (Drive permissions, a deleted
            # file), and the page's retry button is the right answer to it.
            logger.warning("leaders: proof photo unreachable (%s): %s", url, exc)
            raise HTTPException(status_code=502, detail=f"Photo unreachable: {exc}")
        _photo_store(url, data, ctype)
    else:
        data, ctype = hit
    return Response(content=data, media_type=ctype)


# ── taking a leader-day OUT of the results ───────────────────────────────────

_EXCL_CAP = 400          # one press, one batch — a bulk bar, not a migration


@router.post("/leaders/exclusions")
def set_exclusions(
    body: dict = Body(...),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_auth),
):
    """Exclude leader-days from the results, or put them back.

    **Admin-only, and deliberately not grantable** — no capability names it, so
    `page.view.leaders` at "all" does not reach it either. It moves the score of
    a leader AND of their brigadir, and it is the one control on the platform
    that can make a bad night cost nobody anything; that authority is the same
    one that opens a late day, and it is not delegated for the same reason.

    The candidates come from `/api/leaders` — the register's own projection for
    a day that was filed, and the leader roster served beside it for a day that
    was not. The second is not a loophole in the first: the page scores over the
    CALENDAR days of a period, so an unfiled day already costs its leader a full
    slot of the denominator, and it was the only day an operator could not
    forgive. This endpoint has never needed the row to exist — the key is the
    leader-DAY — and `leader_exclusions.orphan_rows` gives the decision a
    register row from the next read on.

    `excluded: false` lifts. A reason is mandatory to exclude and pointless to
    lift, because the reason answers "why does this day not count" and a day
    that counts needs no answer.
    """
    if not leaders_admin(db, payload):
        raise HTTPException(403, "Faqat administrator")

    items = body.get("items") or []
    if not isinstance(items, list) or not items:
        raise HTTPException(400, "Kun tanlanmagan")
    if len(items) > _EXCL_CAP:
        raise HTTPException(400, f"Bir vaqtda {_EXCL_CAP} tadan ko'p kun bo'lmaydi")

    on = bool(body.get("excluded", True))
    reason = str(body.get("reason") or "").strip()
    if on and not reason:
        raise HTTPException(400, "Sabab majburiy")
    notify = bool(body.get("notify", True))
    who = payload.get("full_name") or "admin"

    done, told, dropped = 0, 0, 0
    seen: set[str] = set()
    for raw in items:
        if not isinstance(raw, dict):
            continue
        date = str(raw.get("date") or "")[:10]
        if len(date) != 10 or date[4] != "-" or date[7] != "-":
            continue
        lid = raw.get("leader_id")
        lid = int(lid) if str(lid or "").isdigit() else None
        name = str(raw.get("leader") or "") or None
        if not lid and not name:
            continue                       # nothing to key the decision by
        k = leader_exclusions.key(lid, name, date)
        if k in seen:
            continue                       # the same day sent twice in one batch
        seen.add(k)
        score = raw.get("score")
        score = float(score) if isinstance(score, (int, float)) else None
        mgr = raw.get("manager_id")
        mgr = int(mgr) if str(mgr or "").isdigit() else None

        if on:
            row, created = leader_exclusions.exclude(
                db, leader_id=lid, leader_name=name, date=date,
                manager_id=mgr, reason=reason, score=score, actor=who)
            if not created:
                continue                   # already out; the reason was updated
            # Whatever was queued before the decision would be spent on Gemini
            # and then displayed on a day that counts nowhere.
            dropped += leader_exclusions.drop_pending_reviews(db, lid, date)
        else:
            row = leader_exclusions.lift(db, leader_id=lid, leader_name=name,
                                         date=date)
            if row is None:
                continue                   # already counting
            score = score if score is not None else row.score_at
            mgr = mgr if mgr is not None else row.manager_id
        done += 1
        db.commit()

        if notify:
            try:
                told += leader_reports.notify_excluded(
                    db, leader_id=lid, leader_name=name, manager_id=mgr,
                    date=date, score=score, reason=reason, actor=who,
                    restored=not on)
                db.commit()
            except Exception:
                # A DM failure must never roll back the decision: the exclusion
                # is what the register reads, and re-pressing the button would
                # find the day already excluded and tell nobody at all.
                logger.exception("leader-exclusion: could not notify %s on %s",
                                 lid or name, date)
                db.rollback()

    # A bulk decision has no single target, so the row identifies the BATCH and
    # counts what it did. Names are deliberately absent: the batch can be 400
    # leader-days and the register rides in every db-dump, where anything
    # unbounded belongs as a count (the log's own rule).
    action_log.enrich(
        target_kind="day", target_name=f"{done} leader-day(s)",
        reason=reason or None,
        details=[("action", "excluded" if on else "restored"),
                 ("days", done), ("requested", len(seen)),
                 ("notified", told), ("reviews_dropped", dropped)],
    )
    logger.info("leader-exclusion: %s %s leader-day(s) by %s — %s notified, "
                "%s queued review(s) dropped",
                "excluded" if on else "restored", done, who, told, dropped)
    return {"ok": True, "changed": done, "notified": told,
            "reviewsDropped": dropped}


# ── taking a LEADER out of the results, from a date on ───────────────────────

_CUTOFF_CAP = 200        # a cutoff batch is PEOPLE, not days


@router.post("/leaders/cutoffs")
def set_cutoffs(
    body: dict = Body(...),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_auth),
):
    """Stop a leader counting from one day on, or put them back.

    The sibling of `set_exclusions` above, and deliberately a separate door
    rather than a widening of it: that one takes leader-DAYS and this one takes
    PEOPLE plus one date. The same authority governs both — **admin-only, and
    deliberately not grantable**, because it moves a leader's score and their
    brigadir's, and no capability names it.

    What it cannot express is the whole reason it exists. An exclusion is one
    row per day and the future has no days in it yet, so «from the 21st onwards»
    written as exclusions means writing rows for days that do not exist and then
    writing more every morning forever — and the morning that stops, the leader
    silently starts scoring 0 again. One record per decision goes on answering
    after the person who made it has stopped looking.

    `cutoff: false` lifts, and every day the cutoff covered comes back at the
    score it always had — nothing was ever written onto one. A reason is
    mandatory to cut and pointless to lift, because the reason answers "why do
    these days not count" and days that count need no answer.
    """
    if not leaders_admin(db, payload):
        raise HTTPException(403, "Faqat administrator")

    items = body.get("items") or []
    if not isinstance(items, list) or not items:
        raise HTTPException(400, "Lider tanlanmagan")
    if len(items) > _CUTOFF_CAP:
        raise HTTPException(400, f"Bir vaqtda {_CUTOFF_CAP} tadan ko'p lider bo'lmaydi")

    on = bool(body.get("cutoff", True))
    frm = str(body.get("from") or "")[:10]
    if on and (len(frm) != 10 or frm[4] != "-" or frm[7] != "-"):
        raise HTTPException(400, "Sana tanlanmagan")
    reason = str(body.get("reason") or "").strip()
    if on and not reason:
        raise HTTPException(400, "Sabab majburiy")
    notify = bool(body.get("notify", True))
    who = payload.get("full_name") or "admin"

    done, told, dropped = 0, 0, 0
    seen: set[str] = set()
    for raw in items:
        if not isinstance(raw, dict):
            continue
        lid = raw.get("leader_id")
        lid = int(lid) if str(lid or "").isdigit() else None
        # Clamped to the `leader_name` column's own width, because the key is
        # built FROM it: `n<name>` has to fit `leader_key`'s String(200), and an
        # unbounded body field would otherwise fail the insert half-way through
        # a batch that has already committed the leaders before it.
        name = str(raw.get("leader") or "")[:160] or None
        if not lid and not name:
            continue                       # nothing to key the decision by
        k = leader_cutoffs.person_key(lid, name)
        if k in seen:
            continue                       # the same leader sent twice
        seen.add(k)
        mgr = raw.get("manager_id")
        mgr = int(mgr) if str(mgr or "").isdigit() else None

        if on:
            row, prev, prev_reason = leader_cutoffs.set_cutoff(
                db, leader_id=lid, leader_name=name, from_date=frm,
                manager_id=mgr, reason=reason, actor=who)
            # Genuinely nothing to say: same floor, same reason. Anything else
            # counts and is announced — a rewritten reason is DMed to two people
            # and printed on every report banner, so changing it while reporting
            # «0 changed» and telling nobody is the one outcome the operator can
            # never see.
            if prev == frm and (prev_reason or "") == reason:
                db.commit()
                continue
            # Only what the decision NEWLY covers. A first cutoff, or one moved
            # EARLIER, drags days into the cut that are already queued — those
            # would be spent on Gemini and then displayed on days that count
            # nowhere. A cutoff moved LATER does the opposite: it hands days
            # back, and dropping their queued verdicts would take the answer
            # away from exactly the days that just started counting again.
            if prev is None or frm < prev:
                dropped += leader_cutoffs.drop_pending_reviews(db, lid, frm)
        else:
            row = leader_cutoffs.lift(db, leader_id=lid, leader_name=name)
            if row is None:
                continue                   # already counting
            frm_row = str(row.from_date)[:10]
            mgr = mgr if mgr is not None else row.manager_id
            name = name or row.leader_name
        done += 1
        db.commit()

        if notify:
            try:
                told += leader_reports.notify_cutoff(
                    db, leader_id=lid, leader_name=name, manager_id=mgr,
                    from_date=frm if on else frm_row, reason=reason,
                    actor=who, restored=not on)
                db.commit()
            except Exception:
                # A DM failure must never roll back the decision: the cutoff is
                # what every reader reads, and re-pressing the button would find
                # the leader already cut and tell nobody at all.
                logger.exception("leader-cutoff: could not notify %s", lid or name)
                db.rollback()

    # A bulk decision has no single target, so the row identifies the BATCH and
    # counts what it did. Names are deliberately absent: the register rides in
    # every db-dump, where anything unbounded belongs as a count.
    action_log.enrich(
        target_kind="leader", target_name=f"{done} leader(s)",
        reason=reason or None,
        details=[("action", "cutoff" if on else "restored"),
                 ("from", frm or "—"), ("leaders", done),
                 ("requested", len(seen)), ("notified", told),
                 ("reviews_dropped", dropped)],
    )
    logger.info("leader-cutoff: %s %s leader(s) from %s by %s — %s notified, "
                "%s queued review(s) dropped",
                "cut" if on else "restored", done, frm or "—", who, told, dropped)
    return {"ok": True, "changed": done, "notified": told,
            "reviewsDropped": dropped}


# ── Late proofs: the two-stage queue ─────────────────────────────────────────
# The dashboard half of services/leader_late_proof.py. The bot card and this
# page are two views of ONE row and one rule — every write here goes through
# the same `decide_supervisor` / `decide_admin` the Telegram buttons call, so a
# ruling made in a workshop and a ruling made at a desk cannot end differently.

LATE_PROOF_CAP = 400


def _lp_stage_rights(db: Session, payload: dict, row) -> tuple[bool, bool]:
    """(may rule at stage 1, may rule at stage 2) for this caller on this row.

    Authority is per ROW, not per page: a brigadir owns their own unit's late
    proofs and nobody else's, and only an admin can put a point back. A "see
    all" page grant widens READING and never this — the same rule the late-day
    flow already states. «Lider nazorati — admin» rules both stages.
    """
    if leaders_admin(db, payload):
        return True, True
    is_sup = (payload.get("role") == "supervisor"
              and row.manager_id is not None
              and int(payload.get("role_id") or 0) == int(row.manager_id))
    return is_sup, False


def _iso(ts) -> str | None:
    return ts.isoformat() if ts else None


def _lp_item(db: Session, row, names: dict, mgr_names: dict,
             can_act: bool = False, media: list | None = None,
             leaders: dict | None = None) -> dict:
    # A list hands every card's photos in at once (`photos_for`); one card
    # read alone (the appeal chat) asks for its own.
    if media is None:
        media = leader_late_proof.photos(db, row.id)
    return {
        "id": row.id,
        "status": row.status,
        # Whether THIS caller may rule on THIS row, decided by the same
        # `_lp_stage_rights` the write re-checks. The page used to derive it
        # from two page-level flags, which is a different question: a
        # supervisor holding the leaders page at scope «all» is served every
        # unit's rows, and "you are a brigadir" is not "you are THIS unit's
        # brigadir". Every foreign card then grew buttons that answered 403.
        "canAct": bool(can_act),
        # Filed and not yet sent to the brigadir — it goes once every leader
        # of the unit has closed the day (`leader_late_proof.release`).
        "held": bool(row.held),
        "date": row.date,
        "shift": row.shift,
        "taskId": row.task_id,
        "taskName": (names.get((row.manager_id, row.leader_id)) or {}).get(row.task_id),
        "leader": (leaders or {}).get(row.leader_id) or row.leader_name,
        "leaderId": row.leader_id,
        "supervisor": mgr_names.get(row.manager_id),
        "managerId": row.manager_id,
        "deadline": row.deadline,
        "reason": row.reason,
        "uid": row.uid,
        # EVERY instant on this card is the plant's wall clock — see
        # `leader_late_proof.local`. The card sets a filing time against a
        # deadline, so one of them arriving in another zone does not read as a
        # timezone bug: it reads as a leader who filed five hours EARLY on a
        # queue whose whole entry condition is that they filed late.
        "at": _iso(leader_late_proof.local(row.created_at)),
        # The deadline as an instant, and the subtraction. Served rather than
        # computed on the client for the reason `deck-window` is: which day the
        # hour falls on is a RULE (the shift anchor), and a JavaScript copy of
        # it would drift until the card and the register named two numbers.
        "dueAt": _iso(leader_late_proof.local(row.due_at)),
        "lateMin": leader_late_proof.late_minutes(row),
        # WHICH DOOR each photo came through, and WHEN it arrived. A stamped
        # in-app shot and a file the leader picked must not read identically to
        # the reviewer, or the stamp becomes decoration — the one way offering
        # both doors could weaken the camera. NULL source predates the camera
        # door and reads as upload.
        #
        # `at` is when the shot was TAKEN (camera only — an uploaded file
        # carries no instant this platform can vouch for); `got` is when the
        # server RECEIVED it, which both doors can answer and which is the
        # question a reviewer asking "when did they send this" is asking.
        "photos": [{"id": m.id, "pos": m.pos,
                    "source": m.source or "upload", "stamp": m.stamp,
                    "at": _iso(leader_late_proof.local(m.captured_at)),
                    "got": _iso(leader_late_proof.local(m.received_at))}
                   for m in media],
        "sup": {
            "action": row.sup_action, "note": row.sup_note,
            "by": row.sup_by_name,
            "at": _iso(leader_late_proof.local(row.sup_at)),
        } if row.sup_action else None,
        "adm": {
            "action": row.adm_action, "note": row.adm_note,
            "by": row.adm_by_name,
            "at": _iso(leader_late_proof.local(row.adm_at)),
        } if row.adm_action else None,
    }


@router.get("/leaders/late-proofs")
def list_late_proofs(
    status: str | None = Query(None),
    date_from: str | None = Query(None, alias="from"),
    date_to: str | None = Query(None, alias="to"),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_auth),
):
    """The «Kechikkan isbotlar» queue — every proof filed after its deadline.

    Scoped like every other read on this page: an admin sees all, a brigadir
    their own unit's, a leader their own. Reading is not ruling — the two
    `can*` flags say whose turn it is, and every write re-checks them per row.

    `todo` is what the tab badge counts: the rows waiting on THIS caller. A
    brigadir never carries a badge for an uplifted row they cannot decide, and
    an admin never carries one for a row still sitting with a brigadir.
    """
    role = payload.get("role")
    is_admin = leaders_admin(db, payload)
    q = db.query(LeaderLateProof)
    if status:
        q = q.filter(LeaderLateProof.status == status)
    if not (is_admin or role in ("shift-manager", "top-manager")
            or page_scope_is_all(db, payload, "leaders")):
        if role == "supervisor":
            q = q.filter(LeaderLateProof.manager_id == payload.get("role_id"))
        elif role == "leader":
            # A leader reads their OWN filings — the whole flow asks them to
            # explain themselves, so the answer has to be visible to them.
            own = identity.viewer_leader_profile_ids(db, payload)
            if not own:
                return {"items": [], "canSupervise": False, "canApprove": False,
                        "todo": 0}
            q = q.filter(LeaderLateProof.leader_id.in_(own))
        else:
            return {"items": [], "canSupervise": False, "canApprove": False,
                    "todo": 0}
    if role != "leader":
        # A HELD filing has not been sent to anybody yet — it goes out when
        # every leader of the unit has closed the day (`leader_late_proof.
        # release`). Its leader sees it; nobody else until then.
        q = q.filter(LeaderLateProof.held.is_(False))
    # Every open row, plus the settled ones of the page's period — the same
    # rule, for the same reason, as the objection queue (`_appeal_rows`).
    rows = _appeal_rows(q, LeaderLateProof, leader_late_proof.OPEN_STATES,
                        LATE_PROOF_CAP, _period(date_from), _period(date_to))

    names = leader_reports.names_for_pairs(
        db, {(r.manager_id, r.leader_id) for r in rows}, {}) if rows else {}
    # The REGISTER's names (`_unit_labels`), so the page's supervisor and
    # leader pickers reach these cards — a bare Manager.name is a string the
    # picker does not hold when the sheet spells the unit otherwise.
    mgr_names = _unit_labels(db, db.query(Manager).all()) if rows else {}
    lead_names = _leader_labels(db, {r.leader_id for r in rows})

    todo = 0
    acts = {}
    for r in rows:
        sup_ok, adm_ok = _lp_stage_rights(db, payload, r)
        acts[r.id] = ((r.status == leader_late_proof.SUPERVISOR and sup_ok)
                      or (r.status == leader_late_proof.ADMIN and adm_ok))
        if acts[r.id]:
            todo += 1
    media = leader_late_proof.photos_for(db, [r.id for r in rows])
    items = [_lp_item(db, r, names, mgr_names, acts.get(r.id, False),
                      media=media.get(r.id, []), leaders=lead_names)
             for r in rows]
    _attach_chat(db, payload, leader_appeal_chat.LATE, items)
    return {
        "items": items,
        "canSupervise": is_admin or role == "supervisor",
        "canApprove": is_admin,
        "todo": todo,
    }


@router.post("/leaders/late-proofs/{late_id}/decide")
def decide_late_proof(
    late_id: int,
    body: dict = Body(...),
    db: Session = Depends(get_db),
    payload: dict = Depends(require_auth),
):
    """Rule on one late proof. WHICH ruling is decided by the row's own stage.

    One endpoint rather than two, for the same reason `_settle_dispute` is one
    core: the stage is a property of the row, so a caller naming the stage could
    name the wrong one — and the answer to "which decision is available here"
    must not be able to differ between the page and the server.
    """
    row = db.query(LeaderLateProof).filter_by(id=late_id).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Not found")
    action = str(body.get("action") or "").strip()
    note = str(body.get("note") or "").strip()
    sup_ok, adm_ok = _lp_stage_rights(db, payload, row)
    # The house spelling of "who did this" on this page — the same two lines
    # `decide_dispute` uses, so one person is named one way in the register.
    who = payload.get("full_name") or "—"
    tid = int(payload["sub"]) if str(payload.get("sub") or "").isdigit() else None
    prof_key = identity.viewer_profile_key(db, payload)
    role = payload.get("role")

    if row.status == leader_late_proof.SUPERVISOR:
        if not sup_ok:
            raise HTTPException(status_code=403, detail="Not yours to decide")
        if action not in ("rejected", "uplifted"):
            raise HTTPException(status_code=400,
                                detail="action must be rejected or uplifted")
        # BOTH stage-1 rulings need the brigadir's own words (2026-09-26).
        if not note:
            raise HTTPException(
                status_code=400,
                detail=("A comment is required to pass this up"
                        if action == "uplifted" else
                        "A comment is required to refuse this — the leader is told why"))
        try:
            leader_late_proof.decide_supervisor(
                db, row, action=action, note=note, actor_name=who,
                actor_telegram=tid, actor_profile=prof_key, actor_role=role)
        except leader_late_proof.Refused as e:
            raise HTTPException(status_code=409, detail=str(e))
        db.commit()
        action_log.enrich(
            target_kind="task", target_id=row.id, target_name=row.leader_name,
            unit_id=row.manager_id, day=row.date, reason=note or row.reason,
            details=[("leader", row.leader_name), ("task_id", row.task_id)],
            changes=[("status", leader_late_proof.SUPERVISOR, row.status)],
        )
        _lp_after(db, row, stage="supervisor", uplifted=(action == "uplifted"),
                  actor_profile=prof_key, actor_telegram=tid)
        return {"ok": True, "status": row.status}

    if row.status == leader_late_proof.ADMIN:
        if not adm_ok:
            raise HTTPException(status_code=403, detail="Admins only")
        if action not in ("approved", "rejected"):
            raise HTTPException(status_code=400,
                                detail="action must be approved or rejected")
        # Same rule as the objection chain next door: a refusal is the last
        # word and the leader is told the reason, so there has to be one.
        if action == "rejected" and not note:
            raise HTTPException(
                status_code=400,
                detail="A comment is required to refuse this — the leader is told why")
        try:
            leader_late_proof.decide_admin(
                db, row, action=action, note=note or None, actor_name=who,
                actor_telegram=tid, actor_profile=prof_key, actor_role=role)
        except leader_late_proof.Refused as e:
            raise HTTPException(status_code=409, detail=str(e))
        db.commit()
        action_log.enrich(
            target_kind="task", target_id=row.id, target_name=row.leader_name,
            unit_id=row.manager_id, day=row.date, reason=note or row.reason,
            details=[("leader", row.leader_name), ("task_id", row.task_id)],
            changes=[("status", leader_late_proof.ADMIN, row.status)],
        )
        _lp_after(db, row, stage="admin", uplifted=False,
                  actor_profile=prof_key, actor_telegram=tid)
        return {"ok": True, "status": row.status}

    raise HTTPException(status_code=409, detail="Already decided")


def _lp_after(db: Session, row, *, stage: str, uplifted: bool,
              actor_profile: str | None = None,
              actor_telegram: int | None = None) -> None:
    """Everything a ruling owes the outside world, and none of it fatal.

    A DM that will not send must never roll back a decision somebody already
    made — re-pressing would then find the row already decided and tell nobody
    at all, which is strictly worse than a missing message. The ended cards are
    retired, an uplift puts the admins' card out, and ALL three parties hear
    about the ruling — the admins who just got the card with the bell alone.
    """
    carded: set[int] = set()
    try:
        from app.telegram_bot import _admin_ids, _lp_retire, _lp_send_to_admins
        key = ("lp_done_uplifted" if uplifted
               else f"lp_done_{row.status}")
        _lp_retire(db, row, "sup" if stage == "supervisor" else "adm", key)
        if uplifted:
            carded = set(_admin_ids()) | (_lp_send_to_admins(db, row) or set())
    except Exception:
        logger.warning("late-proof card retire/forward failed", exc_info=True)
    leader_late_proof.notify_decided(db, row, stage=stage,
                                     actor_profile=actor_profile,
                                     actor_telegram=actor_telegram,
                                     skip_dm=carded)
    if row.status == leader_late_proof.APPROVED:
        leader_late_proof.rescore(db, row)


@router.post("/leaders/late-proofs/{late_id}/undo")
def undo_late_proof(
    late_id: int,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_auth),
):
    """Take a ruling on a late proof back and REOPEN it at the stage it was
    made at (2026-09-26 — the twin of `undo_dispute`). The same chat opens
    again with that stage's buttons; an approval's point is taken back until
    somebody rules again, and the day re-scores."""
    if not leaders_admin(db, payload):
        raise HTTPException(status_code=403, detail="Admins only")
    row = db.query(LeaderLateProof).filter_by(id=late_id).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Not found")
    if row.status in leader_late_proof.OPEN_STATES:
        raise HTTPException(status_code=409, detail="Not decided yet")
    who = payload.get("full_name") or ""
    tid = int(payload["sub"]) if str(payload.get("sub") or "").isdigit() else None
    prof_key = identity.viewer_profile_key(db, payload)
    try:
        was = leader_late_proof.undo(db, row, actor_name=who, actor_telegram=tid,
                                     actor_profile=prof_key)
    except leader_late_proof.Refused as e:
        raise HTTPException(status_code=409, detail=str(e))
    db.commit()
    action_log.enrich(
        target_kind="task", target_id=row.id, target_name=row.leader_name,
        unit_id=row.manager_id, day=row.date, reason=row.reason,
        details=[("leader", row.leader_name), ("task_id", row.task_id)],
        changes=[("status", was, row.status)],
    )
    leader_late_proof.notify_undone(db, row, actor_name=who,
                                    actor_profile=prof_key, actor_telegram=tid)
    if was == leader_late_proof.APPROVED:
        leader_late_proof.rescore(db, row)
    return {"ok": True, "status": row.status, "was": was}


@router.get("/leaders/late-proofs/{late_id}/photo/{media_id}")
def late_proof_photo(
    late_id: int,
    media_id: int,
    db: Session = Depends(get_db),
    payload: dict = Depends(require_auth),
):
    """One late-proof photo, streamed through the token-hiding proxy.

    Row-scoped like the day report's own photo door, and checked against THIS
    late proof: without the second half a readable queue would become a fetcher
    for any late-proof photo on the platform.
    """
    row = db.query(LeaderLateProof).filter_by(id=late_id).first()
    if row is None:
        raise HTTPException(status_code=404, detail="Not found")
    role = payload.get("role")
    if not leaders_admin(db, payload):
        allowed = (role in ("shift-manager", "top-manager")
                   or page_scope_is_all(db, payload, "leaders")
                   or (role == "supervisor" and row.manager_id is not None
                       and int(payload.get("role_id") or 0) == int(row.manager_id))
                   # The LEADER reads their own. `list_late_proofs` already
                   # serves them the row — the flow asks them to explain
                   # themselves, so the answer has to be visible to them — and
                   # without this every photo id it handed them 403'd, which is
                   # exactly when a leader goes looking for the shot they just
                   # took.
                   #
                   # Fenced on `role == "leader"`, as every other caller of
                   # this helper is. It matches leader profiles by NAME FOLD,
                   # which is unique across the leader roster and across
                   # nothing else — unfenced it would let any authenticated
                   # session whose full name folds the same (a supervisor, a
                   # guest, a worker) read that leader's proofs.
                   or (role == "leader" and row.leader_id is not None
                       and int(row.leader_id) in
                       identity.viewer_leader_profile_ids(db, payload))
                   # Somebody an admin brought into this proof's chat: the
                   # photos are what they were brought in to look at.
                   or leader_appeal_chat.is_member(
                       db, leader_appeal_chat.LATE, row.id,
                       identity.viewer_profile_key(db, payload)))
        if not allowed:
            raise HTTPException(status_code=403, detail="Not allowed")
    m = (db.query(LeaderLateProofMedia)
         .filter_by(id=media_id, late_id=late_id).first())
    if m is None:
        raise HTTPException(status_code=404, detail="Not found")
    from app.routers.leader_tasks import _stream_tg_file
    return _stream_tg_file(m.file_id)
