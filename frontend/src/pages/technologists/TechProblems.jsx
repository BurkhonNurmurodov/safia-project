/**
 * «Tuzatuvchi choralar» (/technologists/problems) — the readings off their
 * standard, one card each: the reading as it was saved, the corrective
 * actions written for it (with their photos), and the manager's check. The
 * flow: open → an action is written (submitted) → the manager closes it with
 * a comment, or opens it again. `?id=` shows one problem. docs/technologists.md.
 */
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { CalendarRange, CheckCircle2, ClipboardPen, RotateCcw, Siren } from "lucide-react";
import Layout from "../../components/layout/Layout";
import Button from "../../components/ui/Button";
import EmptyState from "../../components/ui/EmptyState";
import FormField from "../../components/ui/FormField";
import Modal from "../../components/ui/Modal";
import Pagination from "../../components/ui/Pagination";
import SegmentedToggle from "../../components/ui/SegmentedToggle";
import { FilterPanel, PickFilter } from "../../components/ui/ColumnFilter";
import { SectionHead } from "../../components/ui/DataTable";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import api from "../../utils/api";
import { AttachPicker, Card, KindChip, LoadFailed, StatusChip, StoredFiles, usePlaceSections } from "./techShared";
import {
  API, errorText, fill, fmtDate, fmtStamp, fmtTemp, HUE, inputCls, inputStyle, monthLabel, monthOf,
  NO_FILTERS, placeParams, redInk, usePlace, useStandards, useT, useTechMeta, useTechRefresh,
} from "./techUtil";

function ActionModal({ problem, toast, onClose }) {
  const T = useT();
  const P = usePlace();
  const refresh = useTechRefresh();
  const [text, setText] = useState("");
  const [files, setFiles] = useState([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const short = text.trim().length < 5;
  const save = async () => {
    if (short) { setErr(fill(T.minChars, { n: 5 })); return; }
    const fd = new FormData();
    fd.append("description", text.trim());
    fd.append("version", String(problem.version));
    files.forEach((f) => fd.append("files", f, f.name));
    setBusy(true);
    setErr("");
    try {
      await api.post(`${API}/problems/${problem.id}/actions`, fd);
      refresh();
      toast.success(T.actionSaved);
      onClose();
    } catch (e) {
      setErr(errorText(T, e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal onClose={onClose} title={T.actionTitle} icon={<ClipboardPen size={16} />} maxWidth="max-w-xl"
      subtitle={`${P.label(problem.snapshot)} · ${fmtDate(problem.snapshot.date)} ${problem.snapshot.slot}`}
      dirty={!!text.trim() || files.length > 0}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{T.cancel}</Button>
        <Button onClick={save} loading={busy}>{T.saveBtn}</Button>
      </>}>
      <FormField label={T.actions} required error={err || undefined}>
        <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, 1500))} rows={5}
          placeholder={T.actionPh} className={`${inputCls} resize-y`} style={inputStyle} />
      </FormField>
      <AttachPicker files={files} setFiles={setFiles} disabled={busy} />
    </Modal>
  );
}

function ReviewModal({ problem, operation, toast, onClose }) {
  const T = useT();
  const P = usePlace();
  const refresh = useTechRefresh();
  const [comment, setComment] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const closing = operation === "close";
  const save = async () => {
    if (comment.trim().length < 3) { setErr(T.e_bad_comment); return; }
    setBusy(true);
    setErr("");
    try {
      await api.post(`${API}/problems/${problem.id}/review`, { operation, comment: comment.trim(), version: problem.version });
      refresh();
      toast.success(closing ? T.closedOk : T.reopenedOk);
      onClose();
    } catch (e) {
      setErr(errorText(T, e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal onClose={onClose} title={closing ? T.closeTitle : T.reopenTitle}
      icon={closing ? <CheckCircle2 size={16} /> : <RotateCcw size={16} />}
      subtitle={`${P.label(problem.snapshot)} · ${fmtDate(problem.snapshot.date)} ${problem.snapshot.slot}`}
      dirty={!!comment.trim()}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{T.cancel}</Button>
        <Button variant={closing ? "success" : "primary"} onClick={save} loading={busy}>{closing ? T.close : T.reopen}</Button>
      </>}>
      <FormField label={T.review} required error={err || undefined}>
        <textarea value={comment} onChange={(e) => setComment(e.target.value.slice(0, 500))} rows={4}
          placeholder={T.reviewPh} className={`${inputCls} resize-y`} style={inputStyle} />
      </FormField>
    </Modal>
  );
}

function Fig({ label, value, off }) {
  return (
    <div className="rounded-xl px-3 py-2 min-w-0" style={{ background: "var(--bg-inner)" }}>
      <div className="text-[11px] uppercase font-semibold truncate" style={{ color: "var(--text-3)" }}>{label}</div>
      <div className="text-lg font-bold tabular-nums" style={{ color: off ? redInk : "var(--text-1)" }}>{fmtTemp(value)}</div>
    </div>
  );
}

function ProblemCard({ p, toast, onAct, onReview }) {
  const T = useT();
  const P = usePlace();
  const { tl, tx } = useTranslit();
  const s = p.snapshot || {};
  return (
    <Card>
      <SectionHead icon={Siren} title={fill(T.pTitle, { id: p.id })}
        subtitle={`${P.label(s)} · ${fmtDate(s.date)} ${s.slot} · ${tl(s.person)}`}
        right={<span className="inline-flex items-center gap-1.5"><KindChip kind={p.kind} /><StatusChip status={p.status} /></span>} />
      <div className="p-4 space-y-4">
        <div className="grid grid-cols-3 gap-2">
          <Fig label={T.standard} value={s.standard} />
          <Fig label={T.sensor} value={s.sensor} off={s.standard != null && s.sensor !== s.standard} />
          <Fig label={T.actual} value={s.actual} off={s.standard != null && s.actual !== s.standard} />
        </div>
        <div className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase" style={{ color: "var(--text-3)" }}>{T.actions}</h3>
          {p.actions.length ? p.actions.map((a) => (
            <div key={a.id} className="rounded-xl px-3 py-2.5 space-y-2" style={{ border: "1px solid var(--border)" }}>
              <div className="text-xs" style={{ color: "var(--text-3)" }}>{tl(a.person)} · {fmtStamp(a.created_at)}</div>
              <p className="text-sm whitespace-pre-wrap break-words" style={{ color: "var(--text-1)" }}>{tx(a.description)}</p>
              <StoredFiles files={a.files} toast={toast} />
            </div>
          )) : <p className="text-xs" style={{ color: "var(--text-3)" }}>{T.noActions}</p>}
        </div>
        {p.review && (
          <div className="rounded-xl px-3 py-2.5 space-y-1" style={{ background: `${p.status === "closed" ? HUE.green : HUE.red}12` }}>
            <div className="text-xs" style={{ color: "var(--text-3)" }}>{T.review} · {tl(p.reviewed_by)} · {fmtStamp(p.reviewed_at)}</div>
            <p className="text-sm whitespace-pre-wrap break-words" style={{ color: "var(--text-1)" }}>{tx(p.review)}</p>
          </div>
        )}
        {p.events.length > 0 && (
          <details className="text-xs" style={{ color: "var(--text-2)" }}>
            <summary className="cursor-pointer select-none" style={{ color: "var(--text-3)" }}>{T.events} · {p.events.length}</summary>
            <ol className="mt-2 space-y-1">
              <li className="tabular-nums">{fmtStamp(p.opened_at)} · {T.pOpened}</li>
              {p.events.map((e, i) => (
                <li key={i} className="tabular-nums">{fmtStamp(e.at)} · {T[`ev_${e.kind}`] || e.kind} · {tl(e.by)}</li>
              ))}
            </ol>
          </details>
        )}
        {(p.can_act || p.can_review) && (
          <div className="flex flex-wrap justify-end gap-2">
            {p.can_review && p.status !== "open" && (
              <Button variant="secondary" icon={<RotateCcw size={14} />} onClick={() => onReview(p, "reopen")}>{T.reopen}</Button>
            )}
            {p.can_act && (
              <Button variant="secondary" icon={<ClipboardPen size={14} />} onClick={() => onAct(p)}>{T.addAction}</Button>
            )}
            {p.can_review && p.status === "submitted" && (
              <Button variant="success" icon={<CheckCircle2 size={14} />} onClick={() => onReview(p, "close")}>{T.close}</Button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

export default function TechProblems() {
  const T = useT();
  const { t } = useLang();
  const navigate = useNavigate();
  const toast = useToast();
  const meta = useTechMeta();
  const [params] = useSearchParams();
  const id = params.get("id");
  const [status, setStatus] = useState("active");
  const [month, setMonth] = useState("");
  const [filters, setFiltersState] = useState(NO_FILTERS);
  const [page, setPage] = useState(1);
  const setFilters = (f) => { setFiltersState(f); setPage(1); };
  const [acting, setActing] = useState(null);
  const [reviewing, setReviewing] = useState(null);

  const q = useQuery({
    queryKey: ["tech", "problems", { id, status, month, ...filters, page }],
    queryFn: () => api.get(`${API}/problems`, {
      params: id ? { id } : { status, month: month || undefined, ...placeParams(filters), page },
    }).then((r) => r.data),
    placeholderData: keepPreviousData,
  });
  const std = useStandards();
  const counts = q.data?.counts || {};
  const active = (counts.open || 0) + (counts.submitted || 0);
  const all = active + (counts.closed || 0);

  // The last twelve months, newest first, as the month filter's choices.
  const months = [];
  const now = monthOf(meta.data?.now?.date);
  if (now) {
    let [y, m] = now.split("-").map(Number);
    for (let i = 0; i < 12; i += 1) {
      months.push(`${y}-${String(m).padStart(2, "0")}`);
      m -= 1;
      if (!m) { m = 12; y -= 1; }
    }
  }
  const placeSections = usePlaceSections({ filters, setFilters, places: std.data?.places });
  const sections = [
    {
      key: "month", icon: CalendarRange, label: T.arcMonth, active: !!month, pinned: true,
      display: month ? monthLabel(t, month) : "", onClear: () => { setMonth(""); setPage(1); },
      render: ({ close } = {}) => (
        <PickFilter close={close} value={month}
          opts={[{ value: "", label: T.allMonths }, ...months.map((m) => ({ value: m, label: monthLabel(t, m) }))]}
          onChange={(v) => { setMonth(v || ""); setPage(1); }} />
      ),
    },
    ...placeSections,
  ];

  const statusOpts = [
    { value: "active", label: `${T.s_active} · ${active}` },
    { value: "open", label: `${T.s_open} · ${counts.open || 0}` },
    { value: "submitted", label: `${T.s_submitted} · ${counts.submitted || 0}` },
    { value: "closed", label: `${T.s_closed} · ${counts.closed || 0}` },
    { value: "all", label: `${T.s_all} · ${all}` },
  ];

  const list = q.data?.problems || [];
  let body;
  if (q.isError) body = <LoadFailed onRetry={q.refetch} />;
  else if (q.isLoading) body = <div className="space-y-3"><SkeletonBlock className="h-64 rounded-2xl" /><SkeletonBlock className="h-64 rounded-2xl" /></div>;
  else if (!list.length) body = <Card><EmptyState title={T.noProblems} message="" showUploadLink={false} icon={CheckCircle2} /></Card>;
  else {
    body = (
      <div className="space-y-3">
        {list.map((p) => (
          <ProblemCard key={p.id} p={p} toast={toast} onAct={setActing} onReview={(pr, op) => setReviewing({ p: pr, op })} />
        ))}
        {!id && (
          <Pagination page={page} pageCount={Math.ceil((q.data?.total || 0) / (q.data?.page_size || 20))}
            total={q.data?.total || 0} pageSize={q.data?.page_size || 20} onPage={setPage} />
        )}
      </div>
    );
  }

  return (
    <Layout title={t("nav.techProblems")}>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {id ? (
          <Button size="lg" variant="secondary" onClick={() => navigate("/technologists/problems")}>{T.showAll}</Button>
        ) : (
          <>
            <SegmentedToggle value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={statusOpts} asTabs ariaLabel={T.state} />
            <FilterPanel sections={sections} />
          </>
        )}
      </div>
      {body}
      {acting && <ActionModal problem={acting} toast={toast} onClose={() => setActing(null)} />}
      {reviewing && (
        <ReviewModal problem={reviewing.p} operation={reviewing.op} toast={toast} onClose={() => setReviewing(null)} />
      )}
      {toast.node}
    </Layout>
  );
}
