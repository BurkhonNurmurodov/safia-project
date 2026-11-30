"""One-shot, 29 Nov 2026: Сан-Себастьян чизкейк F00000548 counted by each
OPERATION's own day — its stored заголовок rows lose their due day, and the
days are re-ingested.

v4.698.0 first dated this product by its order's START (col J) and re-dated the
stored rows so (flag `oneshot:zaga_start_f548_nov29`, done); that put 4,200 on
28.11 at A2751 but took the A1464 / A1461 steps of order 1847389 (2,100, made
28.11) to 27.11. From v4.699.0 `pp_parser.OP_DAY_SKUS` gives such an order no
due day, so `pp_calc.ops_for_day` counts each operation on its own date. Here
every stored zaga row of F00000548 from 25–29.11 gets a blank due day (row
index 6) and every day of that span with its own stored фаза is re-ingested —
SAP columns only, typed figures untouched (`pp_calc.TYPED_ONLY_FROM`).
"""
from datetime import date, datetime, timedelta, timezone

FLAG = "oneshot:zaga_opday_f548_nov29"

SKU = "F00000548"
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

    title = "SAP reja: F00000548 (Сан-Себастьян) har bir operatsiya o'z kunida"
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
                if len(r) > 6 and str(r[1]) == SKU and r[6]:
                    r[6] = ""
                    changed += 1
                    hit = True
                new.append(r)
            if hit:
                up.rows = new
                flag_modified(up, "rows")
        rows.append(("🗂", "zaga", f"{changed} buyurtmadan muddat olindi — operatsiya kuni"))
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
                    reason="F00000548 operatsiya kuni (one-shot 2026-11-29)")
                print(f"[startup] F00000548 op day {day}: {len(faza_ops)} ops, {n} rows")
            day += timedelta(days=1)
        db.add(AppSetting(key=FLAG, value=datetime.now(timezone.utc).isoformat()))
        db.commit()
        _dm_report("ok", title, status="Faqat SAP ustunlari; qo'lda kiritilganlar o'zgarmadi", rows=rows)
    except Exception as exc:  # noqa: BLE001
        db.rollback()
        print(f"[startup] F00000548 op day failed: {exc}")
        _dm_report("fail", title, error=exc)
    finally:
        db.close()
