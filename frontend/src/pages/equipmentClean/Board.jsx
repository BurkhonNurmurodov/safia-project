// «Uskunalar tozaligi» · «Nazorat» — the managers' view (2026-12-09; rebuilt
// 2026-12-16).
//
// Insight: the page printed 0 % over a few rounds while most machines were
// not in the programme at all — a manager's real question is how much of the
// plant is under photo control and where control breaks: machines nobody
// watches, rounds nobody sends, or machines the AI finds dirty.
// Concept: the control chain, read top to bottom — each link with its losses
// and the one who closes them:
//   1. «Nazoratda» — what is left before machines owe their photos (setup
//      photos → each shift's person → round times), each line with its
//      action; gone once nothing is left (Coverage.jsx).
//   2. The period — its score, every day a column split by how its rounds
//      ended, and the same split by round of the shift and by shift (Pulse);
//      a day column opens that day below.
//   3. The day as its ROUNDS — each shift a row, each round a column, like a
//      departure board (DayRounds.jsx); a round narrows the machine list to
//      itself; who has not sent beside it; the machines below, their legend
//      the status filter.
//   4. Who and where — one table, a toggle for people · brigadirs · cells ·
//      machines, each row's rounds split by how they ended (a missed round
//      never reads as a dirty machine), the podium once somebody has scored.
//   5. What the AI found — whether a send-back ends clean, and the residue.
// ONE set of filters (plant → shift → brigadir → person) narrows all of it.
import { useMemo, useState } from "react";
import { inFactory } from "../../context/FactoryContext";
import { useNavigate } from "react-router-dom";
import { Clock3, ShieldCheck, UserRound, UserX, X } from "lucide-react";
import KPICard from "../../components/ui/KPICard";
import { SplitLegend, FigureList } from "../../components/ui/Meter";
import TableCard, { Th, EmptyRow } from "../../components/ui/DataTable";
import SearchInput from "../../components/ui/SearchInput";
import Pagination from "../../components/ui/Pagination";
import DayStepper from "../../components/ui/DayStepper";
import DateRangePicker from "../../components/ui/DateRangePicker";
import Button from "../../components/ui/Button";
import EmptyState from "../../components/ui/EmptyState";
import ProfileAvatar from "../../components/ui/ProfileAvatar";
import CellLink from "../../components/ui/CellLink";
import { FilterPanel, PickFilter } from "../../components/ui/ColumnFilter";
import { useFactorySection, useFactoryIn } from "../../components/ui/FactorySelect";
import { useFactoryParams } from "../../context/FactoryContext";
import { PersonLink, useCanOpen } from "../../components/people/peopleUtil";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { latinFold } from "../../utils/latinCode";
import { fill } from "./ecText";
import { RoundDots, StatusTag } from "./parts";
import { ORDER, SCORE_FROM, STATUS, hhmm, useAnalysis, usePeriod, useWhere } from "./ecUtil";
import { AiFound, Breakdown, Pulse } from "./Analysis";
import Coverage from "./Coverage";
import DayRounds from "./DayRounds";

const NONE = "none";
const PAGE = 50;
const unitOf = (i) => (i.unit == null ? NONE : String(i.unit));
const rank = (s) => { const k = ORDER.indexOf(s); return k < 0 ? ORDER.length : k; };
// the legend reads like a progress bar: clean first
const LEGEND = [...ORDER].reverse();

export default function Board({ board, today, asked, photos, rounds, onDay, T, onOpen, lead, onSetup, onTimes }) {
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const navigate = useNavigate();
  const where = useWhere();
  const canRegister = useCanOpen("equipment");
  const factorySection = useFactorySection();
  const factory = useFactoryIn();
  const [unitSel, setUnit] = useState("");
  const [personSel, setPerson] = useState("");
  const [status, setStatus] = useState(null);
  const [shiftSel, setShift] = useState("");
  const [search, setSearch] = useState("");
  const [pickAt, setPick] = useState(null);    // { shift, round } — one round of the day
  const [from, to, setFrom, setTo] = usePeriod(today);
  const isToday = board.day === today;
  const shifts = shiftSel ? [Number(shiftSel)] : [1, 2];

  // ── scope: plant → brigadir → responsible person (each narrows the next) ──
  // A machine whose cell is not a platform cell has no known plant: it stays in
  // every plant's list (the brigadir filter's «no cell» isolates it), so a
  // machine somebody answers for never drops out of sight behind a plant pick.
  const inPlant = useMemo(
    () => board.items.filter((i) => (i.factory == null || inFactory(factory, i.factory))
      && (!shiftSel || String(i.shift) === shiftSel)),
    [board.items, factory, shiftSel],
  );
  const covPlant = useMemo(
    () => (board.coverage || []).filter((r) => r.factory == null || inFactory(factory, r.factory)),
    [board.coverage, factory],
  );
  // every brigadir with machines in the plant — named on the day or not yet
  const unitOpts = useMemo(() => {
    const seen = new Map();
    for (const i of inPlant) seen.set(unitOf(i), i.unit == null ? T.noUnit : tl(i.brigadir || "") || T.noUnit);
    for (const r of covPlant) if (!seen.has(unitOf(r))) seen.set(unitOf(r), r.unit == null ? T.noUnit : tl(r.brigadir || "") || T.noUnit);
    return [...seen].sort((a, b) => (a[0] === NONE) - (b[0] === NONE) || a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));
  }, [inPlant, covPlant, tl, T]);
  const unit = unitOpts.some((o) => o.value === unitSel) ? unitSel : "";
  const inUnit = useMemo(() => inPlant.filter((i) => !unit || unitOf(i) === unit), [inPlant, unit]);
  const covRows = useMemo(() => covPlant.filter((r) => !unit || unitOf(r) === unit), [covPlant, unit]);
  const unitLabel = unitOpts.find((o) => o.value === unit)?.label || "";
  const pickUnit = (v) => { setUnit(v); setPerson(""); };
  // The filters in force are ONE answer for the day and the period: the same
  // plant, shift, brigadir and person go to the server.
  const person = personSel;
  const base = useMemo(() => ({
    date_from: from, date_to: to,
    ...(shiftSel ? { shift: shiftSel } : {}),
    ...(unit ? { unit } : {}),
    ...(person ? { person } : {}),
  }), [from, to, shiftSel, unit, person]);
  const q = useAnalysis(useFactoryParams(base));
  const data = q.data;
  // who answers in the brigadir's reach on the day, and who answered in the period
  const personOpts = useMemo(() => {
    const seen = new Map();
    for (const i of inUnit) if (i.person) seen.set(String(i.person.vid), tl(i.person.name));
    for (const p of data?.people || []) if (!seen.has(String(p.vid))) seen.set(String(p.vid), tl(p.name));
    if (person && !seen.has(person)) seen.set(person, person);
    return [...seen].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label }));
  }, [inUnit, data, person, tl]);
  const scoped = useMemo(
    () => inUnit.filter((i) => !person || String(i.person?.vid) === person),
    [inUnit, person],
  );

  // one round of the day picked on the board: the list is that shift's
  // machines as they stand in that round
  const pick = pickAt && shifts.includes(pickAt.shift) ? pickAt : null;
  const stateOf = (i) => (pick ? i.live?.[pick.round - 1] || i.status : i.status);
  const listed = useMemo(() => {
    if (!pick) return scoped;
    const k = pick.round - 1;
    const st = (i) => i.live?.[k];
    return scoped.filter((i) => i.shift === pick.shift && i.status !== "off" && st(i) && st(i) !== "skip")
      .sort((a, b) => rank(st(a)) - rank(st(b)) || tx(a.name).localeCompare(tx(b.name)));
  }, [scoped, pick, tx]);

  // the legend counts the list — never the search or its own pick
  const count = useMemo(() => {
    const c = {};
    for (const i of listed) { const s = stateOf(i); c[s] = (c[s] || 0) + 1; }
    return c;
  }, [listed, pick]); // eslint-disable-line react-hooks/exhaustive-deps
  // the people with a round to send now or overdue — a slot owing nothing is nobody's
  const owing = useMemo(() => scoped.filter((i) => i.status !== "off"), [scoped]);
  const late = useMemo(() => {
    const by = new Map();
    for (const i of owing) {
      if ((i.status !== "todo" && i.status !== "late") || !i.person) continue;
      const k = String(i.person.vid);
      const row = by.get(k) || { key: k, name: tl(i.person.name), n: 0, late: 0, profile: i.person.keys?.length > 0 };
      row.n += 1;
      row.late += i.status === "late";
      by.set(k, row);
    }
    return [...by.values()].sort((a, b) => b.late - a.late || b.n - a.n || a.name.localeCompare(b.name));
  }, [owing, tl]);

  const rows = useMemo(() => {
    const qs = latinFold(search.trim());
    return listed.filter((i) => (!status || stateOf(i) === status) && (!qs || latinFold([
      tx(i.name), i.inv, i.serial, ...(i.cells || []).map((c) => c.code), i.person ? tl(i.person.name) : "",
    ].join(" ")).includes(qs)));
  }, [listed, status, search, tx, tl, pick]); // eslint-disable-line react-hooks/exhaustive-deps

  // The list belongs to the filters it was paged under: new filters, page 1;
  // the day read again (every minute, every few seconds while the AI reads)
  // keeps the page.
  const fkey = JSON.stringify([board.day, factory, shiftSel, unit, person, status, search, pick]);
  const [pageAt, setPageAt] = useState({ at: fkey, v: 1 });
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE));
  const page = Math.min(pageAt.at === fkey ? pageAt.v : 1, pageCount);
  const pageRows = rows.slice((page - 1) * PAGE, page * PAGE);

  const n = listed.length;
  // a state the list does not hold is not named — unless it is the pick in
  // force, which must stay where it can be taken back
  const legend = LEGEND.map((s) => ({ key: s, label: T.status[s], value: count[s] || 0, color: STATUS[s].fill }))
    .filter((p) => p.value > 0 || p.key === status);
  const sections = [
    ...(factorySection ? [factorySection] : []),
    {
      key: "shift", icon: Clock3, label: T.fShift,
      active: shiftSel !== "", display: shiftSel ? fill(T.shiftN, { s: shiftSel }) : "",
      onClear: () => setShift(""),
      render: ({ close } = {}) => (
        <PickFilter close={close} value={shiftSel} onChange={setShift}
          opts={[{ value: "", label: t("filter.all") }, { value: "1", label: fill(T.shiftN, { s: 1 }) }, { value: "2", label: fill(T.shiftN, { s: 2 }) }]} />
      ),
    },
    {
      key: "unit", icon: ShieldCheck, label: T.fUnit, pinned: true,
      active: unit !== "", display: unitLabel,
      onClear: () => pickUnit(""),
      render: ({ close } = {}) => (
        <PickFilter searchable close={close} value={unit} onChange={pickUnit}
          opts={[{ value: "", label: t("filter.all") }, ...unitOpts]} />
      ),
    },
    {
      key: "person", icon: UserRound, label: T.fPerson,
      active: person !== "", display: personOpts.find((o) => o.value === person)?.label || "",
      onClear: () => setPerson(""),
      render: ({ close } = {}) => (
        <PickFilter searchable close={close} value={person} onChange={setPerson}
          opts={[{ value: "", label: t("filter.all") }, ...personOpts]}
          note={unit ? fill(t("plan.narrowedBy"), { x: unitLabel, n: personOpts.length }) : null} />
      ),
    },
  ];
  // every filter of the page, the plant pick too where the viewer may change it
  const clearAll = () => {
    setUnit(""); setPerson(""); setStatus(null); setSearch(""); setShift(""); setPick(null);
    if (factorySection && !factorySection.static) factorySection.onClear?.();
  };

  const toolbar = (
    <div className="flex flex-wrap items-center gap-2">
      {lead}
      <DateRangePicker compactLabel="xl" dateFrom={from} dateTo={to} min={SCORE_FROM} max={today}
        setDateFrom={setFrom} setDateTo={setTo} />
      <FilterPanel sections={sections} chipsWrap="always" />
    </div>
  );
  const coverage = !person && (
    <Coverage rows={covRows} shifts={shifts} T={T} canRegister={canRegister} onSetup={onSetup} onTimes={onTimes} />
  );

  // nothing registered in reach: the register is where it starts
  if (!board.machines) {
    return (
      <div className="space-y-4">
        {lead && <div className="flex flex-wrap items-center gap-2">{lead}</div>}
        <div className="rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <EmptyState icon={UserX} height="h-72" showUploadLink={false}
            title={T.emptyTitle}
            message={canRegister ? fill(T.emptyMsg, { n: photos, r: rounds }) : T.emptyAsk}
            action={canRegister && <Button variant="primary" onClick={() => navigate("/equipment")}>{T.emptyAction}</Button>} />
        </div>
      </div>
    );
  }
  // nobody owes anything yet and nothing was ever scored: the work left is the page
  if (!board.items.length && !data?.totals?.decided) {
    return (
      <div className="space-y-4">
        {toolbar}
        {coverage || (
          <div className="rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <EmptyState icon={UserX} height="h-56" showUploadLink={false} title={T.emptySetupTitle} message={T.emptySetupMsg} />
          </div>
        )}
      </div>
    );
  }

  const personCell = (i, link = true) => {
    if (!i.person) return <span style={{ color: "var(--text-4)" }}>—</span>;
    const shown = tl(i.person.name);
    const key = i.person.keys?.[0];
    return (
      <span className="flex items-center gap-2 min-w-0">
        <ProfileAvatar name={shown} colorKey={i.person.name} profileKey={key} size={22} className="flex-shrink-0" />
        {link
          ? <PersonLink employeeId={i.person.vid} className="truncate min-w-0" title={shown}>{shown}</PersonLink>
          : <span className="truncate min-w-0">{shown}</span>}
        {!key && (
          <span className="flex-shrink-0 text-[11px]" style={{ color: "var(--status-warn)" }} title={T.noProfileTip}>{T.noProfile}</span>
        )}
      </span>
    );
  };
  // the state; a round not open yet names its hour on hover
  const stateCell = (i) => {
    const s = stateOf(i);
    return (
      <span className="inline-flex items-center min-w-0" title={s === "wait" && !pick && i.opens_at ? fill(T.opensAt, { t: hhmm(i.opens_at) }) : undefined}>
        <StatusTag status={s} T={T} compact />
      </span>
    );
  };
  const sentAt = (i) => (i.check ? (
    <span className="tabular-nums" title={i.check.sent > 1 ? fill(T.timesN, { n: i.check.sent }) : undefined}>
      {hhmm(i.check.at)}
      {i.check.sent > 1 && <span className="ml-1.5" style={{ color: "var(--text-3)" }}>×{i.check.sent}</span>}
    </span>
  ) : <span style={{ color: "var(--text-4)" }}>—</span>);

  const emptyText = (
    <div className="space-y-2">
      <div className="text-sm" style={{ color: "var(--text-3)" }}>{T.noMatch}</div>
      <button type="button" onClick={clearAll} className="text-xs underline underline-offset-2" style={{ color: "var(--brand-text)" }}>{T.clearAll}</button>
    </div>
  );

  const mobile = (
    <div className="grid gap-3">
      {rows.length === 0 && (
        <div className="rounded-2xl py-10 text-center" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>{emptyText}</div>
      )}
      {pageRows.map((i) => (
        <button key={i.key} type="button" onClick={() => onOpen(i)}
          className="text-left rounded-2xl p-4 min-w-0" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <div className="flex items-start justify-between gap-3">
            <div className="text-[15px] font-medium leading-snug min-w-0" style={{ color: "var(--text-1)" }}>{tx(i.name)}</div>
            <span className="flex-shrink-0 mt-0.5 flex items-center gap-2">
              {stateCell(i)}
              {i.rounds?.length > 1 && <RoundDots rounds={i.rounds} T={T} />}
            </span>
          </div>
          <div className="mt-0.5 text-xs" style={{ color: "var(--text-3)" }}>{where(i, { link: false })}</div>
          <div className="mt-3 flex items-center justify-between gap-3 text-[13px]" style={{ color: "var(--text-1)" }}>
            <span className="min-w-0">{personCell(i, false)}</span>
            <span className="flex-shrink-0 flex items-center gap-2 text-xs" style={{ color: "var(--text-2)" }}>
              <span style={{ color: "var(--text-3)" }}>{fill(T.shiftN, { s: i.shift })}</span>
              {sentAt(i)}
            </span>
          </div>
        </button>
      ))}
    </div>
  );
  // the ranking's squares: the period's last two weeks
  const squares = (data?.days || []).slice(-14).map((d) => d.day);
  const pickName = pick && fill(T.dz.pick, { s: pick.shift, r: pick.round });
  return (
    <div className="space-y-4">
      {toolbar}
      {coverage}

      <Pulse q={q} from={from} to={to} picked={asked} onPick={onDay} T={T} shiftPicked={!!shiftSel} />

      <div className="flex items-center gap-3 pt-1">
        <DayStepper value={asked} onChange={(d) => { setPick(null); onDay(d); }} max={today} />
        <span aria-hidden className="flex-1 h-px" style={{ background: "var(--border-md)" }} />
      </div>

      <div className="grid gap-3 lg:grid-cols-12">
        <div className="lg:col-span-8 min-w-0">
          <DayRounds items={scoped} shifts={shifts} isToday={isToday} pick={pick}
            onPick={(p) => { setPick(p); setStatus(null); }} T={T} />
        </div>
        <KPICard className="lg:col-span-4"
          label={isToday ? T.kNotSent : T.kNotSentPast}
          value={owing.length ? late.length : "—"}
          pressable
          onValueClick={late.length ? () => { setPick(null); setStatus(late.some((p) => p.late) ? "late" : "todo"); } : undefined}
          valueColor={late.length ? (isToday ? "var(--status-warn)" : "var(--status-bad)") : owing.length ? "var(--status-ok)" : "var(--text-3)"}
          sub={late.length > 6 ? `+${late.length - 6}` : undefined}>
          <FigureList empty={owing.length ? T.kAllSent : null}
            rows={late.slice(0, 6).map((p) => ({
              key: p.key, title: p.profile ? undefined : T.noProfileTip,
              // nobody can send for a person with no profile — said, not hidden in a hover
              label: p.profile ? p.name : <>{p.name} <span style={{ color: "var(--status-warn)" }}>· {T.noProfile}</span></>,
              value: fill(T.nMachines, { n: p.n }),
            }))} />
        </KPICard>
      </div>

      <TableCard fixed minWidth={1000} mobileUntil="md" mobile={mobile} mobileCards
        title={T.machines} right={<span className="tabular-nums">{rows.length === n ? n : `${rows.length} / ${n}`}</span>}
        toolbar={
          <>
            {pick && (
              <Button variant="secondary" size="lg" onClick={() => setPick(null)} aria-label={`${pickName} — ${T.dz.unpick}`}>
                {pickName}<X size={14} aria-hidden />
              </Button>
            )}
            <SearchInput value={search} onChange={setSearch} placeholder={T.search}
              className="max-md:w-full md:flex-1 md:min-w-[12rem] md:max-w-[22rem]" />
            {legend.length > 0 && (
              <SplitLegend className="md:ml-auto" parts={legend} picked={status}
                onPick={(k) => setStatus((cur) => (cur === k ? null : k))} />
            )}
          </>
        }>
        <thead>
          <tr>
            <Th label={pick ? pickName : T.col.status} cls="w-[14%]" />
            <Th label={T.col.name} cls="w-[24%]" />
            <Th label={T.col.inv} cls="w-[9%]" />
            <Th label={T.col.cell} cls="w-[9%]" />
            <Th label={T.col.shift} cls="w-[7%]" />
            <Th label={T.col.rounds} cls="w-[9%]" />
            <Th label={T.col.person} cls="w-[20%]" />
            <Th label={T.col.at} align="right" cls="w-[8%]" />
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && <EmptyRow colSpan={8}>{emptyText}</EmptyRow>}
          {pageRows.map((i) => (
            <tr key={i.key} className="cursor-pointer" onClick={() => onOpen(i)}>
              <td className="px-3 py-2">{stateCell(i)}</td>
              <td className="px-3 py-2">
                <button type="button" title={tx(i.name)} onClick={(e) => { e.stopPropagation(); onOpen(i); }}
                  className="block w-full truncate text-left text-[13px] font-medium" style={{ color: "var(--text-1)" }}>
                  {tx(i.name)}
                </button>
              </td>
              <td className="px-3 py-2 truncate font-mono text-[12px]" style={{ color: i.inv ? "var(--text-2)" : "var(--text-4)" }}>{i.inv || "—"}</td>
              <td className="px-3 py-2 truncate font-mono text-[12px] font-semibold">
                {i.cells?.length
                  ? i.cells.map((c, k) => <span key={c.code}>{k > 0 && ", "}<CellLink id={c.id}>{c.code}</CellLink></span>)
                  : <span style={{ color: "var(--text-4)" }}>—</span>}
              </td>
              <td className="px-3 py-2 tabular-nums text-[12px]" style={{ color: "var(--text-2)" }}>{i.shift}</td>
              <td className="px-3 py-2"><RoundDots rounds={i.rounds} T={T} /></td>
              <td className="px-3 py-2 text-[13px]">{personCell(i)}</td>
              <td className="px-3 py-2 text-right text-[12px]" style={{ color: "var(--text-2)" }}>{sentAt(i)}</td>
            </tr>
          ))}
        </tbody>
      </TableCard>
      <Pagination page={page} pageCount={pageCount} total={rows.length} pageSize={PAGE}
        onPage={(v) => setPageAt({ at: fkey, v })} />

      {data && (
        // back to the period: its span on a rule, as the day has its own above
        <div className="flex items-center gap-3 pt-2">
          <DateRangePicker bare dateFrom={from} dateTo={to} min={SCORE_FROM} max={today}
            setDateFrom={setFrom} setDateTo={setTo} />
          <span aria-hidden className="flex-1 h-px" style={{ background: "var(--border-md)" }} />
        </div>
      )}
      {data && <Breakdown data={data} T={T} days={squares} />}
      {data && <AiFound data={data} T={T} />}
    </div>
  );
}
