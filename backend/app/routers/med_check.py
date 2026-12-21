"""«Tibbiy ko'rik» (/med-check) — when each worker must go for the medical
check (services/med_check.py, docs/med-check.md).

Page key `med-check`, open to every production role from the start (the
operator, 2026-12-21: «Anyone can see on their scope»). The reach is «Xodim
kartasi»' (`routers/people._scope`): a leader the cells they run or own, a
brigadir their unit, a shift manager their shift's units, a top-manager
pinned to a plant that plant, admins and the other top-managers everybody.
Only PRODUCTION workers are listed — a worker who stands in a live cell; the
offices and departments in no cell are not (the operator, 2026-12-21).

«Klinikaga bordi» — the one write — is the worker's own leader's, their
brigadir's and an admin's (`_can_mark`); the managers read.
"""
from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.capabilities import page_admin
from app.database import get_db
from app.identity import viewer_leader_profile_ids, viewer_profile_key
from app.models import Cell, MedVisit
from app.permissions import require_page
from app.routers.people import _scope
from app.services import factory_scope, med_check
from app.services import turnover as tv

PAGE = "med-check"
router = APIRouter(prefix="/api/med-check", tags=["med-check"])


def _refuse(status: int, code: str, message: str):
    raise HTTPException(status_code=status, detail={"code": code, "message": message})


def _marker(db: Session, who: dict):
    """Which cells this viewer may mark visits in: a function of a cell (None
    for a worker in no cell)."""
    if page_admin(db, who, PAGE):
        return lambda c: True
    role = who.get("role")
    if role == "supervisor" and who.get("role_id"):
        unit = who.get("role_id")
        return lambda c: bool(c) and c.get("manager_id") == unit
    if role == "leader":
        pids = viewer_leader_profile_ids(db, who)
        own = {cid for (cid,) in db.query(Cell.id).filter(
            or_(Cell.leader_id.in_(pids), Cell.owner_id.in_(pids))).all()} if pids else set()
        return lambda c: bool(c) and c.get("id") in own
    return lambda c: False


@router.get("/board")
def board(factory=Depends(factory_scope.plants_query), db: Session = Depends(get_db),
          who: dict = Depends(require_page(PAGE))):
    plants = factory_scope.resolve_factory(db, who, factory)
    return med_check.board(db, _scope(db, who, PAGE), plants=plants, can_mark=_marker(db, who))


def _listed(db: Session, who: dict, employee_id: str) -> tuple[dict, dict]:
    """A worker this viewer's board lists — working, in a live cell, in reach —
    with their cell; 404 for anybody else."""
    from app.services import verifix_org
    org, _ = verifix_org.stored(db)
    e = ((org or {}).get("emps") or {}).get(str(employee_id))
    if not e or (e.get("status") or "W") != "W":
        _refuse(404, "not_found", "No such worker.")
    c, _ = med_check.place(org, e, tv.cell_map(db))
    if c is None or not _scope(db, who, PAGE).covers(c):
        _refuse(404, "not_found", "No such worker.")
    return e, c


@router.get("/photo/{employee_id}")
def photo(employee_id: str, size: int = Query(default=96, ge=32, le=960),
          db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    """A listed worker's face — their Verifix photo, the one «Xodim kartasi»
    shows — for the avatar on their row. This door answers only for the
    people the viewer's board lists, and opens nothing else of the card
    (a leader may hold this page without «Xodim kartasi»)."""
    _listed(db, who, employee_id)
    from app.routers.people import photo_response
    return photo_response(db, str(employee_id), size)


class VisitIn(BaseModel):
    employee_id: str
    date: date


def _worker(db: Session, who: dict, employee_id: str) -> tuple[dict, dict]:
    """A listed worker the viewer may MARK, with their cell."""
    e, c = _listed(db, who, employee_id)
    if not _marker(db, who)(c):
        _refuse(403, "not_yours", "Only the worker's leader, brigadir or an admin marks a visit.")
    return e, c


@router.post("/visit")
def mark_visit(body: VisitIn, db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    """«Klinikaga bordi»: the worker went to the clinic on `date`."""
    e, _ = _worker(db, who, body.employee_id)
    now = med_check.today()
    if body.date > now:
        _refuse(422, "future", "A visit cannot be in the future.")
    if body.date < now - timedelta(days=med_check.MARK_BACK_DAYS):
        _refuse(422, "too_old", f"A visit more than {med_check.MARK_BACK_DAYS} days ago cannot be marked.")
    next_d = med_check.parse(e.get("med_next"))
    v = db.query(MedVisit).filter(MedVisit.employee_id == str(body.employee_id)).with_for_update().first()
    if v is None:
        v = MedVisit(employee_id=str(body.employee_id))
        db.add(v)
    v.visit_date, v.for_next = body.date, next_d
    v.set_by_key, v.set_by_name = viewer_profile_key(db, who), who.get("full_name")
    v.set_at = datetime.now(timezone.utc)
    db.commit()
    return {"ok": True, "visit": {"date": body.date.isoformat(), "by": v.set_by_name},
            **med_check.judge(now, next_d, body.date)}


@router.delete("/visit/{employee_id}")
def unmark_visit(employee_id: str, db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    """«Belgini olib tashlash»: the mark was a mistake."""
    e, _ = _worker(db, who, employee_id)
    db.query(MedVisit).filter(MedVisit.employee_id == str(employee_id)).delete()
    db.commit()
    return {"ok": True, **med_check.judge(med_check.today(), med_check.parse(e.get("med_next")), None)}


# ── «Tibbiy ko'rik» as an app (2026-12-21, services/med_plan.py) ─────────────
# «Bugun», «Klinika rejasi» and «Tahlil». The same reach as the board; a plan
# is the worker's leader's, brigadir's or an admin's to make (`_worker`), the
# clinic's limits the page admins' (`page.admin.med-check`). Nothing here
# sends a notification.

from typing import Optional as _Opt  # noqa: E402

from fastapi import Request  # noqa: E402

from app.services import med_plan  # noqa: E402


@router.get("/today")
def today_view(factory=Depends(factory_scope.plants_query), db: Session = Depends(get_db),
               who: dict = Depends(require_page(PAGE))):
    """«Bugun»: at work without a valid check, today's and the coming days'
    clinic trips, and who is due soon without a day."""
    plants = factory_scope.resolve_factory(db, who, factory)
    return med_plan.today_view(db, _scope(db, who, PAGE), plants=plants, can_mark=_marker(db, who))


@router.get("/plan")
def plan_days(start: _Opt[date] = None, db: Session = Depends(get_db),
              who: dict = Depends(require_page(PAGE))):
    """«Klinika rejasi»'s three weeks: each day's planned people per plant
    (the people themselves come with the board's rows), and the limits."""
    out = med_plan.calendar(db, start)
    out["can_settings"] = bool(page_admin(db, who, PAGE))
    return out


class PlanItem(BaseModel):
    employee_id: str
    date: date


class PlanIn(BaseModel):
    items: list[PlanItem]


def _check_day(d: date, now: date) -> None:
    if d < now:
        _refuse(422, "past", "A clinic day cannot be in the past.")
    if d > now + timedelta(days=med_plan.PLAN_AHEAD_DAYS):
        _refuse(422, "too_far", f"A clinic day at most {med_plan.PLAN_AHEAD_DAYS} days ahead.")
    if not med_check.is_open(d):
        _refuse(422, "closed", "The clinic is closed that day (a Sunday or a holiday).")


@router.post("/plan")
def save_plan(body: PlanIn, db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    """Put workers on clinic days — the calendar's draft, or «Avto reja»'s
    once accepted. All or nothing: a day past the clinic's or a cell's limit
    refuses the whole save (409 `full`, naming the day)."""
    from app.services import verifix_org
    if not body.items:
        return {"ok": True, "n": 0}
    if len(body.items) > 400:
        _refuse(422, "too_many", "At most 400 workers at once.")
    now = med_check.today()
    placed = []
    for it in body.items:
        e, c = _worker(db, who, it.employee_id)
        _check_day(it.date, now)
        placed.append((str(it.employee_id), it.date, med_check.parse(e.get("med_next")), c))
    med_plan.lock(db)
    org, _ = verifix_org.stored(db)
    days = [d for _, d, _, _ in placed]
    plant, cell = med_plan.loads(db, org or {}, min(days), max(days), exclude={p[0] for p in placed})
    for _, d, _, c in placed:
        plant[(c.get("factory_id"), d)] += 1
        cell[(c.get("id"), d)] += 1
    s = med_plan.settings(db)
    bad = med_plan.over(plant, cell, s, [(c.get("factory_id"), c.get("id"), d) for _, d, _, c in placed])
    if bad:
        db.rollback()
        raise HTTPException(status_code=409, detail={"code": "full", "message": "That day is full.", **bad})
    key, name = viewer_profile_key(db, who), who.get("full_name")
    for eid, d, nxt, c in placed:
        med_plan.put(db, eid, d, nxt, c, "plan", key, name)
    db.commit()
    return {"ok": True, "n": len(placed)}


@router.delete("/plan/{employee_id}")
def unplan(employee_id: str, db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    """«Rejadan olib tashlash»."""
    from app.models import MedPlan
    _worker(db, who, employee_id)
    db.query(MedPlan).filter(MedPlan.employee_id == str(employee_id)).delete()
    db.commit()
    return {"ok": True}


class SendIn(BaseModel):
    employee_id: str


@router.post("/send")
def send_today(body: SendIn, db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    """«Bugun klinikaga»: a worker who came to work without a valid check goes
    to the clinic today. Never refused by a limit — they may not work."""
    e, c = _worker(db, who, body.employee_id)
    now = med_check.today()
    med_plan.put(db, str(body.employee_id), now, med_check.parse(e.get("med_next")), c, "floor",
                 viewer_profile_key(db, who), who.get("full_name"))
    db.commit()
    return {"ok": True, "date": now.isoformat()}


class AutoIn(BaseModel):
    until: _Opt[date] = None
    draft: list[PlanItem] = []


@router.post("/plan/auto")
def auto_plan(body: AutoIn, factory=Depends(factory_scope.plants_query), db: Session = Depends(get_db),
              who: dict = Depends(require_page(PAGE))):
    """«Avto reja» — a PROPOSAL, nothing saved: every worker this viewer may
    plan, dated, not at the clinic yet, with no day from tomorrow on and
    their last day to go by `until` (or already past), placed on a day with
    room (`med_plan.place_all`). The page shows it as a draft."""
    from app.services import verifix_org
    plants = factory_scope.resolve_factory(db, who, factory)
    b = med_check.board(db, _scope(db, who, PAGE), plants=plants, can_mark=_marker(db, who))
    if not b["ready"]:
        return {"items": [], "left": []}
    now = med_check.today()
    first = now + timedelta(days=1)
    until = min(body.until or (now + timedelta(days=20)), now + timedelta(days=med_plan.PLAN_AHEAD_DAYS))
    drafted = {str(x.employee_id): x.date for x in body.draft}
    cells = b["cells"]
    queue = []
    for r in b["rows"]:
        if not r.get("mark") or not r["next"] or r.get("visit") or r["id"] in drafted:
            continue
        # A day from today on stands — today's trip included (a worker sent
        # from the floor this morning is not planned again).
        pd = (r.get("plan") or {}).get("date")
        if pd and pd >= now.isoformat():
            continue
        go = med_check.parse(r["go"])
        if go is None or go > until:
            continue
        c = cells.get(r["cell"]) or {}
        queue.append((r["id"], go, c.get("factory_id"), r["cell"]))
    queue.sort(key=lambda q: (q[1], q[0]))
    org, _ = verifix_org.stored(db)
    plant, cell = med_plan.loads(db, org or {}, first, until, exclude=set(drafted))
    by_id = {r["id"]: r for r in b["rows"]}
    for eid, d in drafted.items():
        r = by_id.get(eid)
        if r is None:
            continue
        c = cells.get(r["cell"]) or {}
        plant[(c.get("factory_id"), d)] += 1
        cell[(r["cell"], d)] += 1
    s = med_plan.settings(db)
    got, left = med_plan.place_all(queue, plant, cell, lambda fid: med_plan.cap_of(s, fid),
                                   s["per_cell"], first, until)
    return {"items": [{"employee_id": k, "date": v.isoformat()} for k, v in got.items()], "left": left}


class SettingsIn(BaseModel):
    per_cell: int
    per_day: dict[str, int] = {}


@router.put("/settings")
def put_settings(body: SettingsIn, db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    """The clinic's limits — people a day per plant, a day from one cell."""
    if not page_admin(db, who, PAGE):
        _refuse(403, "not_admin", "Only the page's admins set the clinic's limits.")
    vals = [body.per_cell, *body.per_day.values()]
    if any(not (1 <= int(v) <= med_plan.MAX_SETTING) for v in vals):
        _refuse(422, "range", f"Every limit is 1 … {med_plan.MAX_SETTING}.")
    return med_plan.save_settings(db, body.per_cell, body.per_day)


@router.get("/trend")
def trend(from_: _Opt[date] = Query(None, alias="from"), to: _Opt[date] = None,
          factory=Depends(factory_scope.plants_query), db: Session = Depends(get_db),
          who: dict = Depends(require_page(PAGE))):
    """«Tahlil»: the kept days per cell over the period, the weeks ahead."""
    now = med_check.today()
    hi = min(to or now, now)
    lo = from_ or hi.replace(day=1)
    if lo > hi:
        lo = hi
    plants = factory_scope.resolve_factory(db, who, factory)
    return med_plan.trend(db, _scope(db, who, PAGE), lo, hi, plants=plants)


_XLSX = {
    "uz": ("Sana", "Xodim", "Yacheyka", "Brigadir", "Lider", "Ko'rik tugaydi", "Rejaga qo'ydi", "Klinika ro'yxati"),
    "uz_cyrl": ("Сана", "Ходим", "Ячейка", "Бригадир", "Лидер", "Кўрик тугайди", "Режага қўйди", "Клиника рўйхати"),
    "ru": ("Дата", "Сотрудник", "Ячейка", "Бригадир", "Лидер", "Осмотр до", "Запланировал", "Список в клинику"),
    "en": ("Date", "Worker", "Cell", "Brigadir", "Leader", "Check ends", "Planned by", "Clinic list"),
}


@router.get("/plan.xlsx")
def plan_xlsx(request: Request, from_: date = Query(..., alias="from"), to: date = Query(...),
              lang: str = "uz", factory=Depends(factory_scope.plants_query),
              db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    """«Klinika ro'yxati»: every worker in reach planned between `from` and
    `to`, by day — the list the clinic is handed."""
    import io
    from openpyxl import Workbook
    from openpyxl.styles import Font
    from app.translit import transliterate
    from app.xlsx_delivery import deliver_xlsx
    if (to - from_).days > 92:
        _refuse(422, "range", "At most three months at once.")
    plants = factory_scope.resolve_factory(db, who, factory)
    b = med_check.board(db, _scope(db, who, PAGE), plants=plants, can_mark=lambda c: False)
    H = _XLSX.get(lang, _XLSX["uz"])
    cells, units = b.get("cells", {}), b.get("units", {})
    rows = sorted((r for r in b.get("rows", []) if r.get("plan")
                   and from_.isoformat() <= r["plan"]["date"] <= to.isoformat()),
                  key=lambda r: (r["plan"]["date"], str((cells.get(r["cell"]) or {}).get("code")), r["name"]))
    wb = Workbook()
    ws = wb.active
    ws.title = H[7][:30]
    ws.append(list(H[:7]))
    for c in ws[1]:
        c.font = Font(bold=True)
    def tl(x):
        return transliterate(x or "", lang)
    for r in rows:
        c = cells.get(r["cell"]) or {}
        u = units.get(c.get("unit")) or {}
        ws.append([date.fromisoformat(r["plan"]["date"]), tl(r["name"]), str(c.get("code") or ""),
                   tl(u.get("name")), tl(c.get("leader")),
                   date.fromisoformat(r["exp"]) if r.get("exp") else None, tl(r["plan"].get("by"))])
    for row in ws.iter_rows(min_row=2):
        for i in (0, 5):
            row[i].number_format = "DD.MM.YYYY"
    for col, w in zip("ABCDEFG", (12, 38, 10, 26, 26, 14, 26)):
        ws.column_dimensions[col].width = w
    buf = io.BytesIO()
    wb.save(buf)
    return deliver_xlsx(request, who, f"klinika-{from_.isoformat()}-{to.isoformat()}.xlsx", buf.getvalue(),
                        caption=H[7])
