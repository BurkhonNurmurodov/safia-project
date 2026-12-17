// «Uskunalar tozaligi» · «Sozlash» — every machine registered with TWO sets of
// three photos: clean, and not clean (2026-12-16, the operator: «To set up
// every equipment, first Automation Specialists must upload 3 images of the
// equipment…», then the same day «To set up equipments they upload 3 clean and
// 3 unclean images per equipment»). Held by `equipment.setup` (the
// «Automation Specialist» special role) and the admins.
//
// Insight: a specialist walks the floor machine by machine and must know which
// machines still keep their people from owing photos — and why.
// Concept: the machines not set up first, each a row saying where each SET
// stands (not taken · being read · rejected · accepted) and, per shift,
// whether its person now owes photos or what that shift still lacks (a person,
// its round times). A row opens the machine: a toggle between its two sets,
// each with its photos in force, the last attempt with the AI's reason when it
// was refused, and the same three-frame camera form a daily sending uses. The
// sets are sent apart, in either order; a set in force stays until a new one
// of its kind is ACCEPTED. The AI reads a set in seconds; the list is read
// again every few seconds while one is being read (services/equipment_setup.py).
import { useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { CircleCheck, CircleDashed, CircleX, Clock, Loader2, ShieldCheck } from "lucide-react";
import KPICard from "../../components/ui/KPICard";
import { Meter } from "../../components/ui/Meter";
import Modal from "../../components/ui/Modal";
import Button from "../../components/ui/Button";
import SegmentedToggle from "../../components/ui/SegmentedToggle";
import TableCard, { Th, EmptyRow } from "../../components/ui/DataTable";
import SearchInput from "../../components/ui/SearchInput";
import Pagination from "../../components/ui/Pagination";
import CellLink from "../../components/ui/CellLink";
import EmptyState from "../../components/ui/EmptyState";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { FilterPanel, PickFilter } from "../../components/ui/ColumnFilter";
import { useFactorySection, useFactoryIn } from "../../components/ui/FactorySelect";
import { inFactory } from "../../context/FactoryContext";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { latinFold } from "../../utils/latinCode";
import api from "../../utils/api";
import { fill } from "./ecText";
import { ServerPhotos } from "./parts";
import { ShotForm } from "./MyMachines";
import { dayTime, useWhere, verdictWords } from "./ecUtil";

const KEY = ["equipment-clean-setup"];
const NONE = "none";
const PAGE = 50;
const unitOf = (r) => (r.unit == null ? NONE : String(r.unit));
const KINDS = ["clean", "dirty"];
const setOf = (r, k) => r.sets?.[k] || {};
// where one set stands: the attempt being read or refused after the one in
// force speaks first
const stateOf = (set) => {
  if (set?.last?.status === "pending") return "pending";
  if (set?.now) return "ok";
  return set?.last?.status === "rejected" ? "rejected" : "none";
};
const STATE = {
  none:     { ink: "var(--text-3)",     Icon: CircleDashed },
  pending:  { ink: "var(--kpi-blue)",   Icon: Loader2, spin: true },
  rejected: { ink: "var(--status-bad)", Icon: CircleX },
  ok:       { ink: "var(--status-ok)",  Icon: CircleCheck },
};
// set up = both sets in force
const isSet = (r) => KINDS.every((k) => setOf(r, k).now);
const reading = (r) => KINDS.some((k) => setOf(r, k).last?.status === "pending");
// the list's order: what still needs a specialist first (a machine ranks by
// its worse set) — and among those, the machines somebody is already named to
// (their person waits on them)
const RANK = { rejected: 0, none: 1, pending: 2, ok: 3 };
const rankOf = (r) => Math.min(...KINDS.map((k) => RANK[stateOf(setOf(r, k))]));
const named = (r) => ["1", "2"].some((s) => r.shifts?.[s]?.person);
// the newest word of either set: who sent it and when
const latest = (r) => KINDS.flatMap((k) => [setOf(r, k).now, setOf(r, k).last]).filter(Boolean)
  .sort((a, b) => String(b.judged_at || b.at).localeCompare(String(a.judged_at || a.at)))[0];
const coll = new Intl.Collator(undefined, { numeric: true });

export default function Setup({ T, lead, toast }) {
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const qc = useQueryClient();
  const where = useWhere();
  const S = T.st;
  const factorySection = useFactorySection();
  const factory = useFactoryIn();
  const [params] = useSearchParams();
  const [unitSel, setUnit] = useState("");
  const [show, setShow] = useState("todo");
  const [search, setSearch] = useState("");
  // a DM about one machine opens it (`?tab=setup&m=<id>`), once
  const [openId, setOpenId] = useState(() => (params.get("m") ? Number(params.get("m")) : null));
  const { data, isPending } = useQuery({
    queryKey: KEY,
    queryFn: () => api.get("/api/equipment-clean/setup").then((r) => r.data),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.rows?.some(reading) ? 4000 : 60_000),
  });
  const all = useMemo(() => data?.rows || [], [data]);
  const photos = data?.photos || 3;

  const inPlant = useMemo(() => all.filter((r) => r.factory == null || inFactory(factory, r.factory)), [all, factory]);
  const unitOpts = useMemo(() => {
    const seen = new Map();
    for (const r of inPlant) seen.set(unitOf(r), r.unit == null ? T.noUnit : tl(r.brigadir || "") || T.noUnit);
    return [...seen].sort((a, b) => (a[0] === NONE) - (b[0] === NONE) || a[1].localeCompare(b[1]))
      .map(([value, label]) => ({ value, label }));
  }, [inPlant, tl, T]);
  const unit = unitOpts.some((o) => o.value === unitSel) ? unitSel : "";
  const scoped = useMemo(() => inPlant.filter((r) => !unit || unitOf(r) === unit), [inPlant, unit]);
  const setCount = scoped.filter(isSet).length;
  const owing = scoped.reduce((a, r) => a + ["1", "2"].filter((s) => r.shifts?.[s]?.since).length, 0);
  const rows = useMemo(() => {
    const q = latinFold(search.trim());
    return scoped
      .filter((r) => show === "all" || (show === "ok" ? isSet(r) : !isSet(r)))
      .filter((r) => !q || latinFold([tx(r.name), r.inv, r.serial, ...(r.cells || []).map((c) => c.code)].join(" ")).includes(q))
      .sort((a, b) => rankOf(a) - rankOf(b) || named(b) - named(a) || coll.compare(tx(a.name), tx(b.name)));
  }, [scoped, show, search, tx]);

  const fkey = JSON.stringify([factory, unit, show, search]);
  const [pageAt, setPageAt] = useState({ at: fkey, v: 1 });
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE));
  const page = Math.min(pageAt.at === fkey ? pageAt.v : 1, pageCount);
  const pageRows = rows.slice((page - 1) * PAGE, page * PAGE);
  // a machine the list does not hold (out of reach, removed) opens nothing
  const opened = openId != null ? all.find((r) => r.id === openId) : null;

  const sections = [
    ...(factorySection ? [factorySection] : []),
    {
      key: "unit", icon: ShieldCheck, label: T.fUnit, pinned: true,
      active: unit !== "", display: unitOpts.find((o) => o.value === unit)?.label || "",
      onClear: () => setUnit(""),
      render: ({ close } = {}) => (
        <PickFilter searchable close={close} value={unit} onChange={setUnit}
          opts={[{ value: "", label: t("filter.all") }, ...unitOpts]} />
      ),
    },
  ];

  const stateTag = (r, kind) => <SetTag state={stateOf(setOf(r, kind))} S={S} />;
  // one shift: its person and what keeps them from owing — or since when they do
  const shiftCell = (r, s) => {
    const sh = r.shifts?.[s] || {};
    if (!sh.person) return <span style={{ color: "var(--text-4)" }}>—</span>;
    const name = tl(sh.person);
    let mark;
    let note;
    if (sh.since) {
      note = fill(S.owesFrom, { t: dayTime(sh.since, t) });
      mark = <CircleCheck size={13} className="flex-shrink-0" style={{ color: "var(--status-ok)" }} aria-label={note} />;
    } else if (sh.needs?.includes("times")) {
      note = S.noTimes;
      mark = <span className="flex-shrink-0 text-[11px]" style={{ color: "var(--status-warn)" }}>{S.noTimes}</span>;
    } else {
      note = S.waitPhotos;
      mark = <Clock size={13} className="flex-shrink-0" style={{ color: "var(--text-3)" }} aria-label={note} />;
    }
    return (
      <span className="flex items-center gap-1.5 min-w-0" title={`${name} · ${note}`}>
        <span className="truncate min-w-0">{name}</span>
        {mark}
      </span>
    );
  };
  const byCell = (r) => {
    const s = latest(r);
    return s?.by ? fill(S.byAt, { name: tl(s.by), t: dayTime(s.judged_at || s.at, t) }) : "";
  };

  const emptyText = <span className="text-sm" style={{ color: "var(--text-3)" }}>{all.length ? T.noMatch : S.none}</span>;
  const mobile = (
    <div className="grid gap-3">
      {!rows.length && !isPending && (
        <div className="rounded-2xl py-10 text-center" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>{emptyText}</div>
      )}
      {pageRows.map((r) => (
        <button key={r.id} type="button" onClick={() => setOpenId(r.id)}
          className="text-left rounded-2xl p-4 min-w-0" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <div className="text-[15px] font-medium leading-snug min-w-0" style={{ color: "var(--text-1)" }}>{tx(r.name)}</div>
          <div className="mt-0.5 text-xs" style={{ color: "var(--text-3)" }}>{where(r, { link: false })}</div>
          <div className="mt-3 space-y-1.5 text-[13px]" style={{ color: "var(--text-1)" }}>
            {KINDS.map((k) => (
              <div key={k} className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-2">
                <span className="text-xs" style={{ color: "var(--text-3)" }}>{S.kind[k]}</span>
                {stateTag(r, k)}
              </div>
            ))}
            {["1", "2"].map((s) => (
              <div key={s} className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-2">
                <span className="text-xs" style={{ color: "var(--text-3)" }}>{S.col[`s${s}`]}</span>
                {shiftCell(r, s)}
              </div>
            ))}
          </div>
        </button>
      ))}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {lead}
        <FilterPanel sections={sections} />
      </div>

      {isPending ? (
        <SkeletonBlock className="h-[112px] w-full rounded-xl" />
      ) : (
        <KPICard size="lg" label={S.kSet} value={setCount} unit={fill(T.kOf, { n: scoped.length })}
          valueColor={scoped.length && setCount === scoped.length ? "var(--status-ok)" : "var(--text-1)"}
          sub={fill(S.kOwing, { n: owing })}>
          <Meter value={scoped.length ? Math.round((setCount * 100) / scoped.length) : 0} color="#22c55e" height={8}
            label={`${setCount} / ${scoped.length}`} />
        </KPICard>
      )}

      {!isPending && !all.length ? (
        <div className="rounded-2xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <EmptyState title={S.none} message="" showUploadLink={false} height="h-56" />
        </div>
      ) : (
        <>
          <TableCard fixed minWidth={1060} mobileUntil="md" mobile={mobile} mobileCards
            title={T.machines} right={<span className="tabular-nums">{rows.length}</span>}
            toolbar={
              <>
                <SegmentedToggle value={show} onChange={setShow}
                  options={[["todo", S.show.todo], ["ok", S.show.ok], ["all", S.show.all]]} />
                <SearchInput value={search} onChange={setSearch} placeholder={T.search}
                  className="max-md:w-full md:flex-1 md:min-w-[12rem] md:max-w-[22rem]" />
              </>
            }>
            <thead>
              <tr>
                <Th label={S.kind.clean} cls="w-[11%]" />
                <Th label={S.kind.dirty} cls="w-[11%]" />
                <Th label={S.col.name} cls="w-[20%]" />
                <Th label={S.col.inv} cls="w-[8%]" />
                <Th label={S.col.cell} cls="w-[8%]" />
                <Th label={S.col.s1} cls="w-[15%]" />
                <Th label={S.col.s2} cls="w-[15%]" />
                <Th label={S.col.by} cls="w-[12%]" />
              </tr>
            </thead>
            <tbody>
              {isPending && [0, 1, 2, 3].map((i) => (
                <tr key={i}><td colSpan={8} className="px-3 py-2"><SkeletonBlock className="h-5 w-full" /></td></tr>
              ))}
              {!isPending && rows.length === 0 && <EmptyRow colSpan={8}>{emptyText}</EmptyRow>}
              {pageRows.map((r) => (
                <tr key={r.id} className="cursor-pointer" onClick={() => setOpenId(r.id)}>
                  <td className="px-3 py-2">{stateTag(r, "clean")}</td>
                  <td className="px-3 py-2">{stateTag(r, "dirty")}</td>
                  <td className="px-3 py-2">
                    <button type="button" title={tx(r.name)} onClick={(e) => { e.stopPropagation(); setOpenId(r.id); }}
                      className="block w-full truncate text-left text-[13px] font-medium" style={{ color: "var(--text-1)" }}>
                      {tx(r.name)}
                    </button>
                  </td>
                  <td className="px-3 py-2 truncate font-mono text-[12px]" style={{ color: r.inv ? "var(--text-2)" : "var(--text-4)" }}>{r.inv || "—"}</td>
                  <td className="px-3 py-2 truncate font-mono text-[12px] font-semibold">
                    {r.cells?.length
                      ? r.cells.map((c, k) => <span key={c.code}>{k > 0 && ", "}<CellLink id={c.id}>{c.code}</CellLink></span>)
                      : <span style={{ color: "var(--text-4)" }}>—</span>}
                  </td>
                  <td className="px-3 py-2 text-[13px]" style={{ color: "var(--text-1)" }}>{shiftCell(r, "1")}</td>
                  <td className="px-3 py-2 text-[13px]" style={{ color: "var(--text-1)" }}>{shiftCell(r, "2")}</td>
                  <td className="px-3 py-2 truncate text-[12px]" style={{ color: "var(--text-2)" }} title={byCell(r)}>
                    {byCell(r) || <span style={{ color: "var(--text-4)" }}>—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableCard>
          <Pagination page={page} pageCount={pageCount} total={rows.length} pageSize={PAGE}
            onPage={(v) => setPageAt({ at: fkey, v })} />
        </>
      )}

      {opened && (
        <SetupDialog row={opened} photos={photos} T={T} toast={toast} onClose={() => setOpenId(null)}
          onSent={() => qc.invalidateQueries({ queryKey: KEY })} />
      )}
    </div>
  );
}

// One set's state, as a coloured word with its glyph.
function SetTag({ state, S }) {
  const s = STATE[state];
  const { Icon } = s;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium" style={{ color: s.ink }}>
      <Icon size={14} className={`flex-shrink-0 ${s.spin ? "animate-spin" : ""}`} aria-hidden />
      {S.setState[state]}
    </span>
  );
}

// ── one machine: its two sets, each with its photos, last attempt, camera ────
function SetupDialog({ row, photos, T, toast, onClose, onSent }) {
  const where = useWhere();
  const { tx } = useTranslit();
  const S = T.st;
  // opens on the set that still needs a hand, else the clean one
  const [kind, setKind] = useState(() => KINDS.find((k) => stateOf(setOf(row, k)) !== "ok") || "clean");
  const name = tx(row.name);

  return (
    <Modal open onClose={onClose} title={name} maxWidth="max-w-xl"
      subtitle={where(row, { link: false })}>
      <div className="space-y-4">
        <p className="text-[13px] leading-snug" style={{ color: "var(--text-2)" }}>{S.intro}</p>
        <SegmentedToggle fill value={kind} onChange={setKind} asTabs
          options={KINDS.map((k) => {
            const st = STATE[stateOf(setOf(row, k))];
            const { Icon } = st;
            return {
              value: k, title: `${S.kind[k]} · ${S.setState[stateOf(setOf(row, k))]}`,
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <Icon size={14} className={st.spin ? "animate-spin" : ""} aria-hidden
                    style={kind === k ? undefined : { color: st.ink }} />
                  {S.kind[k]}
                </span>
              ),
            };
          })} />
        {/* both sets stay mounted, so three frames taken in one are not lost by
            a look at the other */}
        {KINDS.map((k) => (
          <div key={k} hidden={k !== kind}>
            <SetPanel row={row} kind={k} name={name} photos={photos} T={T} toast={toast} onSent={onSent} />
          </div>
        ))}
      </div>
    </Modal>
  );
}

function SetPanel({ row, kind, name, photos, T, toast, onSent }) {
  const { t, lang } = useLang();
  const { tl } = useTranslit();
  const S = T.st;
  const set = setOf(row, kind);
  const state = stateOf(set);
  const [again, setAgain] = useState(false);
  const now = set.now;
  const last = set.last;
  const showForm = state !== "pending" && (!now || again);

  return (
    <div className="space-y-4">
      {now && (
        <section>
          <div className="pb-2 flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{S.photos}</span>
            <span className="text-xs" style={{ color: "var(--text-3)" }}>
              {fill(S.byAt, { name: tl(now.by || ""), t: dayTime(now.judged_at || now.at, t) }).replace(/^ · /, "")}
            </span>
          </div>
          <ServerPhotos ids={now.photos} T={T} setup />
        </section>
      )}

      {last && (last.status === "pending" || last.status === "rejected") && (
        <Attempt setup={last} kind={kind} T={T} lang={lang} />
      )}

      {showForm ? (
        <section>
          {now && <div className="pb-2 text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{S.replace}</div>}
          <p className="text-[13px] leading-snug" style={{ color: "var(--text-2)" }}>{S.rule[kind]}</p>
          {now && <p className="mt-1 text-xs" style={{ color: "var(--text-3)" }}>{S.replaceNote}</p>}
          <ShotForm item={{ ...row, status: "todo", key: `setup:${row.id}:${kind}` }} name={name} photos={photos} T={T}
            url={`/api/equipment-clean/${row.id}/setup`} fields={{ kind }} upload
            toast={toast} onSent={() => { setAgain(false); onSent(); }} />
        </section>
      ) : now && state !== "pending" && (
        <Button variant="secondary" size="lg" className="w-full" onClick={() => setAgain(true)}>{S.replace}</Button>
      )}
    </div>
  );
}

// The attempt being read, or the one the AI refused — and why.
function Attempt({ setup, kind, T, lang }) {
  const S = T.st;
  if (setup.status === "pending") {
    return (
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0 flex items-start gap-2 text-[13px] leading-snug" style={{ color: "var(--kpi-blue)" }} role="status">
          <Loader2 size={16} className="animate-spin flex-shrink-0 mt-px" aria-hidden />
          <span>{setup.waiting ? T.waitingAi : S.checking}</span>
        </div>
        <div className="w-[132px] flex-shrink-0"><ServerPhotos ids={setup.photos} T={T} small setup /></div>
      </div>
    );
  }
  const { reason, findings, failed } = verdictWords(setup, T, lang);
  const flags = setup.verdict?.flags || [];
  const hint = failed ? T.aiFailed
    : flags.includes("mixed") ? S.hint.mixed
      : flags.includes("off_topic") ? S.hint.off_topic
        : flags.includes("not_dirty") ? S.hint.not_dirty
          : kind === "clean" && (flags.includes("dirty") || flags.includes("dirty_place")) ? S.hint.dirty
            : T.unclearHint;
  return (
    <div className="rounded-xl p-3" style={{ background: "color-mix(in srgb, #ef4444 9%, transparent)", border: "1px solid color-mix(in srgb, #ef4444 28%, transparent)" }}>
      <div className="flex items-start justify-between gap-3">
        <span className="pt-0.5 text-[13px] font-medium" style={{ color: "var(--status-bad)" }}>
          {S.last} · {S.setState.rejected}
        </span>
        {setup.photos?.length > 0 && (
          <div className="w-[120px] flex-shrink-0"><ServerPhotos ids={setup.photos} T={T} small setup /></div>
        )}
      </div>
      {reason && <p className="mt-2 text-[13px] leading-snug" style={{ color: "var(--text-1)" }}>{reason}</p>}
      {findings.length > 0 && kind === "clean" && (
        <ul className="mt-1.5 space-y-0.5 text-xs" style={{ color: "var(--text-2)" }}>
          {findings.map((f, i) => <li key={i} className="flex gap-1.5"><span aria-hidden>–</span><span>{f}</span></li>)}
        </ul>
      )}
      <p className="mt-2 text-xs font-medium" style={{ color: "var(--status-bad)" }}>{hint}</p>
    </div>
  );
}
