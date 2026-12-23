// «Reja so'rovi» (2026-12-23) — permission to change a line's plan where the
// plan is the SAP file's and nobody may type it: SAP says 1000, the materials
// are enough for 100. An approval moves ПЛАН and «SAP reja» both; taking it
// back returns the line to the file. ADMIN-ONLY while it is tried
// (services/plan_requests, docs/production-quantities.md «Reja so'rovi»).
import { useState } from "react";
import { ArrowRight, Check, ClipboardPen, Clock, Undo2, X } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import Field from "../ui/FormField";
import StyledSelect from "../ui/StyledSelect";
import EmptyState from "../ui/EmptyState";
import { SkeletonBlock } from "../ui/Skeleton";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";

const REASONS = ["materials", "people", "equipment", "order", "other"];
const INK = {
  asked: "var(--status-warn)", approved: "var(--status-ok)", rejected: "var(--status-bad)",
  cancelled: "var(--text-3)", withdrawn: "var(--text-3)",
};
const ICON = { asked: Clock, approved: Check, rejected: X, cancelled: X, withdrawn: Undo2 };

const num = (v) => (v == null ? "—" : Number(v).toLocaleString("ru-RU", { maximumFractionDigits: 3 }));
const day = (iso) => (iso ? iso.split("-").reverse().join(".") : "");
const when = (iso) => (iso ? new Date(iso).toLocaleString("ru-RU", {
  timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
}) : "");

const inputCls = "w-full px-3 py-2 text-sm max-md:text-base rounded-xl outline-none";
const inputStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };

// The table's cell: ask, or the state of the line's latest request.
export function PlanRequestCell({ row, req, open, onOpen }) {
  const { t } = useLang();
  const live = req && (req.status === "asked" || req.status === "approved" || req.status === "rejected");
  if (!row.sap_locked || !row.line_key || (!open && !req)) {
    return (
      <td className="px-3 py-2 text-center" style={{ color: "var(--text-4)" }}
        title={t(row.sap_locked ? "production.planReq.closed" : "production.planReq.typed")}>—</td>
    );
  }
  const Icon = live ? ICON[req.status] : ClipboardPen;
  return (
    <td className="px-2 py-1.5 text-center" onClick={(e) => e.stopPropagation()}>
      <Button size="sm" variant="secondary" tint className="whitespace-nowrap tabular-nums"
        icon={<Icon size={12} style={live ? { color: INK[req.status] } : undefined} />}
        style={live ? { color: INK[req.status] } : undefined}
        title={live ? t(`production.planReq.st.${req.status}`) : t("production.planReq.askHint")}
        onClick={() => onOpen(row)}>
        {live ? `${num(req.was)} → ${num(req.want)}` : t("production.planReq.ask")}
      </Button>
    </td>
  );
}

// One request, wherever it is shown; the buttons only where it can still move.
function RequestCard({ r, showLine, act, busy, canWithdraw }) {
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const [note, setNote] = useState("");
  const Icon = ICON[r.status] ?? Clock;
  const mine = busy?.id === r.id;
  return (
    <li className="rounded-xl p-3 space-y-2" style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
      {showLine && (
        <div className="text-sm font-medium" style={{ color: "var(--text-1)" }}>
          {tx(r.name || "")}
          <div className="text-xs font-normal" style={{ color: "var(--text-3)" }}>
            {[r.sap_code, r.work_center, tl(r.unit || ""), day(r.date)].filter(Boolean).join(" · ")}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1.5 text-base font-bold tabular-nums" style={{ color: "var(--text-1)" }}>
          {num(r.was)}<ArrowRight size={14} style={{ color: "var(--text-3)" }} />{num(r.want)}
        </span>
        <span className="inline-flex items-center gap-1 text-xs font-semibold" style={{ color: INK[r.status] }}>
          <Icon size={13} />{t(`production.planReq.st.${r.status}`)}
        </span>
      </div>
      <div className="text-xs leading-relaxed" style={{ color: "var(--text-2)" }}>
        {t(`production.planReq.reason.${r.reason}`)}{r.comment ? ` — ${tx(r.comment)}` : ""}
      </div>
      <div className="text-xs leading-relaxed" style={{ color: "var(--text-3)" }}>
        <div>{t("production.planReq.askedBy")}: {tl(r.asked_by || "—")} · {when(r.asked_at)}</div>
        {r.decided_at && (
          <div>{t("production.planReq.decidedBy")}: {tl(r.decided_by || "—")} · {when(r.decided_at)}{r.note ? ` — ${tx(r.note)}` : ""}</div>
        )}
        {r.closed_at && (
          <div>{t("production.planReq.closedBy")}: {tl(r.closed_by || "—")} · {when(r.closed_at)}</div>
        )}
      </div>
      {r.status === "asked" && (
        <>
          <input className={inputCls} style={{ ...inputStyle, background: "var(--bg-card)" }} value={note} maxLength={500}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("production.planReq.note")} aria-label={t("production.planReq.note")} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" disabled={!!busy} loading={mine && busy.kind === "cancel"}
              onClick={() => act({ id: r.id, kind: "cancel" })}>{t("production.planReq.cancel")}</Button>
            <Button variant="danger" tint disabled={!!busy} loading={mine && busy.kind === "reject"}
              onClick={() => act({ id: r.id, kind: "reject", note })}>{t("production.planReq.reject")}</Button>
            <Button disabled={!!busy} loading={mine && busy.kind === "approve"}
              onClick={() => act({ id: r.id, kind: "approve", note })}>{t("production.planReq.approve")}</Button>
          </div>
        </>
      )}
      {r.status === "approved" && canWithdraw && (
        <div className="flex justify-end">
          <Button variant="secondary" icon={<Undo2 size={13} />} disabled={!!busy} loading={mine}
            onClick={() => act({ id: r.id, kind: "cancel" })}>{t("production.planReq.withdraw")}</Button>
        </div>
      )}
    </li>
  );
}

function Problem({ children }) {
  return children ? (
    <p role="alert" className="text-xs font-medium" style={{ color: "var(--status-bad)" }}>{children}</p>
  ) : null;
}

// One line: what SAP says, the form (or the waiting request), and its history.
export function PlanRequestModal({ row, requests, open: dayOpen, ask, asking, act, busy, error, onClose }) {
  const { t } = useLang();
  const { tx } = useTranslit();
  const [want, setWant] = useState("");
  const [reason, setReason] = useState("materials");
  const [comment, setComment] = useState("");
  const waiting = requests.some((r) => r.status === "asked");
  const lastApproved = requests.find((r) => r.status === "approved")?.id;
  const raw = want.trim().replace(/\s/g, "").replace(",", ".");
  const value = raw === "" ? null : Number(raw);
  const badNumber = raw !== "" && !(Number.isFinite(value) && value >= 0);
  const same = value != null && !badNumber && Math.abs(value - Number(row.plan_qty || 0)) < 1e-6;
  const needComment = reason === "other" && !comment.trim();
  const canAsk = dayOpen && !waiting;
  const fact = (label, v) => (
    <div className="rounded-xl px-3 py-2" style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
      <div className="text-xs" style={{ color: "var(--text-3)" }}>{label}</div>
      <div className="text-lg font-bold tabular-nums" style={{ color: "var(--text-1)" }}>{num(v)}</div>
    </div>
  );
  return (
    <Modal open onClose={onClose} dismissable={!asking && !busy} icon={<ClipboardPen size={16} />}
      title={t("production.planReq.title")}
      subtitle={[row.sap_code, tx(row.name || ""), row.work_center].filter(Boolean).join(" · ")}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t("production.planReq.close")}</Button>
          {canAsk && (
            <Button loading={asking} disabled={value == null || badNumber || same || needComment}
              onClick={() => ask({ sap_code: row.qty_key, work_center: row.work_center,
                                   line_key: row.line_key, want: value, reason, comment })}>
              {t("production.planReq.send")}
            </Button>
          )}
        </>
      )}>
      <div className="grid grid-cols-2 gap-2">
        {fact(t("production.planReq.sapFile"), row.sap_plan_file)}
        {fact(t("production.planReq.planNow"), row.plan_qty)}
      </div>
      {canAsk && (
        <>
          <Field label={t("production.planReq.want")} required hint={t("production.planReq.wantHint")}
            error={badNumber ? t("production.planReq.err.bad_qty") : same ? t("production.planReq.err.same_plan") : undefined}>
            <input className={`${inputCls} tabular-nums`} style={inputStyle} value={want} inputMode="decimal"
              aria-label={t("production.planReq.want")} onChange={(e) => setWant(e.target.value)} />
          </Field>
          <Field label={t("production.planReq.why")} required>
            <StyledSelect value={reason} onChange={setReason} ariaLabel={t("production.planReq.why")}
              options={REASONS.map((k) => ({ value: k, label: t(`production.planReq.reason.${k}`) }))} />
          </Field>
          <Field label={t("production.planReq.comment")} required={reason === "other"}>
            <textarea className={`${inputCls} resize-y`} style={inputStyle} rows={2} maxLength={500} value={comment}
              aria-label={t("production.planReq.comment")} onChange={(e) => setComment(e.target.value)} />
          </Field>
        </>
      )}
      <Problem>{error}</Problem>
      {requests.length > 0 && (
        <ul className="space-y-2">
          {requests.map((r) => (
            <RequestCard key={r.id} r={r} act={act} busy={busy} canWithdraw={dayOpen && r.id === lastApproved} />
          ))}
        </ul>
      )}
    </Modal>
  );
}

// Every unit's waiting requests, then the last ones answered.
export function PlanRequestsModal({ data, loading, failed, act, busy, error, onClose }) {
  const { t } = useLang();
  const waiting = data?.waiting ?? [];
  const recent = data?.recent ?? [];
  const head = (label, n) => (
    <h3 className="text-xs font-semibold" style={{ color: "var(--text-3)" }}>{label} · {n}</h3>
  );
  return (
    <Modal open onClose={onClose} dismissable={!busy} icon={<ClipboardPen size={16} />}
      title={t("production.planReq.list")} subtitle={t("production.planReq.listHint")}>
      <Problem>{error}</Problem>
      {loading ? [0, 1, 2].map((i) => <SkeletonBlock key={i} className="h-28 w-full rounded-xl" />)
        : failed ? <EmptyState tone="danger" title={t("production.planReq.failed")} showUploadLink={false} />
        : (
          <>
            {head(t("production.planReq.waiting"), waiting.length)}
            {waiting.length === 0
              ? <p className="text-sm" style={{ color: "var(--text-3)" }}>{t("production.planReq.none")}</p>
              : <ul className="space-y-2">{waiting.map((r) => <RequestCard key={r.id} r={r} showLine act={act} busy={busy} />)}</ul>}
            {recent.length > 0 && head(t("production.planReq.recent"), recent.length)}
            {recent.length > 0 && (
              <ul className="space-y-2">{recent.map((r) => <RequestCard key={r.id} r={r} showLine act={act} busy={busy} />)}</ul>
            )}
          </>
        )}
    </Modal>
  );
}
