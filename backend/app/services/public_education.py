"""The public link to «Ta'lim» (2026-12-23, docs/education.md «The public
link»): `/talim/<code>` opens every live lesson and every material with no
sign-in — workers without a profile prepare for their exam there. The code is
the whole key: unguessable, one for the platform, replaced by a manager's
button, after which the old link answers 404."""
from __future__ import annotations

import hmac
import secrets

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.models import AppSetting

KEY = "education_public_code"


def code(db: Session) -> str:
    """The code in force; made (and committed) the first time it is asked for."""
    db.execute(pg_insert(AppSetting).values(key=KEY, value=secrets.token_urlsafe(12))
               .on_conflict_do_nothing(index_elements=["key"]))
    db.commit()
    return db.query(AppSetting.value).filter(AppSetting.key == KEY).scalar()


def rotate(db: Session) -> str:
    code(db)
    db.query(AppSetting).filter(AppSetting.key == KEY).update({"value": secrets.token_urlsafe(12)})
    db.commit()
    return code(db)


def valid(db: Session, given: str) -> bool:
    kept = db.query(AppSetting.value).filter(AppSetting.key == KEY).scalar()
    return bool(kept) and hmac.compare_digest(kept.encode(), (given or "").encode())


def link(db: Session) -> str:
    from app.config import settings
    return f"{settings.webapp_url.rstrip('/')}/talim/{code(db)}"
