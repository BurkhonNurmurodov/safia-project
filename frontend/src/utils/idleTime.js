// Ojidaniya range helpers — GEOMETRY AND DISPLAY ONLY.
//
// The ledger lives on the server (backend/app/services/idle_intervals.py) and
// every total on screen comes from its `summary`: the union of the stopped
// ranges, the sum the old minutes-only method would have produced, and the
// difference between them. Nothing here re-derives a figure the API already
// answered — that duplication is precisely how the double-count survived, and
// two answers to "how long did this cell wait" is one too many.
//
// What IS here: positioning bars on the timeline, and previewing a range the
// operator has picked but not yet saved (the server cannot measure a draft).
// The midnight rule below is the same rule `span()` applies in Python, and the
// preview it produces is replaced by the server's `minutes` the moment the row
// is saved.

export const DAY = 1440;

export function toMin(hhmm) {
  if (!hhmm) return null;
  const [h, m] = String(hhmm).split(":");
  const hh = parseInt(h, 10), mm = parseInt(m, 10);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh * 60 + mm;
}

export const pad2 = (n) => String(n).padStart(2, "0");

export function fmtHHMM(min) {
  if (min == null) return "";
  const v = ((min % DAY) + DAY) % DAY;
  return `${pad2(Math.floor(v / 60))}:${pad2(v % 60)}`;
}

// The date a unit with these shift hours files under at the moment `ms`, on the
// plant's clock (UTC+5): the calendar date — and for a shift that crosses
// midnight the date its running (or last) night is named for, so at 02:00 and at
// 09:00 it is still yesterday's. The server's `live_overview.shift_frame` rule.
// Read off the clock here, never off an answer the browser may have kept.
export function shiftDayAt(hours, ms) {
  const night = hours && crossesMidnight(hours[0], hours[1]);
  const at = ms + 5 * 3600_000 - (night ? toMin(hours[0]) * 60_000 : 0);
  return new Date(at).toISOString().slice(0, 10);
}

// A forward [start, end) pair. An end at or before the start crossed midnight,
// so it is carried into the next day — which is what makes shift 2 (17:00 →
// 09:00) ordinary arithmetic instead of a branch.
//
// `base` (minutes, optional) = where a NIGHT cell's day begins on the clock
// (`nightBase`): a start before it is the morning after the date the shift is
// named for, so 02:00 stands after 22:00 instead of before it.
export function spanOf(start, end, base = null) {
  const s0 = toMin(start), e0 = toMin(end);
  if (s0 == null || e0 == null) return null;
  const d = e0 <= s0 ? e0 + DAY - s0 : e0 - s0;
  const s = nightMin(s0, base);
  return [s, s + d];
}

// A clock's minutes read inside a night cell's day (see `spanOf`).
export const nightMin = (m, base) => (m != null && base != null && m < base ? m + DAY : m);

// A night cell's day starts this long before its shift does, so somebody who
// came early still has their minutes; the 24 hours from there are all reachable.
const NIGHT_LEAD_MIN = 120;

// Where the day of a cell with these hours (`[start, end]`, "HH:MM") begins, or
// null for a cell whose shift does not cross midnight.
export function nightBase(hours) {
  if (!hours || !crossesMidnight(hours[0], hours[1]) || hours[0] === hours[1]) return null;
  return Math.max(0, toMin(hours[0]) - NIGHT_LEAD_MIN);
}

export function durationOf(start, end) {
  const sp = spanOf(start, end);
  return sp ? sp[1] - sp[0] : 0;
}

export function crossesMidnight(start, end) {
  const s = toMin(start), e = toMin(end);
  return s != null && e != null && e <= s;
}

// "2 s 15 daq" / "45 daq" — hours only when there are hours, so a short stop
// never reads as "0 s 15 daq" and a long one never as "155 daq".
export function fmtDur(min, t) {
  const v = Math.max(0, Math.round(min || 0));
  const h = Math.floor(v / 60), m = v % 60;
  if (!h) return `${m} ${t("idleCell.minShort")}`;
  if (!m) return `${h} ${t("idleCell.hourShort")}`;
  return `${h} ${t("idleCell.hourShort")} ${m} ${t("idleCell.minShort")}`;
}

// Lane packing for the timeline. A lane belongs to ONE key — the category —
// and greedy packing happens only WITHIN that key, so a lane can hold several
// bars but never two different categories.
//
// It used to pack globally: an event went into the first lane whose last bar
// had ended, whatever it was. That is optimal for height and wrong for reading.
// A row in a chart like this reads as a track — "this is what happened to X" —
// so putting Cat A's 04:00 stop and Cat E's 10:00 stop on one line states a
// relationship between them that does not exist, and leaves the reader
// identifying every bar by hue alone. Rows are now stable, labelled, and mean
// exactly one thing.
//
// Overlapping events still land on separate rows, which was always the point —
// the overlap becomes something you can see rather than a discrepancy between
// two totals. Two ranges of the SAME category that overlap simply give that
// category a second lane.
//
//   keyOf – the value a lane may not mix (default: the ojidaniya's category)
//   rank  – orders the keys; equal ranks fall back to the key's own collation
// Returns [{ key, rows: [{ iv, span }] }] — one entry per LANE, so a key
// needing two lanes appears twice, in order.
export function packLanes(intervals, keyOf = (iv) => iv.category, rank = () => 0, base = null) {
  const rows = intervals
    .map((iv) => ({ iv, span: spanOf(iv.start, iv.end, base) }))
    .filter((r) => r.span)
    .sort((a, b) => a.span[0] - b.span[0] || a.span[1] - b.span[1]);

  const byKey = new Map();
  for (const r of rows) {
    const k = keyOf(r.iv);
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(r);
  }

  const lanes = [];
  const keys = [...byKey.keys()].sort(
    (a, b) => (rank(a) - rank(b)) || String(a).localeCompare(String(b)),
  );
  for (const k of keys) {
    const own = [];
    for (const r of byKey.get(k)) {
      const i = own.findIndex((lane) => lane.rows[lane.rows.length - 1].span[1] <= r.span[0]);
      if (i === -1) own.push({ key: k, rows: [r] });
      else own[i].rows.push(r);
    }
    lanes.push(...own);
  }
  return lanes;
}

// The stretches where two or more STOPPED events overlap — drawn as bands
// behind the bars, so the minutes the old method counted twice are literally
// shaded on the day.
export function overlapBands(intervals, base = null) {
  const spans = intervals
    .filter((iv) => iv.stopped)
    .map((iv) => spanOf(iv.start, iv.end, base))
    .filter(Boolean);
  const bands = [];
  for (let i = 0; i < spans.length; i++) {
    for (let j = i + 1; j < spans.length; j++) {
      const s = Math.max(spans[i][0], spans[j][0]);
      const e = Math.min(spans[i][1], spans[j][1]);
      if (s < e) bands.push([s, e]);
    }
  }
  // Merge so a triple overlap is one band, not three stacked translucent ones.
  bands.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [s, e] of bands) {
    if (out.length && s <= out[out.length - 1][1]) {
      out[out.length - 1][1] = Math.max(out[out.length - 1][1], e);
    } else out.push([s, e]);
  }
  return out;
}

// The window the timeline draws: the day's events padded out to whole hours,
// with a floor of 4h so a single 10-minute stop doesn't become a full-width
// bar that reads as "the cell was down all day".
export function timelineWindow(intervals, base = null) {
  const spans = intervals.map((iv) => spanOf(iv.start, iv.end, base)).filter(Boolean);
  if (!spans.length) return null;
  const lo = Math.floor(Math.min(...spans.map((s) => s[0])) / 60) * 60;
  let hi = Math.ceil(Math.max(...spans.map((s) => s[1])) / 60) * 60;
  if (hi - lo < 240) hi = lo + 240;
  return { lo, hi };
}
