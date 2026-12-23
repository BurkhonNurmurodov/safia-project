// «Reja o'zgarishi» — what the table cell, the dialogs and the page
// (/plan-requests) share about one change.
import { ArrowDown, ArrowUp, Check, Clock, Plus, Undo2, X } from "lucide-react";

export const STATUSES = ["asked", "approved", "rejected", "withdrawn", "cancelled"];
export const INK = {
  asked: "var(--status-warn)", approved: "var(--status-ok)", rejected: "var(--status-bad)",
  cancelled: "var(--text-3)", withdrawn: "var(--text-3)",
};
export const ICON = { asked: Clock, approved: Check, rejected: X, cancelled: X, withdrawn: Undo2 };

export const num = (v) => (v == null ? "—" : Number(v).toLocaleString("ru-RU", { maximumFractionDigits: 3 }));
export const day = (iso) => (iso ? iso.split("-").reverse().join(".") : "");
export const when = (iso) => (iso ? new Date(iso).toLocaleString("ru-RU", {
  timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
}) : "");
// «Farq %» = (ПЛАН − SAP reja) ÷ SAP reja: −90 for 100 of SAP's 1000. null
// where SAP has no plan to measure from.
export const diffOf = (sap, plan) => (Number(sap) > 0 && plan != null
  ? ((Number(plan) - Number(sap)) / Number(sap)) * 100 : null);
// …in words: «−90%»; a change under half a per cent keeps a decimal, never «0%».
export const pctText = (p) => {
  if (p == null) return "—";
  const a = Math.abs(p);
  if (a < 1e-9) return "0%";
  const n = a < 0.05 ? "<0,1" : (a < 0.5 ? a.toFixed(1).replace(".", ",") : num(Math.round(a)));
  return `${p > 0 ? "+" : "−"}${n}%`;
};
export const pctInk = (p) => (p == null ? "var(--text-4)" : Math.abs(p) < 1e-9 ? "var(--text-3)"
  : p < 0 ? "var(--status-bad)" : "var(--status-ok)");

// What happened to SAP's plan: "down" · "up" · "added" — SAP had no plan for it,
// so there is no per cent, and «—» would say nothing.
export const kindOf = (r) => (!(Number(r.sap_plan) > 0) ? "added"
  : Number(r.want) < Number(r.sap_plan) ? "down" : "up");
export const KIND_ICON = { down: ArrowDown, up: ArrowUp, added: Plus };
export const KIND_INK = { down: "var(--status-bad)", up: "var(--status-ok)", added: "var(--status-ok)" };

// Why the plan was changed: the comment. A change from the morning a reason was
// still picked from a list keeps that reason in front of it.
export const whyOf = (r, t, tx) => [
  r.reason && !(r.reason === "other" && r.comment) ? t(`production.planReq.reason.${r.reason}`) : "",
  r.comment ? tx(r.comment) : "",
].filter(Boolean).join(" — ");

// The server's refusal in the page's words; "" when it says nothing known.
export const refusal = (e, t) => {
  if (e?.response?.data?.detail_raw?.code === "day_closed") return t("production.dayClosedErr");
  const d = e?.response?.data?.detail;
  const key = `production.planReq.err.${d}`;
  const said = typeof d === "string" ? t(key) : "";
  return said && said !== key ? said : "";
};
