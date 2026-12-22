import { useLayoutEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import api from "../utils/api";
import { useAuth } from "../context/AuthContext";
import { usePersistentState } from "./usePersistentState";
import { setActingUnit } from "../utils/actingUnit";

// A brigadir with a unit on EACH shift (backend `unit_twins` — Artikova
// Masuda, 2026-12-18) and the unit the page works on: «Smena 1 / Smena 2» on
// /staff and «Kunlik» (2026-12-22), ONE remembered pick for both.
//
// The pick stands in for her own unit everywhere on the page and rides on every
// live request (utils/actingUnit.js) — set here, during the render, so no child
// asks for data before it is in place. A remembered pick is used at once (the
// server checks it on every request) and dropped when the server no longer
// names it among her units.
//
// → { units, ownUnit, actingId, pick }: `units` is empty for everybody with one
// unit; `actingId` is null while the page is on the login's own unit. `on` =
// false: the page is not on its own-unit view, so no pick applies.
export default function useTwinUnit(on = true) {
  const { auth } = useAuth();
  const isSupervisor = on && auth?.role === "supervisor";
  const { data } = useQuery({
    queryKey: ["staff-twins", auth?.role_id],
    queryFn: () => api.get("/api/staff-live/twins").then(r => r.data),
    enabled: isSupervisor,
    staleTime: 10 * 60_000,
  });
  const units = data?.units ?? [];
  const [picked, pick] = usePersistentState("staff_twin_unit", null);
  const ownUnit = isSupervisor && picked != null && picked !== auth?.role_id
    && (data === undefined || units.some(u => u.id === picked))
    ? picked : auth?.role_id;
  const actingId = isSupervisor && ownUnit !== auth?.role_id ? ownUnit : null;
  setActingUnit(actingId);
  useLayoutEffect(() => {
    setActingUnit(actingId);
    return () => setActingUnit(null);
  }, [actingId]);
  return { units, ownUnit, actingId, pick };
}
