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
- Everybody who may open the guides (page key `education-materials`) rates,
  writes and sees each guide's score on its card. The REMARKS are read only by
  the materials' managers (`page.admin.education`, the ones who edit
  «Materiallar»), who mark each one handled.

Keyed by the guide's SLUG, never a material id: two materials may open one
guide, and what a reader says is about the guide.
"""
from __future__ import annotations

import re
from fastapi import APIRouter, Body, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app import identity
from app.capabilities import page_admin
from app.database import get_db
from app.models import GuideNote, GuideRating
from app.permissions import require_page
from app.routers.assessment import _clean, _iso, _now, _who

router = APIRouter(prefix="/api/education/guides", tags=["education"])
PAGE = require_page("education-materials")

KINDS = ("comment", "idea", "error")
MAX_TEXT = 2000
LANGS = ("uz", "uz_cyrl", "ru", "en")
_SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{0,63}$")


def _refuse(status: int, code: str, message: str) -> None:
    raise HTTPException(status_code=status, detail={"code": code, "message": message})


def _slug(value: str) -> str:
    if not _SLUG.match(value or ""):
        _refuse(404, "not_found", "Unknown guide.")
    return value


def _manages(db: Session, payload: dict) -> bool:
    """The materials' managers — who edit «Materiallar» — read the remarks."""
    return page_admin(db, payload, "education")


def _key(db: Session, payload: dict) -> str:
    """The reader: their profile, or their account when no profile is active."""
    return identity.viewer_profile_key(db, payload) or f"tg:{payload.get('sub')}"


def _mine(db: Session, slug: str, key: str) -> dict:
    r = db.query(GuideRating).filter(GuideRating.slug == slug, GuideRating.profile_key == key).first()
    return {"rating": r.rating if r else None}


@router.get("/{slug}/feedback/me")
def my_feedback(slug: str, db: Session = Depends(get_db), payload: dict = Depends(PAGE)):
    """What this reader has given the guide so far — the form opens on it."""
    return _mine(db, _slug(slug), _key(db, payload))


@router.post("/{slug}/feedback")
def send_feedback(slug: str, body: dict = Body(...), db: Session = Depends(get_db),
                  payload: dict = Depends(PAGE)):
    """The form, sent: `rating` (1–5, or none) and/or `text` (with its `kind`).
    The rating replaces the reader's own; a text is one more remark."""
    slug = _slug(slug)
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
            GuideRating.slug == slug, GuideRating.profile_key == key).with_for_update().first()
        if r:
            r.rating, r.author, r.updated_at = rating, who, now
        else:
            db.add(GuideRating(slug=slug, profile_key=key, author=who, rating=rating))
    if text:
        db.add(GuideNote(slug=slug, profile_key=key, author=who, kind=kind, text=text, lang=lang))
    db.commit()
    return _mine(db, slug, key)


@router.get("/feedback/summary")
def feedback_summary(db: Session = Depends(get_db), payload: dict = Depends(PAGE)):
    """Every guide's score — `avg` over `count` ratings — for the cards; and,
    for the managers, how many remarks it has and how many wait (`open`)."""
    out: dict = {}
    for slug, avg, n in (db.query(GuideRating.slug, func.avg(GuideRating.rating), func.count(GuideRating.id))
                         .group_by(GuideRating.slug).all()):
        out[slug] = {"avg": round(float(avg), 2), "count": int(n)}
    manages = _manages(db, payload)
    if manages:
        for slug, n, waiting in (db.query(GuideNote.slug, func.count(GuideNote.id),
                                          func.count(GuideNote.id).filter(GuideNote.done_at.is_(None)))
                                 .group_by(GuideNote.slug).all()):
            out.setdefault(slug, {"avg": None, "count": 0}).update(notes=int(n), open=int(waiting))
    return {"guides": out, "can_manage": manages}


def _require_manager(db: Session, payload: dict) -> None:
    if not _manages(db, payload):
        _refuse(403, "admin_only", "Only the materials' managers read the remarks.")


@router.get("/{slug}/feedback")
def guide_feedback(slug: str, db: Session = Depends(get_db), payload: dict = Depends(PAGE)):
    """One guide's feedback for its managers: the score with how the stars
    fall (`dist`, 5 → 1), and every remark, waiting ones first, newest first —
    each with its author's own stars for the guide."""
    _require_manager(db, payload)
    slug = _slug(slug)
    ratings = db.query(GuideRating).filter(GuideRating.slug == slug).all()
    stars = {r.profile_key: r.rating for r in ratings}
    dist = {str(s): sum(1 for r in ratings if r.rating == s) for s in range(5, 0, -1)}
    notes = (db.query(GuideNote).filter(GuideNote.slug == slug)
             .order_by(GuideNote.done_at.isnot(None), GuideNote.created_at.desc(), GuideNote.id.desc()).all())
    return {
        "slug": slug,
        "avg": round(sum(stars.values()) / len(stars), 2) if stars else None,
        "count": len(stars),
        "dist": dist,
        "notes": [{"id": n.id, "kind": n.kind, "text": n.text, "lang": n.lang,
                   "author": n.author, "author_key": None if n.profile_key.startswith("tg:") else n.profile_key,
                   "rating": stars.get(n.profile_key), "created_at": _iso(n.created_at),
                   "done_at": _iso(n.done_at), "done_by": n.done_by} for n in notes],
    }


def _note(db: Session, nid: int) -> GuideNote:
    n = db.query(GuideNote).filter(GuideNote.id == nid).first()
    if not n:
        _refuse(404, "not_found", "Remark not found.")
    return n


@router.put("/feedback/notes/{nid}")
def mark_note(nid: int, body: dict = Body(...), db: Session = Depends(get_db),
              payload: dict = Depends(PAGE)):
    """A manager marks a remark handled (`done: true`) or back to waiting."""
    _require_manager(db, payload)
    n = _note(db, nid)
    if bool(body.get("done")):
        if n.done_at is None:
            n.done_at, n.done_by = _now(), _who(payload)
    else:
        n.done_at, n.done_by = None, None
    db.commit()
    return {"id": n.id, "done_at": _iso(n.done_at), "done_by": n.done_by}


@router.delete("/feedback/notes/{nid}")
def delete_note(nid: int, db: Session = Depends(get_db), payload: dict = Depends(PAGE)):
    """A manager removes a remark (an empty or a mistaken one)."""
    _require_manager(db, payload)
    db.delete(_note(db, nid))
    db.commit()
    return {"ok": True}

