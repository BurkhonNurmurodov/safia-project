// «Brak hisoboti» → one record, whole: everything the form's row carries, read
// off the row the list already holds (a sheet read replaces the rows, so an id
// is never fetched again — the dialog shows what the reader pressed).
import { AlertTriangle } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import { useTranslit } from "../../utils/transliterate";
import { nameCase } from "../../utils/personName";
import { useBT, useBrakFmt, fill, dmy } from "./brakUtil";

function Field({ label, wide = false, children }) {
  return (
    <div className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
      <dt className="text-[11px] uppercase tracking-wider mb-0.5" style={{ color: "var(--text-3)" }}>{label}</dt>
      <dd className="text-sm break-words" style={{ color: "var(--text-1)" }}>{children ?? "—"}</dd>
    </div>
  );
}

export default function BrakRecordModal({ record: r, onClose }) {
  const T = useBT();
  const F = useBrakFmt();
  const { tl, tx } = useTranslit();
  if (!r) return null;

  const subtitle = [
    `${dmy(r.day)}${r.time ? ` ${r.time}` : ""}`,
    r.direction ? tx(r.direction) : null,
    r.cell_code ? `${T.cellWord} ${r.cell_code}` : null,
    r.brigadir ? F.brig(r.brigadir) : null,
  ].filter(Boolean).join(" · ");
  const unitPrice = r.real_price ?? r.price;
  const usual = r.usual_qty != null
    ? F.qtyUnit(r.usual_qty < 10 ? Math.round(r.usual_qty * 100) / 100 : Math.round(r.usual_qty), r.unit) : null;

  return (
    <Modal open onClose={onClose} title={tx(r.product)} subtitle={subtitle} maxWidth="max-w-xl"
      footer={<Button variant="secondary" onClick={onClose}>{T.close}</Button>}>
      {r.unusual && usual && (
        <div className="flex items-start gap-2.5 rounded-xl px-3 py-2.5 text-[13px]"
          style={{ background: "rgba(234,179,8,0.12)", color: "var(--status-warn)" }}>
          <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" />
          <span>{fill(T.dUnusual, { q: usual })}</span>
        </div>
      )}
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
        <Field label={T.dCost}>
          {r.cost == null
            ? <span style={{ color: "var(--text-3)" }}>{T.notPriced}</span>
            : <span className="text-[22px] font-bold tabular-nums leading-tight">{F.sum(r.cost)} <span className="text-xs font-medium" style={{ color: "var(--text-3)" }}>{T.som}</span></span>}
        </Field>
        <Field label={T.dQty}>
          <span className="tabular-nums">
            {F.qtyUnit(r.qty, r.unit)}{unitPrice != null ? ` × ${F.sum(unitPrice)} ${T.som}` : ""}
          </span>
        </Field>
        <Field label={T.dCategory}>{F.cause(r.category)}</Field>
        <Field label={T.dReason}>{r.reason ? tx(r.reason) : null}</Field>
        <Field label={T.dDecision}>
          {r.decision === "other" && r.decision_raw ? tx(r.decision_raw) : F.dec(r.decision)}
        </Field>
        <Field label={T.dPaid}>{F.paid(r.paid_by)}</Field>
        <Field label={T.dGuilty} wide>{r.guilty ? tx(r.guilty) : null}</Field>
        <Field label={T.dMade}>{r.made_on ? dmy(r.made_on) : null}</Field>
        <Field label={T.dBest}>{r.best_before ? dmy(r.best_before) : null}</Field>
        <Field label={T.dBatch}>{r.batch_no}</Field>
        <Field label={T.dSap}>{r.sap_code}</Field>
        <Field label={T.dReporter}>{r.reporter ? tl(nameCase(r.reporter)) : null}</Field>
        {r.branch && <Field label={T.dBranch} wide>{tx(r.branch)}</Field>}
      </dl>
    </Modal>
  );
}
