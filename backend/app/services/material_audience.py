"""Who sees a «Materiallar» material — THE one answer (2026-12-22).

The operator, on the materials' cards: «I should be able to select to whom
they are gonna be visible like we do with videos». So a material carries an
AUDIENCE, the way a lesson does: a set of PROFILES
(`AssessmentMaterialTarget`, `identity.profile_key`), picked from the same tree.

* **Chosen** (`AssessmentMaterial.targeted`): exactly the picked profiles see
  it — nobody else, a top-manager who was not picked included.
* **Not chosen yet**: everybody who holds the page key `education-materials`
  (top-managers by default since 2026-12-10, and whoever the Access tab or a
  grant opens it to) — what every material was before audiences existed, so
  nothing changed for anybody until an admin picks.
* The materials' managers (admins, `page.admin.education`) always see them all.
* A profile whose page `education-materials` an admin switched OFF sees none,
  picked or not: a deny on «Shaxsiy vakolatlar» is never re-opened by a pick.

A GUIDE (`/education/guide/<slug>`) follows the materials that open it: a
reader who sees one of them opens the guide. A guide no material links to is
the page key's.
"""
from __future__ import annotations

import re
from typing import Iterable, Optional
from urllib.parse import urlsplit

from sqlalchemy.orm import Session

from app.capabilities import (
    MODE_DENY, account_profile_keys, caller_denied_pages, cap_holder_targets, capability_pages,
    page_admin, page_admin_cap, page_cap,
)
from app.identity import viewer_profile_key
from app.models import AssessmentMaterial, AssessmentMaterialTarget, Manager, ProfilePermission, RoleProfile
from app.permissions import TOGGLEABLE_ROLES, get_page_access, role_can_access

PAGE = "education-materials"
_GUIDE = re.compile(r"^/education/guide/([\w-]+)/?$")


def guide_slug(url: Optional[str]) -> Optional[str]:
    """The «Ta'lim» guide a link material opens, or None — the server's twin of
    `guides.guideSlugOf(appPath(url))`."""
    try:
        m = _GUIDE.match(urlsplit(url or "").path)
    except ValueError:
        return None
    return m.group(1) if m else None


class Reader:
    """One caller, asked once: do they manage, do they hold the page, which
    materials were they picked for."""

    def __init__(self, db: Session, payload: dict):
        self.manages = page_admin(db, payload, "education")
        denied = caller_denied_pages(db, payload)
        self.holds = self.manages or role_can_access(
            payload.get("role"), [PAGE], get_page_access(db), capability_pages(db, payload), denied)
        self.mine: set[int] = set()
        if not self.manages and PAGE not in denied:
            key = viewer_profile_key(db, payload)
            if key:
                self.mine = {mid for (mid,) in db.query(AssessmentMaterialTarget.material_id)
                             .filter(AssessmentMaterialTarget.profile_key == key).all()}

    def sees(self, m: AssessmentMaterial) -> bool:
        return self.manages or (m.id in self.mine if m.targeted else self.holds)

    @property
    def sees_any(self) -> bool:
        """Is the «Materiallar» tab theirs at all?"""
        return self.holds or bool(self.mine)


def guides(db: Session, reader: Reader) -> dict[str, bool]:
    """``{slug: may this reader open it}`` for every guide a material opens."""
    out: dict[str, bool] = {}
    for m in db.query(AssessmentMaterial).filter(AssessmentMaterial.url.isnot(None)).all():
        slug = guide_slug(m.url)
        if slug:
            out[slug] = out.get(slug, False) or reader.sees(m)
    return out


def opens_guide(db: Session, payload: dict, slug: str) -> bool:
    reader = Reader(db, payload)
    return reader.manages or guides(db, reader).get(slug, reader.holds)


def default_keys(db: Session) -> list[str]:
    """The profiles that see a material nobody chose an audience for — the
    page key's holders, admins left out (they see every material whatever is
    picked). The count on its card and what the picker opens on, so an admin
    starts from the truth. A handful of whole-table reads, never one per
    profile: every opening of the list asks it."""
    role_of = {f"supervisor:{i}": "supervisor" for (i,) in
               db.query(Manager.id).filter(Manager.archived.is_(False)).all()}
    role_of.update({f"{role}:{i}": role for i, role in db.query(RoleProfile.id, RoleProfile.role).filter(
        RoleProfile.role.in_([r for r in TOGGLEABLE_ROLES if r != "supervisor"])).all()})
    held: set[str] = set()
    for cap in (page_cap(PAGE), page_admin_cap("education")):
        keys, accounts = cap_holder_targets(db, cap)
        held |= keys
        for tid in accounts:
            held |= account_profile_keys(db, tid)
    denied = {k for (k,) in db.query(ProfilePermission.profile_key).filter(
        ProfilePermission.capability == page_cap(PAGE), ProfilePermission.mode == MODE_DENY).all()}
    roles = get_page_access(db).get(PAGE, [])
    return sorted(k for k, role in role_of.items() if (role in roles or k in held) and k not in denied)


def targets(db: Session, ids: Iterable[int]) -> dict[int, list[str]]:
    out: dict[int, list[str]] = {}
    ids = list(ids)
    if ids:
        for mid, key in (db.query(AssessmentMaterialTarget.material_id, AssessmentMaterialTarget.profile_key)
                         .filter(AssessmentMaterialTarget.material_id.in_(ids))
                         .order_by(AssessmentMaterialTarget.id).all()):
            out.setdefault(mid, []).append(key)
    return out


def set_targets(db: Session, m: AssessmentMaterial, keys: list[str]) -> tuple[int, int]:
    """Make the material's audience exactly `keys`; ``(added, removed)``. An
    empty list is an audience too: nobody but the managers."""
    before = set(targets(db, [m.id]).get(m.id, []))
    after = set(keys)
    if before - after:
        db.query(AssessmentMaterialTarget).filter(
            AssessmentMaterialTarget.material_id == m.id,
            AssessmentMaterialTarget.profile_key.in_(before - after)).delete(synchronize_session=False)
    for key in keys:
        if key not in before:
            db.add(AssessmentMaterialTarget(material_id=m.id, profile_key=key))
    m.targeted = True
    return len(after - before), len(before - after)
