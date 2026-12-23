"""«Savollar banki» · «Tarix» (2026-12-23) — the question bank's own history.

The operator: «Savollar bankasi uchun actions history kerak». Until then the
only place to see who added, edited, archived or restored a question was the
admin «Jurnal» (`/panel/logs`) — every action of the platform in one list.

**Read from the action register (`action_logs`); nothing new is stored** — the
«Uskunalar» · «Tarix» rule (`docs/equipment.md`). The bank's writers are the
three endpoints of `routers/assessment.py` (the middleware's row, filled in by
`action_log.enrich`), «Namunalarni o'chirish», and the one-shot imports,
translations and moves of `startup.py` (source `system`). Their action keys are
`ACTIONS`; the history is the `done` rows carrying one of them.

What a row can say depends on what its writer recorded:

  * an EDIT names its question (`target_id`) and every field's old → new;
  * an ARCHIVE / RESTORE names its question; which of the two it was is the
    `archived` pair of its details;
  * an ADD names its questions as `("ids", [..])` — from 2026-12-23. An add
    recorded before that says how many, of which department and type, and not
    which: the questions' own «Qo'shilgan» (date · who) is on the bank's rows
    and under one question's history;
  * a system row says how many it touched and where they came from.

A save that changed nothing, an add whose every line was already in the bank
and a job that found nothing to do wrote a row too; none of them is history,
and all are left out (`_NOTHING`).
"""
from __future__ import annotations

from datetime import date as date_t, datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import String, and_, cast, func, not_, or_, select
from sqlalchemy.orm import Session

from app.models import ActionLog, AssessmentQuestion

TASHKENT = timezone(timedelta(hours=5))

ADDED = "assessment.questions_added"
EDITED = "assessment.question_edited"
ARCHIVED = "assessment.question_archived"      # an archive AND a restore

# action key → the kind the page words
ACTIONS = {
    ADDED: "added",
    "assessment.questions_imported": "added",
    EDITED: "edited",
    "assessment.questions_translated": "translated",
    "assessment.questions_moved": "moved",
    ARCHIVED: "archived",
    "assessment.questions_archived": "archived",
    "assessment.samples_archived": "archived",
    "assessment.samples_deleted": "deleted",
}
KINDS = ("added", "edited", "translated", "moved", "archived", "restored", "deleted")

# where a row about SEVERAL questions says how many
_COUNT_KEYS = {"added": "added", "edited": "spelling_fixed_questions", "translated": "questions",
               "moved": "moved", "archived": "archived", "deleted": "questions"}
# the details the page words beside the count
_INFO_KEYS = ("skipped", "answered", "source", "from", "to", "assessments")

# A row whose writer changed NOTHING — a job that found nothing to import, an
# add whose every line was already in the bank: (action, the pairs that say so).
_NOTHING = (
    (ADDED, [["added", 0]]),
    ("assessment.questions_imported", [["added", 0], ["answered", 0]]),
    ("assessment.questions_translated", [["questions", 0], ["answers", 0]]),
    ("assessment.questions_moved", [["moved", 0]]),
    ("assessment.questions_archived", [["archived", 0]]),
    ("assessment.samples_archived", [["archived", 0]]),
    ("assessment.samples_deleted", [["questions", 0]]),
    (EDITED, [["spelling_fixed_questions", 0], ["spelling_fixed_answers", 0]]),
)

SNIPPET = 200


def snippet(text: Optional[str]) -> Optional[str]:
    """A question on one line, for the register's `target_name` — the name a
    row keeps, whatever the question reads later."""
    s = " ".join((text or "").split())
    return s[:SNIPPET] or None


def _day(s: Optional[str]) -> Optional[date_t]:
    if not s:
        return None
    try:
        return datetime.strptime(s, "%Y-%m-%d").date()
    except ValueError:
        raise ValueError("bad_date")


def _like(q: str) -> str:
    return "%" + q.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"


def _has(pairs: list):
    """`details` holds these pairs (JSONB containment) — false, never NULL,
    for a row with no details."""
    return func.coalesce(ActionLog.details.contains(pairs), False)


def _is_restore():
    return and_(ActionLog.action == ARCHIVED, _has([["archived", False]]))


def query(db: Session, *, date_from: Optional[str] = None, date_to: Optional[str] = None,
          q: str = "", kind: str = "", qid: Optional[int] = None):
    """The filtered history rows, unordered — the list and its count share it.
    The period is read in Tashkent wall-clock days (the Jurnal's rule). Raises
    `ValueError` with the refusal's code."""
    A = ActionLog
    qry = db.query(A).filter(A.action.in_(tuple(ACTIONS)), A.outcome == "done")
    # no history: a person's save that changed nothing, and every `_NOTHING` row
    qry = qry.filter(or_(A.action != EDITED, A.source == "system",
                         func.jsonb_typeof(A.changes) == "array"))
    for action, pairs in _NOTHING:
        qry = qry.filter(not_(and_(A.action == action, _has(pairs))))
    if kind:
        if kind not in KINDS:
            raise ValueError("bad_kind")
        if kind == "restored":
            qry = qry.filter(_is_restore())
        else:
            keys = tuple(a for a, k in ACTIONS.items() if k == kind)
            qry = qry.filter(A.action.in_(keys))
            if kind == "archived":
                qry = qry.filter(not_(_is_restore()))
    if qid is not None:
        # every row that names the question: as its target, or among an add's
        qry = qry.filter(or_(A.target_id == str(qid), _has([["ids", [qid]]])))
    d_from, d_to = _day(date_from), _day(date_to)
    if d_from and d_to and d_from > d_to:
        raise ValueError("bad_range")
    if d_from:
        qry = qry.filter(A.created_at >= datetime.combine(d_from, datetime.min.time(), tzinfo=TASHKENT))
    if d_to:
        qry = qry.filter(A.created_at < datetime.combine(d_to + timedelta(days=1), datetime.min.time(), tzinfo=TASHKENT))
    q = " ".join((q or "").split())
    if q:
        pat = _like(q)
        # found by who did it, by the text the row kept, by any value its
        # changes carry (an old wording), and by the question as it reads
        # today, translations included (a subquery — never a literal list)
        Q = AssessmentQuestion
        now_match = select(cast(Q.id, String)).where(or_(
            Q.text.ilike(pat), cast(Q.text_tr, String).ilike(pat)))
        qry = qry.filter(or_(A.actor_name.ilike(pat), A.target_name.ilike(pat),
                             cast(A.changes, String).ilike(pat), A.target_id.in_(now_match)))
    return qry


def _info(details) -> dict:
    out: dict = {}
    for pair in details or []:
        if isinstance(pair, (list, tuple)) and len(pair) == 2 and isinstance(pair[0], str):
            out[pair[0]] = pair[1]
    return out


def _int(v) -> Optional[int]:
    return v if isinstance(v, int) and not isinstance(v, bool) else None


def _at(v: Optional[datetime]) -> Optional[str]:
    if not v:
        return None
    if v.tzinfo is None:
        v = v.replace(tzinfo=timezone.utc)
    return v.astimezone(TASHKENT).isoformat()


def row(r: ActionLog, live: dict) -> dict:
    """One history row as the page reads it. `live` — the questions named on
    this page, by id, as they stand today."""
    info = _info(r.details)
    kind = "restored" if (r.action == ARCHIVED and info.get("archived") is False) else ACTIONS.get(r.action, "edited")
    qid = int(r.target_id) if (r.target_id or "").isdigit() else None
    question = live.get(qid) if qid is not None else None
    ids = [i for i in info["ids"] if _int(i) is not None] if isinstance(info.get("ids"), list) else []
    count = None
    if qid is None:
        count = _int(info.get(_COUNT_KEYS.get(kind, ""))) or (len(ids) or None)
    return {
        "id": r.id,
        "at": _at(r.created_at),
        "kind": kind,
        "system": r.source == "system",
        "actor": r.actor_name,
        "actor_role": r.actor_role,
        "actor_key": r.actor_profile_key,
        # a row about ONE question: the question today, and the line the row kept
        "question_id": qid,
        "exists": (question is not None) if qid is not None else None,
        "text": question.text if question is not None else None,
        "text_tr": question.text_tr if question is not None else None,
        "name": r.target_name,
        "department": question.department if question is not None else info.get("department"),
        "qtype": question.qtype if question is not None else info.get("type"),
        # a row about several: how many, and which where the row says
        "count": count,
        "ids": ids,
        "changes": [{"f": c[0], "old": c[1], "new": c[2]} for c in (r.changes or [])
                    if isinstance(c, (list, tuple)) and len(c) == 3],
        "info": {k: info[k] for k in _INFO_KEYS if info.get(k) not in (None, "", 0)},   # a zero says nothing
    }


def _head(db: Session, qid: int) -> dict:
    """The question a narrowed view is about — as it stands, with when and by
    whom it entered the bank (its own record, which every question has)."""
    question = db.get(AssessmentQuestion, qid)
    if question is not None:
        return {"id": qid, "exists": True, "text": question.text, "text_tr": question.text_tr,
                "department": question.department, "qtype": question.qtype,
                "archived": question.archived_at is not None,
                "created_at": _at(question.created_at), "created_by": question.created_by}
    last = (db.query(ActionLog.target_name)
            .filter(ActionLog.action.in_(tuple(ACTIONS)), ActionLog.target_id == str(qid),
                    ActionLog.target_name.isnot(None))
            .order_by(ActionLog.created_at.desc()).limit(1).scalar())
    return {"id": qid, "exists": False, "text": last, "text_tr": None, "department": None,
            "qtype": None, "archived": False, "created_at": None, "created_by": None}


def page(db: Session, *, date_from: Optional[str] = None, date_to: Optional[str] = None,
         q: str = "", kind: str = "", qid: Optional[int] = None,
         page: int = 1, size: int = 50) -> dict:
    """One page of the history, newest first."""
    base = query(db, date_from=date_from, date_to=date_to, q=q, kind=kind, qid=qid)
    total = base.count()
    rows = (base.order_by(ActionLog.created_at.desc(), ActionLog.id.desc())
            .offset((page - 1) * size).limit(size).all())
    ids = {int(r.target_id) for r in rows if (r.target_id or "").isdigit()}
    live = ({x.id: x for x in db.query(AssessmentQuestion).filter(AssessmentQuestion.id.in_(ids))}
            if ids else {})
    return {"rows": [row(r, live) for r in rows], "total": total, "page": page, "size": size,
            "question": _head(db, qid) if qid is not None else None}
