import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Copy, PlugZap, CheckCircle2, AlertTriangle, Loader2, KeyRound, RefreshCw, Send } from "lucide-react";
import api from "../../utils/api";
import { copyText } from "../../utils/copyText";
import { useLeaveGuard } from "../../hooks/useLeaveGuard";
import Button from "../../components/ui/Button";
import FormField from "../../components/ui/FormField";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import { SectionHead } from "../../components/ui/DataTable";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { fmtAt } from "./VerifixParity";
import { useHubText, fill } from "./hubText";

/**
 * «Hub» — the task sync with the food-safety Hub (docs/hub-sync.md). Phase 1:
 * the connection. Our side: our address and key A, which the Hub calls us
 * with (made by the server, rotated here). The Hub's side: its address and
 * key B, which it issued for our calls. A test calls the Hub's /directory.
 * Every key is SHOWN — the operator's ruling on integration tokens.
 */

const QK = ["admin-hub"];
const inputCls = "w-full px-3 py-2 rounded-xl text-sm outline-none";
const inputStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };
const card = { background: "var(--bg-card)", border: "1px solid var(--border)" };

function Shown({ label, value, T, onCopy }) {
  return (
    <FormField label={label}>
      <div className="flex items-center gap-2">
        <input readOnly value={value || ""} onFocus={(e) => e.target.select()} data-no-draft
          className={`${inputCls} font-mono`} style={inputStyle} />
        <Button size="lg" variant="secondary" disabled={!value} onClick={() => onCopy(value)}
          aria-label={T.copy} title={T.copy}>
          <Copy size={16} />
        </Button>
      </div>
    </FormField>
  );
}

export default function HubSettings() {
  const T = useHubText();
  const qc = useQueryClient();
  const { show: toast, node: toastNode } = useToast({ position: "bottom" });
  const { data, isLoading } = useQuery({
    queryKey: QK,
    queryFn: () => api.get("/api/admin/hub").then((r) => r.data),
    // While a pull runs, its report is read every few seconds; while changes wait to be sent, now and then.
    refetchInterval: (q) => (q.state.data?.pull_running ? 3000 : q.state.data?.outbox?.pending ? 15000 : false),
  });

  // The fields show what is stored until edited (null = untouched).
  const [baseDraft, setBase] = useState(null);
  const base = baseDraft ?? (data?.base || "");
  const [keyDraft, setKey] = useState(null);
  const keyB = keyDraft ?? (data?.key_out || "");
  const [confirming, setConfirming] = useState(false);
  const [typedA, setTypedA] = useState("");
  const typedOk = /^[\x21-\x7e]{24,300}$/.test(typedA.trim());   // hub_sync.typed_key's rule

  const keyEdited = !!data && keyB.trim() !== (data.key_out || "");
  const dirty = !!data && (base.trim() !== (data.base || "") || keyEdited);
  useLeaveGuard(dirty);

  const err = (e) => e?.response?.data?.detail || String(e?.message || e);
  const stored = (res) => qc.setQueryData(QK, res);
  const save = useMutation({
    mutationFn: (body) => api.put("/api/admin/hub", body).then((r) => r.data),
    onSuccess: (res) => { setBase(null); setKey(null); stored(res); toast(T.saved, "success"); },
    onError: (e) => toast(err(e), "error"),
  });
  const rotate = useMutation({
    // "typed": the Hub's own key A becomes the next key (the Hub issues PARTNER_SYNC_KEY_OUT).
    mutationFn: (action) => api.post("/api/admin/hub/key",
      action === "typed" ? { action: "next", key: typedA.trim() } : { action }).then((r) => r.data),
    onSuccess: (res) => { setConfirming(false); setTypedA(""); stored(res); },
    // Inside the dialog when it is open (the template's rule), a toast otherwise.
    onError: (e) => { if (!confirming) toast(err(e), "error"); },
  });
  const test = useMutation({
    mutationFn: () => api.post("/api/admin/hub/test").then((r) => r.data),
    onSuccess: (res) => qc.setQueryData(QK, (old) => (old ? { ...old, last_test: res } : old)),
    onError: (e) => toast(err(e), "error"),
  });
  const pull = useMutation({
    mutationFn: () => api.post("/api/admin/hub/pull").then((r) => r.data),
    onSuccess: stored,
    onError: (e) => toast(err(e), "error"),
  });
  const retry = useMutation({
    mutationFn: (id) => api.post(`/api/admin/hub/outbox/${id}/retry`).then((r) => r.data),
    onSuccess: (res) => { stored(res); toast(T.outResent, "success"); },
    onError: (e) => toast(err(e), "error"),
  });
  const copy = async (v) => {
    const ok = await copyText(v);
    toast(ok ? T.copied : T.copyFailed, ok ? "success" : "error");
  };

  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-56 rounded-2xl" />
        <SkeletonBlock className="h-48 rounded-2xl" />
      </div>
    );
  }

  const ourUrl = `${window.location.origin}${data.our_path}`;
  const shown = data.last_test;
  const ok = shown?.ok;
  const tone = ok ? "#22c55e" : "#ef4444";
  const lp = data.last_pull;
  const running = data.pull_running || pull.isPending;

  return (
    <div className="space-y-4">
      {/* ── our side: what the Hub team is given ───────────────────────── */}
      <div className="rounded-2xl overflow-hidden" style={card}>
        <SectionHead icon={ArrowLeftRight} title={T.oursTitle} />
        <div className="p-4 sm:p-5 space-y-4">
          <Shown label={T.ourUrl} value={ourUrl} T={T} onCopy={copy} />
          <Shown label={T.keyA} value={data.key_in} T={T} onCopy={copy} />
          {data.key_in_next && <Shown label={T.keyNext} value={data.key_in_next} T={T} onCopy={copy} />}
          {!data.key_in_next && (
            <FormField label={T.hubKeyA} hint={T.hubKeyHint}>
              <input value={typedA} onChange={(e) => setTypedA(e.target.value)} autoComplete="off" spellCheck={false}
                className={`${inputCls} font-mono`} style={inputStyle} />
            </FormField>
          )}
          <div className="flex items-center gap-2 flex-wrap">
            {data.key_in_next ? (
              <>
                <Button size="lg" variant="primary" onClick={() => { rotate.reset(); setConfirming(true); }}>{T.promote}</Button>
                <Button size="lg" variant="secondary" loading={rotate.isPending && rotate.variables === "cancel"}
                  onClick={() => rotate.mutate("cancel")}>{T.cancel}</Button>
              </>
            ) : (
              <>
                <Button size="lg" variant="secondary" loading={rotate.isPending && rotate.variables === "next"}
                  disabled={rotate.isPending} onClick={() => rotate.mutate("next")}>
                  <KeyRound size={16} /> {T.rotate}
                </Button>
                <Button size="lg" variant="secondary" loading={rotate.isPending && rotate.variables === "typed"}
                  disabled={!typedOk || rotate.isPending} onClick={() => rotate.mutate("typed")}>
                  {T.useHubKey}
                </Button>
              </>
            )}
          </div>
          <div className="text-xs" style={{ color: "var(--text-3)" }}>
            {data.last_in ? fill(T.lastIn, { at: fmtAt(data.last_in.at), path: data.last_in.path }) : T.lastInNever}
          </div>
        </div>
      </div>

      {/* ── the Hub's side: what the Hub team gave us ──────────────────── */}
      <div className="rounded-2xl overflow-hidden" style={card}>
        <SectionHead icon={KeyRound} title={T.hubTitle} />
        <div className="p-4 sm:p-5 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label={T.base} required>
              <input value={base} onChange={(e) => setBase(e.target.value)} autoComplete="off" spellCheck={false}
                placeholder="https://…/hub/api/partner-sync/v1" className={`${inputCls} font-mono`} style={inputStyle} />
            </FormField>
            <FormField label={T.keyB} required
              error={data.key_out_readable === false && !keyEdited ? T.keyBUnreadable : undefined}>
              <input value={keyB} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false}
                className={`${inputCls} font-mono`} style={inputStyle} />
            </FormField>
          </div>
          <Button size="lg" variant="primary" loading={save.isPending} disabled={!dirty}
            onClick={() => save.mutate({
              base: base.trim(),
              // An emptied field removes the stored key.
              ...(keyEdited ? (keyB.trim() ? { key_out: keyB.trim() } : { clear_key_out: true }) : {}),
            })}>
            {T.save}
          </Button>
        </div>
      </div>

      {/* ── the test: our call to the Hub's /directory ─────────────────── */}
      <div className="rounded-2xl overflow-hidden" style={card}>
        <SectionHead icon={PlugZap} title={T.testTitle}
          right={(
            <Button size="md" variant="secondary" loading={test.isPending} disabled={dirty || test.isPending}
              onClick={() => test.mutate()}>
              {T.test}
            </Button>
          )} />
        <div className="px-4 py-3">
          {test.isPending ? (
            <span className="flex items-center gap-2 text-xs" style={{ color: "var(--text-3)" }}>
              <Loader2 size={14} className="animate-spin" /> {T.testing}
            </span>
          ) : dirty ? (
            <span className="text-xs" style={{ color: "var(--text-3)" }}>{T.saveFirst}</span>
          ) : !shown ? (
            <span className="text-xs" style={{ color: "var(--text-3)" }}>{T.never}</span>
          ) : (
            <div className="rounded-xl px-3 py-2.5 text-sm flex items-start gap-2"
              style={{ background: `${tone}14`, border: `1px solid ${tone}55`, color: "var(--text-1)" }}>
              {ok ? <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0" style={{ color: tone }} />
                : <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" style={{ color: tone }} />}
              <div className="min-w-0">
                <div>{fill(T.r[shown.code] || T.r.status, { people: shown.people ?? 0, departments: shown.departments ?? 0 })}</div>
                <div className="text-xs mt-0.5 break-words" style={{ color: "var(--text-3)" }}>
                  {fill(T.lastRun, { at: fmtAt(shown.at), by: shown.by || "—", s: Math.max(1, Math.round((shown.ms || 0) / 1000)) })}
                  {[shown.status, shown.message].filter(Boolean).map((x) => ` · ${x}`).join("")}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── the nightly pull: the Hub's tasks read, our copy repaired ───── */}
      <div className="rounded-2xl overflow-hidden" style={card}>
        <SectionHead icon={RefreshCw} title={T.pullTitle}
          subtitle={fill(T.pullSub, { held: data.tasks?.held ?? 0 })}
          right={(
            <Button size="md" variant="secondary" loading={running} disabled={dirty || running}
              onClick={() => pull.mutate()}>
              {T.pullRun}
            </Button>
          )} />
        <div className="px-4 py-3">
          {running ? (
            <span className="flex items-center gap-2 text-xs" style={{ color: "var(--text-3)" }}>
              <Loader2 size={14} className="animate-spin" /> {T.pullRunning}
            </span>
          ) : !lp ? (
            <span className="text-xs" style={{ color: "var(--text-3)" }}>{T.pullNever}</span>
          ) : (() => {
            const pt = lp.ok ? "#22c55e" : "#ef4444";
            const read = lp.code === "ok";
            return (
              <div className="rounded-xl px-3 py-2.5 text-sm flex items-start gap-2"
                style={{ background: `${pt}14`, border: `1px solid ${pt}55`, color: "var(--text-1)" }}>
                {lp.ok ? <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0" style={{ color: pt }} />
                  : <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" style={{ color: pt }} />}
                <div className="min-w-0">
                  <div>{read ? fill(T.pullDone, lp) : (T.r[lp.code] || T.r.status)}</div>
                  {lp.error_count > 0 && <div>{fill(T.pullErrors, { n: lp.error_count })}</div>}
                  {(lp.errors || []).slice(0, 5).map((e, i) => (
                    <div key={i} className="text-xs break-words" style={{ color: "var(--text-3)" }}>
                      {[e.hub, e.message].filter(Boolean).join(" · ")}
                    </div>
                  ))}
                  <div className="text-xs mt-0.5 break-words" style={{ color: "var(--text-3)" }}>
                    {fill(T.lastRun, { at: fmtAt(lp.at), by: lp.by === "auto" ? T.auto : (lp.by || "—"), s: Math.max(1, Math.round((lp.ms || 0) / 1000)) })}
                    {lp.message ? ` · ${lp.message}` : ""}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* ── the sender: our changes on their way to the Hub ─────────────── */}
      {data.outbox && (() => {
        const ob = data.outbox;
        return (
          <div className="rounded-2xl overflow-hidden" style={card}>
            <SectionHead icon={Send} title={T.outTitle} subtitle={T.outSub} />
            <div className="px-4 py-3 space-y-2">
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums" style={{ color: "var(--text-2)" }}>
                <span>{fill(T.outPending, { n: ob.pending })}</span>
                <span style={ob.failed_count ? { color: "#ef4444" } : undefined}>{fill(T.outFailed, { n: ob.failed_count })}</span>
                <span>{fill(T.outSent, { n: ob.sent })}</span>
              </div>
              <div className="text-xs" style={{ color: "var(--text-3)" }}>
                {ob.last_ok ? fill(T.outLastOk, { at: fmtAt(ob.last_ok) }) : T.outNeverOk}
                {ob.oldest_pending ? ` · ${fill(T.outOldest, { at: fmtAt(ob.oldest_pending) })}` : ""}
              </div>
              {ob.unauthorized && (
                <div className="rounded-xl px-3 py-2 text-sm flex items-start gap-2"
                  style={{ background: "#ef444414", border: "1px solid #ef444455", color: "var(--text-1)" }}>
                  <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" style={{ color: "#ef4444" }} />
                  {T.outUnauthorized}
                </div>
              )}
              {ob.failed.length ? (
                <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
                  {ob.failed.map((f) => (
                    <li key={f.id} className="flex items-center gap-3 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm truncate" style={{ color: "var(--text-1)" }}>
                          {f.task_id ? `${f.number || f.task_id} · ${f.title || ""}` : T.outGone}
                        </div>
                        <div className="text-xs truncate" style={{ color: "var(--text-3)" }} title={f.error || ""}>
                          {[f.what, f.status, f.error, fmtAt(f.at)].filter(Boolean).join(" · ")}
                        </div>
                      </div>
                      <Button size="md" variant="secondary" loading={retry.isPending && retry.variables === f.id}
                        disabled={retry.isPending} onClick={() => retry.mutate(f.id)}>
                        {T.outRetry}
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-xs" style={{ color: "var(--text-3)" }}>{T.outNone}</div>
              )}
            </div>
          </div>
        );
      })()}

      <ConfirmDialog open={confirming} title={T.promoteTitle} message={T.promoteMsg} confirmLabel={T.promote}
        loading={rotate.isPending} error={rotate.isError ? err(rotate.error) : null} onCancel={() => setConfirming(false)} onConfirm={() => rotate.mutate("promote")} />
      {toastNode}
    </div>
  );
}
