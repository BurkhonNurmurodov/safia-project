// «Brigadirlar KPI» — the tabs. Every figure is the board payload's own
// (`services/brigadirs_kpi.py`); nothing here re-derives one, it only filters
// and orders what it shows. Each tab reads the leaders' KPI way: ONE summary,
// then ONE card, and folded under it whatever the month could not count.
import { BadgeCheck, ClipboardList, GraduationCap, Wallet } from "lucide-react";
import EmptyState from "../ui/EmptyState";
import TableCard, { Th } from "../ui/DataTable";
import { fill } from "../../pages/brigadirsKpiText";
import { Count, EmptyRow, MobileRow, Notes, RulesButton, Summary, VerdictChip } from "../kpi/KpiBits";
import { notesOf, ruleTextOf } from "./bkpiUtil";
import { dmHm, n0, pct1, sortRows } from "../kpi/kpiUtil";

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

function monthMeta(data, T) {
  return data?.state === "open" ? T.notOver : null;
}

// ── turnover ─────────────────────────────────────────────────────────────────

export function TurnoverTab({ T, tl, data, rows, sort, onSort, onOpen, onRules }) {
  const tv = data?.turnover || {};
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
      <TableCard title={T.tvTitle} right={<Count>{n0(list.length)}</Count>}
        footer={notes.length ? <Notes notes={notes} label={fill(T.notesN, { n: notes.length })} /> : null}
        mobile={list.length ? list.map((x) => (
          <MobileRow key={x.key} onClick={() => onOpen(x, "turnover")}
            title={tl(x.name || "—")} sub={subOf(x, T)}
            foot={`${T.colWorking} ${n0(x.turnover.working)} · ${T.colLeft} ${n0(x.turnover.left)}`}
            right={<><span className="text-sm font-semibold tabular-nums">{pct1(x.turnover.value)}</span><Verdict x={x.turnover} T={T} /></>} />
        )) : <p className="px-4 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>{T.noRows}</p>}>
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
              <td className="px-3 py-2 text-center" style={{ color: "var(--text-2)" }}>{shiftOf(x, T)}</td>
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
    </>
  );
}

// ── OKK ──────────────────────────────────────────────────────────────────────

export function OkkTab({ T, tl, data, rows, sort, onSort, onOpen, onRules }) {
  const list = sortRows(rows, sort, (x, k) => ({
    name: tl(x.name || ""), shift: x.shift, total: x.okk?.total, done: x.okk?.done,
    unresolved: x.okk?.unresolved, repeat: x.okk?.repeat, pct: x.okk?.pct,
    verdict: x.okk?.pass == null ? -1 : x.okk.pass ? 1 : 0,
  })[k]);
  const passed = list.filter((x) => x.okk?.pass).length;
  const notes = notesOf(data, T);
  return (
    <>
      <Summary value={n0(passed)} label={fill(T.okkSum, { of: n0(list.length) })}
        meta={[
          ruleTextOf(data?.rule, "okk", T),
          monthMeta(data, T),
          data?.quality_sync?.at && fill(T.qualityAt, { at: dmHm(data.quality_sync.at) }),
        ]}
        actions={<RulesButton label={T.rulesBtn} onClick={onRules} />} />
      <TableCard title={T.okkTitle} right={<Count>{n0(list.length)}</Count>}
        footer={notes.length ? <Notes notes={notes} label={fill(T.notesN, { n: notes.length })} /> : null}
        mobile={list.length ? list.map((x) => (
          <MobileRow key={x.key} onClick={() => onOpen(x, "okk")}
            title={tl(x.name || "—")} sub={subOf(x, T)}
            foot={fill(T.countsLine, { t: x.okk.total, d: x.okk.done, u: x.okk.unresolved, r: x.okk.repeat })}
            right={<><span className="text-sm font-semibold tabular-nums">{pct1(x.okk.pct)}</span><Verdict x={x.okk} T={T} /></>} />
        )) : <p className="px-4 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>{T.noRows}</p>}>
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
              <td className="px-3 py-2 text-center" style={{ color: "var(--text-2)" }}>{shiftOf(x, T)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{n0(x.okk.total)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{n0(x.okk.done)}</td>
              <td className="px-3 py-2 text-right tabular-nums" style={{ color: x.okk.unresolved ? "var(--status-bad)" : undefined }}>{n0(x.okk.unresolved)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{n0(x.okk.repeat)}</td>
              <td className="px-3 py-2 text-right tabular-nums font-semibold"
                title={x.okk.pct == null ? T.noRecords : undefined}>{pct1(x.okk.pct)}</td>
              <td className="px-3 py-1.5 text-center"><Verdict x={x.okk} T={T} /></td>
            </tr>
          ))}
        </tbody>
      </TableCard>
    </>
  );
}

// ── KRU ──────────────────────────────────────────────────────────────────────

export function KruTab({ T, tl, data, rows, sort, onSort, onOpen, onRules }) {
  const src = data?.kru?.source || {};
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
  const notes = notesOf(data, T);
  return (
    <>
      <Summary value={n0(passed)} label={fill(T.krSum, { of: n0(list.length) })}
        meta={[
          ruleTextOf(data?.rule, "kru", T),
          monthMeta(data, T),
          src.read_at ? fill(T.krRead, { at: dmHm(src.read_at) }) : null,
        ]}
        actions={<RulesButton label={T.rulesBtn} onClick={onRules} />} />
      <TableCard title={T.krTitle} right={<Count>{n0(list.length)}</Count>}
        footer={notes.length ? <Notes notes={notes} label={fill(T.notesN, { n: notes.length })} /> : null}
        mobile={list.length ? list.map((x) => (
          <MobileRow key={x.key} onClick={() => onOpen(x, "kru")}
            title={tl(x.name || "—")} sub={subOf(x, T)}
            foot={fill(T.bdKrFacts, { c: n0(x.kru.cells), a: n0(x.kru.audited), n: n0(x.kru.audits) })}
            right={<><span className="text-sm font-semibold tabular-nums">{pct1(x.kru.value)}</span><Verdict x={x.kru} T={T} /></>} />
        )) : <p className="px-4 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>{T.noRows}</p>}>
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
              <td className="px-3 py-2 text-center" style={{ color: "var(--text-2)" }}>{shiftOf(x, T)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{n0(x.kru.cells)}</td>
              <td className="px-3 py-2 text-right tabular-nums"
                style={{ color: x.kru.audited < x.kru.cells ? "var(--status-bad)" : undefined }}>{n0(x.kru.audited)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{n0(x.kru.audits)}</td>
              <td className="px-3 py-2 text-right tabular-nums font-semibold"
                title={x.kru.value == null ? T.krNoCells : undefined}>{pct1(x.kru.value)}</td>
              <td className="px-3 py-1.5 text-center"><Verdict x={x.kru} T={T} /></td>
            </tr>
          ))}
        </tbody>
      </TableCard>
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

