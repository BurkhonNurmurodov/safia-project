// «Uskunalar tozaligi» — how the rounds of a period ended (2026-12-09; backend
// `equipment_clean_rounds.analysis`, the roll `equipment_rounds`). A round
// PASSES when its first sending was clean and on time; dirty, unclear, late
// and missed fail it; a round the AI could not read is counted nowhere.
//
// The parts the «Nazorat» view is made of (Board.jsx): the period's PULSE — its
// score, and its days as columns split by how their rounds ended, a column the
// way into that day — the people ranked, and what the AI found. A responsible
// person alone reads the same pulse with their place, as «Natijalarim» (the
// default export).
import { useMemo, useState } from "react";
import { Clock3, Crown, RotateCcw, Trophy } from "lucide-react";
import { Meter, RankRow, SplitBar, SplitLegend } from "../../components/ui/Meter";
import TableCard, { Th, EmptyRow, SectionHead } from "../../components/ui/DataTable";
import SegmentedToggle from "../../components/ui/SegmentedToggle";
import CellLink from "../../components/ui/CellLink";
import DateRangePicker from "../../components/ui/DateRangePicker";
import ProfileAvatar from "../../components/ui/ProfileAvatar";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { FilterPanel, PickFilter } from "../../components/ui/ColumnFilter";
import { PersonLink } from "../../components/people/peopleUtil";
import { useLang } from "../../context/LangContext";
import { useTheme } from "../../context/ThemeContext";
import { useTranslit } from "../../utils/transliterate";
import useElementWidth from "../../hooks/useElementWidth";
import useIsMobile from "../../hooks/useIsMobile";
import { axisLabelPx, listChartDays, padChartFrom } from "../../utils/chartRange";
import { bucketTick, trendGrain } from "../../utils/trendBuckets";
import { vypTone } from "../../utils/statusBands";
import { medalOf, hexA } from "../../components/kpi/kpiUtil";
import { fill } from "./ecText";
import { RESULT, SCORE_FROM, useAnalysis, usePeriod } from "./ecUtil";

const INK = { ok: "var(--status-ok)", warn: "var(--status-warn)", bad: "var(--status-bad)" };
const FILL = { ok: "#22c55e", warn: "#eab308", bad: "#ef4444" };
const pct = (v) => (v == null ? "—" : `${v}%`);
// the completion band judges a FRACTION; this page's shares are whole percents
// (until 2026-12-16 they went in as they were, and every share from 1 % up
// read green)
const toneOf = (v) => vypTone(v == null ? null : v / 100);
const inkOf = (v) => INK[toneOf(v)] || "var(--text-1)";
const ddmm = (s) => `${s.slice(8, 10)}.${s.slice(5, 7)}`;
const rate = (a, b) => (b ? Math.round((a * 100) / b) : null);
const mondayOf = (s) => {
  const d = new Date(`${s}T00:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
// a column narrower than this is drawn, never pressed: the ‹ day › stepper picks
const PICK_PX = 14;
// a column is never wider than this: a short period stands at the right edge,
// today last, instead of stretching into slabs
const COL_MAX = 28;

// ── the pulse: the period's score beside its days ──────────────────────────
// One shape in every state (reading, failed, nothing scored, scored), so the
// day under it never moves while the period is read.
export function Pulse({ q, from, to, picked, onPick, T, place, shiftPicked = false }) {
  const A = T.an;
  const { theme } = useTheme();
  const tot = q.data?.totals;
  const parts = RESULT.map((r) => ({ key: r.key, label: A.res[r.key], value: tot?.results?.[r.key] || 0, color: r.color }));
  const medal = place ? medalOf(place.place, theme) || "var(--text-2)" : null;
  return (
    <section className="rounded-2xl p-4 md:p-5 grid gap-4 lg:gap-6 lg:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,17rem)]"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <div className="min-w-0 flex flex-col">
        <div className="text-[11px] font-semibold uppercase tracking-wider truncate" style={{ color: "var(--text-3)" }}>{A.rate}</div>
        <div className="mt-1 flex items-baseline gap-x-2 gap-y-0.5 flex-wrap">
          {q.isPending
            ? <SkeletonBlock className="h-9 w-24 rounded-lg" />
            : <span className="text-[34px] leading-9 font-bold tabular-nums" style={{ color: inkOf(tot?.pass_pct) }}>{pct(tot?.pass_pct)}</span>}
          <span className={`text-[12px] tabular-nums whitespace-nowrap ${q.isPending ? "invisible" : ""}`} style={{ color: "var(--text-3)" }}>
            {fill(A.rateOf, { p: tot?.pass ?? 0, n: tot?.decided ?? 0 })}
          </span>
        </div>
        {place && (
          <div className="mt-2 flex items-center gap-1.5 text-[12px] min-w-0" style={{ color: "var(--text-2)" }}>
            <Trophy size={14} className="flex-shrink-0" style={{ color: medal }} />
            <span className="truncate">{A.myPlace}</span>
            <b className="tabular-nums" style={{ color: medal }}>{place.place}</b>
            <span className="whitespace-nowrap" style={{ color: "var(--text-3)" }}>{fill(A.placeOf, { of: place.of })}</span>
          </div>
        )}
        <div className="mt-4 lg:mt-auto lg:pt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-x-4 gap-y-3">
          <Mini label={A.clean} value={tot?.clean_pct} color="#3b82f6" />
          <Mini label={A.onTime} value={tot?.on_time_pct} color="#a855f7" />
        </div>
      </div>
      <div className="min-w-0 flex flex-col">
        <Strip days={q.data?.days} from={from} to={to} picked={picked} onPick={onPick} A={A} />
        <div className="mt-3 min-h-[26px] flex items-center">
          {q.isError && !q.data ? (
            <button type="button" onClick={() => q.refetch()}
              className="inline-flex items-center gap-1.5 text-[12px] rounded-md px-1.5 -mx-1.5 min-h-[26px]"
              style={{ color: "var(--status-bad)" }}>
              <RotateCcw size={13} /> {T.loadFail} · {T.retry}
            </button>
          ) : <SplitLegend className={q.isPending ? "invisible" : ""} parts={parts} />}
        </div>
      </div>
      <Through data={q.data} T={T} shiftPicked={shiftPicked} />
    </section>
  );
}

// When in the shift control breaks (2026-12-16): the period's rounds by their
// number and by shift, each one bar split by how they ended and its share
// clean and on time. Beside the days at xl, under them below it.
function Through({ data, T, shiftPicked }) {
  const A = T.an;
  const groups = [
    { key: "round", title: A.byRound, rows: (data?.by_round?.length ? data.by_round : [1, 2, 3].map((round) => ({ round })))
      .map((r) => ({ key: `r${r.round}`, label: fill(T.roundN, { i: r.round }), t: r })) },
    !shiftPicked && (data?.by_shift?.length || 0) > 1 && {
      key: "shift", title: A.byShift, rows: data.by_shift.map((r) => ({ key: `s${r.shift}`, label: fill(T.shiftN, { s: r.shift }), t: r })),
    },
  ].filter(Boolean);
  return (
    <div className={`min-w-0 lg:col-span-2 xl:col-span-1 grid gap-4 ${groups.length > 1 ? "lg:grid-cols-2 xl:grid-cols-1" : ""} xl:border-l xl:pl-6`}
      style={{ borderColor: "var(--border)" }}>
      {groups.map((g) => (
        <div key={g.key} className="min-w-0">
          <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{g.title}</div>
          <ul className="mt-2 space-y-2">
            {g.rows.map(({ key, label, t }) => (
              <li key={key} className="grid grid-cols-[4.5rem_minmax(0,1fr)_2.75rem] items-center gap-2.5">
                <span className="text-[12px] whitespace-nowrap" style={{ color: "var(--text-2)" }}>{label}</span>
                {t.decided ? (
                  <SplitBar height={8} label={`${label}: ${RESULT.map((x) => `${A.res[x.key]} ${t.results?.[x.key] || 0}`).join(", ")}`}
                    parts={RESULT.map((x) => ({ key: x.key, label: A.res[x.key], value: t.results?.[x.key] || 0, color: x.color }))} />
                ) : <span className="block h-2 rounded-full" style={{ background: "var(--bg-inner)" }} />}
                <b className="text-right text-[13px] tabular-nums" style={{ color: inkOf(t.pass_pct) }}>{pct(t.pass_pct)}</b>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

// a share the period may not have at all (no round has hours yet): «—» and no
// bar, never an empty bar that reads as 0 %
function Mini({ label, value, color }) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] truncate" style={{ color: "var(--text-3)" }}>{label}</span>
        <b className="text-[13px] tabular-nums" style={{ color: value == null ? "var(--text-3)" : "var(--text-1)" }}>{pct(value)}</b>
      </div>
      <div className="mt-1.5 h-[6px]">
        {value != null && <Meter value={value} color={color} label={`${label}: ${pct(value)}`} />}
      </div>
    </div>
  );
}

// Every day of the period a column split by how its rounds ended (passed at
// the bottom), today's rounds counted as they settle. Over three months the
// columns are weeks, over two years months. A short period is led by the days
// before it, dimmed, until the row fills its width — the row always reads as
// time running up to today. A day column wide enough to press opens that day
// below; the picked one is ringed.
function Strip({ days, from, to, picked, onPick, A }) {
  const [ref, width] = useElementWidth();
  // as many columns as fit at their widest, never fewer than a week
  const fit = width ? Math.max(7, Math.min(45, Math.floor((width + 3) / (COL_MAX + 3)))) : 7;
  const { grain, cols } = useMemo(() => {
    const by = new Map((days || []).map((d) => [d.day, d]));
    const list = listChartDays(padChartFrom(from, to, fit), to);
    const g = trendGrain(list.length);
    const out = [];
    let cur = null;
    for (const day of list) {
      const key = g === "day" ? day : g === "week" ? mondayOf(day) : day.slice(0, 7);
      if (!cur || cur.key !== key) {
        cur = { key, day, last: day, n: 0, p: 0, r: {} };
        out.push(cur);
      }
      cur.last = day;
      const d = by.get(day);
      if (d) {
        cur.n += d.decided;
        cur.p += d.pass;
        for (const [k, v] of Object.entries(d.results || {})) cur.r[k] = (cur.r[k] || 0) + v;
      }
    }
    return { grain: g, cols: out };
  }, [days, from, to, fit]);
  const n = cols.length;
  const gapPx = n > 45 ? 1 : 3;
  // the real pitch of a column (its width and its gap)
  const slot = width ? Math.min(width / n, COL_MAX + gapPx) : 0;
  const pickable = !!onPick && grain === "day" && slot >= PICK_PX;
  const labels = cols.map((c) => bucketTick(c.day, grain));
  // labels thinned to the measured width, counted back from the period's end
  const step = slot ? Math.max(1, Math.ceil(axisLabelPx(labels) / slot)) : n;
  const row = `flex justify-end ${n > 45 ? "gap-px" : "gap-[3px]"}`;
  const colW = "flex-1 min-w-0 max-w-[28px]";
  const nameOf = (c) => (grain === "day" ? ddmm(c.day) : grain === "week" ? `${ddmm(c.day)} – ${ddmm(c.last)}` : labels[cols.indexOf(c)]);

  return (
    <div className="min-w-0">
      <div ref={ref} role="group" aria-label={A.trend} className={`${row} items-end h-20 lg:h-[104px]`}>
        {cols.map((c) => {
          const on = grain === "day" && c.day === picked;
          const tip = c.n ? fill(A.dayTip, { d: nameOf(c), p: c.p, n: c.n }) : nameOf(c);
          const body = c.n > 0 && RESULT.filter((r) => c.r[r.key]).map((r) => (
            <span key={r.key} className="block w-full flex-shrink-0" style={{ height: `${(c.r[r.key] * 100) / c.n}%`, background: r.color }} />
          ));
          // a padded day before the period is dimmed: an empty track means «no rounds» only
          const look = {
            background: "var(--bg-inner)",
            ...(c.last < from ? { opacity: 0.55 } : null),
            // the ring of the picked day leaves `outline` to the keyboard's focus
            ...(on ? { boxShadow: "0 0 0 2px var(--brand)", position: "relative", zIndex: 1 } : null),
          };
          const cls = `${colW} h-full rounded-[3px] overflow-hidden flex flex-col-reverse`;
          // a padded day before scoring began has nothing to open
          return pickable && c.day >= SCORE_FROM ? (
            <button key={c.key} type="button" onClick={() => onPick(c.day)} aria-pressed={on} aria-label={tip} title={tip}
              className={`${cls} transition-opacity hover:opacity-80`} style={look}>{body}</button>
          ) : (
            <span key={c.key} role="img" aria-label={tip} title={tip} className={cls} style={look}>{body}</span>
          );
        })}
      </div>
      <div aria-hidden className={`mt-1.5 h-3 ${row}`}>
        {cols.map((c, i) => {
          const on = grain === "day" && c.day === picked;
          return (
            <span key={c.key} className={`${colW} flex justify-center`} style={c.last < from ? { opacity: 0.55 } : undefined}>
              {(n - 1 - i) % step === 0 && (
                <span className="whitespace-nowrap text-[10px] leading-3 tabular-nums"
                  style={{ color: on ? "var(--brand-text)" : "var(--text-3)", fontWeight: on ? 700 : 400 }}>{labels[i]}</span>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

// ── «Kim va qayerda»: every person, brigadir, cell and machine of the period ──
// ONE table answers «who» and «where» (2026-12-16): a toggle picks the
// dimension, each row its rounds, its «clean and on time» share and one bar
// split by how its rounds ended — so a missed round never reads as a dirty
// machine. People keep their places (1, 1, 2 — the ranking's rule) and the
// podium, drawn only once somebody has scored; the rest open worst first.
const DIMS = ["people", "units", "cells", "machines"];

export function Breakdown({ data, T, days = [], dims = DIMS }) {
  const A = T.an;
  const { tl, tx } = useTranslit();
  const { theme } = useTheme();
  const phone = useIsMobile(768);
  const [dimSel, setDim] = useState(dims[0]);
  const dim = dims.includes(dimSel) ? dimSel : dims[0];
  const [sortBy, setSort] = useState({});
  const rows = useMemo(() => {
    const b = data?.breakdown || {};
    const failed = (r) => r.decided - r.pass;
    const src = {
      people: (data?.people || []).map((p) => ({ ...p, key: p.vid, label: tl(p.name) })),
      units: (b.units || []).map((u) => ({ ...u, key: `u${u.unit}`, label: u.unit == null ? T.noUnit : tl(u.name) || T.noUnit })),
      cells: (b.cells || []).map((c) => ({ ...c, key: c.code, label: c.code })),
      machines: (b.machines || []).map((m) => ({ ...m, key: m.id, label: tx(m.name), sub: m.inv ? `INV ${m.inv}` : "" })),
    }[dim] || [];
    const s = sortBy[dim] || (dim === "people" ? { key: "place", dir: "asc" } : { key: "failed", dir: "desc" });
    const val = { place: (r) => r.place, failed, decided: (r) => r.decided, rate: (r) => r.pass_pct ?? -1 }[s.key];
    const k = s.dir === "asc" ? 1 : -1;
    return src.map((r) => ({ ...r, failed: failed(r) }))
      .sort((x, y) => k * (val(x) - val(y)) || y.failed - x.failed || String(x.label).localeCompare(String(y.label)));
  }, [data, dim, sortBy, tl, tx, T]);
  const sort = sortBy[dim] || (dim === "people" ? { key: "place", dir: "asc" } : { key: "failed", dir: "desc" });
  const onSort = (key) => setSort((cur) => {
    const was = cur[dim];
    const dir = was?.key === key ? (was.dir === "asc" ? "desc" : "asc") : key === "place" ? "asc" : "desc";
    return { ...cur, [dim]: { key, dir } };
  });
  const people = dim === "people";
  const top = people ? rows.slice(0, 3) : [];
  // a podium of zeros says nothing: drawn once the first has scored
  const podium = people && sort.key === "place" && rows.length > 1 && (rows[0].pass_pct || 0) > 0;
  const stand = top.length === 3 ? [top[1], top[0], top[2]] : top;

  const split = (r) => (
    <SplitBar height={8} label={RESULT.map((x) => `${A.res[x.key]} ${r.results?.[x.key] || 0}`).join(", ")}
      parts={RESULT.map((x) => ({ key: x.key, label: A.res[x.key], value: r.results?.[x.key] || 0, color: x.color }))} />
  );
  const rateCell = (r) => (
    <span className="flex items-center gap-2.5">
      <span className="flex-1 min-w-0"><Meter value={r.pass_pct} color={FILL[toneOf(r.pass_pct)] || "#94a3b8"} label={pct(r.pass_pct)} /></span>
      <b className="w-11 text-right text-[13px] tabular-nums" style={{ color: inkOf(r.pass_pct) }}>{pct(r.pass_pct)}</b>
    </span>
  );
  const nameCell = (r, link = true) => {
    if (people) {
      return (
        <span className="flex items-center gap-2 min-w-0">
          <ProfileAvatar name={r.label} colorKey={r.name} profileKey={r.keys?.[0]} size={24} className="flex-shrink-0" />
          {link ? <PersonLink employeeId={r.vid} className="truncate min-w-0" title={r.label}>{r.label}</PersonLink>
            : <span className="truncate min-w-0">{r.label}</span>}
        </span>
      );
    }
    if (dim === "cells") return <span className="font-mono text-[12px] font-semibold">{link && r.id ? <CellLink id={r.id}>{r.label}</CellLink> : r.label}</span>;
    return (
      <span className="flex items-baseline gap-2 min-w-0" title={[r.label, r.sub].filter(Boolean).join(" · ")}>
        <span className="truncate min-w-0">{r.label}</span>
        {r.sub && <span className="flex-shrink-0 font-mono text-[11px]" style={{ color: "var(--text-3)" }}>{r.sub}</span>}
      </span>
    );
  };
  const squares = (p) => (
    <span className="flex justify-end gap-[2px]">
      {days.map((d) => {
        const c = p.days?.[d];
        const tip = c ? fill(A.dayTip, { d: ddmm(d), p: c[0], n: c[1] }) : ddmm(d);
        return (
          <span key={d} role="img" aria-label={tip} title={tip} className="block w-[10px] h-[10px] rounded-[3px] flex-shrink-0"
            style={{ background: c ? FILL[toneOf(rate(c[0], c[1]))] : "var(--bg-inner)" }} />
        );
      })}
    </span>
  );
  const nameCol = { people: A.col.person, units: A.col2.unit, cells: A.col2.cell, machines: A.col2.machine }[dim];

  const mobile = (
    <ul className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      {rows.length === 0 && <li className="px-4 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>{A.noRows}</li>}
      {rows.map((r, i) => (
        <li key={r.key} className="px-4 py-3" style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
          <div className="flex items-center gap-3">
            {people && <span className="w-6 text-sm font-bold tabular-nums" style={{ color: medalOf(r.place, theme) || "var(--text-3)" }}>{r.place}</span>}
            <span className="flex-1 min-w-0 text-sm" style={{ color: "var(--text-1)" }}>{nameCell(r, false)}</span>
            <b className="text-sm tabular-nums" style={{ color: inkOf(r.pass_pct) }}>{pct(r.pass_pct)}</b>
          </div>
          <div className={`mt-2 ${people ? "pl-9" : ""}`}>{split(r)}</div>
          <div className={`mt-1.5 text-[11px] tabular-nums ${people ? "pl-9" : ""}`} style={{ color: "var(--text-3)" }}>
            {A.col.rounds} {r.decided} · {A.col2.failed} {r.failed}
          </div>
        </li>
      ))}
    </ul>
  );
  const toggle = dims.length > 1 && (
    <SegmentedToggle asTabs value={dim} onChange={setDim} options={dims.map((d) => [d, A.dim[d]])} />
  );
  const legend = (
    <SplitLegend parts={RESULT.map((x) => ({ key: x.key, label: A.res[x.key], text: "", color: x.color }))} />
  );
  return (
    <section className="space-y-3">
      {podium && (
        <div className={`grid gap-3 items-end ${stand.length === 3 ? "grid-cols-3" : "grid-cols-2"} ${phone ? "" : "max-w-3xl mx-auto"}`}>
          {stand.map((p) => <Podium key={p.vid} p={p} first={p === top[0]} theme={theme} phone={phone} A={A} />)}
        </div>
      )}
      <TableCard fixed minWidth={people ? 1000 : 860} mobileUntil="md" mobile={mobile} mobileCards
        title={dims.length > 1 ? A.where : A.dim[dim]} right={<span className="tabular-nums">{rows.length}</span>}
        toolbar={toggle || undefined} footer={rows.length > 0 && !phone ? legend : undefined}>
        <thead>
          <tr>
            {people && <Th label={A.col.place} k="place" sort={sort} onSort={onSort} cls="w-[7%]" align="center" />}
            <Th label={nameCol} cls={people ? "w-[24%]" : "w-[34%]"} />
            <Th label={A.col.rounds} k="decided" sort={sort} onSort={onSort} cls="w-[8%]" align="right" />
            {!people && <Th label={A.col2.failed} k="failed" sort={sort} onSort={onSort} cls="w-[9%]" align="right" />}
            <Th label={A.col.rate} k="rate" sort={sort} onSort={onSort} cls={people ? "w-[18%]" : "w-[22%]"} />
            <Th label={A.col2.what} cls={people ? "w-[21%]" : "w-[27%]"} />
            {people && <Th label={fill(A.col.days, { n: days.length })} cls="w-[22%]" align="right" />}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <EmptyRow colSpan={people ? 6 : 5}><span className="text-sm" style={{ color: "var(--text-3)" }}>{A.noRows}</span></EmptyRow>}
          {rows.map((r) => (
            <tr key={r.key}>
              {people && <td className="px-3 py-2 text-center text-[13px] font-bold tabular-nums" style={{ color: medalOf(r.place, theme) || "var(--text-3)" }}>{r.place}</td>}
              <td className="px-3 py-2 text-[13px]" style={{ color: "var(--text-1)" }}>{nameCell(r)}</td>
              <td className="px-3 py-2 text-right text-[12px] tabular-nums" style={{ color: "var(--text-2)" }}>{r.decided}</td>
              {!people && <td className="px-3 py-2 text-right text-[12px] tabular-nums font-semibold" style={{ color: r.failed ? "var(--text-1)" : "var(--text-3)" }}>{r.failed}</td>}
              <td className="px-3 py-2">{rateCell(r)}</td>
              <td className="px-3 py-2">{split(r)}</td>
              {people && <td className="px-3 py-2">{squares(r)}</td>}
            </tr>
          ))}
        </tbody>
      </TableCard>
    </section>
  );
}

function Podium({ p, first, theme, phone, A }) {
  const { tl } = useTranslit();
  const medal = medalOf(p.place, theme) || medalOf(3, theme);
  const shown = tl(p.name);
  const size = phone ? (first ? 52 : 44) : (first ? 76 : 62);
  return (
    <div className="relative rounded-2xl overflow-hidden text-center"
      style={{
        background: "var(--bg-card)", border: `1px solid ${hexA(medal, first ? 0.55 : 0.32)}`,
        boxShadow: first ? `0 22px 48px -26px ${hexA(medal, 0.6)}` : "none",
      }}>
      <span aria-hidden className="absolute inset-0 pointer-events-none"
        style={{ background: `radial-gradient(130% 75% at 50% -12%, ${hexA(medal, first ? 0.28 : 0.16)} 0%, transparent 70%)` }} />
      <div className="relative flex flex-col items-center" style={{ padding: phone ? (first ? "18px 6px 12px" : "14px 6px 10px") : (first ? "24px 16px 16px" : "18px 14px 14px") }}>
        <span className="absolute font-black leading-none tabular-nums" style={{ top: phone ? 6 : 10, left: phone ? 9 : 14, color: medal, fontSize: phone ? 18 : (first ? 28 : 22) }}>{p.place}</span>
        {!phone && (
          <span aria-hidden className="absolute inline-grid place-items-center rounded-lg"
            style={{ top: 10, right: 12, width: 26, height: 26, color: medal, background: hexA(medal, 0.14) }}>
            {first ? <Crown size={14} /> : <Trophy size={13} />}
          </span>
        )}
        <span className="rounded-full" style={{ padding: 3, background: `linear-gradient(160deg, ${hexA(medal, 1)}, ${hexA(medal, 0.35)})` }}>
          <span className="block rounded-full" style={{ padding: 2, background: "var(--bg-card)" }}>
            <ProfileAvatar name={shown} colorKey={p.name} profileKey={p.keys?.[0]} size={size} />
          </span>
        </span>
        <div className={`mt-2 font-semibold max-w-full ${phone ? "text-[12px] leading-tight min-h-[2.5em] flex items-center justify-center" : "text-[14px] truncate"}`}
          style={{ color: "var(--text-1)" }}><span className={phone ? "line-clamp-2" : undefined}>{shown}</span></div>
        <div className={`mt-1 font-bold tabular-nums ${phone ? "text-lg" : first ? "text-3xl" : "text-2xl"}`} style={{ color: inkOf(p.pass_pct) }}>{pct(p.pass_pct)}</div>
        <div className="text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>{fill(A.rateOf, { p: p.pass, n: p.decided })}</div>
      </div>
    </div>
  );
}

// ── what the AI found (2026-12-16): whether a send-back ends in a clean
// machine, and the residue it saw on the dirty photos. Only the AI's own
// verdicts — a missed round is the breakdown's, never «found» here.
export function AiFound({ data, T }) {
  const A = T.an;
  const fixed = data?.fixed || { back: 0, cleaned: 0 };
  const res = (data?.findings?.residues || []).slice(0, 6);
  if (!fixed.back && !res.length) return null;
  const max = Math.max(...res.map((r) => r.n), 1);
  const share = fixed.back ? Math.round((fixed.cleaned * 100) / fixed.back) : null;
  return (
    <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead title={A.ai} />
      <div className={`grid ${fixed.back && res.length ? "md:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]" : ""}`}>
        {fixed.back > 0 && (
          <div className="px-4 py-4 min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{A.back}</div>
            <div className="mt-1 text-[28px] leading-8 font-bold tabular-nums" style={{ color: "var(--text-1)" }}>{fixed.back}</div>
            <div className="mt-3"><Meter value={share} color="#22c55e" label={fill(A.cleaned, { c: fixed.cleaned })} /></div>
            <div className="mt-1.5 flex items-baseline justify-between gap-3 text-[12px]" style={{ color: "var(--text-2)" }}>
              <span>{fill(A.cleaned, { c: fixed.cleaned })}</span>
              <b className="tabular-nums" style={{ color: "var(--text-1)" }}>{share}%</b>
            </div>
          </div>
        )}
        {res.length > 0 && (
          <div className="min-w-0 md:border-l" style={{ borderColor: "var(--border)" }}>
            <div className="px-4 pt-3 pb-2 text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{A.resTitle}</div>
            <ul className="grid lg:grid-cols-2 lg:gap-x-2">
              {res.map((r) => {
                const label = T.residue[r.residue] || r.residue;
                return <RankRow key={r.residue} label={label} title={label} value={(r.n * 100) / max}
                  valueText={fill(A.timesN, { n: r.n })} color="#ef4444" stack />;
              })}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

// ── «Natijalarim»: a responsible person's own period and their place ──────
export default function MyResults({ T, lead, today }) {
  const { t } = useLang();
  const [from, to, setFrom, setTo] = usePeriod(today);
  const [shiftSel, setShift] = useState("");
  const params = useMemo(() => ({ date_from: from, date_to: to, ...(shiftSel ? { shift: shiftSel } : {}) }), [from, to, shiftSel]);
  const q = useAnalysis(params);
  const sections = [{
    key: "shift", icon: Clock3, label: T.fShift, pinned: true,
    active: shiftSel !== "", display: shiftSel ? fill(T.shiftN, { s: shiftSel }) : "",
    onClear: () => setShift(""),
    render: ({ close } = {}) => (
      <PickFilter close={close} value={shiftSel} onChange={setShift}
        opts={[{ value: "", label: t("filter.all") }, { value: "1", label: fill(T.shiftN, { s: 1 }) }, { value: "2", label: fill(T.shiftN, { s: 2 }) }]} />
    ),
  }];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {lead}
        <DateRangePicker compactLabel dateFrom={from} dateTo={to} min={SCORE_FROM} max={today}
          setDateFrom={setFrom} setDateTo={setTo} />
        <FilterPanel sections={sections} />
      </div>
      <Pulse q={q} from={from} to={to} T={T} place={q.data?.me} shiftPicked={!!shiftSel} />
      {q.data?.breakdown?.machines?.length > 0 && <Breakdown data={q.data} T={T} dims={["machines"]} />}
      {q.data && <AiFound data={q.data} T={T} />}
    </div>
  );
}
