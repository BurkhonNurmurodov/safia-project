// «Uskunalar tozaligi» · «Nazorat» — the managers' view: the period and its
// day on ONE page (2026-12-09; «Kunlik nazorat» and «Tahlil» before).
//
// Insight: a manager asks two things at once — is anything wrong today, and
// is it getting better — and a day only makes sense against its neighbours.
// Concept: the period is a row of days and today is its live last day. On top
// the period's PULSE (its score, and every day a column split by how its
// rounds ended); a column opens that day below, where the day reads as before:
// exceptions first — the day split by state (a tap on a state filters the
// list), who has not sent beside it, the list ordered dirty → unclear → not
// sent. Under the day, the period's people ranked and what the AI found. ONE
// set of filters (plant → shift → brigadir → person) narrows all of it.
//
// A machine is owed three rounds a day (2026-12-08): its state is the round
// owed now — «not sent» while round 2 waits — and its dots show every round. A
// row is a machine on ONE shift (2026-12-09: each shift has its own person),
// and where the rounds have hours a round not open yet is «Kutilmoqda» and one
// unsent past its window «Kechikmoqda». «Buzilgan» as a STATE is only a day
// before 2026-12-08, when a broken machine was not judged.
import { useMemo, useState } from "react";
import { inFactory } from "../../context/FactoryContext";
import { useNavigate } from "react-router-dom";
import { CirclePause, Clock3, ShieldCheck, UserRound, UserX } from "lucide-react";
import KPICard from "../../components/ui/KPICard";
import { SplitBar, SplitLegend, FigureList } from "../../components/ui/Meter";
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
import useIsMobile from "../../hooks/useIsMobile";
import { fill } from "./ecText";
import { RoundDots, StatusTag } from "./parts";
import { ORDER, SCORE_FROM, STATUS, hhmm, useAnalysis, usePeriod, useWhere } from "./ecUtil";
import { Findings, Pulse, Ranking } from "./Analysis";

const NONE = "none";
const PAGE = 50;
const unitOf = (i) => (i.unit == null ? NONE : String(i.unit));
// The bar reads like a progress bar: clean grows from the left.
const BAR = [...ORDER].reverse();

export default function Board({ board, today, asked, photos, rounds, onDay, T, onOpen, lead, onSetup, onTimes }) {
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const navigate = useNavigate();
  const where = useWhere();
  const canRegister = useCanOpen("equipment");
  const phone = useIsMobile(768);
  const factorySection = useFactorySection();
  const factory = useFactoryIn();
  const [unitSel, setUnit] = useState("");
  const [personSel, setPerson] = useState("");
  const [status, setStatus] = useState(null);
  const [shiftSel, setShift] = useState("");
  const [search, setSearch] = useState("");
  const [from, to, setFrom, setTo] = usePeriod(today);
  const isToday = board.day === today;

  // ── scope: plant → brigadir → responsible person (each narrows the next) ──
  // A machine whose cell is not a platform cell has no known plant: it stays in
  // every plant's list (the brigadir filter's «no cell» isolates it), so a
  // machine somebody answers for never drops out of sight behind a plant pick.
  const inPlant = useMemo(
    () => board.items.filter((i) => (i.factory == null || inFactory(factory, i.factory))
      && (!shiftSel || String(i.shift) === shiftSel)),
    [board.items, factory, shiftSel],
  );
  const unitOpts = useMemo(() => {
    const seen = new Map();
    for (const i of inPlant) seen.set(unitOf(i), i.unit == null ? T.noUnit : tl(i.brigadir || "") || T.noUnit);
    return [...seen].sort((a, b) => (a[0] === NONE) - (b[0] === NONE) || a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));
  }, [inPlant, tl, T]);
  const unit = unitOpts.some((o) => o.value === unitSel) ? unitSel : "";
  const inUnit = useMemo(() => inPlant.filter((i) => !unit || unitOf(i) === unit), [inPlant, unit]);
  const unitLabel = unitOpts.find((o) => o.value === unit)?.label || "";
  const pickUnit = (v) => { setUnit(v); setPerson(""); };
  // The filters in force are ONE answer for the day below and the period
  // above: the same plant, shift, brigadir and person go to the server.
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

  // The cards count the scope — never the search or their own status pick.
  const count = useMemo(() => {
    const c = Object.fromEntries(ORDER.map((s) => [s, 0]));
    for (const i of scoped) c[i.status] = (c[i.status] || 0) + 1;
    return c;
  }, [scoped]);
  const late = useMemo(() => {
    const by = new Map();
    for (const i of scoped) {
      if ((i.status !== "todo" && i.status !== "late") || !i.person) continue;
      const k = String(i.person.vid);
      const row = by.get(k) || { key: k, name: tl(i.person.name), n: 0, profile: i.person.keys?.length > 0 };
      row.n += 1;
      by.set(k, row);
    }
    return [...by.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  }, [scoped, tl]);

  const rows = useMemo(() => {
    const q = latinFold(search.trim());
    return scoped.filter((i) => (!status || i.status === status) && (!q || latinFold([
      tx(i.name), i.inv, i.serial, ...(i.cells || []).map((c) => c.code), i.person ? tl(i.person.name) : "",
    ].join(" ")).includes(q)));
  }, [scoped, status, search, tx, tl]);

  // The list belongs to the filters it was paged under: new filters, page 1;
  // the day read again (every minute, every few seconds while the AI reads)
  // keeps the page.
  const fkey = JSON.stringify([board.day, factory, shiftSel, unit, person, status, search]);
  const [pageAt, setPageAt] = useState({ at: fkey, v: 1 });
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE));
  const page = Math.min(pageAt.at === fkey ? pageAt.v : 1, pageCount);
  const pageRows = rows.slice((page - 1) * PAGE, page * PAGE);

  const n = scoped.length;
  const parts = BAR.map((s) => ({ key: s, label: T.status[s], value: count[s] || 0, color: STATUS[s].fill }));
  // A state the scope does not hold is not named — unless it is the pick in
  // force, which must stay where it can be taken back.
  const legend = parts.filter((p) => p.value > 0 || p.key === status);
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
    setUnit(""); setPerson(""); setStatus(null); setSearch(""); setShift("");
    if (factorySection && !factorySection.static) factorySection.onClear?.();
  };

  // what keeps named machines from owing photos (2026-12-16): no setup
  // photos, a shift with no round times
  const su = board.setup || {};
  const waitSetup = (su.photos || 0) + (su.times?.["1"] || 0) + (su.times?.["2"] || 0);
  if (!board.items.length) {
    const named = waitSetup > 0;
    return (
      <div className="space-y-4">
        {lead && <div className="flex flex-wrap items-center gap-2">{lead}</div>}
        <div className="rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          {named ? (
            <EmptyState icon={CirclePause} height="h-72" showUploadLink={false}
              title={T.emptySetupTitle} message={T.emptySetupMsg}
              action={(onSetup || onTimes) && (
                <div className="flex flex-wrap justify-center gap-2">
                  {onSetup && su.photos > 0 && <Button variant="primary" onClick={onSetup}>{T.tabSetup}</Button>}
                  {onTimes && <Button variant="secondary" onClick={onTimes}>{T.tabTimes}</Button>}
                </div>
              )} />
          ) : (
            <EmptyState icon={UserX} height="h-72" showUploadLink={false}
              title={T.emptyTitle}
              message={canRegister ? fill(T.emptyMsg, { n: photos, r: rounds }) : T.emptyAsk}
              action={canRegister && <Button variant="primary" onClick={() => navigate("/equipment")}>{T.emptyAction}</Button>} />
          )}
        </div>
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
  const stateCell = (i) => (
    <span className="inline-flex items-center min-w-0" title={i.status === "wait" && i.opens_at ? fill(T.opensAt, { t: hhmm(i.opens_at) }) : undefined}>
      <StatusTag status={i.status} T={T} compact />
    </span>
  );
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

  // nobody answers for a machine on a shift: said per shift (a tab from before
  // the shifts got one number)
  const un = typeof board.unassigned === "number" ? { 1: board.unassigned } : board.unassigned || {};
  const unLines = [1, 2].filter((s) => (un[s] || 0) > 0 && (!shiftSel || String(s) === shiftSel))
    .map((s) => fill(T.unassignedShift, { s, n: un[s] }));
  // named machines that owe nothing yet — not set up (2026-12-16)
  const setupLines = [
    su.photos > 0 && fill(T.setupPhotosN, { n: su.photos }),
    ...[1, 2].filter((s) => (su.times?.[s] || 0) > 0 && (!shiftSel || String(s) === shiftSel))
      .map((s) => fill(T.timesMissing, { s, n: su.times[s] })),
  ].filter(Boolean);
  const lines = [...unLines, ...setupLines];
  const notice = lines.length > 0 && (
    <>
      <span className="text-xs" style={{ color: "var(--text-3)" }}>{lines.join(" · ")}</span>
      <span className="ml-auto flex flex-wrap gap-2">
        {canRegister && unLines.length > 0 && (
          <Button variant="secondary" onClick={() => navigate("/equipment")}>{T.assign}</Button>
        )}
        {onSetup && su.photos > 0 && <Button variant="secondary" onClick={onSetup}>{T.tabSetup}</Button>}
        {onTimes && setupLines.length > (su.photos > 0 ? 1 : 0) && (
          <Button variant="secondary" onClick={onTimes}>{T.tabTimes}</Button>
        )}
      </span>
    </>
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
      {notice && (
        <div className="flex flex-wrap items-center gap-2 px-1 pt-1">{notice}</div>
      )}
    </div>
  );
  // the ranking's squares: the period's last two weeks
  const squares = (data?.days || []).slice(-14).map((d) => d.day);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {lead}
        <DateRangePicker compactLabel="xl" dateFrom={from} dateTo={to} min={SCORE_FROM} max={today}
          setDateFrom={setFrom} setDateTo={setTo} />
        <FilterPanel sections={sections} chipsWrap="always" />
      </div>

      <Pulse q={q} from={from} to={to} picked={asked} onPick={onDay} T={T} />

      <div className="flex items-center gap-3 pt-1">
        <DayStepper value={asked} onChange={onDay} max={today} />
        <span aria-hidden className="flex-1 h-px" style={{ background: "var(--border-md)" }} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KPICard className="col-span-2" size="lg"
          label={isToday ? T.kClean : T.kCleanPast}
          value={count.clean}
          unit={fill(T.kOf, { n })}
          valueColor={n && count.clean === n ? "var(--status-ok)" : "var(--text-1)"}>
          <SplitBar parts={parts} height={8} />
          <SplitLegend className="mt-2.5" parts={legend} picked={status}
            onPick={(k) => setStatus((cur) => (cur === k ? null : k))} />
        </KPICard>
        <KPICard className="col-span-2"
          label={isToday ? T.kNotSent : T.kNotSentPast}
          value={late.length}
          valueColor={late.length ? (isToday ? "var(--status-warn)" : "var(--status-bad)") : n ? "var(--status-ok)" : "var(--text-1)"}
          pressable
          onValueClick={late.length ? () => setStatus(count.late ? "late" : "todo") : undefined}
          sub={late.length > 3 ? `+${late.length - 3}` : undefined}>
          <FigureList empty={n ? T.kAllSent : null}
            rows={late.slice(0, 3).map((p) => ({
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
          <SearchInput value={search} onChange={setSearch} placeholder={T.search}
            className="max-md:w-full md:flex-1 md:min-w-[12rem] md:max-w-[22rem]" />
        }
        footer={!phone && notice}>
        <thead>
          <tr>
            <Th label={T.col.status} cls="w-[14%]" />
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

      {data && (data.people.length > 0 || data.machines.length > 0) && (
        // back to the period: its span on a rule, as the day has its own above
        <div className="flex items-center gap-3 pt-2">
          <DateRangePicker bare dateFrom={from} dateTo={to} min={SCORE_FROM} max={today}
            setDateFrom={setFrom} setDateTo={setTo} />
          <span aria-hidden className="flex-1 h-px" style={{ background: "var(--border-md)" }} />
        </div>
      )}
      {data?.people?.length > 0 && <Ranking people={data.people} days={squares} A={T.an} />}
      {data && <Findings data={data} T={T} />}
    </div>
  );
}
