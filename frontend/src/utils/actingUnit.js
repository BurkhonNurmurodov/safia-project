// The unit /staff and «Kunlik» work on for a brigadir with a unit on EACH shift
// (backend `services/unit_twins` — Artikova Masuda, 2026-12-18). Her login is
// pinned to one unit; the page's «Smena 1 / Smena 2» switch picks the other,
// and the pick rides as `X-Acting-Unit` on every /api/staff-live request
// (utils/api.js), so EVERY component of the page — tables, documents, the
// close, the clock fix, the placement — answers for the unit on screen, whether
// it sends a manager_id or not. The server honours it only for her own twin
// (`routers/staff_live._page`).
//
// Set by `hooks/useTwinUnit` DURING the page's render (before any child asks
// for data) and cleared when the page leaves, so no other page ever carries it.
let unit = null;

export function setActingUnit(id) {
  unit = id == null ? null : Number(id) || null;
}

export function actingUnit() {
  return unit;
}
