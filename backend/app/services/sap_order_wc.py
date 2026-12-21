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
"""
from __future__ import annotations

ORDER_WC: dict[str, str] = {
    "1875492": "B8613",   # F00000239 Блинчики мясом шт — 21.12, 4000
    "1875493": "B8613",   # F00001292 Блинчики с творогом шт — 21.12, 4000
}


def _order(v) -> str:
    s = str(v or "").strip()
    return s[:-2] if s.endswith(".0") else s


def apply(faza_ops: list[dict]) -> list[dict]:
    """The operations with every named order's work centre replaced (copies;
    the caller's list is not touched)."""
    if not ORDER_WC:
        return faza_ops
    out = []
    for op in faza_ops:
        wc = ORDER_WC.get(_order(op.get("order")))
        out.append({**op, "wc": wc} if wc else op)
    return out
