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

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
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



# The workbook's words, one row per UI language: the columns, then the status
# words of the page's own list (frontend `pages/medCheckText.js` «st» — the
# visit's day has a column of its own, so «waiting» / «noresult» are the short
# forms), then the sheet's title and «people».
_XL = {
    "uz": {"cols": ("№", "Xodim", "Zavod", "Yacheyka", "Brigadir", "Lider", "Smena", "Holat",
                    "Borish muddati", "Ko'rik tugaydi", "Oxirgi ko'rik", "Klinikaga bordi", "Verifix ID"),
           "st": {"expired": "Muddati o'tgan", "none": "Verifix'da sana yo'q", "late": "{n} kun kechikdi",
                  "last": "Bugun — oxirgi kun", "left": "{n} kun qoldi",
                  "waiting": "Natija kutilmoqda", "noresult": "Natija kelmadi"},
           "title": "Tibbiy ko'rik", "people": "xodim"},
    "uz_cyrl": {"cols": ("№", "Ходим", "Завод", "Ячейка", "Бригадир", "Лидер", "Смена", "Ҳолат",
                         "Бориш муддати", "Кўрик тугайди", "Охирги кўрик", "Клиникага борди", "Verifix ID"),
                "st": {"expired": "Муддати ўтган", "none": "Verifix'да сана йўқ", "late": "{n} кун кечикди",
                       "last": "Бугун — охирги кун", "left": "{n} кун қолди",
                       "waiting": "Натижа кутилмоқда", "noresult": "Натижа келмади"},
                "title": "Тиббий кўрик", "people": "ходим"},
    "ru": {"cols": ("№", "Сотрудник", "Завод", "Ячейка", "Бригадир", "Лидер", "Смена", "Статус",
                    "Пройти до", "Осмотр до", "Последний осмотр", "Был в клинике", "Verifix ID"),
           "st": {"expired": "Срок истёк", "none": "В Verifix нет даты", "late": "Опоздание {n} дн.",
                  "last": "Сегодня — последний день", "left": "Осталось {n} дн.",
                  "waiting": "Ждём результат", "noresult": "Результата нет"},
           "title": "Медосмотр", "people": "сотр."},
    "en": {"cols": ("№", "Worker", "Plant", "Cell", "Brigadir", "Leader", "Shift", "Status",
                    "Go by", "Check ends", "Last check", "Went to the clinic", "Verifix ID"),
           "st": {"expired": "Expired", "none": "No date in Verifix", "late": "{n} days late",
                  "last": "Today is the last day", "left": "{n} days left",
                  "waiting": "Awaiting result", "noresult": "No result"},
           "title": "Medical check", "people": "workers"},
}
_XL_BAD = {"none", "expired", "late", "noresult"}


def _status_word(r: dict, st: dict) -> str:
    s = r.get("state")
    if s == "late":
        return st["late"].format(n=-(r.get("dgo") or 0))
    if s in ("soon", "ok"):
        return st["last"] if r.get("dgo") == 0 else st["left"].format(n=r.get("dgo"))
    return st.get(s, s or "")


class ExportIn(BaseModel):
    # The workers to write, in the order they are written: the page's list as
    # it stands (the filters kept) or every worker in reach — the page asks.
    ids: list[str] = Field(default_factory=list, max_length=20000)
    lang: str = "uz"


@router.post("/export.xlsx")
def export_xlsx(body: ExportIn, request: Request, db: Session = Depends(get_db),
                who: dict = Depends(require_page(PAGE))):
    """«Xodimlar» as a workbook (2026-12-21). The browser sends the ids of the
    rows to write, in its own order; the board is read here over the viewer's
    WHOLE reach (a plant-locked viewer stays on their plant), so an id outside
    it is simply not written."""
    import io
    from openpyxl import Workbook
    from openpyxl.styles import Font
    from app.models import Factory
    from app.translit import transliterate
    from app.xlsx_delivery import deliver_xlsx

    lang = body.lang if body.lang in _XL else "uz"
    H = _XL[lang]
    plants = factory_scope.resolve_factory(db, who, None)
    b = med_check.board(db, _scope(db, who, PAGE), plants=plants, can_mark=lambda c: False)
    cells, units = b.get("cells", {}), b.get("units", {})
    by_id = {r["id"]: r for r in b.get("rows", [])}
    rows, seen = [], set()
    for i in body.ids:
        if i in by_id and i not in seen:
            seen.add(i)
            rows.append(by_id[i])
    fids = {(cells.get(r["cell"]) or {}).get("factory_id") for r in rows}
    many = len(fids) > 1
    pname = {}
    if many:
        for f in db.query(Factory).filter(Factory.id.in_([x for x in fids if x is not None])).all():
            pname[f.id] = getattr(f, f"name_{lang}", None) or f.name_uz or f.code

    def tl(x):
        return transliterate(x or "", lang)

    cols = [h for k, h in enumerate(H["cols"]) if many or k != 2]
    wb = Workbook()
    ws = wb.active
    ws.title = H["title"][:30]
    ws.append(cols)
    for c in ws[1]:
        c.font = Font(bold=True)
    red, amber = Font(color="DC2626"), Font(color="B45309")
    for n, r in enumerate(rows, 1):
        c = cells.get(r["cell"]) or {}
        u = units.get(c.get("unit")) or {}
        line = [n, tl(r["name"])]
        if many:
            line.append(pname.get(c.get("factory_id"), ""))
        line += [str(c.get("code") or ""), tl(u.get("name")), tl(c.get("leader")), c.get("shift"),
                 _status_word(r, H["st"]),
                 med_check.parse(r.get("go")), med_check.parse(r.get("exp")), med_check.parse(r.get("last")),
                 med_check.parse((r.get("visit") or {}).get("date")), r["id"]]
        ws.append(line)
        st = ws.cell(row=n + 1, column=cols.index(H["cols"][7]) + 1)
        if r.get("state") in _XL_BAD:
            st.font = red
        elif r.get("state") == "soon":
            st.font = amber
    first_date = cols.index(H["cols"][8])
    for row in ws.iter_rows(min_row=2):
        for i in range(first_date, first_date + 4):
            row[i].number_format = "DD.MM.YYYY"
    widths = [6, 36] + ([16] if many else []) + [10, 26, 26, 7, 24, 14, 14, 14, 16, 12]
    for k, w in enumerate(widths):
        ws.column_dimensions[chr(ord("A") + k)].width = w
    ws.freeze_panes = "C2"
    if rows:
        ws.auto_filter.ref = ws.dimensions
    buf = io.BytesIO()
    wb.save(buf)
    stamp = b.get("today") or date.today().isoformat()
    return deliver_xlsx(request, who, f"tibbiy-korik-{stamp}.xlsx", buf.getvalue(),
                        caption=f"{H['title']} · {stamp} · {len(rows)} {H['people']}")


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
# «Bugun» and «Tahlil». The same reach as the board; sending a worker to the
# clinic today is the worker's leader's, brigadir's or an admin's (`_worker`).
# «Klinika rejasi» — the calendar, «Avto reja» and the clinic's Excel list —
# was taken out on 2026-12-21 (the operator: «This page isn't needed»), its
# endpoints with it. Nothing here sends a notification.

from typing import Optional as _Opt  # noqa: E402

from app.services import med_plan  # noqa: E402


@router.get("/today")
def today_view(factory=Depends(factory_scope.plants_query), db: Session = Depends(get_db),
               who: dict = Depends(require_page(PAGE))):
    """«Bugun»: at work without a valid check, today's clinic trip, and who is
    due soon."""
    plants = factory_scope.resolve_factory(db, who, factory)
    return med_plan.today_view(db, _scope(db, who, PAGE), plants=plants, can_mark=_marker(db, who))


@router.delete("/plan/{employee_id}")
def unplan(employee_id: str, db: Session = Depends(get_db), who: dict = Depends(require_page(PAGE))):
    """Off today's trip — a worker sent from the floor by mistake."""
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
    to the clinic today."""
    e, c = _worker(db, who, body.employee_id)
    now = med_check.today()
    med_plan.put(db, str(body.employee_id), now, med_check.parse(e.get("med_next")), c, "floor",
                 viewer_profile_key(db, who), who.get("full_name"))
    db.commit()
    return {"ok": True, "date": now.isoformat()}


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
