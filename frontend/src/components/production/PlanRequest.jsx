// «Reja o'zgarishi» (2026-12-23) — changing a line's plan where the plan is the
// SAP file's and nobody may type it: SAP says 1000, the materials are enough for
// 100. It applies at once; ПЛАН moves, «SAP reja» keeps SAP's number. Taking it
// back returns the line to the file. ADMIN-ONLY while it is tried
// (services/plan_requests, docs/production-quantities.md «Reja o'zgarishi»).
import { useState } from "react";
import { ArrowRight, ClipboardPen, Clock, Undo2 } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import Field from "../ui/FormField";
import StyledSelect from "../ui/StyledSelect";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { REASONS, INK, ICON, num, day, when, diffOf, pctText } from "./planRequestUtil";


const inputCls = "w-full px-3 py-2 text-sm max-md:text-base rounded-xl outline-none";
const inputStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };

// The table's cell: change it, or the state of the line's latest change.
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
// `act` null = the viewer may only read; `judge` = they may also answer a
// request left waiting from when a change needed an approval.
function RequestCard({ r, act, judge, busy, canWithdraw }) {
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const [note, setNote] = useState("");
  const Icon = ICON[r.status] ?? Clock;
  const mine = busy?.id === r.id;
  return (
    <li className="rounded-xl p-3 space-y-2" style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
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
      {act && judge && r.status === "asked" && (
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
      {act && r.status === "approved" && canWithdraw && (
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

// One line: what SAP says, the form, and its history of the day.
export function PlanRequestModal({ row, requests, open: dayOpen, ask, asking, act, judge, busy, error, onClose }) {
  const { t } = useLang();
  const { tx } = useTranslit();
  const [want, setWant] = useState("");
  const [reason, setReason] = useState("materials");
  const [comment, setComment] = useState("");
  // Only the line's newest change can be taken back.
  const newest = requests.find((r) => r.status === "approved" || r.status === "withdrawn")?.id;
  const raw = want.trim().replace(/\s/g, "").replace(",", ".");
  const value = raw === "" ? null : Number(raw);
  const badNumber = raw !== "" && !(Number.isFinite(value) && value >= 0);
  const same = value != null && !badNumber && Math.abs(value - Number(row.plan_qty || 0)) < 1e-6;
  const needComment = reason === "other" && !comment.trim();
  const canAsk = dayOpen;
  const next = value == null || badNumber ? null : diffOf(row.sap_plan_file, value);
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
          <Field label={t("production.planReq.want")} required hint={next == null ? t("production.planReq.wantHint")
              : `${t("production.planReq.diffFromSap")}: ${pctText(next)}. ${t("production.planReq.wantHint")}`}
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
            <RequestCard key={r.id} r={r} act={act} judge={judge} busy={busy} canWithdraw={dayOpen && r.id === newest} />
          ))}
        </ul>
      )}
    </Modal>
  );
}

// One change opened from the list on «Reja o'zgarishlari» (/plan-requests).
export function PlanRequestAnswer({ r, act, judge, busy, error, onOpenFile, onClose }) {
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  return (
    <Modal open onClose={onClose} dismissable={!busy} icon={<ClipboardPen size={16} />} title={tx(r.name || r.sap_code || "")}
      subtitle={[r.sap_code, r.work_center, tl(r.unit || ""), day(r.date)].filter(Boolean).join(" · ")}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t("production.planReq.close")}</Button>
          {onOpenFile && <Button variant="secondary" onClick={onOpenFile}>{t("production.planReq.openFile")}</Button>}
        </>
      )}>
      <Problem>{error}</Problem>
      <ul><RequestCard r={r} act={act} judge={judge} busy={busy} canWithdraw /></ul>
    </Modal>
  );
}
