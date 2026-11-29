"""One-shot, 29 Nov 2026: Сан-Себастьян чизкейк F00000548 re-dated to its
orders' START day (col J) in the stored заголовок rows, and the days re-ingested.

From this release `pp_parser.START_DAY_SKUS` makes an upload date this product
by col J; the files already stored were read by col K. The J dates below are
from the operator's own «zaga 2711» / «zaga 2811 (1)»; each stored zaga row of
these orders gets its J date (row index 6), then every day 25–29.11 that has its
own stored фаза is re-ingested — SAP columns only, typed figures untouched
(`pp_calc.TYPED_ONLY_FROM`). 28.11 on A2751: «SAP reja» 2,100 → 4,200
(order 1848472).
"""
from datetime import date, datetime, timedelta, timezone

FLAG = "oneshot:zaga_start_f548_nov29"

# order → start day (col J), F00000548 only
START = {
    "1845284": "2026-11-25",
    "1846431": "2026-11-26",
    "1847389": "2026-11-27",
    "1848472": "2026-11-28",
}
LO, HI = date(2026, 11, 25), date(2026, 11, 29)


def run() -> None:
    from sqlalchemy import text
    from sqlalchemy.orm.attributes import flag_modified
    from app.database import SessionLocal
    from app.models import AppSetting, PPUpload
    from app.routers.production import (_autofill_manager_ids, _ingest_for_manager,
                                        _stored_slices)
    from app.services import action_log
    from app.startup import _dm_report

    title = "SAP reja: F00000548 (Сан-Себастьян) boshlanish kuni (J) bo'yicha"
    db = SessionLocal()
    try:
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:k))"), {"k": FLAG})
        if db.query(AppSetting).filter_by(key=FLAG).first():
            db.rollback()
            return
        rows = []
        changed = 0
        for up in db.query(PPUpload).filter(PPUpload.date >= LO, PPUpload.date <= HI,
                                            PPUpload.file_type == "zaga").all():
            new, hit = [], False
            for r in (up.rows or []):
                r = list(r)
                d = START.get(str(r[0])) if r else None
                if d and len(r) > 6 and str(r[1]) == "F00000548" and r[6] != d:
                    r[6] = d
                    changed += 1
                    hit = True
                new.append(r)
            if hit:
                up.rows = new
                flag_modified(up, "rows")
        rows.append(("🗂", "zaga", f"{changed} qator boshlanish kuniga o'tdi"))
        db.flush()
        faza_days = {d for (d,) in db.query(PPUpload.date).filter(
            PPUpload.date >= LO, PPUpload.date <= HI, PPUpload.file_type == "faza").distinct()}
        targets = sorted(_autofill_manager_ids(db))
        day = LO
        while day <= HI:
            if day in faza_days:
                faza_ops, order_sku, order_deliv = _stored_slices(db, day)
                n = 0
                for mid in targets:
                    n += _ingest_for_manager(db, mid, day, "both", faza_ops=faza_ops,
                                             order_sku=order_sku, order_deliv=order_deliv)
                rows.append(("📄", str(day), f"{len(faza_ops)} operatsiya · {len(targets)} brigadir · {n} qator"))
                action_log.record_system(
                    "shopfloor", "production.phase_uploaded", db=db, target_kind="batch",
                    target_id=f"pp:{day}", day=day,
                    details=[("date", str(day)), ("rows", n), ("count", len(targets))],
                    reason="F00000548 boshlanish kuni (one-shot 2026-11-29)")
                print(f"[startup] F00000548 start day {day}: {len(faza_ops)} ops, {n} rows")
            day += timedelta(days=1)
        db.add(AppSetting(key=FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        _dm_report("ok", title, status="Faqat SAP ustunlari; qo'lda kiritilganlar o'zgarmadi", rows=rows)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] F00000548 start day failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()
