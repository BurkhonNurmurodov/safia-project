// «Brak hisoboti» (/brak) — the page's pure helpers over the payloads of
// /api/brak (backend services/brak.py). Nothing here measures anything: the
// server hands every figure; this file words and formats them.
//
// Money is printed ONE way on this page (`useBrakFmt().money`): «3,28 mlrd
// so'm» from a billion, «146 mln» from a hundred million, «92,5 mln» below it,
// and a whole grouped number under a million — a card cannot spare
// «3 284 429 872», and a register row must not round «22 000» away.
import { useMemo } from "react";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { TXT, fill } from "../../pages/brakText";
import { CATEGORY_COLORS, FOLD_COLOR } from "../../utils/chartPalette";
import { nameCase } from "../../utils/personName";
import { trendGrain } from "../../utils/trendBuckets";

export { fill };

/** The page's words in the reader's language. */
export function useBT() {
  const { lang } = useLang();
  return TXT[lang] || TXT.uz;
}

// One fixed hue per decision / payer, on every bar of the page (chartPalette's
// order; brand gold never names a category). «To staff» is the hero bar's
// merge of the two staff decisions.
export const DEC_COLORS = {
  utilize: CATEGORY_COLORS[0], canteen: CATEGORY_COLORS[1], approved: CATEGORY_COLORS[2],
  staff: CATEGORY_COLORS[3], staff_give: CATEGORY_COLORS[3], staff_sell: CATEGORY_COLORS[3],
  restore: CATEGORY_COLORS[4], sale: CATEGORY_COLORS[5], other: FOLD_COLOR, none: FOLD_COLOR,
};
export const PAID_COLORS = { company: CATEGORY_COLORS[5], employee: CATEGORY_COLORS[6], none: FOLD_COLOR };
export const DEC_KEYS = ["utilize", "canteen", "staff_give", "staff_sell", "approved", "sale", "restore", "other", "none"];
export const PAID_KEYS = ["company", "employee", "none"];
export const UNUSUAL_HEX = "#eab308";   // the status yellow: «look at this», never a category
export const BRAND_HEX = "#C8973F";

const RU = "ru-RU";
const grouped = (n, d = 0) => Number(n).toLocaleString(RU, { minimumFractionDigits: d, maximumFractionDigits: d });

/** A sum as its number and its scale word: 3 284 429 872 → ["3,28", "mlrd"]. */
export function compactParts(v, T) {
  if (v == null || Number.isNaN(v)) return ["—", ""];
  const a = Math.abs(v);
  if (a >= 1e9) return [grouped(v / 1e9, 2), T.mlrd];
  if (a >= 1e8) return [grouped(v / 1e6, 0), T.mln];
  if (a >= 1e6) return [grouped(v / 1e6, 1), T.mln];
  return [grouped(v, 0), ""];
}

const cap = (s) => (s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s);

/** Every formatter and label of the page, for the reader's language. */
export function useBrakFmt() {
  const T = useBT();
  const { tl, tx } = useTranslit();
  return useMemo(() => {
    const short = (v) => compactParts(v, T).filter(Boolean).join(" ");
    const unit = (u) => (u ? (T.unit[u] ?? tx(u)) : "");
    const qty = (v) => (v == null ? "—" : Number(v).toLocaleString(RU, { maximumFractionDigits: 3 }));
    return {
      short,                                              // «3,28 mlrd»
      money: (v) => (v == null ? "—" : `${short(v)} ${T.som}`),   // «3,28 mlrd so'm»
      sum: (v) => (v == null ? "—" : grouped(v, 0)),      // «584 586 000»
      int: (v) => grouped(v ?? 0, 0),
      qty, unit,
      qtyUnit: (q, u) => [qty(q), unit(u)].filter(Boolean).join(" "),
      cause: (k) => (k ? (T.cause[k] ?? cap(tx(k))) : T.notStated),
      dec: (k) => T.dec[k] ?? T.dec.other,
      paid: (k) => T.paid[k] ?? T.paid.none,
      brig: (name) => (name ? tl(nameCase(name)) : T.notStated),
      direction: (d) => (d ? tx(d) : T.notStated),
    };
  }, [T, tl, tx]);
}

export const pctOf = (part, whole) => (whole > 0 ? (part / whole) * 100 : null);
/** «45%», «4,5%» below ten, «—» with nothing to divide by. */
export function fmtShare(part, whole) {
  const p = pctOf(part, whole);
  if (p == null) return "—";
  return `${grouped(p, p > 0 && p < 10 ? 1 : 0)}%`;
}

export const dm = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}` : "");
export const dmy = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : "");

/** A matrix cell in millions: «1 412», «28,4»; null under 50 000 (drawn as a dot). */
export function mlnCell(v) {
  const m = (v || 0) / 1e6;
  if (m < 0.05) return null;
  return m >= 100 ? grouped(m, 0) : grouped(m, 1);
}

/** The six scope filters as request params (`""` in a list = «not stated»). */
export function scopeParams(range, f) {
  const p = {};
  if (range?.from) p.date_from = range.from;
  if (range?.to) p.date_to = range.to;
  for (const k of ["direction", "brigadir", "cell", "category", "decision", "paid"]) {
    if (f[k]?.length) p[k] = f[k];
  }
  return p;
}

const pad2 = (n) => String(n).padStart(2, "0");
const mondayOf = (iso) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};

/** The period's days folded for the chart — days up to ~3 months, weeks up to
 *  two years, months past it (`trendBuckets.trendGrain` is the rule). Every
 *  figure of a bucket is the SUM of its days. */
export function foldTrend(daily) {
  const grain = trendGrain(daily.length);
  if (grain === "day") {
    return { grain, points: daily.map((p) => ({ ...p, from: p.d, to: p.d })) };
  }
  const points = [];
  let cur = null;
  for (const p of daily) {
    const key = grain === "week" ? mondayOf(p.d) : p.d.slice(0, 7);
    if (!cur || cur.key !== key) {
      cur = { key, d: p.d, from: p.d, to: p.d, cost: 0, unusual: 0, count: 0 };
      points.push(cur);
    }
    cur.to = p.d;
    cur.cost += p.cost;
    cur.unusual += p.unusual;
    cur.count += p.count;
  }
  return { grain, points };
}

/** Today and the first of its month, as ISO days (the browser's own calendar). */
export function monthToDate() {
  const d = new Date();
  const iso = (x) => `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`;
  return { from: iso(new Date(d.getFullYear(), d.getMonth(), 1)), to: iso(d) };
}

// The register's columns, in their default order. `hidden` = off until the
// reader turns it on in the picker; `exp` = the keys the workbook writes for it.
export const COLUMNS = [
  { key: "day", label: "colDay", locked: true, exp: ["day", "time"] },
  { key: "cell_code", label: "colCell" },
  { key: "brigadir", label: "colBrigadir" },
  { key: "product", label: "colProduct", locked: true },
  { key: "qty", label: "colQty", exp: ["qty", "unit"] },
  { key: "cost", label: "colCost" },
  { key: "category", label: "colCategory" },
  { key: "reason", label: "colReason" },
  { key: "guilty", label: "colGuilty" },
  { key: "decision", label: "colDecision" },
  { key: "paid_by", label: "colPaid" },
  { key: "direction", label: "colDirection", hidden: true },
  { key: "branch", label: "colBranch", hidden: true },
  { key: "price", label: "colPrice", hidden: true },
  { key: "real_price", label: "colRealPrice", hidden: true },
  { key: "usual_qty", label: "colUsual", hidden: true },
  { key: "made_on", label: "colMade", hidden: true },
  { key: "best_before", label: "colBest", hidden: true },
  { key: "batch_no", label: "colBatch", hidden: true },
  { key: "sap_code", label: "colSap", hidden: true },
  { key: "reporter", label: "colReporter", hidden: true },
];
export const COL_KEYS = COLUMNS.map((c) => c.key);
export const COL_BY_KEY = Object.fromEntries(COLUMNS.map((c) => [c.key, c]));
export const DEFAULT_HIDDEN = COLUMNS.filter((c) => c.hidden).map((c) => c.key);
export const COL_PREF_KEY = "brak_cols";
// What the workbook's extra columns are called (the screen prints them inside another column).
export const EXPORT_LABEL = { time: "colTime", unit: "colUnit" };
