import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Gavel } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import FormField from "../ui/FormField";
import StyledSelect from "../ui/StyledSelect";
import CountStepper from "../ui/CountStepper";
import DateRangePicker, { localISO } from "../ui/DateRangePicker";
import { SkeletonBlock } from "../ui/Skeleton";
import api from "../../utils/api";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { cellLabel } from "../../utils/cellName";
import { fill } from "../../pages/auditsText";
import { bandColor, fmtDay } from "./auditUtil";
import { SCORE_COLOR, monthName, scoreOf } from "./fineUtil";

/**
 * «Jarima berish» — one fine off a cell's month of the technical audit.
 * The cell's month sits in the form (its audits, their average, the fines
 * already given), and the figure it will be scored by moves as the amount
 * does — the consequence is seen before it is saved, not asked about after.
 * `fine` set = editing it: the cell and the month stay as they are.
 */
export default function FineFormModal({ fine, rights, T, onClose, onSaved }) {
  const F = T.fines;
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const today = new Date();
  const thisMonth = localISO(new Date(today.getFullYear(), today.getMonth(), 1)).slice(0, 7);
  // A writer may still fine the month before on the 1st and 2nd (tech_audit.fine_open).
  const earliest = rights.admin ? null
    : localISO(new Date(today.getFullYear(), today.getMonth() - (today.getDate() <= 2 ? 1 : 0), 1));

  const [month, setMonth] = useState(fine?.month || thisMonth);
  const [cellId, setCellId] = useState(fine?.cell_id ?? null);
  const [pct, setPct] = useState(fine?.pct ?? null);
  const [reason, setReason] = useState(fine?.reason || "");
  const [tried, setTried] = useState(false);
  const [err, setErr] = useState(null);

  const q = useQuery({
    queryKey: ["audit-fine-cells", month],
    queryFn: () => api.get("/api/audits/fines/cells", { params: { month } }).then((r) => r.data),
    placeholderData: (prev) => prev,
  });
  const cells = useMemo(() => q.data?.cells || [], [q.data]);
  const rule = q.data?.rule;
  const cell = cells.find((c) => c.id === cellId) || null;
  const options = useMemo(() => cells.map((c) => ({ value: c.id, label: cellLabel(c.code, tl(c.owner || "")) })),
    [cells, tl]);

  const others = (cell?.fines || []).filter((f) => f.id !== fine?.id);
  const otherSum = others.reduce((s, f) => s + f.pct, 0);
  const hasAudit = cell?.avg != null;
  const before = hasAudit || others.length ? Math.round(((cell?.avg ?? 0) - otherSum) * 100) / 100 : null;
  const after = Math.round(((cell?.avg ?? 0) - otherSum - (pct || 0)) * 100) / 100;
  const sBefore = scoreOf(before, rule);
  const sAfter = pct ? scoreOf(after, rule) : sBefore;
  const ticks = (rule?.bands || []).map((b) => Number(b.above));

  const reasonErr = tried && !reason.trim() ? F.reasonReq : null;
  const cellErr = tried && !cell ? F.cellReq : null;
  const pctErr = tried && !(pct >= 1 && pct <= 100) ? F.pctReq : null;

  const save = useMutation({
    mutationFn: () => {
      const body = { pct, reason: reason.trim(), cell_id: cellId, month };
      return fine ? api.put(`/api/audits/fines/${fine.id}`, body) : api.post("/api/audits/fines", body);
    },
    onSuccess: () => onSaved(fine ? F.edited : F.saved),
    onError: (e) => setErr(F.err[e?.response?.data?.detail?.code] || F.err.other),
  });
  const submit = () => {
    setTried(true);
    setErr(null);
    if (!cell || !reason.trim() || !(pct >= 1 && pct <= 100)) return;
    save.mutate();
  };

  const monthStart = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const monthEnd = localISO(new Date(y, m, 0));
  const closed = q.data && !q.data.open;

  return (
    <Modal open onClose={onClose} title={fine ? F.editTitle : F.title}
      subtitle={fine ? `${cellLabel(fine.code, tl(fine.owner || ""))} · ${monthName(fine.month, t)}` : undefined}
      icon={<Gavel size={18} style={{ color: "var(--brand-text)" }} />}
      dirty={Boolean(reason.trim() || pct || (!fine && cellId))}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{F.cancel}</Button>
        <Button variant="primary" loading={save.isPending} disabled={closed} onClick={submit}>
          {fine ? F.saveEdit : F.save}
        </Button>
      </>}>
      {!fine && (
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-3">
          <FormField label={F.cell} required error={cellErr}>
            <StyledSelect value={cellId} onChange={setCellId} options={options} searchable
              placeholder={F.cellPh} searchPlaceholder={F.cellSearch} ariaLabel={F.cell} />
          </FormField>
          <FormField label={F.month} required>
            <DateRangePicker month dateFrom={monthStart} dateTo={monthEnd}
              setDateFrom={(v) => { if (v) setMonth(v.slice(0, 7)); }}
              setDateTo={() => {}} max={localISO(today)} min={earliest || undefined} triggerClassName="px-3 py-2 text-sm w-full" />
          </FormField>
        </div>
      )}

      {q.isLoading ? <SkeletonBlock className="h-32 rounded-xl" /> : cell && (
        <div className="rounded-xl p-3 space-y-2" style={{ background: "var(--bg-inner)" }}>
          <div className="text-[11px] uppercase tracking-wider" style={{ color: "var(--text-3)" }}>
            {fill(F.audits, { month: monthName(month, t) })}
          </div>
          {!q.data.read ? (
            <div className="text-sm" style={{ color: "var(--text-2)" }}>{F.notRead}</div>
          ) : cell.audits.length === 0 ? (
            <div className="text-sm" style={{ color: "var(--text-2)" }}>{F.noAudit}</div>
          ) : (
            <ul className="space-y-1.5">
              {cell.audits.map((a, i) => (
                <li key={`${a.date}-${i}`} className="grid grid-cols-[56px_1fr_56px] items-center gap-3 text-xs tabular-nums">
                  <span style={{ color: "var(--text-2)" }}>{fmtDay(a.date)}</span>
                  <span className="h-1.5 rounded-full" style={{ background: "var(--border)" }}>
                    <span className="block h-1.5 rounded-full"
                      style={{ width: `${Math.max(0, Math.min(100, a.rating))}%`, background: bandColor(a.rating) }} />
                  </span>
                  <span className="text-right" style={{ color: "var(--text-1)" }}>{Number(a.rating).toFixed(2)}%</span>
                </li>
              ))}
            </ul>
          )}
          {hasAudit && (
            <div className="flex justify-between text-sm pt-2" style={{ borderTop: "1px solid var(--border)" }}>
              <span style={{ color: "var(--text-2)" }}>{F.avg}</span>
              <span className="font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>{cell.avg.toFixed(2)}%</span>
            </div>
          )}
          {others.map((f) => (
            <div key={f.id} className="flex justify-between gap-3 text-xs">
              <span className="truncate min-w-0" style={{ color: "var(--text-2)" }} title={tx(f.reason)}>
                {F.given}: {tx(f.reason)}{f.author ? ` · ${tl(f.author)}` : ""}
              </span>
              <span className="font-semibold tabular-nums whitespace-nowrap" style={{ color: "var(--status-bad)" }}>−{f.pct}%</span>
            </div>
          ))}
        </div>
      )}

      <FormField label={F.reason} required error={reasonErr}>
        <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000}
          placeholder={F.reasonPh} aria-invalid={Boolean(reasonErr)}
          className="w-full rounded-xl px-3 py-2 text-sm max-md:text-base resize-none"
          style={{ background: "var(--bg-inner)", border: `1px solid ${reasonErr ? "#ef4444" : "var(--border)"}`, color: "var(--text-1)" }} />
      </FormField>

      <div className="flex items-end gap-4">
        <FormField label={F.amount} required error={pctErr}>
          <CountStepper value={pct} onChange={setPct} min={1} max={100} invalid={Boolean(pctErr)} size="lg"
            aria-label={F.amount} />
        </FormField>
        {cell && (
          <div className="flex-1 min-w-0 pb-1">
            <div className="flex items-baseline justify-end gap-2 tabular-nums">
              {before != null && <span className="text-sm" style={{ color: "var(--text-3)" }}>{before.toFixed(1)}% →</span>}
              <span className="text-[26px] font-bold leading-none" style={{ color: SCORE_COLOR[sAfter] || "var(--text-1)" }}>
                {after.toFixed(1)}%
              </span>
            </div>
            <div className="relative h-2 mt-2 rounded-full" style={{ background: "var(--border)" }} aria-hidden>
              <div className="absolute inset-y-0 left-0 rounded-l-full"
                style={{ width: `${Math.max(0, Math.min(100, after))}%`, background: SCORE_COLOR[sAfter] || "#94a3b8" }} />
              {before != null && before > after && (
                <div className="absolute inset-y-0"
                  style={{ left: `${Math.max(0, Math.min(100, after))}%`, width: `${Math.max(0, Math.min(100, before) - Math.max(0, after))}%`,
                    background: "rgba(239,68,68,0.25)", border: "1px solid #ef4444" }} />
              )}
              {ticks.map((x) => (
                <div key={x} className="absolute -top-1 w-px h-4" style={{ left: `${x}%`, background: "var(--text-4)" }} />
              ))}
            </div>
            <div className="flex justify-end gap-1.5 mt-2 text-xs tabular-nums" style={{ color: "var(--text-3)" }}>
              {F.score}
              {sBefore != null && sBefore !== sAfter && <><b style={{ color: "var(--text-1)" }}>{sBefore}</b>→</>}
              <b style={{ color: SCORE_COLOR[sAfter] || "var(--text-1)" }}>{sAfter ?? "—"}</b>
            </div>
          </div>
        )}
      </div>
      {(err || closed) && (
        <p className="text-sm" role="alert" style={{ color: "var(--status-bad)" }}>{err || F.err.closed}</p>
      )}
    </Modal>
  );
}
