import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Braces, FileJson, Loader2, AlertCircle } from "lucide-react";
import api from "../../utils/api";
import { useLeaveGuard } from "../../hooks/useLeaveGuard";
import Button from "../../components/ui/Button";
import FormField from "../../components/ui/FormField";
import TableCard, { SectionHead, Th } from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { fmtAt } from "./VerifixParity";
import { useAttestText, fill } from "./attestText";

/**
 * «Attestatsiya (learn)» — the platform's key to learn.safiabakery.uz's
 * factory attestation scores (services/learn_attest.py, docs/attestation.md).
 *
 * Insight: the admin comes here with the key learn issued and one question —
 * does it work, and what does the API send? So the card opens on that status,
 * the key is ONE field with ONE button that saves and checks, and below it the
 * answer's shape as the last check found it: how many records, every field with
 * the values it takes, and three records as sent. The shape is learned from the
 * real answer because learn's document did not reach us — nothing on the
 * platform is scored from it yet.
 *
 * The key is stored sealed and SHOWN in plain text — the Tasker ruling
 * (2026-11-12). An admin or the `attest` tab's grant.
 */

const QK = ["admin-attest"];
const input = "w-full h-[38px] px-3 rounded-xl text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]";
const inputStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };
const TONE = { ok: "#22c55e", warn: "#eab308", bad: "#ef4444", idle: "#94a3b8" };
const n0 = (v) => (v ?? 0).toLocaleString("ru-RU");

function Dot({ tone }) {
  return <span aria-hidden className="inline-block w-2 h-2 rounded-full flex-shrink-0" style={{ background: TONE[tone] }} />;
}

function Figure({ label, value, note }) {
  return (
    <div className="rounded-xl px-3.5 py-3 min-w-0" style={{ background: "var(--bg-inner)" }}>
      <div className="text-[11px] uppercase tracking-wide" style={{ color: "var(--text-3)" }}>{label}</div>
      <div className="text-xl font-semibold tabular-nums mt-0.5" style={{ color: "var(--text-1)" }}>{value}</div>
      {note && <div className="text-[11px] mt-0.5 truncate" style={{ color: "var(--text-3)" }} title={note}>{note}</div>}
    </div>
  );
}

export default function AttestSettings() {
  const T = useAttestText();
  const qc = useQueryClient();
  const { show: toast, node: toastNode } = useToast({ position: "bottom" });

  const { data, isLoading, isError } = useQuery({
    queryKey: QK,
    queryFn: () => api.get("/api/admin/attest").then((r) => r.data),
  });

  // The field shows what is stored until edited (null = untouched).
  const [keyDraft, setKey] = useState(null);
  const key = keyDraft ?? (data?.key || "");
  const dirty = !!data && key.trim() !== (data.key || "");
  useLeaveGuard(dirty);

  const err = (e) => {
    const d = e?.response?.data?.detail;
    return typeof d === "string" ? d : d?.message || String(e?.message || e);
  };
  const save = useMutation({
    mutationFn: (body) => api.put("/api/admin/attest", body).then((r) => r.data),
    onSuccess: (res) => { setKey(null); qc.setQueryData(QK, res); },
    onError: (e) => toast(err(e), "error"),
  });
  const check = useMutation({
    mutationFn: () => api.post("/api/admin/attest/test").then((r) => r.data),
    onSuccess: (res) => qc.setQueryData(QK, (old) => (old ? { ...old, last_test: res } : old)),
    onError: (e) => toast(err(e), "error"),
  });

  if (isError) return <EmptyState tone="danger" icon={AlertCircle} title={T.loadErr} message="" showUploadLink={false} />;
  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-[260px] rounded-2xl" />
        <SkeletonBlock className="h-[320px] rounded-2xl" />
      </div>
    );
  }

  const configured = data.key_set && data.key_readable !== false;
  const busy = save.isPending || check.isPending;
  const why = (code) => T.e[code] || T.e.other;
  const test = data.last_test;
  const steps = test?.steps || [];
  const all = steps.find((s) => s.key === "all");
  const example = steps.find((s) => s.key === "example");

  // ── the one status line ─────────────────────────────────────────────────
  let tone = "idle";
  let status = T.st.never;
  if (check.isPending) status = T.st.checking;
  else if (!data.key_set) status = T.st.none;
  else if (data.key_readable === false) { tone = "bad"; status = T.e.key_unreadable; }
  else if (!test) status = T.st.never;
  else if (!test.ok) { tone = "bad"; status = fill(T.st.failed, { at: fmtAt(test.at), why: why(all?.code || test.verdict) }); }
  else if (test.verdict === "empty") { tone = "warn"; status = fill(T.st.empty, { at: fmtAt(test.at) }); }
  else if (test.verdict === "partial") { tone = "warn"; status = fill(T.st.partial, { at: fmtAt(test.at), why: why(example?.code) }); }
  else { tone = "ok"; status = fill(T.st.ok, { n: n0(all?.total), at: fmtAt(test.at) }); }

  const onGo = async () => {
    if (dirty) {
      try {
        // An emptied field removes the stored key.
        await save.mutateAsync(key.trim() ? { key: key.trim() } : { clear_key: true });
      } catch { return; }
      if (!key.trim()) { toast(T.saved, "success"); return; }
    }
    check.mutate();
  };

  const fields = all?.ok ? all.fields || [] : [];
  const total = all?.total || 0;
  const meta = Object.entries(all?.meta || {});
  const valuesOf = (f) => {
    if (f.values?.length) return f.values.map(([v, n]) => `${v} ${n0(n)}`).join(" · ");
    if (f.min != null) return fill(T.range, { min: f.min, max: f.max, avg: f.avg });
    return f.distinct ? fill(T.distinct, { n: n0(f.distinct) }) : "—";
  };
  const kindOf = (f) => Object.keys(f.kinds || {}).map((k) => T.kinds[k] || k).join(", ");

  return (
    <div className="space-y-4">
      {/* ── the key: status first, then the address, one field, one button ── */}
      <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <SectionHead icon={KeyRound} title={T.title} />
        <div className="p-4 sm:p-5 space-y-4">
          <div className="flex items-start sm:items-center gap-2.5 min-h-[40px] px-3.5 py-2.5 rounded-xl text-sm"
            style={{ background: "var(--bg-inner)", color: "var(--text-1)" }} role="status" aria-live="polite">
            {check.isPending ? <Loader2 size={14} className="animate-spin flex-shrink-0" style={{ color: "var(--text-3)" }} /> : <span className="mt-1.5 sm:mt-0 flex"><Dot tone={tone} /></span>}
            <span className="min-w-0 sm:truncate" title={typeof status === "string" ? status : undefined}>{status}</span>
          </div>

          <FormField label={T.address}>
            <div className="h-[38px] px-3 flex items-center rounded-xl text-xs font-mono overflow-x-auto whitespace-nowrap"
              style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}>
              GET {data.url}
            </div>
          </FormField>

          <div className="grid gap-3 sm:gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <FormField label={T.key} required>
              {/* Plain text on purpose (the Tasker ruling); cleaned on save. */}
              <input value={key} onChange={(e) => setKey(e.target.value)} name="learn-attest-key"
                autoComplete="off" spellCheck={false} className={`${input} font-mono`} style={inputStyle} />
            </FormField>
            <Button size="lg" variant="primary" loading={busy}
              disabled={busy || (!dirty && !configured)} onClick={onGo}>
              {dirty ? T.saveCheck : T.check}
            </Button>
          </div>
          <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-3)" }}>{T.note}</p>
        </div>
      </section>

      {/* ── what the API sent, as the last check found it ────────────────── */}
      {all?.ok && (
        <>
          <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <SectionHead icon={Braces} title={T.shapeTitle} subtitle={T.shapeSub} />
            <div className="p-4 sm:p-5 space-y-3">
              <div className="grid gap-3 grid-cols-2 sm:grid-cols-3">
                <Figure label={T.records} value={n0(total)} />
                <Figure label={T.example} value={example?.ok ? n0(example.total) : "—"}
                  note={example?.ok
                    ? `${Object.entries(example.params || {}).map(([k, v]) => `${k}=${v}`).join(" · ")}${example.narrowed === false ? ` — ${T.narrowedNo}` : ""}`
                    : example ? why(example.code) : ""} />
                <Figure label={T.seconds} value={fill(T.secondsV, { s: all.seconds ?? "—" })} />
              </div>
              {meta.length > 0 && (
                <p className="text-xs" style={{ color: "var(--text-2)" }}>
                  <span style={{ color: "var(--text-3)" }}>{T.meta}: </span>
                  <span className="font-mono">{meta.map(([k, v]) => `${k}=${v}`).join(" · ")}</span>
                </p>
              )}
            </div>
          </section>

          <TableCard icon={Braces} title={T.fieldsTitle} right={<span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{fields.length}</span>}>
            <thead>
              <tr>
                <Th label={T.field} />
                <Th label={T.filled} align="right" />
                <Th label={T.values} />
              </tr>
            </thead>
            <tbody>
              {fields.map((f) => (
                <tr key={f.field}>
                  <td className="px-3 py-2">
                    <span className="font-mono" style={{ color: "var(--text-1)" }}>{f.field}</span>
                    <span className="ml-2" style={{ color: "var(--text-3)" }}>{kindOf(f)}</span>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {f.field.includes("[].") ? n0(f.filled) : `${n0(f.filled)} / ${n0(total)}`}
                  </td>
                  <td className="px-3 py-2 max-w-[520px] truncate" title={valuesOf(f)} style={{ color: "var(--text-2)" }}>{valuesOf(f)}</td>
                </tr>
              ))}
            </tbody>
          </TableCard>

          {all.samples?.length > 0 && (
            <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
              <SectionHead icon={FileJson} title={T.samplesTitle} subtitle={fill(T.samplesSub, { n: all.samples.length })} />
              <div className="p-4 sm:p-5 grid gap-3 lg:grid-cols-3">
                {all.samples.map((s, i) => (
                  <pre key={i} className="m-0 p-3 rounded-xl text-[11px] leading-relaxed font-mono overflow-auto max-h-[360px]"
                    style={{ background: "var(--bg-inner)", color: "var(--text-2)" }}>{s}</pre>
                ))}
              </div>
            </section>
          )}
        </>
      )}
      {toastNode}
    </div>
  );
}
