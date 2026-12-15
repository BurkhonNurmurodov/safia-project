"""«К3» orders left out of a unit's «SAP reja» — Talipova Mamura's unit first
(2026-12-15).

The operator, looking at «Яблочный кекс new» F00000303 at team A1461 on
15 Dec: the фаза file carries two orders there, «# Яблочный кекс new» 40 and
«# Яблочный кекс new К3» 21, and «SAP reja» read 61. The 21 is a «К3» order —
not this unit's product to count — so its «SAP reja» must read 40: «remove or
just minus this К3 products from this products, only for Talipova Mamura».

So, on a unit named in `UNITS`, from `FROM` on, an operation whose Наименование
carries «К3» as a word (Cyrillic or Latin К, the digit 3 or the letter З —
`is_k3`) is left out of the fold (`production._scoped_faza`, `drop_k3`) — its
plan AND its order's «Поставлено», so «SAP reja» and «SAP fakt» lose the same
order — **but only where the same (SKU, work centre) also has an operation
without «К3»** («take another without К3»). A product whose orders at a team
are ALL «К3» keeps them: «Меренгивой рулет мини» F00001293 at A1463 has only
«# Рулет Меренговый Кз» 120 on 15 Dec, and the operator asked why its plan did
not come (v4.880.0 dropped every «К3» row; v4.881.0 keeps a lone one). ПЛАН and ФАКТ are typed and never read the file, so neither moves. The
raw «Faza» tab still lists every row: it is the file, not the fold.

A day before `FROM` keeps the figures it was stored with; the days from it
were restated once at the deploy (`startup.sap_k3_talipova_dec15`, its flag
renamed `_v2` with the second rule so it ran again). Abdukarimov Sanjar's
unit joined the same evening, on the operator's «do the same only for
Abdukarimov Sanjar» — the same rule, the same `FROM`; the flag became `_v3`
so his days were restated too (hers again, which changes nothing).
"""
from __future__ import annotations

import re
from datetime import date

from sqlalchemy.orm import Session

UNITS = ("Talipova Mamura", "Abdukarimov Sanjar")
FROM = date(2026, 12, 15)

_WORD = r"0-9A-Za-zА-Яа-яЁёЎўҚқҒғҲҳ"
_K3 = re.compile(rf"(?<![{_WORD}])[КкKk][3Зз](?![{_WORD}])")


def is_k3(name) -> bool:
    """Does an operation's Наименование name a «К3» order?"""
    return bool(name) and _K3.search(str(name)) is not None


def named(db: Session, manager_id, units=UNITS) -> bool:
    """Is unit `manager_id` one of `units` (folded, whole or as the first
    words — «Talipova Mamura OF» is hers too)?"""
    if manager_id is None or not units:
        return False
    from app.models import Manager
    from app.services.people import fold_name
    m = db.get(Manager, int(manager_id))
    if m is None:
        return False
    name = fold_name(m.name or "")
    for want in units:
        w = fold_name(want)
        if name == w or name.startswith(w + " "):
            return True
    return False


def applies(db: Session, manager_id, day: date) -> bool:
    """Are «К3» operations left out of this unit's fold on `day`?"""
    return day is not None and day >= FROM and named(db, manager_id)
