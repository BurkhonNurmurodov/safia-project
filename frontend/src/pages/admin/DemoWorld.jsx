import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clapperboard, Copy, Loader2, AlertCircle, Send, UserMinus } from "lucide-react";
import api from "../../utils/api";
import { openDemoTab } from "../../utils/session";
import ActionMenu from "../../components/ui/ActionMenu";
import Button from "../../components/ui/Button";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import FormField from "../../components/ui/FormField";
import { SectionHead } from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { fmtAt } from "./VerifixParity";
import { useTranslit } from "../../utils/transliterate";
import { useDemoText, fill } from "./demoWorldText";

/**
 * «Demo brigadir» — the demo world's card (docs/demo-brigadir.md): a brigadir
 * login whose every page reads an invented unit in a schema of its own, for
 * recording tutorial videos on production without touching its data.
 *
 * Insight: the admin comes here for the login to hand the person recording,
 * and, before a recording, for clean data dated from today. So the card opens
 * on whether the world is built, then the login (shown in plain text, with a
 * copy button each — an admin card never masks a secret), then the two acts:
 * rebuild from today, or remove. An admin or the `demo` tab's grant.
 */

const QK = ["admin-demo-world"];
const TONE = { ok: "#22c55e", warn: "#eab308", idle: "#94a3b8" };
const box = "w-full h-[38px] px-3 rounded-xl text-sm font-mono outline-none flex items-center";
const boxStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };

function Dot({ tone }) {
  return <span aria-hidden className="inline-block w-2 h-2 rounded-full flex-shrink-0" style={{ background: TONE[tone] }} />;
}

function Secret({ label, value, T, onCopied }) {
  return (
    <FormField label={label}>
      <div className="flex gap-2">
        <div className={`${box} min-w-0 select-all`} style={boxStyle}>
          <span className="truncate">{value || "—"}</span>
        </div>
        <Button size="lg" variant="secondary" aria-label={`${T.copy}: ${label}`} title={T.copy}
          disabled={!value}
          onClick={() => navigator.clipboard?.writeText(value).then(onCopied, () => {})}>
          <Copy size={15} />
        </Button>
      </div>
    </FormField>
  );
}

export default function DemoWorld() {
  const T = useDemoText();
  const { tl } = useTranslit();
  const qc = useQueryClient();
  const { show: toast, node: toastNode } = useToast({ position: "bottom" });
  const [ask, setAsk] = useState(null); // "rebuild" | "remove" | null

  const { data, isLoading, isError } = useQuery({
    queryKey: QK,
    queryFn: () => api.get("/api/admin/demo-world").then((r) => r.data),
  });

  const why = (e) => T.e[e?.response?.data?.detail] || T.e.other;
  const rebuild = useMutation({
    mutationFn: () => api.post("/api/admin/demo-world/rebuild").then((r) => r.data),
    onSuccess: (res) => { qc.setQueryData(QK, res); setAsk(null); toast(T.done, "success"); },
    // «Yaratish» runs with no dialog to carry the failure: a toast does.
    onError: (e) => { if (!ask) toast(why(e), "error"); },
  });
  // The demo in THIS tab only (in Telegram, this mini app) — the admin's own
  // session stays in storage, and «Chiqish» or closing the tab returns to it.
  const open = useMutation({
    mutationFn: () => api.post("/api/auth/web/login", { username: data.username, password: data.password })
      .then((r) => openDemoTab(r.data.token)),
    onError: () => toast(T.e.other, "error"),
  });
  // A Telegram account taken off the demo: its next launch is the real sign-in.
  const drop = useMutation({
    mutationFn: (tid) => api.delete(`/api/admin/demo-world/members/${tid}`).then((r) => r.data),
    onSuccess: (res) => { qc.setQueryData(QK, res); toast(T.tg.dropped, "success"); },
    onError: () => toast(T.e.other, "error"),
  });
  const remove = useMutation({
    mutationFn: () => api.delete("/api/admin/demo-world").then((r) => r.data),
    onSuccess: (res) => { qc.setQueryData(QK, res); setAsk(null); toast(T.removed, "success"); },
  });

  if (isError) return <EmptyState tone="danger" icon={AlertCircle} title={T.loadErr} message="" showUploadLink={false} />;
  if (isLoading || !data) return <SkeletonBlock className="h-[236px] rounded-2xl" />;

  let tone = "idle";
  let status = T.st.none;
  if (rebuild.isPending) status = T.st.working;
  else if (data.exists && data.current) { tone = "ok"; status = fill(T.st.ready, { at: fmtAt(data.built_at) }); }
  else if (data.exists) { tone = "warn"; status = T.st.stale; }

  const members = data.members || [];
  const busy = rebuild.isPending || remove.isPending || open.isPending;
  const pending = ask === "rebuild" ? rebuild : remove;

  return (
    <div className="space-y-4">
      <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <SectionHead icon={Clapperboard} title={T.title} />
        <div className="p-4 sm:p-5 space-y-4">
          <div className="flex items-start sm:items-center gap-2.5 min-h-[40px] px-3.5 py-2.5 rounded-xl text-sm"
            style={{ background: "var(--bg-inner)", color: "var(--text-1)" }} role="status" aria-live="polite">
            {rebuild.isPending
              ? <Loader2 size={14} className="animate-spin flex-shrink-0" style={{ color: "var(--text-3)" }} />
              : <span className="mt-1.5 sm:mt-0 flex"><Dot tone={tone} /></span>}
            <span className="min-w-0">{status}</span>
          </div>

          {data.exists && (
            <div className="grid gap-3 sm:gap-4 sm:grid-cols-2">
              <Secret label={T.login} value={data.username} T={T} onCopied={() => toast(T.copied, "success")} />
              <Secret label={T.password} value={data.password} T={T} onCopied={() => toast(T.copied, "success")} />
            </div>
          )}

          <div className="flex flex-wrap gap-2 justify-end">
            {data.exists && (
              <Button size="lg" variant="danger" tint disabled={busy} onClick={() => setAsk("remove")}>
                {T.remove}
              </Button>
            )}
            {data.exists && data.password && (
              <Button size="lg" variant="secondary" loading={open.isPending} disabled={busy}
                onClick={() => open.mutate()}>
                {T.open}
              </Button>
            )}
            <Button size="lg" variant="primary" loading={rebuild.isPending} disabled={busy}
              onClick={() => (data.exists ? setAsk("rebuild") : rebuild.mutate())}>
              {data.exists ? T.rebuild : T.create}
            </Button>
          </div>
        </div>
      </section>

      <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <SectionHead icon={Send} title={T.tg.title}
          right={<span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{members.length}</span>} />
        {members.length === 0 ? (
          <div className="px-4 sm:px-5 py-4 text-sm" style={{ color: "var(--text-3)" }}>{T.tg.none}</div>
        ) : (
          <ul>
            {members.map((m) => {
              const waiting = m.status === "pending";
              return (
                <li key={m.telegram_id} className="flex items-center gap-3 px-4 sm:px-5 py-2"
                  style={{ borderTop: "1px solid var(--border)" }}>
                  <span className="min-w-0 flex-1 truncate text-sm" style={{ color: "var(--text-1)" }}>
                    {tl(m.name)}
                    {m.username && <span style={{ color: "var(--text-3)" }}>{`  @${m.username}`}</span>}
                  </span>
                  <span className="flex items-center gap-1.5 text-xs whitespace-nowrap" style={{ color: "var(--text-2)" }}>
                    <Dot tone={waiting ? "warn" : "ok"} />
                    {waiting ? T.tg.pending : T.tg.approved}
                  </span>
                  <ActionMenu
                    label={fill(T.tg.menu, { name: tl(m.name) })}
                    items={[{ key: "drop", label: T.tg.drop, icon: UserMinus, tone: "danger",
                      disabled: drop.isPending, onSelect: () => drop.mutate(m.telegram_id) }]}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={!!ask}
        tone={ask === "remove" ? "danger" : "warning"}
        title={ask === "remove" ? T.removeQ : T.rebuildQ}
        message={ask === "remove" ? T.removeMsg : T.rebuildMsg}
        confirmLabel={ask === "remove" ? T.remove : T.rebuild}
        loading={pending.isPending}
        error={pending.isError ? why(pending.error) : null}
        onCancel={() => { if (!pending.isPending) { setAsk(null); rebuild.reset(); remove.reset(); } }}
        onConfirm={() => pending.mutate()}
      />
      {toastNode}
    </div>
  );
}
