// «Mening KPI» — a leader's own results on /leaders-kpi (2026-11-30, the
// operator: «design one page for the leaders to see only their own results»;
// shift managers, top managers and admins open the same view of one cell from
// the board's opened row, «Lider sahifasi»).
//
// Concept: where do I stand, and which KPI is costing me points while the month
// can still be turned — the total drawn as the five KPIs' points (each in its
// own hue), the places beside it, then the five KPIs worst first, each against
// the plant's average and opening its own working. Every figure is the board's
// (`GET /api/leaders-kpi/me`, read off the whole board): nothing is computed
// here, and nothing about another cell reaches this page.
import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ArrowLeft, ChevronRight, Trophy } from "lucide-react";
import Layout from "../layout/Layout";
import Button from "../ui/Button";
import DayStepper from "../ui/DayStepper";
import EmptyState from "../ui/EmptyState";
import ProfileAvatar from "../ui/ProfileAvatar";
import SegmentedToggle from "../ui/SegmentedToggle";
import { Meter, SplitBar, SplitLegend } from "../ui/Meter";
import { SkeletonBlock } from "../ui/Skeleton";
import { useToast } from "../ui/Toast";
import { useLang } from "../../context/LangContext";
import { useAuth } from "../../context/AuthContext";
import { useTheme } from "../../context/ThemeContext";
import { useTranslit } from "../../utils/transliterate";
import { usePersistentState } from "../../hooks/usePersistentState";
import { usePageAccess } from "../../hooks/usePageAccess";
import { useCapabilities } from "../../hooks/useCapabilities";
import { canAccessPage } from "../../config/pages";
import { TONE_HEX } from "../../utils/statusBands";
import api from "../../utils/api";
import { TXT, fill } from "../../pages/leadersKpiText";
import { TXT as TXT_T } from "../../pages/turnoverText";
import { TXT as TXT_F } from "../../pages/foreignObjectsText";
import TurnoverExplain from "../turnover/TurnoverExplain";
import ForeignExplain from "../foreign/ForeignExplain";
import AuditExplain from "./AuditExplain";
import ComplianceExplain from "./ComplianceExplain";
import KpiRulesModal from "./KpiRulesModal";
import { ConcernsCellModal, ConcernDetailModal } from "./ConcernsPieces";
import { Delta, RulesButton } from "./KpiBits";
import {
  KPI_FROM, KPI_HUE, KPI_KEYS, MAX_POINTS, comparable, figureOf, fracTone, isLive, kpiOpenMonth,
  maxPts, maxScore, medalOf, monthLabel, pointsOf, scoreOf, todayISO,
} from "./kpiUtil";

const lastDayOf = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;
};

// The places: the overall one — across all plants, the ranking's own number
// (the operator, 2026-11-30: «per plant seems not professional») — first and
// largest; then the plant's (only where more than one plant is ranked), the
// shift's and the unit's.
function Places({ row, prevRow, plantCount, T, theme }) {
  const p = row.places || {};
  const of = row.of || {};
  const medal = medalOf(p.all, theme);
  const move = prevRow?.places?.all != null && p.all != null ? prevRow.places.all - p.all : null;
  const rest = [...(plantCount > 1 ? ["plant"] : []), "shift", "unit"].filter((k) => p[k] != null);
  return (
    <div className="min-w-0 md:pl-8 md:border-l max-md:pt-5 max-md:border-t" style={{ borderColor: "var(--border)" }}>
      <div className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: "var(--text-3)" }}>{T.placeIn.all}</div>
      <div className="flex items-baseline gap-2.5 mt-2">
        <span className="text-[34px] font-semibold leading-none tabular-nums" style={{ color: medal || "var(--text-1)", letterSpacing: "-0.02em" }}>
          {fill(T.bdRank, { r: p.all })}
        </span>
        {move != null && <Delta d={move} size="sm" title={T.bdVsPrev} />}
      </div>
      <div className="text-xs mt-1.5" style={{ color: "var(--text-3)" }}>{fill(T.myOf, { n: of.all ?? "—" })}</div>
      {rest.length > 0 && (
        <dl className="mt-4 space-y-2">
          {rest.map((k) => (
            <div key={k} className="flex items-baseline justify-between gap-3 text-sm">
              <dt className="truncate min-w-0" style={{ color: "var(--text-2)" }}>{T.placeIn[k]}</dt>
              <dd className="flex items-baseline gap-1.5 flex-shrink-0 tabular-nums">
                <span className="font-semibold" style={{ color: medalOf(p[k], theme) || "var(--text-1)" }}>{fill(T.bdRank, { r: p[k] })}</span>
                <span className="text-xs" style={{ color: "var(--text-3)" }}>/ {of[k]}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

// One KPI: its name in its own hue's mark, the score against the plant's
// average, the month before, the figure in words — and its working on a press.
function KpiRow({ it, T, onOpen }) {
  const tone = fracTone(it.score, it.max);
  const ink = tone ? TONE_HEX[tone] : "var(--border-md)";
  const body = (
    <>
      <span aria-hidden className="w-1 self-stretch rounded-full flex-shrink-0" style={{ background: it.hue, opacity: it.live ? 1 : 0.35 }} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="text-[15px] font-semibold min-w-0" style={{ color: it.live ? "var(--text-1)" : "var(--text-3)" }}>{T.kpi[it.key]}</span>
          <span className="flex items-baseline gap-1.5 flex-shrink-0 tabular-nums">
            {it.delta != null && <Delta d={it.delta} size="sm" title={T.bdVsPrev} />}
            <span className="text-xl font-semibold leading-none" style={{ color: it.score == null ? "var(--text-4)" : "var(--text-1)" }}>{it.score ?? "—"}</span>
            <span className="text-xs" style={{ color: "var(--text-3)" }}>/ {it.max}</span>
          </span>
        </span>
        <span className="flex items-baseline justify-between gap-3 mt-1 text-xs">
          <span className="min-w-0" style={{ color: "var(--text-3)" }}>{it.figure}</span>
          <span className="flex-shrink-0 tabular-nums" style={{ color: "var(--text-3)" }}>
            {it.points == null ? T.myZeroPts : fill(T.myPts, { p: it.points.toFixed(2) })}
          </span>
        </span>
        {it.live && (
          <span className="block mt-3">
            <Meter value={it.score == null ? 0 : (it.score / it.max) * 100}
              target={it.avg == null ? null : (it.avg / it.max) * 100}
              targetLabel={it.avg == null ? null : fill(T.myAvg, { v: it.avg.toFixed(1) })}
              color={ink} height={6}
              label={`${T.kpi[it.key]}: ${it.score ?? "—"} / ${it.max}${it.avg == null ? "" : ` · ${fill(T.myAvg, { v: it.avg.toFixed(1) })}`}`} />
          </span>
        )}
      </span>
      {it.live && <ChevronRight size={16} className="flex-shrink-0" style={{ color: "var(--text-3)" }} aria-hidden />}
    </>
  );
  const cls = "w-full flex items-center gap-4 px-4 sm:px-5 py-4 text-left";
  if (!it.live) return <div className={cls}>{body}</div>;
  return (
    <button type="button" onClick={() => onOpen(it.key)} aria-label={`${T.cmSee}: ${T.kpi[it.key]}`}
      className={`${cls} outline-none transition-colors hover:bg-[var(--bg-inner)] focus-visible:bg-[var(--bg-inner)]`}>
      {body}
    </button>
  );
}

export default function MyKpi({ preview = null }) {
  const { t, lang } = useLang();
  const T = TXT[lang] || TXT.uz;
  const TT = TXT_T[lang] || TXT_T.uz;
  const TF = TXT_F[lang] || TXT_F.uz;
  const { tl, tx } = useTranslit();
  const { theme } = useTheme();
  const { auth } = useAuth();
  const { capPages, deniedPages } = useCapabilities();
  const { access } = usePageAccess();
  const mayConcerns = canAccessPage(auth?.role, "concerns", access, capPages, deniedPages);
  const navigate = useNavigate();
  const toast = useToast();
  const qc = useQueryClient();

  const [month, setMonth] = usePersistentState("lkpi.month", null);
  const ym = month && month >= KPI_FROM ? month : kpiOpenMonth();
  const [pick, setPick] = useState(null);
  const [ex, setEx] = useState(null);           // the KPI whose working is open
  const [detail, setDetail] = useState(null);   // one concern, opened from that working
  const [rulesOpen, setRulesOpen] = useState(false);

  const params = useMemo(() => ({ month: ym, ...(preview ? { cell: preview } : {}) }), [ym, preview]);
  const q = useQuery({
    queryKey: ["leaders-kpi-me", params],
    queryFn: () => api.get("/api/leaders-kpi/me", { params }).then((r) => r.data),
    placeholderData: keepPreviousData,
  });
  const data = q.data;

  // The page brings the figures up to date when it opens, as the board does
  // (`/recalc/auto` — the server skips it while one runs or every source read
  // well minutes ago), and swaps them in place when the run ends.
  const [watch, setWatch] = useState(0);      // when this page's run started; 0 = none
  const autoM = useMutation({
    mutationFn: () => api.post("/api/leaders-kpi/recalc/auto", { month: ym }).then((r) => r.data),
    onSuccess: (r) => { if (r?.running) setWatch(Date.now()); },
  });
  useEffect(() => { autoM.mutate(); }, [ym]); // eslint-disable-line react-hooks/exhaustive-deps
  const ended = (st) => !!st.data && !st.data.running && st.dataUpdatedAt > watch;
  const runQ = useQuery({
    queryKey: ["leaders-kpi-recalc"],
    queryFn: () => api.get("/api/leaders-kpi/recalc").then((r) => r.data),
    enabled: watch > 0, staleTime: 0,
    refetchInterval: (query) => (ended(query.state) ? false : 4000),
  });
  const done = watch > 0 && ended({ data: runQ.data, dataUpdatedAt: runQ.dataUpdatedAt });
  useEffect(() => {
    if (done) qc.invalidateQueries({ queryKey: ["leaders-kpi-me"] });
  }, [done, qc]);

  const rows = useMemo(() => data?.rows || [], [data]);
  const row = rows.find((r) => r.key === pick) || rows[0] || null;
  const rules = useMemo(() => data?.rules || {}, [data]);
  const prevRow = useMemo(() => (row && comparable(data?.prev, data)
    ? (data.prev.rows || []).find((r) => r.key === row.key) || null : null), [data, row]);
  const plant = row ? data?.plants?.[String(row.factory_id)] : null;

  // The five, the one that lost the most points first; a KPI with no score
  // this month after them, one not counted yet (compliance, until HR's figure
  // is in) last.
  const items = useMemo(() => {
    if (!row) return [];
    const list = KPI_KEYS.map((k) => {
      const live = isLive(data, k);
      const score = live ? scoreOf(row, k) : null;
      const before = prevRow && live ? scoreOf(prevRow, k) : null;
      const points = live ? pointsOf(row, k) : null;
      return {
        key: k, live, score, points, max: maxScore(rules, k), hue: KPI_HUE[k],
        lost: maxPts(rules[k]) - (points || 0),
        avg: live ? plant?.by_kpi?.[k]?.avg_score ?? null : null,
        delta: score != null && before != null ? score - before : null,
        // Compliance waits on HR's figure; any other KPI not counted is simply
        // not counted yet (the audit while its source cannot be read).
        figure: live ? figureOf(row, k, T) : k === "compliance" ? T.myHrPending : T.bdNotLive,
      };
    });
    const rank = (it) => (!it.live ? 2 : it.score == null ? 1 : 0);
    return list.sort((a, b) => rank(a) - rank(b) || b.lost - a.lost);
  }, [row, prevRow, plant, data, rules, T]);

  const parts = items.filter((it) => it.live && it.points > 0)
    .map((it) => ({ key: it.key, label: T.tabs[it.key], value: it.points, color: it.hue, text: it.points.toFixed(2) }));
  const dTotal = row && prevRow ? row.total - prevRow.total : null;

  // ── a KPI's own working, for this cell only ─────────────────────────────
  const exItem = useMemo(() => {
    if (!ex || !row || !data) return null;
    const own = (half) => (data[half]?.ranking || []).find((x) => x.key === row.key);
    const base = { key: row.key, id: row.id, code: row.code, owner: row.owner, brigadir: row.brigadir };
    if (ex === "turnover") return own("turnover") || { ...base, ...(row.turnover || {}) };
    if (ex === "foreign") return own("foreign") || { ...base, ...(row.foreign || {}) };
    if (ex === "compliance") return own("compliance") || { ...base, ...(row.compliance || {}) };
    return row;
  }, [ex, row, data]);
  const exTitle = row ? `${row.code} · ${row.owner ? tl(row.owner) : "—"}` : "";
  const exSub = row ? [row.brigadir ? tl(row.brigadir) : "", monthLabel(ym, t)].filter(Boolean).join(" · ") : "";
  const listParams = useMemo(() => ({ date_from: `${ym}-01`, date_to: lastDayOf(ym) }), [ym]);

  // ── the page ────────────────────────────────────────────────────────────
  const toolbar = (
    <div className="flex items-center gap-2 mb-4 flex-wrap">
      {preview && (
        <Button size="lg" variant="secondary" icon={<ArrowLeft size={15} />} onClick={() => navigate("/leaders-kpi")}>
          <span className="max-sm:hidden">{T.myBack}</span>
        </Button>
      )}
      <DayStepper month value={`${ym}-01`} onChange={(iso) => setMonth(String(iso).slice(0, 7))}
        min={`${KPI_FROM}-01`} max={todayISO()} />
      {rows.length > 1 && (
        <SegmentedToggle value={row?.key} onChange={setPick} ariaLabel={T.colCell}
          options={rows.map((r) => [r.key, r.code])} />
      )}
      <span className="ml-auto"><RulesButton label={T.rulesBtn} onClick={() => setRulesOpen(true)} /></span>
    </div>
  );

  let body;
  if (q.isLoading && !data) {
    body = (
      <>
        <SkeletonBlock className="h-[232px] w-full rounded-2xl mb-4" />
        <SkeletonBlock className="h-[420px] w-full rounded-2xl" />
      </>
    );
  } else if (q.isError && !data) {
    body = (
      <EmptyState tone="danger" icon={AlertTriangle} title={T.loadFailed} message={T.loadFailedMsg} showUploadLink={false}
        action={<Button variant="secondary" onClick={() => q.refetch()}>{T.retry}</Button>} />
    );
  } else if (data && (data.state === "before" || data.state === "future")) {
    body = <EmptyState icon={Trophy} title={monthLabel(ym, t)} message={T.future} showUploadLink={false} />;
  } else if (data && !row) {
    body = preview
      ? <EmptyState icon={Trophy} title={T.myCellNone} message={monthLabel(ym, t)} showUploadLink={false} />
      : <EmptyState icon={Trophy} title={T.myNoneTitle} message={T.myNoneMsg} showUploadLink={false} />;
  } else if (row) {
    const owner = row.owner ? tl(row.owner) : "—";
    body = (
      <>
        <section className="rounded-2xl p-5 sm:p-6 grid gap-6 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] mb-4"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <div className="min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              <ProfileAvatar name={owner} colorKey={row.owner || ""} profileKey={row.owner_key} photoVer={row.photo_ver} size={40} />
              <div className="min-w-0">
                <div className="text-[15px] font-semibold truncate" style={{ color: "var(--text-1)" }}>{owner}</div>
                <div className="text-xs truncate mt-0.5" style={{ color: "var(--text-3)" }}>
                  {[row.code, row.brigadir ? tl(row.brigadir) : null].filter(Boolean).join(" · ")}
                </div>
              </div>
            </div>
            <div className="mt-6 text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: "var(--text-3)" }}>
              {T.myTotal}{data.state === "open" && <span className="normal-case tracking-normal font-normal"> · {T.notOver}</span>}
            </div>
            <div className="flex items-baseline gap-2 mt-2">
              <span className="text-[44px] font-semibold leading-none tabular-nums" style={{ color: "var(--text-1)", letterSpacing: "-0.03em" }}>
                {Number(row.total).toFixed(2)}
              </span>
              <span className="text-base" style={{ color: "var(--text-3)" }}>/ {MAX_POINTS}</span>
              {dTotal != null && <Delta d={dTotal} digits={2} size="sm" title={T.bdVsPrev} />}
            </div>
            <div className="mt-4">
              <SplitBar height={10}
                parts={[...parts, { key: "rest", label: "", value: Math.max(0, MAX_POINTS - row.total), color: "transparent" }]}
                label={`${T.myTotal}: ${Number(row.total).toFixed(2)} / ${MAX_POINTS} — ${parts.map((p) => `${p.label} ${p.text}`).join(", ")}`} />
            </div>
            {parts.length > 0 && <SplitLegend parts={parts} className="mt-3" />}
          </div>
          <Places row={row} prevRow={prevRow} plantCount={data.plant_count || 1} T={T} theme={theme} />
        </section>

        <section className="rounded-2xl overflow-hidden divide-y" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", borderColor: "var(--border)" }}>
          {items.map((it) => (
            <div key={it.key} style={{ borderColor: "var(--border)" }}>
              <KpiRow it={it} T={T} onOpen={setEx} />
            </div>
          ))}
        </section>
      </>
    );
  }

  return (
    <Layout title={preview ? T.bdLeaderView : T.myTitle}>
      <div className="max-w-4xl mx-auto">
        {toolbar}
        {body}
      </div>

      {ex === "turnover" && exItem && data?.turnover && (
        <TurnoverExplain open onClose={() => setEx(null)} item={exItem} kind="cell" data={data.turnover}
          T={TT} tl={tl} tx={tx} title={exTitle} subtitle={exSub} />
      )}
      {ex === "foreign" && exItem && data?.foreign && (
        <ForeignExplain open onClose={() => setEx(null)} item={exItem} data={data.foreign}
          T={TF} tx={tx} title={exTitle} subtitle={exSub} />
      )}
      {ex === "compliance" && exItem && data?.compliance && (
        <ComplianceExplain open onClose={() => setEx(null)} item={exItem} data={data.compliance} ym={ym}
          T={T} tl={tl} tx={tx} title={exTitle} subtitle={exSub} />
      )}
      {ex === "audit" && exItem && data && (
        <AuditExplain open onClose={() => setEx(null)} item={exItem} data={data}
          T={T} tx={tx} title={exTitle} subtitle={exSub} />
      )}
      {ex === "concerns" && exItem && data && (
        <ConcernsCellModal T={T} tl={tl} row={exItem} data={data} listParams={listParams}
          onClose={() => setEx(null)} onOpenConcern={setDetail} />
      )}
      {detail && (
        <ConcernDetailModal T={T} t={t} tl={tl} detail={detail} zIndex={70} onClose={() => setDetail(null)}
          mayConcerns={mayConcerns} onOpenPage={(d) => navigate(`/concerns?open=${d.id}`)} />
      )}
      {rulesOpen && <KpiRulesModal open onClose={() => setRulesOpen(false)} data={data} T={T} />}
      {toast.node}
    </Layout>
  );
}
