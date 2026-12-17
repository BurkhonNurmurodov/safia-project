// «KRU auditlari» helpers shared by the page, its register and its analysis
// (services/kru_audits.py is the server's twin of the bands).
import { cellLabel } from "../../utils/cellName";
import { givenInitial } from "../../utils/personName";
import { padChartFrom, listChartDays } from "../../utils/chartRange";

// «Brigadirlar KPI»' KRU line (docs/kpi.md): 80 % and above is a yes.
export const TARGET = 80;

// The page's bands, the lower bound INCLUDED (80.0 passes the KPI line, so it
// is never painted below it) — `kru_audits.band_of`.
export const BANDS = [
  { key: "a90", min: 90, color: "#22c55e" },
  { key: "a80", min: 80, color: "#eab308" },
  { key: "a70", min: 70, color: "#f97316" },
  { key: "low", min: -Infinity, color: "#ef4444" },
];
export const bandOf = (v) => (v == null ? null : BANDS.find((b) => v >= b.min));
export const bandColor = (v) => bandOf(v)?.color || "#94a3b8";

export const NO_FILTERS = { shift: null, unit: [], place: [], task: [], inspector: [], question: null,
  top: false, photo: null, day: null };

export const isFiltered = (f) => f.shift != null || f.unit.length > 0 || f.place.length > 0 || f.task.length > 0
  || f.inspector.length > 0 || Boolean(f.question) || f.top || Boolean(f.photo) || Boolean(f.day);

// The query string both views send: the filters as the server reads them.
export const filterParams = (f) => ({
  shift: f.shift ?? undefined, unit: f.unit, place: f.place, task: f.task, inspector: f.inspector,
  question: f.question || undefined, top: f.top || undefined, photo: f.photo || undefined, day: f.day || undefined,
});

export const fmtPct = (v, digits = 1) =>
  v == null ? "—" : `${Number(v).toFixed(digits).replace(/\.0+$/, "")}%`;

export function fmtDay(iso) {
  if (!iso) return "—";
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y.slice(2)}`;
}

// A place: a cell is its code · «Egasi» — the leader Verifix seats in it
// (never the workshop name; `leader`, the «Boshqaruvchi», only from a server
// older than the owner) — an area on no cell the panel's own name.
export const placeLabel = (p, tl, tx) => (p?.cell
  ? cellLabel(p.cell.code, tl(("owner" in p.cell ? p.cell.owner : p.cell.leader) || ""))
  : tx(p?.name || "—"));

// A unit key that is a brigadir: `m:` a unit here, `v:` one only Verifix holds.
export const isBrigKey = (k) => /^[mv]:/.test(String(k || ""));

// A unit: a brigadir as «Munisa A.», AXO, the other places, a cell with nobody.
export const unitLabel = (u, T, tl) => (u?.kind === "brig" || isBrigKey(u?.key)
  ? givenInitial(tl(u.name || u.brigadir || "")) || "—"
  : T.unit[u?.kind || u?.key] || "—");

// A place's unit, as `unitLabel` reads it.
export const placeUnit = (p) => ({ key: p.unit, kind: isBrigKey(p.unit) ? "brig" : p.unit, name: p.brigadir });

const DAY = 86400000;
const iso = (d) => d.toISOString().slice(0, 10);
export function mondayOf(isoDay) {
  const d = new Date(isoDay + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return iso(d);
}

// The span's grain: a day up to 92 days, a week up to two years, else a month
// (the platform's rule — never thousands of points).
export function grainOf(from, to) {
  const span = Math.round((new Date(to) - new Date(from)) / DAY) + 1;
  return span > 730 ? "month" : span > 92 ? "week" : "day";
}
export const keyOf = (grain, d) => (grain === "month" ? d.slice(0, 7) + "-01" : grain === "week" ? mondayOf(d) : d);

// Day points {day, avg, audits} → buckets, an audits-weighted mean in each.
export function bucketize(trend, from, to) {
  const grain = grainOf(from, to);
  const byKey = new Map();
  for (const p of trend) {
    if (p.avg == null) continue;
    const k = keyOf(grain, p.day);
    const b = byKey.get(k) || { sum: 0, n: 0 };
    b.sum += p.avg * p.audits;
    b.n += p.audits;
    byKey.set(k, b);
  }
  let keys;
  if (grain === "day") {
    keys = listChartDays(padChartFrom(from, to), to);
  } else {
    keys = [];
    const start = trend.length ? trend[0].day : from;
    let k = keyOf(grain, start > from ? start : from);
    while (k <= to && keys.length < 400) {
      keys.push(k);
      const d = new Date(k + "T00:00:00Z");
      if (grain === "month") d.setUTCMonth(d.getUTCMonth() + 1); else d.setUTCDate(d.getUTCDate() + 7);
      k = iso(d);
    }
  }
  return {
    grain,
    points: keys.map((k) => {
      const b = byKey.get(k);
      return { key: k, n: b?.n || 0, avg: b ? Math.round((b.sum / b.n) * 10) / 10 : null };
    }),
  };
}

// The label colour a solid tile needs: white or near-black, whichever stands
// further from the fill (WCAG contrast) — white on the palette's yellow read 2:1.
export function inkOn(hex) {
  const c = (hex || "").replace("#", "");
  if (c.length !== 6) return "#ffffff";
  const lin = (v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [0, 2, 4].map((i) => lin(parseInt(c.slice(i, i + 2), 16) / 255));
  const L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const DARK = 0.0116;   // #111827
  return 1.05 / (L + 0.05) >= (L + 0.05) / (DARK + 0.05) ? "#ffffff" : "#111827";
}
