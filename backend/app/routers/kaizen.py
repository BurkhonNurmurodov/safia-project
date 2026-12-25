"""«Kaizen loyihalari» (/kaizen) — the Kaizen app's projects with their analysis,
as last read from safia-kaizen.uz (services/kaizen_app.py, docs/kaizen.md)."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.database import get_db
from app.permissions import require_page
from app.services import action_log, kaizen_app

router = APIRouter(prefix="/api/kaizen", tags=["kaizen"])


@router.get("/projects")
def get_projects(db: Session = Depends(get_db), _: dict = Depends(require_page("kaizen"))):
    return kaizen_app.snapshot(db)


@router.post("/refresh")
def refresh(db: Session = Depends(get_db), _: dict = Depends(require_page("kaizen"))):
    """A new read now — every profile that can open the page, as before."""
    error = kaizen_app.read(db)
    if error:
        raise HTTPException(status_code=502, detail={"code": error, "message": "The Kaizen app could not be read"})
    snap = kaizen_app.snapshot(db)
    action_log.enrich(target_kind="batch", target_id="kaizen",
                      details=[("source", "safia-kaizen.uz"), ("rows", len(snap["projects"]))])
    return snap
