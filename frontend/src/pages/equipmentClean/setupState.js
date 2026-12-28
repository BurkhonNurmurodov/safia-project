// «Sozlash» — where one machine's two setup sets stand. Shared by the tab of
// «Uskunalar tozaligi» (Setup.jsx) and the machine's window on «Uskunalar»
// (its «Qabul qilingan rasmlar» tab, 2026-12-28): one answer, one reading.
import { CircleCheck, CircleDashed, CircleX, Loader2 } from "lucide-react";

// THE query key of `GET /api/equipment-clean/setup` — both readers share its cache
export const KEY = ["equipment-clean-setup"];
export const KINDS = ["clean", "dirty"];
export const setOf = (r, k) => r.sets?.[k] || {};
// where one set stands: the attempt being read or refused after the one in
// force speaks first
export const stateOf = (set) => {
  if (set?.last?.status === "pending") return "pending";
  if (set?.now) return "ok";
  return set?.last?.status === "rejected" ? "rejected" : "none";
};
export const STATE = {
  none:     { ink: "var(--text-3)",     Icon: CircleDashed },
  pending:  { ink: "var(--kpi-blue)",   Icon: Loader2, spin: true },
  rejected: { ink: "var(--status-bad)", Icon: CircleX },
  ok:       { ink: "var(--status-ok)",  Icon: CircleCheck },
};
// set up = both sets in force
export const isSet = (r) => KINDS.every((k) => setOf(r, k).now);
export const reading = (r) => KINDS.some((k) => setOf(r, k).last?.status === "pending");
