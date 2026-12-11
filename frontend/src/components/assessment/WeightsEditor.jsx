import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Scale, RotateCcw, Pencil } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import { useToast } from "../ui/Toast";
import api from "../../utils/api";
import { useAT, fill, errText, DEPT_ICON } from "./assessmentUtil";

/**
 * «Bo'lim vaznlari» — each department's share of a candidate's OVERALL result
 * (2026-12-11, the operator: «I need to be able to adjust the weights»).
 * ONE stored table (`GET/PUT /api/assessment/weights`, the server's
 * `rules.clean_weights` is the rule: 0…100 each, 100 in all); the page's
 * admins edit it here, from the bank tab's card or a sitting's result. A
 * change re-scores every sitting — the overall figure is never stored.
 */

const DEPTS = ["kaizen", "production", "tb", "hr", "okk"];
export const WEIGHTS_KEY = ["assessment-weights"];

const parse = (v) => {
  const s = String(v ?? "").trim().replace(",", ".");
  return s === "" || !/^\d*\.?\d*$/.test(s) ? NaN : Number(s);
};
const round2 = (v) => Math.round(v * 100) / 100;
export const fmtW = (v, T) => String(round2(v)).replace(".", T.decimal);

export function useWeights(enabled = true) {
  return useQuery({
    queryKey: WEIGHTS_KEY,
    queryFn: () => api.get("/api/assessment/weights").then((r) => r.data),
    enabled,
    staleTime: 30000,
  });
}

function WeightsModal({ data, onClose, onSaved, T }) {
  const qc = useQueryClient();
  const [vals, setVals] = useState(() => Object.fromEntries(DEPTS.map((d) => [d, fmtW(data.weights[d] ?? 0, T)])));
  const [err, setErr] = useState(null);
  const nums = Object.fromEntries(DEPTS.map((d) => [d, parse(vals[d])]));
  const badOf = (d) => !(nums[d] >= 0 && nums[d] <= 100);
  const anyBad = DEPTS.some(badOf);
  const total = round2(DEPTS.reduce((t, d) => t + (Number.isFinite(nums[d]) ? nums[d] : 0), 0));
  const sumOk = Math.abs(total - 100) <= 0.01;
  const same = (w) => DEPTS.every((d) => nums[d] === w[d]);

  const save = useMutation({
    mutationFn: () => api.put("/api/assessment/weights", { weights: nums }).then((r) => r.data),
    onSuccess: (d) => {
      qc.setQueryData(WEIGHTS_KEY, d);
      // every overall figure on screen is read through the new table
      qc.invalidateQueries({ queryKey: ["assessment-list"] });
      qc.invalidateQueries({ queryKey: ["assessment"] });
      onSaved();
      onClose();
    },
    onError: (e) => setErr(e),
  });

  return (
    <Modal open onClose={onClose} title={T.weightsTitle} subtitle={T.weightsSub} icon={<Scale size={18} />} maxWidth="max-w-md"
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{T.cancel}</Button>
          <Button onClick={() => { setErr(null); save.mutate(); }} loading={save.isPending}
            disabled={anyBad || !sumOk || same(data.weights)}>
            {T.save}
          </Button>
        </>
      )}>
      <ul className="space-y-1.5">
        {DEPTS.map((d) => {
          const Icon = DEPT_ICON[d];
          const bad = badOf(d);
          const share = bad ? 0 : Math.min(100, nums[d]);
          return (
            <li key={d} className="rounded-xl px-3 py-2.5" style={{ background: "var(--bg-inner)" }}>
              <div className="flex items-center gap-3">
                <label htmlFor={`w-${d}`} className="flex-1 min-w-0 inline-flex items-center gap-2 text-sm font-medium" style={{ color: "var(--text-1)" }}>
                  {Icon && <Icon size={15} className="flex-shrink-0" style={{ color: "var(--text-3)" }} aria-hidden="true" />}
                  <span className="truncate">{T.dept[d]}</span>
                </label>
                <span className="inline-flex items-center gap-1.5 flex-shrink-0">
                  <input id={`w-${d}`} inputMode="decimal" autoComplete="off" value={vals[d]}
                    onChange={(e) => setVals((v) => ({ ...v, [d]: e.target.value }))}
                    aria-invalid={bad || undefined}
                    className="w-20 rounded-xl px-3 py-1.5 text-right tabular-nums text-sm max-md:text-base outline-none"
                    style={{ background: "var(--bg-card)", color: "var(--text-1)",
                      border: `1px solid ${bad ? "var(--status-bad)" : "var(--border)"}` }} />
                  <span className="text-sm" style={{ color: "var(--text-3)" }}>%</span>
                </span>
              </div>
              <div className="mt-2 h-1 rounded-full overflow-hidden" style={{ background: "var(--bg-card)" }} aria-hidden="true">
                <div className="h-full rounded-full" style={{ width: `${share}%`, background: "var(--brand)", transition: "width .3s var(--ease-out)" }} />
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-3 flex items-center justify-between gap-3 px-1">
        <Button variant="ghost" size="sm" icon={RotateCcw} disabled={same(data.default)}
          onClick={() => setVals(Object.fromEntries(DEPTS.map((d) => [d, fmtW(data.default[d], T)])))}>
          {T.weightsDefault}
        </Button>
        <span className="text-sm font-semibold tabular-nums" style={{ color: sumOk ? "var(--text-1)" : "var(--status-bad)" }}>
          {T.weightsTotal}: {fmtW(total, T)}%
        </span>
      </div>
      {/* fixed height: the line under the total never moves the dialog */}
      <p className="mt-1 px-1 min-h-[18px] text-xs text-right" role="status" style={{ color: "var(--status-bad)" }}>
        {!sumOk && !anyBad ? fill(T.weightsMust, { n: fmtW(total, T) }) : anyBad ? T.err.bad_weights : ""}
      </p>
      <p className="mt-2 px-1 text-[11px] leading-relaxed" style={{ color: "var(--text-3)" }}>{T.weightsHint}</p>
      {err && <p className="mt-2 px-1 text-sm" role="alert" style={{ color: "var(--status-bad)" }}>{errText(err, T)}</p>}
    </Modal>
  );
}

/** The weights as a line of figures, «Kaizen 27,5% · …». */
function WeightsLine({ weights, T }) {
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {DEPTS.map((d) => {
        const Icon = DEPT_ICON[d];
        return (
          <span key={d} className="inline-flex items-center gap-1.5 text-xs" style={{ color: "var(--text-2)" }}>
            {Icon && <Icon size={13} style={{ color: "var(--text-3)" }} aria-hidden="true" />}
            {T.dept[d]}
            <b className="tabular-nums" style={{ color: "var(--text-1)" }}>{fmtW(weights[d] ?? 0, T)}%</b>
          </span>
        );
      })}
    </span>
  );
}

/** The bank tab's card: the table in force and, for the page's admins, the
 *  way to change it. */
export function WeightsCard() {
  const T = useAT();
  const toast = useToast();
  const w = useWeights();
  const [open, setOpen] = useState(false);
  const d = w.data;
  return (
    <section className="rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: "var(--text-1)" }}>
          <Scale size={16} style={{ color: "var(--text-3)" }} aria-hidden="true" />
          {T.weightsTitle}
          {d?.is_default && (
            <span className="text-[11px] font-normal px-1.5 py-0.5 rounded-md" style={{ background: "var(--bg-inner)", color: "var(--text-3)" }}>
              {T.weightsIsDefault}
            </span>
          )}
        </div>
        <div className="mt-1.5 min-h-[18px]">
          {d ? <WeightsLine weights={d.weights} T={T} />
            : <span className="text-xs" style={{ color: w.isError ? "var(--status-bad)" : "var(--text-3)" }}>{w.isError ? T.weightsLoadFailed : "…"}</span>}
        </div>
      </div>
      {d?.can_edit && (
        <Button variant="secondary" icon={Pencil} onClick={() => setOpen(true)} className="sm:flex-shrink-0">{T.weightsEdit}</Button>
      )}
      {open && d && <WeightsModal data={d} T={T} onClose={() => setOpen(false)} onSaved={() => toast.show(T.weightsSaved, "success")} />}
      {toast.node}
    </section>
  );
}

/** A sitting's result: «Vaznlar» beside the weighted note, for the page's
 *  admins — the same dialog without leaving the candidate. */
export function WeightsButton() {
  const T = useAT();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const w = useWeights();
  if (!w.data?.can_edit) return null;
  return (
    <>
      <Button variant="ghost" size="sm" icon={Scale} onClick={() => setOpen(true)}>{T.weightsBtn}</Button>
      {open && <WeightsModal data={w.data} T={T} onClose={() => setOpen(false)} onSaved={() => toast.show(T.weightsSaved, "success")} />}
      {toast.node}
    </>
  );
}
