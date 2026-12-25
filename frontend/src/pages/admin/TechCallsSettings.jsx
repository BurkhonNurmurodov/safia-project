import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PhoneCall, Grid3x3, Loader2, AlertCircle, Copy } from "lucide-react";
import api from "../../utils/api";
import { useLeaveGuard } from "../../hooks/useLeaveGuard";
import Button from "../../components/ui/Button";
import FormField from "../../components/ui/FormField";
import SegmentedToggle from "../../components/ui/SegmentedToggle";
import { SectionHead } from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { fmtAt } from "./VerifixParity";
import { useTechCallsText, fill } from "./techCallsText";

/**
 * «Texnologlar API» — the connection «Texnolog chaqirish» sends leaders' calls
 * through (services/tech_calls.py, docs/technologists.md).
 *
 * Insight: the admin comes with what the module's owner issued — a key and a
 * callback secret, for the test server first and production later — and one
 * question: does it work, and which of our cells can call? So the card opens on
 * that status, the server is one switch, each switch position keeps its own
 * key and secret, and the check answers with the cells the module does not
 * know. The callback address and the functions to open are what the admin
 * hands back to the owner, so they sit ready to copy.
 *
 * Keys are stored sealed and SHOWN in plain text — the Tasker ruling
 * (2026-11-12). An admin or the `techcalls` tab's grant.
 */

const QK = ["admin-tech-calls"];
const input = "w-full h-[38px] px-3 rounded-xl text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]";
const inputStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };
const TONE = { ok: "#22c55e", warn: "#eab308", bad: "#ef4444", idle: "#94a3b8" };
const PERMS = "calls:create · calls:urgent · calls:photos · calls:read · calls:callback";

function Figure({ label, value, color }) {
  return (
    <div className="rounded-xl px-3.5 py-3 min-w-0" style={{ background: "var(--bg-inner)" }}>
      <div className="text-[11px] uppercase tracking-wide truncate" style={{ color: "var(--text-3)" }}>{label}</div>
      <div className="text-xl font-semibold tabular-nums mt-0.5" style={{ color: color || "var(--text-1)" }}>{value}</div>
    </div>
  );
}

function CopyBox({ text, label, onCopied }) {
  return (
    <div className="flex items-center gap-2 h-[38px] pl-3 pr-1 rounded-xl"
      style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
      <span className="flex-1 min-w-0 truncate text-xs font-mono" style={{ color: "var(--text-2)" }} title={text}>{text}</span>
      <Button size="sm" variant="ghost" aria-label={label} title={label}
        onClick={() => navigator.clipboard?.writeText(text).then(onCopied, () => {})}>
        <Copy size={14} />
      </Button>
    </div>
  );
}

export default function TechCallsSettings() {
  const T = useTechCallsText();
  const qc = useQueryClient();
  const { show: toast, node: toastNode } = useToast({ position: "bottom" });

  const { data, isLoading, isError } = useQuery({
    queryKey: QK,
    queryFn: () => api.get("/api/admin/tech-calls").then((r) => r.data),
  });

  // Drafts: null = untouched (the stored value shows).
  const [envDraft, setEnv] = useState(null);
  const [keyDraft, setKey] = useState(null);
  const [secretDraft, setSecret] = useState(null);
  const env = envDraft ?? data?.env ?? "test";
  const storedKey = data?.keys?.[env] || "";
  const storedSecret = data?.secrets?.[env] || "";
  const key = keyDraft ?? storedKey;
  const secret = secretDraft ?? storedSecret;
  const dirty = !!data && (env !== data.env || key.trim() !== storedKey || secret.trim() !== storedSecret);
  useLeaveGuard(dirty);

  const err = (e) => {
    const d = e?.response?.data?.detail;
    return typeof d === "string" ? d : d?.message || String(e?.message || e);
  };
  const save = useMutation({
    mutationFn: (body) => api.put("/api/admin/tech-calls", body).then((r) => r.data),
    onSuccess: (res) => { setEnv(null); setKey(null); setSecret(null); qc.setQueryData(QK, res); },
    onError: (e) => toast(err(e), "error"),
  });
  const check = useMutation({
    mutationFn: () => api.post("/api/admin/tech-calls/test").then((r) => r.data),
    onSuccess: (res) => qc.setQueryData(QK, res),
    onError: (e) => toast(err(e), "error"),
  });

  if (isError) return <EmptyState tone="danger" icon={AlertCircle} title={T.loadErr} message="" showUploadLink={false} />;
  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-[420px] rounded-2xl" />
        <SkeletonBlock className="h-[160px] rounded-2xl" />
      </div>
    );
  }

  const busy = save.isPending || check.isPending;
  const test = data.last_test && data.last_test.env === data.env ? data.last_test : null;
  const serverName = (e) => (e === "prod" ? T.prod : T.test);

  let tone = "idle";
  let status;
  if (check.isPending) status = T.st.checking;
  else if (!data.keys?.[data.env]) status = T.st.none;
  else if (!test) status = T.st.never;
  else if (!test.ok) { tone = "bad"; status = fill(T.st.failed, { at: fmtAt(test.at), why: T.e[test.code] || test.message || T.e.other }); }
  else if (test.closed?.length) { tone = "warn"; status = fill(T.st.closed, { server: serverName(test.env), at: fmtAt(test.at), what: test.closed.join(", ") }); }
  else { tone = "ok"; status = fill(T.st.ok, { server: serverName(test.env), at: fmtAt(test.at) }); }

  const onGo = async () => {
    if (dirty) {
      const body = { env };
      if (key.trim() !== storedKey) body.key = key.trim();
      if (secret.trim() !== storedSecret) body.secret = secret.trim();
      try { await save.mutateAsync(body); } catch { return; }
    }
    check.mutate();
  };

  const missing = test?.ok ? test.missing || [] : [];
  const renamed = test?.ok ? test.renamed || [] : [];

  return (
    <div className="space-y-4">
      <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <SectionHead icon={PhoneCall} title={T.title} />
        <div className="p-4 sm:p-5 space-y-4">
          <div className="flex items-start sm:items-center gap-2.5 min-h-[40px] px-3.5 py-2.5 rounded-xl text-sm"
            style={{ background: "var(--bg-inner)", color: "var(--text-1)" }} role="status" aria-live="polite">
            {check.isPending
              ? <Loader2 size={14} className="animate-spin flex-shrink-0" style={{ color: "var(--text-3)" }} />
              : <span aria-hidden className="mt-1.5 sm:mt-0 inline-block w-2 h-2 rounded-full flex-shrink-0" style={{ background: TONE[tone] }} />}
            <span className="min-w-0 sm:truncate" title={status}>{status}</span>
          </div>

          <div className="grid gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-end">
            <FormField label={T.server}>
              <SegmentedToggle value={env} onChange={(v) => { setEnv(v); setKey(null); setSecret(null); }}
                options={[["test", T.test], ["prod", T.prod]]} ariaLabel={T.server} />
            </FormField>
            <FormField label="URL">
              <div className="h-[38px] px-3 flex items-center rounded-xl text-xs font-mono overflow-x-auto whitespace-nowrap"
                style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}>
                {data.servers?.[env]}
              </div>
            </FormField>
          </div>

          <div className="grid gap-4 grid-cols-[minmax(0,1fr)] sm:grid-cols-2">
            <FormField label={T.key} required>
              {/* Plain text on purpose (the Tasker ruling); cleaned on save. */}
              <input value={key} onChange={(e) => setKey(e.target.value)} name={`tech-calls-key-${env}`}
                autoComplete="off" spellCheck={false} className={`${input} font-mono`} style={inputStyle} />
            </FormField>
            <FormField label={T.secret}>
              <input value={secret} onChange={(e) => setSecret(e.target.value)} name={`tech-calls-secret-${env}`}
                autoComplete="off" spellCheck={false} className={`${input} font-mono`} style={inputStyle} />
            </FormField>
          </div>

          <div className="grid gap-4 grid-cols-[minmax(0,1fr)] sm:grid-cols-2">
            <FormField label={T.callback}>
              <CopyBox text={data.callback_url} label={T.copy} onCopied={() => toast(T.copied, "success", 1500)} />
            </FormField>
            <FormField label={T.perms}>
              <CopyBox text={PERMS} label={T.copy} onCopied={() => toast(T.copied, "success", 1500)} />
            </FormField>
          </div>

          <div className="flex justify-end">
            <Button size="lg" variant="primary" loading={busy}
              disabled={busy || (!dirty && !data.keys?.[data.env])} onClick={onGo}>
              {dirty ? T.saveCheck : T.check}
            </Button>
          </div>
        </div>
      </section>

      {test?.ok && (
        <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <SectionHead icon={Grid3x3} title={T.resultTitle} subtitle={T.resultSub} />
          <div className="p-4 sm:p-5 space-y-4">
            <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
              <Figure label={T.directions} value={test.directions ?? "—"} />
              <Figure label={T.ours} value={test.cells ?? 0} />
              <Figure label={T.found} value={(test.cells ?? 0) - missing.length} color="#22c55e" />
              <Figure label={T.missing} value={missing.length} color={missing.length ? "#ef4444" : undefined} />
            </div>
            {missing.length > 0 && (
              <FormField label={T.missingList}>
                <div className="flex flex-wrap gap-1.5">
                  {missing.map((c) => (
                    <span key={c} className="px-2 py-0.5 rounded-md text-xs font-mono tabular-nums"
                      style={{ background: "var(--bg-inner)", color: "var(--text-1)" }}>{c}</span>
                  ))}
                </div>
              </FormField>
            )}
            {renamed.length > 0 && (
              <FormField label={T.renamed}>
                <div className="flex flex-wrap gap-1.5">
                  {renamed.map(([ours, theirs]) => (
                    <span key={ours} className="px-2 py-0.5 rounded-md text-xs font-mono tabular-nums"
                      style={{ background: "var(--bg-inner)", color: "var(--text-2)" }}>{ours} → {theirs}</span>
                  ))}
                </div>
              </FormField>
            )}
          </div>
        </section>
      )}
      {toastNode}
    </div>
  );
}
