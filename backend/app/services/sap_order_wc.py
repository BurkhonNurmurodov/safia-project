"""An ORDER of the фаза file handed to another work centre (2026-12-21).

The operator, on Raximova Kamola's «Блинчик мясо» F00000239 and «Блинчик с
творог» F00001292: her lines stand at team B8613, but SAP files the orders
for them under Kamolova Nargiza's team B1864 — on 21.12 orders 1875492
(F00000239, step 0020, 4000) and 1875493 (F00001292, step 0020, 4000). «take
those to the sap plan for that team for B8613»: those orders count at B8613.

`ORDER_WC` names order → work centre. `apply` rewrites the operation's
work centre before a unit's cut (`production._scoped_faza`), so the order is
counted ONCE — at B8613 (Raximova's «SAP reja» / «SAP fakt» 4000 each) and no
longer at B1864 (Kamolova's 8000 → 4000, 7500 → 3500). The raw «Faza» tab
still lists the file as it came. Another order is one more entry.

`SKU_WC` is the same for a PRODUCT, from a day on: every order of the SKU at
one team counts at another (2026-12-28 — the five macarons moved from Artikova
Masuda's A1281 to Murodali Ochilov's A1233, `startup.macarons_a1281_to_a1233`;
and `…_dec27`, his from 27.12; SAP goes on filing them under A1281). An order named in `ORDER_WC` wins.
"""
from __future__ import annotations

from datetime import date

ORDER_WC: dict[str, str] = {
    "1875492": "B8613",   # F00000239 Блинчики мясом шт — 21.12, 4000
    "1875493": "B8613",   # F00001292 Блинчики с творогом шт — 21.12, 4000
}

# (SKU, the file's team) → (the team it counts at, the first day it does)
SKU_WC: dict[tuple[str, str], tuple[str, date]] = {
    (sku, "A1281"): ("A1233", date(2026, 12, 27))
    for sku in ("F00001238",    # Макаронс Ванильный
                "F00001239",    # Макаронс фистяшковый
                "F00001240",    # Макаронс шоколадный
                "F00001241",    # Макаронс экзот
                "F00001242")    # Макаронс ягодный
}


def _order(v) -> str:
    s = str(v or "").strip()
    return s[:-2] if s.endswith(".0") else s


def _by_sku(sku, wc, day) -> str | None:
    to = SKU_WC.get((str(sku or ""), str(wc or "")))
    return to[0] if to and day is not None and day >= to[1] else None


def apply(faza_ops: list[dict], order_sku: dict | None = None,
          day: date | None = None) -> list[dict]:
    """The operations with every named order's work centre replaced, and every
    named product's from its day on (copies; the caller's list is not touched).
    Without `day` only the orders are."""
    if not ORDER_WC and not SKU_WC:
        return faza_ops
    order_sku = order_sku or {}
    out = []
    for op in faza_ops:
        wc = (ORDER_WC.get(_order(op.get("order")))
              or _by_sku(order_sku.get(op.get("order")), op.get("wc"), day))
        out.append({**op, "wc": wc} if wc else op)
    return out
