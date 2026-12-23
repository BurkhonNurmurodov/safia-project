"""A «Ta'lim» guide's feedback — the stars and the remarks its readers leave.

Built on 2026-12-21, the operator: «at the end of each guide website, we
should let readers to leave feedback if they wanna suggest or saw some errors,
and rating out of 5 star».

The form is the guide's LAST section (`frontend/src/guides/feedback.js`, one
block injected into every guide). The guide runs in a frame and never calls
this API itself: it hands the form to the page around it
(`pages/EducationGuide.jsx`), which sends it with the reader's own session.

- A reader rates a guide 1–5 stars — ONE rating per profile per guide, changed
  in place (`guide_ratings`). The guide's score is the plain mean.
- A reader writes a remark — plain feedback (`comment`, the form's default),
  a suggestion (`idea`) or an error they saw (`error`) — as many as they like
  (`guide_notes`), their name attached. A remark sent with no kind is feedback.
- Everybody who may open the guide (`services/material_audience.opens_guide` —
  the audience of the materials that open it, since 2026-12-22) rates, writes
  and sees its score on its card. The REMARKS are read only by
  the materials' managers (`page.admin.education`, the ones who edit
  «Materiallar»), who mark each one handled.

Keyed by the guide's SLUG, never a material id: two materials may open one
guide, and what a reader says is about the guide.

**Every video lesson takes the same form (2026-12-21, the operator: «SAP
bo'yicha har bir videoda shunaqa rating va what about qismi bo'lishi kerak»)** —
under its player on `/education/:id` (`components/education/LessonFeedback.jsx`),
stored in the SAME two tables under the key «lesson:<id>» (`lesson_key`). A
colon is no slug character, so a guide's endpoints can never reach a lesson's
rows nor a lesson's a guide's. Its endpoints are `lesson_router`'s, behind the
lesson page key `education`: a lesson's reader is somebody it was given to, or
its managers (`page.admin.education`, the people who publish lessons) — the
rule `mark_seen` applies — and the remarks are read by those managers.
"""
from __future__ import annotations

import re
from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app import identity
from app.capabilities import page_admin
from app.database import get_db
from app.models import EducationLesson, GuideNote, GuideRating
from app.permissions import require_page
from app.routers.assessment import _clean, _iso, _now, _who
from app.services import material_audience

router = APIRouter(prefix="/api/education/guides", tags=["education"])
# «Ta'lim» or «Materiallar»: WHICH guide opens is asked per guide (`_guide`).
PAGE = require_page("education-materials", "education")
lesson_router = APIRouter(prefix="/api/education/lessons", tags=["education"])
LESSON_PAGE = require_page("education")

KINDS = ("comment", "idea", "error")
MAX_TEXT = 2000
LANGS = ("uz", "uz_cyrl", "ru", "en")
_SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")
LESSON = "lesson:"


def lesson_key(lesson_id: int) -> str:
    """A lesson's rows in the feedback tables — never a guide's slug."""
    return f"{LESSON}{int(lesson_id)}"


def _refuse(status: int, code: str, message: str) -> None:
    raise HTTPException(status_code=status, detail={"code": code, "message": message})


def _slug(value: str) -> str:
    if not _SLUG.match(value or ""):
        _refuse(404, "not_found", "Unknown guide.")
    return value


def _guide(db: Session, payload: dict, slug: str) -> str:
    """The guide's slug, for a reader one of its materials is shown to."""
    slug = _slug(slug)
    if not material_audience.opens_guide(db, payload, slug):
        _refuse(403, "not_your_material", "This guide is not open to you.")
    return slug


def _manages(db: Session, payload: dict) -> bool:
    """The materials' and lessons' managers — `page.admin.education` — read
    the remarks."""
    return page_admin(db, payload, "education")


def _key(db: Session, payload: dict) -> str:
    """The reader: their profile, or their account when no profile is active."""
    return identity.viewer_profile_key(db, payload) or f"tg:{payload.get('sub')}"


def _mine(db: Session, subject: str, key: str) -> dict:
    r = db.query(GuideRating).filter(GuideRating.slug == subject, GuideRating.profile_key == key).first()
    return {"rating": r.rating if r else None}


def _send(db: Session, payload: dict, subject: str, body: dict) -> dict:
    """A form, sent: `rating` (1–5, or none) and/or `text` (with its `kind`).
    The rating replaces the reader's own; a text is one more remark."""
    rating = body.get("rating")
    if rating is not None:
        if isinstance(rating, bool) or not isinstance(rating, int) or not 1 <= rating <= 5:
            _refuse(400, "bad_rating", "A rating is 1 to 5 stars.")
    text = _clean(body.get("text") if isinstance(body.get("text"), str) else "", MAX_TEXT)
    kind = body.get("kind") or "comment"
    if kind not in KINDS:
        _refuse(400, "bad_kind", "Unknown kind.")
    if rating is None and not text:
        _refuse(400, "empty", "Pick the stars or write something.")
    lang = body.get("lang") if body.get("lang") in LANGS else None

    key, who, now = _key(db, payload), _who(payload), _now()
    if rating is not None:
        r = db.query(GuideRating).filter(
            GuideRating.slug == subject, GuideRating.profile_key == key).with_for_update().first()
        if r:
            r.rating, r.author, r.updated_at = rating, who, now
        else:
            db.add(GuideRating(slug=subject, profile_key=key, author=who, rating=rating))
    if text:
        db.add(GuideNote(slug=subject, profile_key=key, author=who, kind=kind, text=text, lang=lang))
    db.commit()
    return _mine(db, subject, key)


def _scores(db: Session, payload: dict, lessons: bool) -> tuple[dict, bool]:
    """Every subject's score — `avg` over `count` ratings — and, for the
    managers, how many remarks it has and how many wait (`open`). Guides or
    lessons, never both."""
    def side(col):
        like = col.like(f"{LESSON}%")
        return like if lessons else ~like
    out: dict = {}
    for subject, avg, n in (db.query(GuideRating.slug, func.avg(GuideRating.rating), func.count(GuideRating.id))
                            .filter(side(GuideRating.slug)).group_by(GuideRating.slug).all()):
        out[subject] = {"avg": round(float(avg), 2), "count": int(n)}
    manages = _manages(db, payload)
    if manages:
        for subject, n, waiting in (db.query(GuideNote.slug, func.count(GuideNote.id),
                                             func.count(GuideNote.id).filter(GuideNote.done_at.is_(None)))
                                    .filter(side(GuideNote.slug)).group_by(GuideNote.slug).all()):
            out.setdefault(subject, {"avg": None, "count": 0}).update(notes=int(n), open=int(waiting))
    return out, manages


def _require_manager(db: Session, payload: dict) -> None:
    if not _manages(db, payload):
        _refuse(403, "admin_only", "Only the materials' managers read the remarks.")


def _detail(db: Session, subject: str) -> dict:
    """One subject's feedback for its managers: the score with how the stars
    fall (`dist`, 5 → 1), and every remark, waiting ones first, newest first —
    each with its author's own stars."""
    ratings = db.query(GuideRating).filter(GuideRating.slug == subject).all()
    stars = {r.profile_key: r.rating for r in ratings}
    dist = {str(s): sum(1 for r in ratings if r.rating == s) for s in range(5, 0, -1)}
    notes = (db.query(GuideNote).filter(GuideNote.slug == subject)
             .order_by(GuideNote.done_at.isnot(None), GuideNote.created_at.desc(), GuideNote.id.desc()).all())
    return {
        "slug": subject,
        "avg": round(sum(stars.values()) / len(stars), 2) if stars else None,
        "count": len(stars),
        "dist": dist,
        "notes": [{"id": n.id, "kind": n.kind, "text": n.text, "lang": n.lang,
                   "author": n.author, "author_key": None if n.profile_key.startswith("tg:") else n.profile_key,
                   "rating": stars.get(n.profile_key), "created_at": _iso(n.created_at),
                   "done_at": _iso(n.done_at), "done_by": n.done_by} for n in notes],
    }


def _note(db: Session, nid: int, lessons: bool = False) -> GuideNote:
    """A remark — a guide's through the guides' doors, a lesson's through the
    lessons' — so neither page key opens the other's rows."""
    n = db.query(GuideNote).filter(GuideNote.id == nid).first()
    if not n or n.slug.startswith(LESSON) != lessons:
        _refuse(404, "not_found", "Remark not found.")
    return n


def _mark(db: Session, payload: dict, nid: int, body: dict, lessons: bool) -> dict:
    _require_manager(db, payload)
    n = _note(db, nid, lessons)
    if bool(body.get("done")):
        if n.done_at is None:
            n.done_at, n.done_by = _now(), _who(payload)
    else:
        n.done_at, n.done_by = None, None
    db.commit()
    return {"id": n.id, "done_at": _iso(n.done_at), "done_by": n.done_by}


def _delete(db: Session, payload: dict, nid: int, lessons: bool) -> dict:
    _require_manager(db, payload)
    db.delete(_note(db, nid, lessons))
    db.commit()
    return {"ok": True}


# ── a guide's ────────────────────────────────────────────────────────────────

@router.get("/access")
def guide_access(db: Session = Depends(get_db), payload: dict = Depends(PAGE)):
    """Which guides the caller may open: `guides` — each one a material opens,
    by its materials' audiences; `other` — any guide no material opens. What
    the guide's page and every link to a guide ask before they open one (a
    guide itself is a static file of the bundle)."""
    reader = material_audience.Reader(db, payload)
    return {"guides": material_audience.guides(db, reader), "other": reader.holds}


@router.post("/seen/{slug}")
def guide_seen(slug: str, db: Session = Depends(get_db), payload: dict = Depends(PAGE)):
    """The caller opened the guide (2026-12-23) — its first time is kept, and
    the managers read how many did on the guide's card. The path starts with
    `/seen/` so the action register can leave it out, as a lesson's is."""
    material_audience.record_open(db, payload, _guide(db, payload, slug))
    return {"ok": True}


@router.get("/{slug}/feedback/me")
def my_feedback(slug: str, db: Session = Depends(get_db), payload: dict = Depends(PAGE)):
    """What this reader has given the guide so far — the form opens on it."""
    return _mine(db, _guide(db, payload, slug), _key(db, payload))


@router.post("/{slug}/feedback")
def send_feedback(slug: str, body: dict = Body(...), db: Session = Depends(get_db),
                  payload: dict = Depends(PAGE)):
    """The guide's form, sent (`_send`)."""
    return _send(db, payload, _guide(db, payload, slug), body)


@router.get("/feedback/summary")
def feedback_summary(db: Session = Depends(get_db), payload: dict = Depends(PAGE)):
    """The score of every guide the caller may open, for the cards (`_scores`)."""
    out, manages = _scores(db, payload, lessons=False)
    if not manages:
        reader = material_audience.Reader(db, payload)
        open_ = material_audience.guides(db, reader)
        out = {slug: v for slug, v in out.items() if open_.get(slug, reader.holds)}
    return {"guides": out, "can_manage": manages}


@router.get("/{slug}/feedback")
def guide_feedback(slug: str, db: Session = Depends(get_db), payload: dict = Depends(PAGE)):
    """One guide's feedback for its managers (`_detail`)."""
    _require_manager(db, payload)
    return _detail(db, _slug(slug))


@router.put("/feedback/notes/{nid}")
def mark_note(nid: int, body: dict = Body(...), db: Session = Depends(get_db),
              payload: dict = Depends(PAGE)):
    """A manager marks a remark handled (`done: true`) or back to waiting."""
    return _mark(db, payload, nid, body, lessons=False)


@router.delete("/feedback/notes/{nid}")
def delete_note(nid: int, db: Session = Depends(get_db), payload: dict = Depends(PAGE)):
    """A manager removes a remark (an empty or a mistaken one)."""
    return _delete(db, payload, nid, lessons=False)


# ── a lesson's (2026-12-21) ─────────────────────────────────────────────────

def _lesson(db: Session, payload: dict, lesson_id: int) -> str:
    """The lesson's key, for a reader who may watch it: somebody it was given
    to, or its managers — `mark_seen`'s rule. Anything else is refused."""
    from app.routers.education import _visible_ids   # the lessons' own rule, read where it lives
    if not db.query(EducationLesson.id).filter(EducationLesson.id == lesson_id).first():
        _refuse(404, "not_found", "Unknown lesson.")
    if not _manages(db, payload):
        viewer = identity.viewer_profile_key(db, payload)
        if not viewer or lesson_id not in _visible_ids(db, viewer):
            _refuse(403, "not_your_lesson", "This lesson was not given to you.")
    return lesson_key(lesson_id)


@lesson_router.get("/feedback/summary")
def lessons_feedback_summary(db: Session = Depends(get_db), payload: dict = Depends(LESSON_PAGE)):
    """Every lesson's score by its id — and, for the managers, its remarks."""
    out, manages = _scores(db, payload, lessons=True)
    return {"lessons": {k[len(LESSON):]: v for k, v in out.items()}, "can_manage": manages}


@lesson_router.get("/{lesson_id}/feedback/me")
def lesson_my_feedback(lesson_id: int, db: Session = Depends(get_db),
                       payload: dict = Depends(LESSON_PAGE)):
    """What this viewer has given the lesson so far — the form opens on it."""
    return _mine(db, _lesson(db, payload, lesson_id), _key(db, payload))


@lesson_router.post("/{lesson_id}/feedback")
def lesson_send_feedback(lesson_id: int, body: dict = Body(...), db: Session = Depends(get_db),
                         payload: dict = Depends(LESSON_PAGE)):
    """The lesson's form, sent (`_send`)."""
    return _send(db, payload, _lesson(db, payload, lesson_id), body)


@lesson_router.get("/{lesson_id}/feedback")
def lesson_feedback(lesson_id: int, db: Session = Depends(get_db),
                    payload: dict = Depends(LESSON_PAGE)):
    """One lesson's feedback for its managers (`_detail`)."""
    _require_manager(db, payload)
    return _detail(db, _lesson(db, payload, lesson_id))


@lesson_router.put("/feedback/notes/{nid}")
def lesson_mark_note(nid: int, body: dict = Body(...), db: Session = Depends(get_db),
                     payload: dict = Depends(LESSON_PAGE)):
    return _mark(db, payload, nid, body, lessons=True)


@lesson_router.delete("/feedback/notes/{nid}")
def lesson_delete_note(nid: int, db: Session = Depends(get_db),
                       payload: dict = Depends(LESSON_PAGE)):
    return _delete(db, payload, nid, lessons=True)
