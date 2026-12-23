// «Brigadirlar KPI» — the tabs, each read the way a «Liderlar KPI» tab is
// (2026-12-16, the operator: «make it look like Leaders' KPI»): ONE summary —
// how many brigadirs passed the criterion, its line, as of when — then ONE
// card whose header IS the view switch: the brigadirs, or the register behind
// their figures (turnover: its cells and its leavers · DKK: its quality
// records · KRU: its cells and their audits); folded under the brigadirs,
// whatever the month could not count. Any row opens its brigadir's working.
// Every figure is the board payload's own (`services/brigadirs_kpi.py`) —
// nothing here re-derives one, it only filters and orders what it shows. The
// month's filters are the server's; the search is the page's, and a register
// row stays when the search finds its brigadir OR the row itself (a cell
// code, a person, a product).
import { useMemo } from "react";
import { BadgeCheck, ClipboardList, GraduationCap, Wallet } from "lucide-react";
import CellLink from "../ui/CellLink";
import EmptyState from "../ui/EmptyState";
import TableCard, { Th } from "../ui/DataTable";
import { usePersistentState } from "../../hooks/usePersistentState";
import { fill } from "../../pages/brigadirsKpiText";
import { Count, EmptyRow, MobileRow, Notes, RulesButton, Summary, VerdictChip, ViewHead } from "../kpi/KpiBits";
import { howOf, isOff, notesOf, ruleTextOf, statusInk } from "./bkpiUtil";
import { dmHm, dmy, n0, pct1, sortRows, useSort } from "../kpi/kpiUtil";

// A criterion's verdict, said in words and colour together.
export function Verdict({ x, T }) {
  if (!x) return <span className="text-xs" style={{ color: "var(--text-3)" }}>{T.notYet}</span>;
  if (x.pass == null) return <VerdictChip counted={false}>—</VerdictChip>;
  return <VerdictChip counted compliant={x.pass}>{x.pass ? T.pass : T.fail}</VerdictChip>;
}

// A brigadir's name, with «Verifix» beside one that is not a unit here.
export function NameCell({ x, T, tl }) {
  return (
    <span className="inline-flex items-center gap-2 min-w-0">
      <span className="font-medium truncate" style={{ color: "var(--text-1)" }}>{tl(x.name || "—")}</span>
      {x.kind === "verifix" && (
        <span className="text-[11px] px-1.5 py-0.5 rounded-md flex-shrink-0" title={T.srcVerifixHint}
          style={{ background: "var(--bg-inner)", color: "var(--text-2)", border: "1px solid var(--border)" }}>
          {T.srcVerifix}
        </span>
      )}
    </span>
  );
}

const shiftOf = (x, T) => (x.shift ? fill(T.shiftN, { n: x.shift }) : "—");
// A phone row's second line: the shift, or where a Verifix brigadir came from.
const subOf = (x, T) => (x.kind === "verifix" ? T.srcVerifixHint : shiftOf(x, T));
const monthMeta = (data, T) => (data?.state === "open" ? T.notOver : null);
const nothingRow = (text) => <p className="px-4 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>{text}</p>;
const MUTED = { color: "var(--text-2)" };

// The brigadirs of a tab, by key: `found` — those the search leaves; `all` —
// every brigadir of the month's filters (a register row names its brigadir
// and opens their dialog even when the search found the row, not them).
function useBrigadirs(rows, all, tl) {
  return useMemo(() => {
    const found = new Set(rows.map((x) => x.key));
    const byKey = new Map(all.map((x) => [x.key, x]));
    return { found, byKey, nameOf: (k) => (byKey.get(k)?.name ? tl(byKey.get(k).name) : "—") };
  }, [rows, all, tl]);
}
// A register row stays with no search, when the search found its brigadir,
// or when it finds the row itself in `texts`.
const keeps = (needle, found, bkey, texts) => !needle || found.has(bkey)
  || texts.some((v) => v && String(v).toLowerCase().includes(needle));

// ── turnover ─────────────────────────────────────────────────────────────────

export function TurnoverTab({ T, tl, tx, data, rows, all, needle, sort, onSort, onOpen, onRules }) {
  const tv = data?.turnover || {};
  const [view, setView] = usePersistentState("bkpi.tvView", "brigadirs");
  const [sortC, onSortC] = useSort("bkpi.sortTC", { key: "rate", dir: "desc" });
  const [sortL, onSortL] = useSort("bkpi.sortTL", { key: "leftOn", dir: "desc" });
  const { found, byKey, nameOf } = useBrigadirs(rows, all, tl);

  const cells = useMemo(() => sortRows(
    (tv.cells || []).filter((c) => keeps(needle, found, c.brigadir, [c.code, c.unit])),
    sortC, (c, k) => ({ code: c.code, brigadir: nameOf(c.brigadir), working: c.working, left: c.left,
      rate: c.rate, how: howOf(c.how, T) })[k],
  ), [tv.cells, needle, found, sortC, nameOf, T]);
  const leavers = useMemo(() => sortRows(
    Object.entries(tv.leavers || {}).flatMap(([k, people]) => people.map((p, i) => ({ ...p, bkey: k, i })))
      .filter((p) => keeps(needle, found, p.bkey, [p.name, p.name ? tl(p.name) : null, p.code])),
    sortL, (p, k) => ({ name: tl(p.name || ""), code: p.code, brigadir: nameOf(p.bkey), job: p.job,
      leftOn: p.left, reason: p.reason })[k],
  ), [tv.leavers, needle, found, sortL, nameOf, tl]);

  if (!tv.cells) {
    return (
      <EmptyState icon={ClipboardList} height="h-auto py-12" showUploadLink={false}
        title={T.tvPast} message={T.tvPastMsg} />
    );
  }
  const list = sortRows(rows.filter((x) => x.turnover), sort, (x, k) => ({
    name: tl(x.name || ""), shift: x.shift, cells: x.turnover.cells, working: x.turnover.working,
    left: x.turnover.left, rate: x.turnover.value, verdict: x.turnover.pass == null ? -1 : x.turnover.pass ? 1 : 0,
  })[k]);
  const passed = list.filter((x) => x.turnover.pass).length;
  const rule = data?.rule?.turnover || {};
  const notes = notesOf(data, T);
  const open = (k) => { const b = byKey.get(k); if (b) onOpen(b, "turnover"); };
  const head = (n) => (
    <ViewHead value={view} onChange={setView} ariaLabel={T.tvTitle} right={<Count>{n0(n)}</Count>}
      options={[["brigadirs", T.vBrigadirs], ["cells", T.vCells], ["leavers", T.vLeavers]]} />
  );

  let card;
  if (view === "cells") {
    card = (
      <TableCard pageScroll="fit" head={head(cells.length)}
        mobile={cells.length ? cells.map((c) => (
          <MobileRow key={c.key} onClick={() => open(c.brigadir)}
            title={<span className="tabular-nums">{c.code || "—"}</span>} sub={nameOf(c.brigadir)}
            foot={`${T.colWorking} ${n0(c.working)} · ${T.colLeft} ${n0(c.left)}`}
            right={<span className="text-sm font-semibold tabular-nums">{pct1(c.rate)}</span>} />
        )) : nothingRow(T.nothing)}>
        <thead>
          <tr>
            <Th label={T.colCell} k="code" sort={sortC} onSort={onSortC} />
            <Th label={T.colBrigadir} k="brigadir" sort={sortC} onSort={onSortC} />
            <Th label={T.colWorking} k="working" sort={sortC} onSort={onSortC} align="right" hint={T.hWorking} />
            <Th label={T.colLeft} k="left" sort={sortC} onSort={onSortC} align="right" hint={T.hLeft} />
            <Th label={T.colRate} k="rate" sort={sortC} onSort={onSortC} align="right" hint={T.hCellRate} />
            <Th label={T.colHow} k="how" sort={sortC} onSort={onSortC} hint={T.hHow} />
          </tr>
        </thead>
        <tbody>
          {cells.length === 0 ? <EmptyRow cols={6} text={T.nothing} /> : cells.map((c) => (
            <tr key={c.key} className="cursor-pointer" onClick={() => open(c.brigadir)}>
              <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                {c.id ? <CellLink id={c.id}>{c.code}</CellLink> : (c.code || "—")}
                {!c.registered && <span className="ml-2 text-xs" style={{ color: "var(--text-3)" }} title={c.unit || ""}>{T.unregistered}</span>}
              </td>
              <td className="px-3 py-2 max-w-[280px] truncate" style={MUTED}>{nameOf(c.brigadir)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{n0(c.working)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{n0(c.left)}</td>
              <td className="px-3 py-2 text-right tabular-nums font-semibold">{pct1(c.rate)}</td>
              <td className="px-3 py-2 whitespace-nowrap" style={MUTED}>{howOf(c.how, T)}</td>
            </tr>
          ))}
        </tbody>
      </TableCard>
    );
  } else if (view === "leavers") {
    card = (
      <TableCard pageScroll="fit" head={head(leavers.filter((p) => !isOff(p)).length)}
        mobile={leavers.length ? leavers.map((p) => (
          <MobileRow key={`${p.bkey}-${p.i}`} onClick={() => open(p.bkey)}
            title={<span style={isOff(p) ? { color: "var(--text-3)" } : undefined}>{tl(p.name || "—")}</span>} sub={[p.code, nameOf(p.bkey)].filter(Boolean).join(" · ")}
            foot={[dmy(p.left), p.reason ? tx(p.reason) : null, isOff(p) ? T.countedReason : null].filter(Boolean).join(" · ")} />
        )) : nothingRow(T.noLeavers)}>
        <thead>
          <tr>
            <Th label={T.colName} k="name" sort={sortL} onSort={onSortL} />
            <Th label={T.colCell} k="code" sort={sortL} onSort={onSortL} />
            <Th label={T.colBrigadir} k="brigadir" sort={sortL} onSort={onSortL} />
            <Th label={T.colJob} k="job" sort={sortL} onSort={onSortL} />
            <Th label={T.colLeftOn} k="leftOn" sort={sortL} onSort={onSortL} align="center" />
            <Th label={T.colReason} k="reason" sort={sortL} onSort={onSortL} />
          </tr>
        </thead>
        <tbody>
          {leavers.length === 0 ? <EmptyRow cols={6} text={T.noLeavers} /> : leavers.map((p) => (
            <tr key={`${p.bkey}-${p.i}`} className="cursor-pointer" onClick={() => open(p.bkey)}>
              <td className="px-3 py-2 whitespace-nowrap font-medium" style={{ color: isOff(p) ? "var(--text-3)" : "var(--text-1)" }}>
                {tl(p.name || "—")}
                {isOff(p) && <span className="ml-2 text-xs font-normal">{T.countedReason}</span>}
              </td>
              <td className="px-3 py-2 tabular-nums">{p.code || "—"}</td>
              <td className="px-3 py-2 max-w-[240px] truncate" style={MUTED}>{nameOf(p.bkey)}</td>
              <td className="px-3 py-2 max-w-[200px] truncate" style={MUTED} title={p.job || ""}>{p.job ? tx(p.job) : "—"}</td>
              <td className="px-3 py-2 text-center tabular-nums">{dmy(p.left)}</td>
              <td className="px-3 py-2 max-w-[260px] truncate" style={MUTED} title={p.reason || ""}>{p.reason ? tx(p.reason) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </TableCard>
    );
  } else {
    card = (
      <TableCard pageScroll="fit" head={head(list.length)}
        footer={notes.length ? <Notes notes={notes} label={fill(T.notesN, { n: notes.length })} /> : null}
        mobile={list.length ? list.map((x) => (
          <MobileRow key={x.key} onClick={() => onOpen(x, "turnover")}
            title={tl(x.name || "—")} sub={subOf(x, T)}
            foot={`${T.colWorking} ${n0(x.turnover.working)} · ${T.colLeft} ${n0(x.turnover.left)}`}
            right={<><span className="text-sm font-semibold tabular-nums">{pct1(x.turnover.value)}</span><Verdict x={x.turnover} T={T} /></>} />
        )) : nothingRow(T.noRows)}>
        <thead>
          <tr>
            <Th label={T.colBrigadir} k="name" sort={sort} onSort={onSort} />
            <Th label={T.colShift} k="shift" sort={sort} onSort={onSort} align="center" />
            <Th label={T.colCells} k="cells" sort={sort} onSort={onSort} align="right" />
            <Th label={T.colWorking} k="working" sort={sort} onSort={onSort} align="right" hint={T.hWorking} />
            <Th label={T.colLeft} k="left" sort={sort} onSort={onSort} align="right" hint={T.hLeft} />
            <Th label={T.colRate} k="rate" sort={sort} onSort={onSort} align="right" hint={T.hRate} />
            <Th label={T.colVerdict} k="verdict" sort={sort} onSort={onSort} align="center" />
          </tr>
        </thead>
        <tbody>
          {list.length === 0 ? <EmptyRow cols={7} text={T.noRows} /> : list.map((x) => (
            <tr key={x.key} className="cursor-pointer" onClick={() => onOpen(x, "turnover")}>
              <td className="px-3 py-2 max-w-[320px]"><NameCell x={x} T={T} tl={tl} /></td>
              <td className="px-3 py-2 text-center" style={MUTED}>{shiftOf(x, T)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{n0(x.turnover.cells)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{n0(x.turnover.working)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{n0(x.turnover.left)}</td>
              <td className="px-3 py-2 text-right tabular-nums font-semibold"
                title={x.turnover.value == null ? T.noPeople : undefined}>{pct1(x.turnover.value)}</td>
              <td className="px-3 py-1.5 text-center"><Verdict x={x.turnover} T={T} /></td>
            </tr>
          ))}
        </tbody>
      </TableCard>
    );
  }

  return (
    <>
      <Summary value={n0(passed)} label={fill(T.tvSum, { of: n0(list.length) })}
        meta={[
          ruleTextOf(data?.rule, "turnover", T),
          fill(T.method, { m: rule.method === "pooled" ? T.tvMethodPooled : T.tvMethodMean }),
          monthMeta(data, T),
          tv.read?.ok ? fill(T.tvRead, { at: dmHm(tv.read.ok.at) }) : T.tvReadNever,
        ]}
        actions={<RulesButton label={T.rulesBtn} onClick={onRules} />} />
      {card}
    </>
  );
}

// ── DKK ──────────────────────────────────────────────────────────────────────

export function OkkTab({ T, tl, tx, data, rows, all, needle, sort, onSort, onOpen, onRules }) {
  const [view, setView] = usePersistentState("bkpi.okView", "brigadirs");
  const [sortR, onSortR] = useSort("bkpi.sortOR", { key: "date", dir: "desc" });
  const { found, byKey, nameOf } = useBrigadirs(rows, all, tl);
  const stLabel = (s) => T.statuses[s] || s || "—";

  const records = useMemo(() => sortRows(
    Object.entries(data?.okk?.records || {}).flatMap(([k, recs]) => recs.map((q) => ({ ...q, bkey: k })))
      .filter((q) => keeps(needle, found, q.bkey, [q.ref, q.product, q.product ? tx(q.product) : null])),
    sortR, (q, k) => ({ date: q.date, ref: q.ref, brigadir: nameOf(q.bkey), status: T.statuses[q.status] || q.status,
      product: q.product })[k],
  ), [data, needle, found, sortR, nameOf, tx, T]);

  const list = sortRows(rows, sort, (x, k) => ({
    name: tl(x.name || ""), shift: x.shift, total: x.okk?.total, done: x.okk?.done,
    unresolved: x.okk?.unresolved, repeat: x.okk?.repeat, pct: x.okk?.pct,
    verdict: x.okk?.pass == null ? -1 : x.okk.pass ? 1 : 0,
  })[k]);
  const passed = list.filter((x) => x.okk?.pass).length;
  const notes = notesOf(data, T);
  const open = (k) => { const b = byKey.get(k); if (b) onOpen(b, "okk"); };
  const head = (n) => (
    <ViewHead value={view} onChange={setView} ariaLabel={T.okkTitle} right={<Count>{n0(n)}</Count>}
      options={[["brigadirs", T.vBrigadirs], ["records", T.vRecords]]} />
  );

  const card = view === "records" ? (
    <TableCard pageScroll="fit" head={head(records.length)}
      mobile={records.length ? records.map((q) => (
        <MobileRow key={`${q.bkey}-${q.id}`} onClick={() => open(q.bkey)}
          title={q.product ? tx(q.product) : (q.ref || "—")}
          sub={[dmy(q.date), q.ref, nameOf(q.bkey)].filter(Boolean).join(" · ")}
          right={<span className="text-xs font-medium" style={{ color: statusInk(q.status) }}>{stLabel(q.status)}</span>} />
      )) : nothingRow(T.noRecords)}>
      <thead>
        <tr>
          <Th label={T.colDate} k="date" sort={sortR} onSort={onSortR} align="center" />
          <Th label={T.colRef} k="ref" sort={sortR} onSort={onSortR} />
          <Th label={T.colBrigadir} k="brigadir" sort={sortR} onSort={onSortR} />
          <Th label={T.colStatus} k="status" sort={sortR} onSort={onSortR} />
          <Th label={T.colProduct} k="product" sort={sortR} onSort={onSortR} />
          <Th label={T.colWhat} />
        </tr>
      </thead>
      <tbody>
        {records.length === 0 ? <EmptyRow cols={6} text={T.noRecords} /> : records.map((q) => {
          const what = [q.description, q.action].filter(Boolean);
          return (
            <tr key={`${q.bkey}-${q.id}`} className="cursor-pointer" onClick={() => open(q.bkey)}>
              <td className="px-3 py-2 text-center tabular-nums">{dmy(q.date)}</td>
              <td className="px-3 py-2 tabular-nums whitespace-nowrap">{q.ref || "—"}</td>
              <td className="px-3 py-2 max-w-[240px] truncate" style={MUTED}>{nameOf(q.bkey)}</td>
              <td className="px-3 py-2 whitespace-nowrap font-medium" style={{ color: statusInk(q.status) }}>{stLabel(q.status)}</td>
              <td className="px-3 py-2 max-w-[200px] truncate" title={q.product || ""}>{q.product ? tx(q.product) : "—"}</td>
              <td className="px-3 py-2 max-w-[380px] truncate" style={MUTED} title={what.join(" · ")}>
                {what.length ? what.map((v) => tx(v)).join(" · ") : "—"}
              </td>
            </tr>
          );
        })}
      </tbody>
    </TableCard>
  ) : (
    <TableCard pageScroll="fit" head={head(list.length)}
      footer={notes.length ? <Notes notes={notes} label={fill(T.notesN, { n: notes.length })} /> : null}
      mobile={list.length ? list.map((x) => (
        <MobileRow key={x.key} onClick={() => onOpen(x, "okk")}
          title={tl(x.name || "—")} sub={subOf(x, T)}
          foot={fill(T.countsLine, { t: x.okk.total, d: x.okk.done, u: x.okk.unresolved, r: x.okk.repeat })}
          right={<><span className="text-sm font-semibold tabular-nums">{pct1(x.okk.pct)}</span><Verdict x={x.okk} T={T} /></>} />
      )) : nothingRow(T.noRows)}>
      <thead>
        <tr>
          <Th label={T.colBrigadir} k="name" sort={sort} onSort={onSort} />
          <Th label={T.colShift} k="shift" sort={sort} onSort={onSort} align="center" />
          <Th label={T.colTotal} k="total" sort={sort} onSort={onSort} align="right" hint={T.hTotal} />
          <Th label={T.colDone} k="done" sort={sort} onSort={onSort} align="right" />
          <Th label={T.colUnresolved} k="unresolved" sort={sort} onSort={onSort} align="right" />
          <Th label={T.colRepeat} k="repeat" sort={sort} onSort={onSort} align="right" />
          <Th label={T.colOkkPct} k="pct" sort={sort} onSort={onSort} align="right" hint={T.hOkkPct} />
          <Th label={T.colVerdict} k="verdict" sort={sort} onSort={onSort} align="center" />
        </tr>
      </thead>
      <tbody>
        {list.length === 0 ? <EmptyRow cols={8} text={T.noRows} /> : list.map((x) => (
          <tr key={x.key} className="cursor-pointer" onClick={() => onOpen(x, "okk")}>
            <td className="px-3 py-2 max-w-[320px]"><NameCell x={x} T={T} tl={tl} /></td>
            <td className="px-3 py-2 text-center" style={MUTED}>{shiftOf(x, T)}</td>
            <td className="px-3 py-2 text-right tabular-nums">{n0(x.okk.total)}</td>
            <td className="px-3 py-2 text-right tabular-nums">{n0(x.okk.done)}</td>
            <td className="px-3 py-2 text-right tabular-nums" style={{ color: x.okk.unresolved ? "var(--status-bad)" : undefined }}>{n0(x.okk.unresolved)}</td>
            <td className="px-3 py-2 text-right tabular-nums">{n0(x.okk.repeat)}</td>
            <td className="px-3 py-2 text-right tabular-nums font-semibold"
              title={x.okk.pct == null ? (x.okk.pass ? T.noRecordsPass : T.noRecords) : undefined}>{pct1(x.okk.pct)}</td>
            <td className="px-3 py-1.5 text-center"><Verdict x={x.okk} T={T} /></td>
          </tr>
        ))}
      </tbody>
    </TableCard>
  );

  return (
    <>
      <Summary value={n0(passed)} label={fill(T.okkSum, { of: n0(list.length) })}
        meta={[
          ruleTextOf(data?.rule, "okk", T),
          monthMeta(data, T),
          data?.quality_sync?.at && fill(T.qualityAt, { at: dmHm(data.quality_sync.at) }),
        ]}
        actions={<RulesButton label={T.rulesBtn} onClick={onRules} />} />
      {card}
    </>
  );
}

// ── KRU ──────────────────────────────────────────────────────────────────────

export function KruTab({ T, tl, data, rows, all, needle, sort, onSort, onOpen, onRules }) {
  const src = data?.kru?.source || {};
  const [view, setView] = usePersistentState("bkpi.krView", "brigadirs");
  const [sortC, onSortC] = useSort("bkpi.sortKC", { key: "pct", dir: "asc" });
  const { found, byKey, nameOf } = useBrigadirs(rows, all, tl);

  const cells = useMemo(() => sortRows(
    Object.entries(data?.kru?.cells || {}).flatMap(([k, cs]) => cs.map((c) => ({ ...c, bkey: k })))
      .filter((c) => keeps(needle, found, c.bkey, [c.code])),
    sortC, (c, k) => ({ code: c.code, brigadir: nameOf(c.bkey), audits: c.audits, min: c.min, max: c.max, pct: c.pct })[k],
  ), [data, needle, found, sortC, nameOf]);

  if (!src.ok) {
    const msg = { missing: T.krMissing, no_read: T.krNoLogin, error: T.krError }[src.why] || T.krNotRead;
    return (
      <EmptyState icon={BadgeCheck} height="h-auto py-12" showUploadLink={false}
        title={fill(T.phTitle, { kpi: T.kpi.kru })} message={msg} />
    );
  }
  const list = sortRows(rows.filter((x) => x.kru), sort, (x, k) => ({
    name: tl(x.name || ""), shift: x.shift, cells: x.kru.cells, audited: x.kru.audited,
    audits: x.kru.audits, pct: x.kru.value, verdict: x.kru.pass == null ? -1 : x.kru.pass ? 1 : 0,
  })[k]);
  const passed = list.filter((x) => x.kru.pass).length;
  const judged = list.filter((x) => x.kru.pass != null).length;   // a cell of theirs was audited
  const notes = notesOf(data, T);
  const open = (k) => { const b = byKey.get(k); if (b) onOpen(b, "kru"); };
  const head = (n) => (
    <ViewHead value={view} onChange={setView} ariaLabel={T.krTitle} right={<Count>{n0(n)}</Count>}
      options={[["brigadirs", T.vBrigadirs], ["cells", T.vCells]]} />
  );
  const ink = (c) => (c.audits ? undefined : "var(--text-3)");       // no audit: not counted, not a failure

  const card = view === "cells" ? (
    <TableCard pageScroll="fit" head={head(cells.length)}
      mobile={cells.length ? cells.map((c) => (
        <MobileRow key={`${c.bkey}-${c.key}`} onClick={() => open(c.bkey)}
          title={<span className="tabular-nums">{c.code || "—"}</span>} sub={nameOf(c.bkey)}
          foot={c.audits ? `${T.colAudits} ${n0(c.audits)} · ${T.colMin} ${pct1(c.min)} · ${T.colMax} ${pct1(c.max)}` : T.krNoAudit}
          right={<span className="text-sm font-semibold tabular-nums" style={{ color: ink(c) }}>{pct1(c.pct)}</span>} />
      )) : nothingRow(T.nothing)}>
      <thead>
        <tr>
          <Th label={T.colCell} k="code" sort={sortC} onSort={onSortC} />
          <Th label={T.colBrigadir} k="brigadir" sort={sortC} onSort={onSortC} />
          <Th label={T.colAudits} k="audits" sort={sortC} onSort={onSortC} align="right" />
          <Th label={T.colMin} k="min" sort={sortC} onSort={onSortC} align="right" />
          <Th label={T.colMax} k="max" sort={sortC} onSort={onSortC} align="right" />
          <Th label={T.colKruPct} k="pct" sort={sortC} onSort={onSortC} align="right" hint={T.hKruCell} />
        </tr>
      </thead>
      <tbody>
        {cells.length === 0 ? <EmptyRow cols={6} text={T.nothing} /> : cells.map((c) => (
          <tr key={`${c.bkey}-${c.key}`} className="cursor-pointer" onClick={() => open(c.bkey)}>
            <td className="px-3 py-2 tabular-nums">{c.id ? <CellLink id={c.id}>{c.code}</CellLink> : (c.code || "—")}</td>
            <td className="px-3 py-2 max-w-[280px] truncate" style={MUTED}>{nameOf(c.bkey)}</td>
            <td className="px-3 py-2 text-right tabular-nums" style={{ color: ink(c) }}>{n0(c.audits)}</td>
            <td className="px-3 py-2 text-right tabular-nums">{c.audits ? pct1(c.min) : "—"}</td>
            <td className="px-3 py-2 text-right tabular-nums">{c.audits ? pct1(c.max) : "—"}</td>
            <td className="px-3 py-2 text-right tabular-nums font-semibold" title={c.audits ? undefined : T.krNoAudit}
              style={{ color: ink(c) }}>{pct1(c.pct)}</td>
          </tr>
        ))}
      </tbody>
    </TableCard>
  ) : (
    <TableCard pageScroll="fit" head={head(list.length)}
      footer={notes.length ? <Notes notes={notes} label={fill(T.notesN, { n: notes.length })} /> : null}
      mobile={list.length ? list.map((x) => (
        <MobileRow key={x.key} onClick={() => onOpen(x, "kru")}
          title={tl(x.name || "—")} sub={subOf(x, T)}
          foot={fill(T.bdKrFacts, { c: n0(x.kru.cells), a: n0(x.kru.audited), n: n0(x.kru.audits) })}
          right={<><span className="text-sm font-semibold tabular-nums">{pct1(x.kru.value)}</span><Verdict x={x.kru} T={T} /></>} />
      )) : nothingRow(T.noRows)}>
      <thead>
        <tr>
          <Th label={T.colBrigadir} k="name" sort={sort} onSort={onSort} />
          <Th label={T.colShift} k="shift" sort={sort} onSort={onSort} align="center" />
          <Th label={T.colCells} k="cells" sort={sort} onSort={onSort} align="right" hint={T.hKrCells} />
          <Th label={T.colAudited} k="audited" sort={sort} onSort={onSort} align="right" />
          <Th label={T.colAudits} k="audits" sort={sort} onSort={onSort} align="right" />
          <Th label={T.colKruPct} k="pct" sort={sort} onSort={onSort} align="right" hint={T.hKruPct} />
          <Th label={T.colVerdict} k="verdict" sort={sort} onSort={onSort} align="center" />
        </tr>
      </thead>
      <tbody>
        {list.length === 0 ? <EmptyRow cols={7} text={T.noRows} /> : list.map((x) => (
          <tr key={x.key} className="cursor-pointer" onClick={() => onOpen(x, "kru")}>
            <td className="px-3 py-2 max-w-[320px]"><NameCell x={x} T={T} tl={tl} /></td>
            <td className="px-3 py-2 text-center" style={MUTED}>{shiftOf(x, T)}</td>
            <td className="px-3 py-2 text-right tabular-nums">{n0(x.kru.cells)}</td>
            <td className="px-3 py-2 text-right tabular-nums">{n0(x.kru.audited)}</td>
            <td className="px-3 py-2 text-right tabular-nums">{n0(x.kru.audits)}</td>
            <td className="px-3 py-2 text-right tabular-nums font-semibold"
              title={x.kru.value != null ? undefined : x.kru.cells ? T.krNoneAudited : T.krNoCells}>{pct1(x.kru.value)}</td>
            <td className="px-3 py-1.5 text-center"><Verdict x={x.kru} T={T} /></td>
          </tr>
        ))}
      </tbody>
    </TableCard>
  );

  return (
    <>
      <Summary value={n0(passed)} label={fill(T.krSum, { of: n0(judged) })}
        meta={[
          ruleTextOf(data?.rule, "kru", T),
          monthMeta(data, T),
          src.read_at ? fill(T.krRead, { at: dmHm(src.read_at) }) : null,
        ]}
        actions={<RulesButton label={T.rulesBtn} onClick={onRules} />} />
      {card}
    </>
  );
}

// ── the two places left for what the platform has no source for ─────────────

const PH = {
  mentoring: { Icon: GraduationCap, text: "phMentoring", rule: "phRuleMentoring" },
  payout: { Icon: Wallet, text: "phPayout", rule: null },
};

export function PlaceholderTab({ T, kind, data }) {
  const p = PH[kind];
  const r = data?.rule?.[kind];
  return (
    <div className="flex flex-col items-center text-center gap-2.5 px-4 py-14 max-w-xl mx-auto">
      <p.Icon size={28} style={{ color: "var(--text-4)" }} aria-hidden />
      <h2 className="text-base font-semibold mt-1" style={{ color: "var(--text-1)" }}>{fill(T.phTitle, { kpi: T.kpi[kind] })}</h2>
      <p className="text-sm leading-relaxed" style={{ color: "var(--text-2)" }}>{T[p.text]}</p>
      {p.rule && r && (
        <p className="text-xs tabular-nums leading-relaxed" style={{ color: "var(--text-3)" }}>
          {fill(T.phRule, { rule: fill(T[p.rule], { min: r.min }) })}
        </p>
      )}
      <p className="text-xs leading-relaxed" style={{ color: "var(--text-3)" }}>{T.phBoard}</p>
    </div>
  );
}
