"""A team given to a LEADER beyond the cells they run (2026-12-21).

A leader's «Zagruzka fayli» is cut to the work centres of the cells they run
(`cell_lookup.sap_codes_for_leader`), and a cell carries ONE work centre. The
operator, on Eshquvatova Marjona (leader 332, Raximova Kamola's unit 9): «make
the B0828 team assign to her, her page now has only one team B8613 — make
them two in her workload file». No cell stands at B0828, so no leader saw
those lines at all; this names it as hers on top of her cells.

`EXTRA` names leader profile id → (unit id, work centre, first day). The team
is added to her scope — the page, its Excel and the automatic checks that read
the same scope (`leader_auto`) — only while the request is read in THAT unit
(a page cut to another unit, or a leader whose cells left it, gets nothing)
and only from that day: a day before it reads as it always did. The whole work
centre is hers (group None — B0828 has no lettered cells). Another leader's
team is one more entry.
"""
from __future__ import annotations

from datetime import date

EXTRA: dict[int, tuple[tuple[int, str, date], ...]] = {
    332: ((9, "B0828", date(2026, 12, 21)),),   # Eshquvatova Marjona · Raximova Kamola
}


def codes(db, leader_id, day=None, unit=None) -> set[str]:
    """The extra (normalised) work centres of this leader for `day` / `unit`."""
    rules = EXTRA.get(int(leader_id or 0))
    if not rules:
        return set()
    if unit is None:
        from app.services.cell_lookup import cells_units_for_leader
        units = set(cells_units_for_leader(db, leader_id, day))
    else:
        units = {int(unit)}
    return {wc.strip().upper() for (u, wc, start) in rules
            if u in units and (day is None or day >= start)}
