// «Reja so'rovi» — what the table cell, the dialogs and the register
// (/plan-requests) share about one request.
import { Check, Clock, Undo2, X } from "lucide-react";

export const REASONS = ["materials", "people", "equipment", "order", "other"];
export const ANSWERS = ["approved", "rejected", "cancelled", "withdrawn"];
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
// «−90%» — how far the asked plan is from the one it replaces; "" from 0.
export const diffPct = (was, want) => {
  if (!Number(was)) return "";
  const p = Math.round(((want - was) / was) * 100);
  return p > 0 ? `+${p}%` : p < 0 ? `−${-p}%` : "0%";
};

// The server's refusal in the page's words; "" when it says nothing known.
export const refusal = (e, t) => {
  if (e?.response?.data?.detail_raw?.code === "day_closed") return t("production.dayClosedErr");
  const d = e?.response?.data?.detail;
  const key = `production.planReq.err.${d}`;
  const said = typeof d === "string" ? t(key) : "";
  return said && said !== key ? said : "";
};
