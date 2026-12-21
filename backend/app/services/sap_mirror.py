"""«SAP reja» from «Manba» — a TRIAL on one unit, seen by everyone who reads it.

The operator, 2026-12-15, on «Zagruzka fayli»: «don't touch the SAP plans for
which we know from Manba, and the products which [are] written manual copy the
plan to [SAP] plan — only for Talipova Mamura, I want to test it … show it only
to admins». Asked, they chose: a line marked «SAP» on «Manba» keeps its «SAP
reja»; every other line («Qo'lda», a code-less one included) shows its typed
ПЛАН in the «SAP reja» column — the file's own number where nobody typed one
(2026-12-17; it was «—», and Aripova Manzura's F00000563 at A0081 hid SAP's 30).
ПЛАН and ФАКТ never change. Shown to admins alone at first; the same evening the operator, having
looked: «ok I like it, now others can also see that» — so every viewer of the
unit (the brigadir, her leaders, the shift managers — whoever is served the
«SAP» columns at all, `production.SAP_ROLES`) reads it.

A VIEW, nothing stored: `pp_calc.compute_dashboard(sap_mirror_manual=True)`
rewrites the rows' `sap_plan_qty` for this one read, so the «SAP reja» column,
its red gap and the two «· SAP» cards (worked out from those rows) agree on the
screen. No загрузка figure, report or API reads it. Widening the trial is one
name in `UNITS`; ending it is emptying it.
"""
from __future__ import annotations

from sqlalchemy.orm import Session

# Talipova Mamura first; Erkanboyev Zafarjon's unit (unit 6 since the brigadir
# change of 24 Oct) added the same evening — the operator: «next is Erkanboyev
# Zafar», then Abdukarimov Sanjar's (unit 3): «next is Abdukarimov Sanjar»,
# then Aripova Manzura's (unit 1): «next is Aripova Manzura».
# Raximova Kamola's unit (2026-12-21) — her «O'rtacha yuklanish · SAP» read 86 %
# beside 97 % once her «SAP» lines locked: like Aripova's, her «Qo'lda» lines
# show their typed ПЛАН as «SAP reja». Both spellings — «Рахимова» folds to
# «rakhimova», «Raximova» to «raximova».
UNITS = ("Talipova Mamura", "Erkanboyev Zafarjon", "Abdukarimov Sanjar", "Aripova Manzura",
         "Raximova Kamola", "Rakhimova Kamola",
         # Niyozov Izzatilla's unit (2026-12-21, «do the same for Niyozov Izzatulla»)
         "Niyozov Izzatilla", "Niyozov Izzatulla",
         # Artikova Masuda's units, both shifts (2026-12-21, «do it For Arikova Masuda»)
         "Artikova Masuda")


def applies(db: Session, manager_id, payload) -> bool:
    """Does THIS read of THIS unit show the mirrored «SAP reja»?"""
    if not payload or manager_id is None or not UNITS:
        return False
    from app.models import Manager
    from app.services.people import fold_name
    m = db.get(Manager, int(manager_id))
    if m is None:
        return False
    name = fold_name(m.name or "")
    for want in UNITS:
        w = fold_name(want)
        if name == w or name.startswith(w + " "):
            return True
    return False
