"""«Ta'lim» without a sign-in (2026-12-23, docs/education.md «The public
link»). Two doors:

- `/api/public/education/{code}/…` — GETs only, outside the sign-in wall
  (`security._EXEMPT_PREFIXES`): the code in the address IS the key and every
  route checks it; a wrong or replaced one is a 404. It serves what a learner
  reads — never an audience, an author, a count or who opened what.
- `/api/education/public-link` — the managers' side: read the link, replace it.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import AssessmentMaterial, EducationLesson
from app.permissions import require_page
from app.routers import education, education_materials
from app.services import assessment as rules
from app.services import education_video, public_education

public = APIRouter(prefix="/api/public/education", tags=["education"])
router = APIRouter(prefix="/api/education/public-link", tags=["education"])


def _open(code: str, db: Session = Depends(get_db)) -> Session:
    if not public_education.valid(db, code):
        raise HTTPException(status_code=404, detail="not_found")
    return db


def _lesson(x: EducationLesson) -> dict:
    media = education_video.rebuild(x.provider, x.video_id)
    return {"id": x.id, "title": x.title, "url": x.url, "provider": x.provider, "video_id": x.video_id,
            "embed": media["embed"], "thumb": x.thumb_url or media["thumb"], "watch": media["watch"],
            "description_html": education._clean_description(x.description_html),
            "label": x.label or None, "duration_s": x.duration_s}


@public.get("/{code}")
def everything(db: Session = Depends(_open)):
    lessons = (db.query(EducationLesson).filter(EducationLesson.archived.is_(False))
               .order_by(EducationLesson.created_at.desc().nullslast(), EducationLesson.id.desc()).all())
    materials = db.query(AssessmentMaterial).order_by(AssessmentMaterial.id.desc()).all()
    return {"lessons": [_lesson(x) for x in lessons],
            "materials": [{"id": m.id, "department": m.department or rules.GENERAL, "title": m.title,
                           "note": m.note, "name": m.name, "mime": m.mime, "size": m.size, "url": m.url}
                          for m in materials]}


@public.get("/{code}/media/{lesson_id}")
def media(lesson_id: int, db: Session = Depends(_open)):
    """A Loom lesson's signed MP4 (`education.loom_media`)."""
    lesson = education._load(db, lesson_id)
    if lesson.archived:
        raise HTTPException(status_code=404, detail="lesson_not_found")
    return education.loom_media(lesson)


@public.get("/{code}/materials/{mid}/file")
def material_file(mid: int, db: Session = Depends(_open)):
    return education_materials.stream_file(db, education_materials._material(db, mid))


@router.get("")
def get_link(db: Session = Depends(get_db), payload: dict = Depends(require_page("education"))):
    education._require_admin(db, payload)
    return {"url": public_education.link(db)}


@router.post("/rotate")
def rotate_link(db: Session = Depends(get_db), payload: dict = Depends(require_page("education"))):
    """A new code; every copy of the old link stops opening at once."""
    education._require_admin(db, payload)
    public_education.rotate(db)
    return {"url": public_education.link(db)}
