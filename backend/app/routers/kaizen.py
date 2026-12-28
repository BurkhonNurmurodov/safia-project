"""«Kaizen loyihalari» (/kaizen) — the Kaizen app's projects with their analysis,
as last read from safia-kaizen.uz (services/kaizen_app.py, docs/kaizen.md)."""
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.permissions import require_page
from app.services import action_log, kaizen_app, kaizen_people

router = APIRouter(prefix="/api/kaizen", tags=["kaizen"])


def _answer(db: Session) -> dict:
    """The kept copy, and `people`: who each named person is on the platform —
    their Verifix id, face and profile (services/kaizen_people.py)."""
    snap = kaizen_app.snapshot(db)
    return {**snap, "people": kaizen_people.for_page(db, snap)}


@router.get("/projects")
def get_projects(db: Session = Depends(get_db), _: dict = Depends(require_page("kaizen"))):
    return _answer(db)


@router.get("/photo/{employee_id}")
def photo(employee_id: str, size: int = Query(default=96, ge=32, le=192),
          db: Session = Depends(get_db), _: dict = Depends(require_page("kaizen"))):
    """The Verifix face of a person the projects name — for their avatar. It
    answers only for the people the page ties, and opens nothing else of
    «Xodim kartasi» (a reader of this page may not hold that one)."""
    if str(employee_id) not in kaizen_people.face_ids(db):
        raise HTTPException(status_code=404, detail={"code": "not_named", "message": "No project names this person."})
    from app.routers.people import photo_response
    return photo_response(db, str(employee_id), size)


@router.post("/refresh")
def refresh(db: Session = Depends(get_db), _: dict = Depends(require_page("kaizen"))):
    """A new read now — every profile that can open the page, as before."""
    error = kaizen_app.read(db)
    if error:
        raise HTTPException(status_code=502, detail={"code": error, "message": "The Kaizen app could not be read"})
    snap = _answer(db)
    action_log.enrich(target_kind="batch", target_id="kaizen",
                      details=[("source", "safia-kaizen.uz"), ("rows", len(snap["projects"]))])
    return snap
