import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, UserRound, ListTree, MessageSquareText, Flag, Camera, KeyRound, CloudDownload, Layers, UserCog,
  LayoutGrid, CalendarDays, HelpCircle } from "lucide-react";
import Layout from "../components/layout/Layout";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import DateRangePicker, { localISO } from "../components/ui/DateRangePicker";
import { FilterPanel, OptsFilter, PickFilter } from "../components/ui/ColumnFilter";
import Button from "../components/ui/Button";
import Modal from "../components/ui/Modal";
import EmptyState from "../components/ui/EmptyState";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import KruRegister from "../components/kru/KruRegister";
import KruAnalysis from "../components/kru/KruAnalysis";
import { NO_FILTERS, fmtDay, placeLabel, unitLabel } from "../components/kru/kruUtil";
import { fmtAt } from "./admin/VerifixParity";
import api from "../utils/api";
import { dayParam } from "../utils/scopeLinks";
import { useAuth } from "../context/AuthContext";
import { useTranslit } from "../utils/transliterate";
import { useKruT, fill } from "./kruText";

/**
 * «KRU auditlari» — the KRU department's audits (docs/audits.md «KRU
 * auditlari», services/kru_audits.py).
 *
 * Insight: KRU scores a VISIT — it walks into a place, finds every minus and
 * gives the day one score — so the person running quality needs to see which
 * places keep scoring low and which minuses pull them down, without ever
 * reading a minus's printed score as its own.
 * Concept: the audit is the unit. «Tahlil» is built around the audit map —
 * each place a row, each audit a dot on its day in its score's colour, weakest
 * places first — and a dot opens that audit's minuses in «Ro'yxat». The
 * filters stand ABOVE the view tabs (the operator's ask): they set what both
 * views read.
 */

const VIEWS = ["list", "analysis"];

function monthStart() {
  const d = new Date();
  return localISO(new Date(d.getFullYear(), d.getMonth(), 1));
}

export default function KruAudits() {
  const T = useKruT();
  const { tx, tl } = useTranslit();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const isAdmin = useAuth()?.auth?.role === "admin";
  const { show: toast, node: toastNode } = useToast();
  const [params, setParams] = useSearchParams();
  const view = VIEWS.includes(params.get("v")) ? params.get("v") : "list";
  const setView = (v) => setParams((p) => { const n = new URLSearchParams(p); n.set("v", v); return n; }, { replace: true });

  const today = localISO(new Date());
  // A link may open it on a span and one unit (`kruAuditsLink` — «Smena
  // hisoboti»' «Audit · KRU», 2026-12-21): read once, as the first state.
  const linked = (() => {
    const a = dayParam(params, "from"), b = dayParam(params, "to");
    return a && b && a <= b ? [a, b] : null;
  })();
  const [dateFrom, setDateFrom] = useState(() => linked?.[0] || monthStart());
  const [dateTo, setDateTo] = useState(() => linked?.[1] || today);
  const [f, setF] = useState(() => {
    const u = params.get("unit");
    return /^m:\d+$/.test(u || "") ? { ...NO_FILTERS, unit: [u] } : NO_FILTERS;
  });
  const [q, setQ] = useState("");
  const [how, setHow] = useState(false);
  const period = { date_from: dateFrom, date_to: dateTo };

  const meta = useQuery({
    queryKey: ["kru-meta", dateFrom, dateTo],
    queryFn: () => api.get("/api/kru-audits/meta", { params: period }).then((r) => r.data),
    placeholderData: (prev) => prev,
  });
  const M = meta.data;
  // A brigadir reads their own unit only, and reads only (routers/kru_audits._own).
  const own = M?.own_unit || null;
  // …and the register alone: «Tahlil» is not theirs (the operator, 2026-12-19).
  const shown = own ? "list" : view;

  const refresh = useMutation({
    mutationFn: () => api.post("/api/kru-audits/refresh", period).then((r) => r.data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["kru-meta"] });
      qc.invalidateQueries({ queryKey: ["kru-rows"] });
      qc.invalidateQueries({ queryKey: ["kru-analysis"] });
      if (res.results) {
        const ok = res.results.filter((r) => r.ok);
        const bad = res.results.filter((r) => !r.ok);
        const months = new Set(ok.map((r) => r.month)).size;
        toast(bad.length
          ? `${fill(T.refreshed, { n: months })} · ${fill(T.refreshPart, { months: [...new Set(bad.map((r) => r.month))].join(", ") })}`
          : fill(T.refreshed, { n: months }), bad.length ? "warning" : "success");
      } else {
        toast(T.err[res.code] || T.err.other, "error");
      }
    },
    onError: (e) => toast(e?.response?.data?.detail || T.err.other, "error"),
  });

  // A pattern opens its rows: the register with these filters in force.
  const openRegister = (patch) => { setF((s) => ({ ...s, ...patch })); setQ(""); setView("list"); };
  const narrowTo = (patch) => setF((s) => narrow({ ...s, ...patch }));

  // Smena → Bo'linma → Joy: each level narrows the one below it and says so;
  // a pick the narrowed list no longer offers is dropped.
  const facets = M?.facets || { places: [], units: [], task: [], inspector: [] };
  const units = facets.units;
  const places = facets.places;
  const inShift = (x, s) => s.shift == null || x.shift === s.shift;
  const inUnit = (p, s) => !s.unit.length || s.unit.includes(p.unit);
  function narrow(s) {
    const unit = s.unit.filter((k) => units.some((u) => u.key === k && inShift(u, s)));
    const t = { ...s, unit };
    return { ...t, place: s.place.filter((k) => places.some((p) => p.key === k && inShift(p, t) && inUnit(p, t))) };
  }
  const unitOf = (k) => units.find((u) => u.key === k);
  const unitName = (k) => unitLabel(unitOf(k) || { key: k }, T, tl);
  const unitFull = (k) => { const u = unitOf(k); return u?.kind === "brig" ? tl(u.name || "") : unitName(k); };
  // Brigadirs by the name they read as, then AXO, the other places, nobody's.
  const ORDER = { brig: 0, axo: 1, other: 2, none: 3 };
  const unitOpts = units.filter((u) => inShift(u, f))
    .sort((a, b) => (ORDER[a.kind] - ORDER[b.kind]) || unitName(a.key).localeCompare(unitName(b.key)))
    .map((u) => u.key);
  const placeOpts = places.filter((p) => inShift(p, f) && inUnit(p, f)).map((p) => p.key);
  const placeName = (k) => placeLabel(places.find((p) => p.key === k) || { name: k }, tl, tx);
  const shifts = [...new Set(units.map((u) => u.shift).filter((n) => n === 1 || n === 2))].sort();
  const shiftNote = f.shift != null ? fill(T.shiftN, { n: f.shift }) : null;
  const placeNote = [shiftNote, f.unit.length === 1 ? unitName(f.unit[0]) : f.unit.length ? `${T.fUnit}: ${f.unit.length}` : null]
    .filter(Boolean).join(" · ");
  const counted = (key) => facets[key].map((x) => x.value);
  const multi = (key, label, icon, render) => ({
    key, icon, label, group: T.grpWhat, active: f[key].length > 0,
    display: f[key].length === 1 ? render(f[key][0]) : f[key].length ? String(f[key].length) : "",
    onClear: () => setF((s) => ({ ...s, [key]: [] })),
    render: () => (
      <OptsFilter searchable opts={counted(key)} sel={f[key]} onChange={(v) => setF((s) => ({ ...s, [key]: v }))}
        labelOf={render} />
    ),
  });
  const sections = [
    shifts.length > 0 && {
      key: "shift", icon: Layers, label: T.fShift, group: T.grpWhere, active: f.shift != null,
      display: shiftNote || "", onClear: () => setF((s) => narrow({ ...s, shift: null })),
      render: ({ close } = {}) => (
        <PickFilter close={close} value={f.shift ?? "__all__"}
          opts={[{ value: "__all__", label: T.all }, ...shifts.map((n) => ({ value: n, label: fill(T.shiftN, { n }) }))]}
          onChange={(v) => setF((s) => narrow({ ...s, shift: v === "__all__" ? null : Number(v) }))} />
      ),
    },
    !own && {
      key: "unit", icon: UserCog, label: T.fUnit, group: T.grpWhere, active: f.unit.length > 0,
      display: f.unit.map(unitName).join(", "), onClear: () => setF((s) => narrow({ ...s, unit: [] })),
      render: () => (
        <OptsFilter searchable opts={unitOpts} sel={f.unit} labelOf={unitFull} render={unitName}
          onChange={(v) => setF((s) => narrow({ ...s, unit: v }))}
          note={shiftNote ? `${shiftNote} · ${unitOpts.length}` : null} />
      ),
    },
    {
      key: "place", icon: LayoutGrid, label: T.fPlace, group: T.grpWhere, active: f.place.length > 0,
      display: f.place.map(placeName).join(", "), onClear: () => setF((s) => ({ ...s, place: [] })),
      render: () => (
        <OptsFilter searchable opts={placeOpts} sel={f.place} labelOf={placeName}
          onChange={(v) => setF((s) => ({ ...s, place: v }))}
          note={placeNote ? `${placeNote} · ${placeOpts.length}` : null} />
      ),
    },
    multi("task", T.fTask, ListTree, (v) => tx(v)),
    f.question && {
      key: "question", icon: MessageSquareText, label: T.fQuestion, group: T.grpWhat, active: true,
      display: tx(f.question), onClear: () => setF((s) => ({ ...s, question: null })),
      render: () => <div className="px-3 py-2 text-sm max-w-xs" style={{ color: "var(--text-2)" }}>{tx(f.question)}</div>,
    },
    f.day && {
      key: "day", icon: CalendarDays, label: T.fDay, group: T.grpWhat, active: true,
      display: fmtDay(f.day), onClear: () => setF((s) => ({ ...s, day: null })),
      render: () => <div className="px-3 py-2 text-sm tabular-nums" style={{ color: "var(--text-2)" }}>{fmtDay(f.day)}</div>,
    },
    {
      key: "top", icon: Flag, label: T.fTop, group: T.grpWhat, active: f.top,
      display: f.top ? T.topOnly : "", onClear: () => setF((s) => ({ ...s, top: false })),
      render: () => (
        <div className="p-2">
          <SegmentedToggle fill value={f.top ? "top" : "all"} onChange={(v) => setF((s) => ({ ...s, top: v === "top" }))}
            options={[["all", T.topAll], ["top", T.topOnly]]} />
        </div>
      ),
    },
    {
      key: "photo", icon: Camera, label: T.fPhoto, group: T.grpWhat, active: Boolean(f.photo),
      display: f.photo === "yes" ? T.photoYes : f.photo === "no" ? T.photoNo : "",
      onClear: () => setF((s) => ({ ...s, photo: null })),
      render: () => (
        <div className="p-2">
          <SegmentedToggle fill value={f.photo || "all"} onChange={(v) => setF((s) => ({ ...s, photo: v === "all" ? null : v }))}
            options={[["all", T.topAll], ["yes", T.photoYes], ["no", T.photoNo]]} />
        </div>
      ),
    },
    multi("inspector", T.fInspector, UserRound, (v) => tl(v)),
  ].filter(Boolean);

  const cov = M?.coverage;
  const anyRead = cov && cov.months.length > cov.missing.length;
  // The units are Verifix's — read off its stored org; without one, the cells register's (said so).
  const fac = M?.facets;
  const fresh = [cov?.read_at && fill(T.fresh, { at: fmtAt(cov.read_at) }),
    fac?.units_by === "verifix" && fac.org_at && fill(T.vfxAt, { at: fmtAt(fac.org_at) })].filter(Boolean).join(" · ");
  const warn = [
    fac?.units_by === "platform" && T.vfxNone,
    cov?.missing?.length > 0 && anyRead && fill(T.notRead, { months: cov.missing.join(", ") }),
    cov?.days_missing?.length > 0 && anyRead && fill(T.daysMissing, {
      months: cov.days_missing.filter((m) => !cov.missing.includes(m)).join(", ") }),
  ].filter((x) => x && !x.endsWith(": "));

  let body = null;
  if (meta.isLoading) {
    body = <SkeletonBlock className="h-96 rounded-2xl" />;
  } else if (meta.isError) {
    body = <EmptyState tone="danger" title={T.loadFail} message="" showUploadLink={false}
      action={<Button size="lg" variant="secondary" onClick={() => meta.refetch()}>{T.retry}</Button>} />;
  } else if ((!M.configured || M.readable === false) && !anyRead) {
    body = (
      <EmptyState icon={KeyRound} title={T.noLoginTitle} message={isAdmin ? T.noLoginMsg : T.noLoginAsk}
        showUploadLink={false} height="h-72"
        action={isAdmin && <Button size="lg" variant="primary" onClick={() => navigate("/panel/sdpanel")}>{T.noLoginAction}</Button>} />
    );
  } else if (M.refused && !anyRead) {
    body = (
      <EmptyState icon={KeyRound} tone="danger" title={T.refusedTitle} message={T.refusedMsg} showUploadLink={false}
        height="h-72"
        action={isAdmin && <Button size="lg" variant="primary" onClick={() => navigate("/panel/sdpanel")}>{T.noLoginAction}</Button>} />
    );
  } else if (!anyRead) {
    body = (
      <EmptyState icon={CloudDownload} title={T.neverTitle} message={T.neverMsg} showUploadLink={false} height="h-72"
        action={!own && <Button size="lg" variant="primary" loading={refresh.isPending} onClick={() => refresh.mutate()}
          icon={<RefreshCw size={15} />}>{T.neverAction}</Button>} />
    );
  }

  const clearAll = () => { setF(NO_FILTERS); setQ(""); };

  return (
    <Layout title={T.title}>
      <div className="space-y-3">
        {/* ── what both views read: the period and the filters, above the tabs ── */}
        <div className="flex flex-wrap items-center gap-2">
          <DateRangePicker dateFrom={dateFrom} dateTo={dateTo} setDateFrom={setDateFrom} setDateTo={setDateTo}
            max={today} compactLabel triggerClassName="px-3 py-2 text-sm" />
          <FilterPanel sections={sections} />
          {/* icon-only on a phone: with its label it took a line of its own under the filters */}
          {!own && (
            <Button size="lg" variant="secondary" className="ml-auto" loading={refresh.isPending} aria-label={T.refresh}
              title={T.refresh} disabled={!M?.configured} onClick={() => refresh.mutate()} icon={<RefreshCw size={15} />}>
              <span className="hidden sm:inline">{T.refresh}</span>
            </Button>
          )}
        </div>
        {/* ── the view, then one quiet line: how fresh, what is missing, how it is counted ── */}
        <div className="flex items-center gap-3 min-w-0">
          {!own && <SegmentedToggle asTabs value={view} onChange={setView} options={[["list", T.list], ["analysis", T.analysis]]} />}
          <div className="flex-1 min-w-0 text-xs truncate" style={{ color: "var(--text-3)" }}
            title={[fresh, ...warn].filter(Boolean).join(" · ")}>
            {M && !body ? fresh : " "}
            {!body && warn.map((w) => (
              <span key={w} style={{ color: "var(--status-warn)" }}>{fresh ? " · " : ""}{w}</span>
            ))}
          </div>
          <Button size="md" variant="ghost" onClick={() => setHow(true)} icon={<HelpCircle size={15} />}
            className="flex-shrink-0" aria-label={T.how}>
            <span className="hidden sm:inline">{T.how}</span>
          </Button>
        </div>

        {body ?? (shown === "list"
          ? <KruRegister period={period} f={f} q={q} setQ={setQ} T={T} onClearAll={clearAll} onOpen={openRegister} />
          : <KruAnalysis period={period} f={f} T={T} onOpen={openRegister} onNarrow={narrowTo} onClearAll={clearAll} />)}
      </div>

      {how && (
        <Modal open onClose={() => setHow(false)} title={T.howTitle} icon={HelpCircle}
          footer={<Button variant="secondary" onClick={() => setHow(false)}>{T.close}</Button>}>
          <dl className="space-y-4 text-sm">
            {T.howRows.map(([k, v]) => (
              <div key={k}>
                <dt className="font-semibold" style={{ color: "var(--text-1)" }}>{k}</dt>
                <dd className="mt-1 leading-relaxed" style={{ color: "var(--text-2)" }}>{v}</dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
      {toastNode}
    </Layout>
  );
}
