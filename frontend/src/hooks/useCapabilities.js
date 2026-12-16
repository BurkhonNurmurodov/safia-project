import { useQuery } from "@tanstack/react-query";
import api from "../utils/api";
import { hedged } from "../utils/hedge";

/**
 * The signed-in profile's personal admin capabilities.
 *
 * Mirrors backend/app/capabilities.py. The page-access matrix says which PAGES
 * a ROLE may open; this says which admin-only ACTIONS this ONE person may
 * perform — approve transfers, fix attendance, run the Users tab.
 *
 * Deliberately a live query rather than something baked into the JWT: a grant,
 * and above all a REVOKE, must land on the next page load instead of waiting
 * for the person to log out and back in. Admins come back holding the whole
 * catalog at "all", so `can()` is the single question every gate asks — no
 * `role === "admin" || …` at the call sites.
 */
export function useCapabilities() {
  const { data, isLoading } = useQuery({
    queryKey: ["my-capabilities"],
    // Every route waits on it, so it is asked again when it hangs
    // (utils/hedge.js). React-query's own signal is deliberately not taken:
    // consuming it makes a fetch abort whenever its last observer unmounts.
    queryFn: () => hedged((signal) => api.get("/api/my-capabilities", { signal })).then((r) => r.data),
    staleTime: 60_000,
  });

  const caps = data?.caps ?? {};
  const pageScopes = data?.page_scopes ?? {};
  return {
    caps,
    // Pages these grants unlock on their own — merged into the page-access
    // check so a granted approver can reach the queue they were given without
    // the page being opened for every peer holding their role.
    capPages: data?.pages ?? [],
    // Pages CLOSED for this person specifically, even though their role opens
    // them — the one subtractive entry in the system (a per-profile or
    // per-account deny). Empty while the query is in flight, which reads as
    // "nothing denied": the nav may show a link for a moment, but the page
    // itself is refused by the backend, so a slow response never leaks data.
    deniedPages: data?.denied_pages ?? [],
    // Admin-panel tabs a non-admin grantee may open.
    capTabs: data?.tabs ?? [],
    /** Only ever true for an owner (the server never says it to anyone else). */
    owner: !!data?.owner,
    /** The special roles the ACTIVE profile holds now, by name — printed in
     *  place of its category (header, own profile page). */
    special: data?.special ?? [],
    /** The same for the account's other profiles: {profile_key: [names]}. */
    specialOf: data?.special_of ?? {},
    // {page: "own" | "all"} for the personal page-view grants this person holds.
    pageScopes,
    /** Does this person hold the capability at all? */
    can: (key) => caps[key] != null,
    /** "own" | "all" | undefined — how far the grant reaches. */
    scopeOf: (key) => caps[key],
    /** Full admin reach (every unit, shift and date) for this capability. */
    canAll: (key) => caps[key] === "all",
    /**
     * Does this person read the WHOLE factory on `pageKey`?
     *
     * The flag a scoped page asks before pinning its viewer to their own unit:
     * true means drop the pin and offer the picker, exactly as the backend has
     * already decided (app/capabilities.page_scope_is_all). Admins come back
     * true for every page. Undefined while the query is in flight, which reads
     * as false — the narrow view — so a slow response never briefly widens one.
     */
    seesAllOn: (pageKey) => pageScopes[pageKey] === "all",
    /**
     * May this person do on `pageKey` what an admin does there (backend
     * capabilities.page_admin)? Admins hold the whole catalog, so true for
     * them once loaded — ask `isAdmin || adminOn(page)` to skip the wait.
     */
    adminOn: (pageKey) => caps[pageKey === "leaders" ? "leaders.admin" : pageAdminCap(pageKey)] != null,
    isLoading,
  };
}

// ── the catalog, mirrored from backend/app/capabilities.py ───────────────────
// Keys only; labels live in the i18n files under caps.<key>.

export const CAP = {
  DOCUMENTS_APPROVE: "staff.documents.approve",
  REQUESTS_APPROVE:  "staff.requests.approve",
  ATTENDANCE_EDIT:   "staff.attendance.edit",
  ATTENDANCE_DELETE: "staff.attendance.delete",
  DAY_REOPEN:        "staff.day.reopen",
  CLEANUP:           "admin.cleanup",
  USERS_MANAGE:      "admin.users.manage",
  PROFILES_MANAGE:   "admin.profiles.manage",
  CELLS_MANAGE:      "admin.cells.manage",
  CELL_HOURS_MANAGE: "admin.cell_hours.manage",
  // «Lider nazorati — admin»: everything an admin does on /leaders and its four
  // admin destinations (backend capabilities.leaders_admin).
  LEADERS_ADMIN:     "leaders.admin",
  // «Zagruzka fayli — SAP kodlari»: add positions to any unit's catalog and
  // change an existing line's SAP code (backend CAP_CATALOG_SAP).
  CATALOG_SAP:       "production.catalog.sap",
  // «Zagruzka fayli — Konteynerlar»: the ten container columns for a person
  // outside admin / shift-manager (backend CAP_CONTAINER_COLS).
  CONTAINER_COLS:    "production.containers",
  // «SAP fayllarini yuklash»: the admin «Ishlab chiqarish» page's upload card
  // alone (backend CAP_PROD_UPLOAD).
  PROD_UPLOAD:       "production.sap.upload",
  // «Uskunalar tozaligi — Sozlash»: a machine's three setup photos (backend
  // CAP_EQUIPMENT_SETUP) — the Automation Specialists' special role.
  EQUIPMENT_SETUP:   "equipment.setup",
};

// Page-view grants are generated per page rather than listed, exactly as on the
// backend — `page.view.<pageKey>` for every key in config/pages.js PAGES.
export const pageCap = (pageKey) => `page.view.${pageKey}`;

// The two generated families of 2026-11-19 (backend capabilities.py): an
// admin-panel page, and an admin's powers on one page.
export const tabCap = (tab) => `admin.tab.${tab}`;
export const pageAdminCap = (pageKey) => `page.admin.${pageKey}`;
