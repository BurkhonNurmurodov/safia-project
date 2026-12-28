import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Loader2, AlertCircle } from "lucide-react";
import api from "../../utils/api";
import { useLeaveGuard } from "../../hooks/useLeaveGuard";
import Button from "../../components/ui/Button";
import FormField from "../../components/ui/FormField";
import { SectionHead } from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { fmtAt } from "./VerifixParity";
import { fill } from "./attestText";
import { useKaizenAdminText } from "./kaizenText";
import KaizenPeople, { PEOPLE_QK } from "./KaizenPeople";

/**
 * «Kaizen ilovasi» — the key to safia-kaizen.uz's projects
 * (services/kaizen_app.py, docs/kaizen.md): the status, one field, one button
 * that saves and reads. The «Attestatsiya (learn)» card's layout; the key is
 * shown in plain text (the Tasker ruling, 2026-11-12).
 */
const QK = ["admin-kaizen-app"];
const URL = "/api/admin/kaizen-app";
const box = { background: "var(--bg-inner)", border: "1px solid var(--border)" };

export default function KaizenSettings() {
  const T = useKaizenAdminText();
  const qc = useQueryClient();
  const { show: toast, node: toastNode } = useToast({ position: "bottom" });
  const { data, isLoading, isError } = useQuery({ queryKey: QK, queryFn: () => api.get(URL).then((r) => r.data) });

  const [draft, setDraft] = useState(null);      // null = untouched
  const key = draft ?? (data?.key || "");
  const dirty = !!data && key.trim() !== (data.key || "");
  useLeaveGuard(dirty);

  const go = useMutation({
    mutationFn: async () => {
      if (dirty) {
        const saved = (await api.put(URL, { key: key.trim() })).data;
        setDraft(null);
        qc.setQueryData(QK, saved);
        if (!saved.configured) { toast(T.cleared, "success"); return saved; }
      }
      return (await api.post(`${URL}/read`)).data;
    },
    // a new copy may name new people: «Odamlar» is counted again
    onSuccess: (res) => { qc.setQueryData(QK, res); qc.invalidateQueries({ queryKey: PEOPLE_QK }); },
    onError: (e) => toast(String(e?.response?.data?.detail || e?.message || e), "error"),
  });

  if (isError) return <EmptyState tone="danger" icon={AlertCircle} title={T.loadErr} message="" showUploadLink={false} />;
  if (isLoading || !data) return <SkeletonBlock className="h-[260px] rounded-2xl" />;

  const counts = Object.entries(data.counts || {});
  const n = counts.reduce((sum, [, v]) => sum + v, 0);
  const [tone, status] = go.isPending ? ["#94a3b8", T.checking]
    : !data.configured ? ["#94a3b8", T.none]
    : data.error ? ["#ef4444", fill(T.failed, { at: fmtAt(data.tried_at), why: T.e[data.error] || T.e.other })]
    : !data.read_at ? ["#94a3b8", T.never]
    : ["#22c55e", fill(T.ok, { n, at: fmtAt(data.read_at) })];

  return (
    <div className="space-y-4">
    <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead icon={KeyRound} title={T.title} />
      <div className="p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2.5 min-h-[40px] px-3.5 py-2.5 rounded-xl text-sm"
          style={{ background: "var(--bg-inner)", color: "var(--text-1)" }} role="status" aria-live="polite">
          {go.isPending ? <Loader2 size={14} className="animate-spin flex-shrink-0" style={{ color: "var(--text-3)" }} />
            : <span aria-hidden className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: tone }} />}
          <span className="min-w-0">{status}</span>
        </div>
        <FormField label={T.address}>
          <div className="h-[38px] px-3 flex items-center rounded-xl text-xs font-mono overflow-x-auto whitespace-nowrap" style={{ ...box, color: "var(--text-2)" }}>
            GET {data.url}
          </div>
        </FormField>
        <div className="grid gap-3 sm:gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <FormField label={T.key} required>
            <input value={key} onChange={(e) => setDraft(e.target.value)} name="kaizen-app-key" autoComplete="off" spellCheck={false}
              className="w-full h-[38px] px-3 rounded-xl text-sm font-mono outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
              style={{ ...box, color: "var(--text-1)" }} />
          </FormField>
          <Button size="lg" variant="primary" loading={go.isPending} disabled={go.isPending || (!dirty && !data.configured)} onClick={() => go.mutate()}>
            {dirty ? T.saveCheck : T.check}
          </Button>
        </div>
        {counts.length > 1 && (
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs tabular-nums" style={{ color: "var(--text-2)" }}>
            {counts.map(([k, v]) => <span key={k}>{T.types[k] || k}: <b style={{ color: "var(--text-1)" }}>{v}</b></span>)}
          </div>
        )}
      </div>
      {toastNode}
    </section>
    {/* who the projects name, tied to Verifix and to their profiles — once a copy is kept */}
    {data.read_at && <KaizenPeople T={T} />}
    </div>
  );
}
