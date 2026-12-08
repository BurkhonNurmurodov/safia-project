"""
The factory (plant) dimension — ONE definition, shared by every page that
reports per-factory.

Why this module exists at all: the six factory-aware pages reach their data
through five different shapes — a manager_id list (Overview / Zagruzka /
Workers), a manager NAME resolved through the alias map (Ojidaniya), a
free-text responsible person resolved by fuzzy match (Quality), and a
brigadir_manager_id column (Concerns). If each page decided for itself what
"factory 3" means, they would disagree the first time a supervisor moved
plants, and nobody would be able to tell which page was lying. So every page
funnels through :func:`scoped_manager_ids` and the answer is computed once.

Two things happen here, and they must happen together:

1. **Narrowing** — turn the requested factory into the manager-id set it covers.
2. **Locking** — a supervisor or leader may only ever read their OWN factory
   (the access model chosen for this feature). The lock is applied HERE, on the
   server, not by hiding tabs in the UI: a hidden tab is a suggestion, and
   ``?factory=`` is a query parameter anyone can type.

The "no narrowing" answer is ``None`` — the same convention
``capabilities.profile_unit_ids`` uses — meaning "every manager the caller's
other filters allow". ``None`` is what the «All factories» tab sends, and it is
also what a caller with no factory constraint gets when they ask for nothing.
"""
from typing import Annotated, Iterable, List, Optional, Union

from fastapi import Query
from pydantic import AfterValidator

from sqlalchemy.orm import Session

from app import session_memo
from app.models import AppSetting, Factory, Manager, RoleProfile

# Global default tab + whether «All factories» is offered. Both are set in the
# admin Factories destination and read by /api/factories.
DEFAULT_FACTORY_SETTING = "default_factory_id"
FACTORY_ALL_TAB_SETTING = "factory_all_tab_enabled"

# Roles pinned to the factory of their own supervisor unit. Admin, top-manager
# and shift-manager switch freely — a shift-manager reaches every plant and
# every shift since 2026-11-04 (services/shift_scope.py).
LOCKED_ROLES = ("supervisor", "leader")

# Roles pinned to the plant their PROFILE names (2026-11-26, the Almaty plant's
# top-manager: «all screens should show only the data of Almaty plant for this
# account»). A top-manager whose ``role_profiles.factory_id`` is set — the
# «Zavod» picker on their profile page — is locked to that plant exactly as a
# supervisor is to their unit's; one with no plant keeps every plant, as every
# top-manager always has. This is where a PERSON works, never a second copy of
# the data dimension: a row still belongs to the plant of its unit
# (``managers.factory_id``).
PLANT_BOUND_ROLES = ("top-manager",)


def list_factories(db: Session, include_archived: bool = False) -> list[Factory]:
    """Factories in tab order. ``sort_order`` first so the admin controls the
    order outright, then id as a stable tie-break."""
    q = db.query(Factory)
    if not include_archived:
        q = q.filter(Factory.archived.is_(False))
    return q.order_by(Factory.sort_order, Factory.id).all()


def default_factory_id(db: Session) -> Optional[int]:
    """The globally configured landing tab, or None for «All factories».

    Reconciled against reality on read: if the configured factory has since been
    archived or deleted, fall back to the first live one rather than opening a
    tab that no longer exists.
    """
    row = db.query(AppSetting).filter_by(key=DEFAULT_FACTORY_SETTING).first()
    raw = (row.value or "").strip() if row else ""
    live = list_factories(db)
    live_ids = {f.id for f in live}
    if raw == "all":
        return None
    try:
        wanted = int(raw)
    except (TypeError, ValueError):
        wanted = None
    if wanted in live_ids:
        return wanted
    return live[0].id if live else None


def all_tab_enabled(db: Session) -> bool:
    """Is the «All factories» tab offered? Defaults ON — it is the view that
    existed before factories did, so it must not disappear by omission."""
    row = db.query(AppSetting).filter_by(key=FACTORY_ALL_TAB_SETTING).first()
    return True if row is None else (row.value or "1") != "0"


def profile_factory_id(db: Session, role: Optional[str], ref: Optional[int]) -> Optional[int]:
    """The plant a PLANT-BOUND profile is pinned to, or None (not bound, not
    plant-bound, or no such profile). ``ref`` is ``role_profiles.id`` — what a
    top-manager's ``role_id`` and profile key both carry."""
    if role not in PLANT_BOUND_ROLES or not ref or db is None:
        # no session (a pure-payload check, a unit test) has no profile to read
        return None

    def _read():
        row = (db.query(RoleProfile.factory_id)
               .filter(RoleProfile.id == ref, RoleProfile.role == role).first())
        return row[0] if row else None
    # Asked several times a request (every capability check of the viewer) —
    # memoised on the session like the rest of the permission reads.
    return session_memo.get(db, ("factory_scope.profile_factory_id", role, ref), _read)


def viewer_factory_id(db: Session, payload: dict) -> Optional[int]:
    """The factory a LOCKED caller belongs to, or None when they may switch.

    Supervisors and leaders both carry their supervisor unit's id in
    ``role_id`` (see RoleProfile: leader role rows keep pointing at the unit),
    so one lookup covers both. A shift-manager is NOT locked (2026-11-04, the
    operator: every shift-manager reaches every plant and every shift); their
    profile's plant now only decides which units' notices reach them. A
    top-manager is locked only when their profile names a plant
    (:data:`PLANT_BOUND_ROLES`, 2026-11-26).

    A locked caller with no factory yet returns None too — pinning them to
    nothing would empty their pages, so they keep the unfiltered view until an
    admin assigns them.
    """
    role = (payload or {}).get("role")
    if role in PLANT_BOUND_ROLES:
        return profile_factory_id(db, role, payload.get("role_id"))
    if role not in LOCKED_ROLES:
        return None
    unit_id = payload.get("role_id")
    if not unit_id:
        return None
    mgr = db.query(Manager).filter(Manager.id == unit_id).first()
    return mgr.factory_id if mgr else None


def resolve_factory(db: Session, payload: dict, requested):
    """The factory this request will actually be answered for.

    A locked caller's own factory always wins over whatever ``requested`` says —
    including over «All factories» — so a supervisor cannot widen their view by
    dropping the parameter or typing another id. Otherwise ``requested`` in
    its canonical form (None · one id · a tuple of ids — :func:`norm_plants`).
    """
    locked = viewer_factory_id(db, payload)
    if locked is not None:
        return locked
    return norm_plants(requested)


def plant_bound(db: Session, payload: dict) -> bool:
    """Is this viewer a top-manager pinned to one plant? The question a page
    whose data is not plant-aware asks before it hands a top-manager every
    unit (see :func:`viewer_unit_ids`)."""
    return (payload or {}).get("role") in PLANT_BOUND_ROLES and \
        viewer_factory_id(db, payload) is not None


def viewer_unit_ids(db: Session, payload: dict) -> Optional[list[int]]:
    """The units (archived ones included) of the plant a PLANT-BOUND viewer is
    pinned to, or None when this viewer is not plant-bound.

    For the endpoints that hand a top-manager every unit without asking the
    plant (they were never plant-aware): ``None`` leaves them exactly as they
    were, a list narrows them to the plant. Supervisors and leaders answer None
    here on purpose — their pages already narrow them to their own unit, which
    is narrower than their plant.
    """
    if not plant_bound(db, payload):
        return None
    return factory_manager_ids(db, viewer_factory_id(db, payload))


# A unit id no unit carries — what :func:`cut_to_plant` hands back when a
# plant-bound viewer's pick leaves nothing, for the endpoints that read an
# EMPTY id list as «every unit».
NO_UNIT = -1


def cut_to_plant(db: Session, payload: dict, ids: Optional[Iterable[int]]) -> list[int]:
    """``ids`` cut to a PLANT-BOUND viewer's plant, for endpoints whose id list
    means «every unit» when empty (the /trudoyomkost family).

    A viewer who is not plant-bound gets ``ids`` back as given (``[]`` stays
    «every unit»). A plant-bound one gets a list that is never empty: their
    plant's units for «every unit», else the picks inside their plant, else
    ``[NO_UNIT]`` — so no empty list can ever widen them back to every plant.
    """
    picked = [int(i) for i in (ids or [])]
    plant = viewer_unit_ids(db, payload)
    if plant is None:
        return picked
    out = [m for m in picked if m in set(plant)] if picked else list(plant)
    return out or [NO_UNIT]


def factory_manager_ids(db: Session, factory_id) -> Optional[list[int]]:
    """Manager ids belonging to a factory — or to SEVERAL (a list / tuple of
    ids); None when nothing should be narrowed.

    Archived units are included on purpose: they are excluded (or not) by each
    endpoint's own rules, and silently dropping them here would make a factory's
    history shrink the moment a unit is archived.
    """
    plants = plant_list(factory_id)
    if plants is None:
        return None
    col = Manager.factory_id
    cond = col == plants[0] if len(plants) == 1 else col.in_(plants)
    return [m.id for m in db.query(Manager.id).filter(cond).all()]


# ── Several plants at once (2026-12-06 Ojidaniya, 2026-12-09 every page) ──
# A page may ask for one plant or several: `?factory=1&factory=3`, a body's
# `factory` an id or a list. Every endpoint reads it through `plants_query`
# (a query) or `PlantsField` (a body), which hand on the CANONICAL form:
#   None          «All factories» (nothing asked, or an empty list)
#   int           one plant — exactly what a single pick always was
#   tuple[int]    two or more plants, sorted (hashable: a cache key holds it)
# so single-plant code paths, payloads and cache keys are unchanged, and
# only the places that COMPARE a plant ask `in_plant`.

def plant_list(requested) -> Optional[list[int]]:
    """``requested`` (an id, a list / tuple of ids, or None) as a sorted list of
    plant ids, None for «All factories» — an empty list is «All» too."""
    if requested is None:
        return None
    if isinstance(requested, (list, tuple, set)):
        out = sorted({int(x) for x in requested})
        return out or None
    return [int(requested)]


def norm_plants(requested):
    """The canonical plant value: None · one int · a sorted tuple (≥ 2)."""
    plants = plant_list(requested)
    if plants is None:
        return None
    return plants[0] if len(plants) == 1 else tuple(plants)


def in_plant(factory_id, plants) -> bool:
    """Does a row of plant ``factory_id`` fall inside ``plants`` (any form)?
    True for «All» (None)."""
    lst = plant_list(plants)
    return lst is None or factory_id in lst


def plants_query(factory: List[int] = Query(default=[])):
    """THE query reader of `?factory=` — one id, several, or none — as the
    canonical value. Use as ``factory = Depends(plants_query)``."""
    return norm_plants(factory)


# A body model's `factory`: an id, a list of ids or null, canonicalised.
PlantsField = Annotated[Union[int, List[int], None], AfterValidator(norm_plants)]


def scoped_manager_ids(db: Session, payload: dict, requested,
                       manager_id: Optional[Iterable[int]] = None) -> Optional[list[int]]:
    """THE entry point for endpoints that already filter by ``manager_id``.

    Intersects the caller's existing supervisor filter with the resolved
    factory, so the two filters compose instead of overwriting each other:
    picking one supervisor inside factory A and then switching to factory B
    correctly yields *nothing* rather than silently showing that supervisor's
    factory-A data under a factory-B tab.

    ``requested`` is one plant id, several (a list / tuple) or None. Returns
    None when neither filter applies, an explicit list otherwise. An
    EMPTY list is a real answer meaning "no supervisor matches" — endpoints must
    not treat it as "no filter" (that is why every caller below passes the
    result through :func:`empty_scope`).
    """
    picked = list(manager_id or [])
    fac_ids = factory_manager_ids(db, resolve_factory(db, payload, requested))
    if fac_ids is None:
        return picked or None
    if not picked:
        return fac_ids
    allowed = set(fac_ids)
    return [m for m in picked if m in allowed]


def empty_scope(ids: Optional[list[int]]) -> bool:
    """True when the scope resolved to "no supervisor at all" — the caller
    should return an empty payload instead of running an unfiltered query.

    Endpoints spell "no filter" as an empty list (``manager_id or None``), so
    without this check an empty factory would read as the whole plant.
    """
    return ids is not None and len(ids) == 0


def factory_of_managers(db: Session) -> dict[int, Optional[int]]:
    """manager id → factory id, for payloads that tag rows rather than filter
    them (Quality ships its whole register and filters client-side)."""
    return {m.id: m.factory_id for m in db.query(Manager.id, Manager.factory_id).all()}


def serialize(f: Factory) -> dict:
    """Wire shape of a factory. Per-language names ride along so the frontend
    renders in the viewer's language with the same ru-first fallback every other
    DB-held name uses (utils/cellName.js)."""
    return {
        "id": f.id,
        "code": f.code,
        "name_uz": f.name_uz,
        "name_uz_cyrl": f.name_uz_cyrl,
        "name_ru": f.name_ru,
        "name_en": f.name_en,
        "sort_order": f.sort_order,
        "archived": f.archived,
    }
