import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, ShieldCheck, ShieldAlert, ShieldQuestion, Users, AlertCircle, Fingerprint } from "lucide-react";
import api from "../../utils/api";
import { useLeaveGuard } from "../../hooks/useLeaveGuard";
import Button from "../../components/ui/Button";
import FormField from "../../components/ui/FormField";
import StyledSelect from "../../components/ui/StyledSelect";
import SegmentedToggle from "../../components/ui/SegmentedToggle";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import { SectionHead } from "../../components/ui/DataTable";
import EmptyState from "../../components/ui/EmptyState";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { fmtAt } from "./VerifixParity";
import { useMailText, fill } from "../mailing/mailText";
import { QK as MAIL_QK } from "../mailing/mailUtil";

/**
 * «Pochta serveri» — where «Mailing» reaches mail.safiacorp.uz and which
 * certificate it trusts (routers/mailing.py `admin_router`, docs/mailing.md).
 *
 * Insight: the admin comes here because people cannot connect, and the one
 * question is «does the IMS reach the mail server, and does it trust it?». So
 * the card opens on the two ports' verdicts, each with the certificate the
 * server presented. A certificate no public authority signed is trusted only
 * by its FINGERPRINT, after the admin compares it with the one the mail
 * server's own admin sees (a confirm dialog shows it whole) — before that no
 * password is ever sent. Below: the addresses, and how many mailboxes are
 * connected (counts only, never whose).
 */

const QK = ["admin-mail"];
const input = "w-full h-[38px] px-3 rounded-xl text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]";
const inputStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };
const FIELDS = ["domain", "imap_host", "imap_port", "imap_security", "smtp_host", "smtp_port", "smtp_security", "save_sent"];
const pretty = (fp) => (fp || "").toUpperCase().match(/.{1,2}/g)?.join(":") || "";
const day = (iso) => (iso ? fmtAt(iso).slice(0, 10) : "—");

function Figure({ label, value }) {
  return (
    <div className="rounded-xl px-3.5 py-3 min-w-0" style={{ background: "var(--bg-inner)" }}>
      <div className="text-[11px] uppercase tracking-wide" style={{ color: "var(--text-3)" }}>{label}</div>
      <div className="text-xl font-semibold tabular-nums mt-0.5" style={{ color: "var(--text-1)" }}>{value ?? 0}</div>
    </div>
  );
}

export default function MailSettings() {
  const T = useMailText();
  const A = T.adm;
  const qc = useQueryClient();
  const { show: toast, node: toastNode } = useToast({ position: "bottom" });
  const [draft, setDraft] = useState(null);
  const [pin, setPin] = useState(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: QK,
    queryFn: () => api.get("/api/admin/mail").then((r) => r.data),
  });
  const cfg = { ...(data?.config || {}), ...(draft || {}) };
  const dirty = !!draft && FIELDS.some((k) => draft[k] !== undefined && String(draft[k]) !== String(data?.config?.[k]));
  useLeaveGuard(dirty);

  const err = (e) => {
    const d = e?.response?.data?.detail_raw ?? e?.response?.data?.detail;
    const code = d && typeof d === "object" ? d.code : d;
    return A.e[code] || (typeof code === "string" ? code : T.e.other);
  };
  const save = useMutation({
    mutationFn: async () => {
      const body = {};
      FIELDS.forEach((k) => { if (draft?.[k] !== undefined) body[k] = k.endsWith("_port") ? Number(draft[k]) : draft[k]; });
      await api.put("/api/admin/mail", body);
      return api.post("/api/admin/mail/test").then((r) => r.data);
    },
    onSuccess: (res) => { setDraft(null); fresh(res); toast(A.saved, "success"); },
    onError: (e) => toast(err(e), "error"),
  });
  // every answer here is a new verdict on the ports — «Pochta»'s own state
  // (`ready`, `send_ready`) is re-read, so its warning goes once trusted
  const fresh = (res) => { qc.setQueryData(QK, res); qc.invalidateQueries({ queryKey: MAIL_QK.state }); };
  const check = useMutation({
    mutationFn: () => api.post("/api/admin/mail/test").then((r) => r.data),
    onSuccess: fresh,
    onError: (e) => toast(err(e), "error"),
  });
  const trust = useMutation({
    mutationFn: (sha256) => api.post("/api/admin/mail/trust", { sha256 }).then((r) => r.data),
    onSuccess: (res) => { setPin(null); fresh(res); },
  });
  const untrust = useMutation({
    mutationFn: (sha256) => api.post("/api/admin/mail/untrust", { sha256 }).then((r) => r.data),
    onSuccess: fresh,
    onError: (e) => toast(err(e), "error"),
  });

  if (isError) return <EmptyState tone="danger" icon={AlertCircle} title={A.loadErr} message="" showUploadLink={false} />;
  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-[220px] rounded-2xl" />
        <SkeletonBlock className="h-[300px] rounded-2xl" />
      </div>
    );
  }

  const set = (k) => (v) => setDraft((d) => ({ ...(d || {}), [k]: v }));
  const probe = data.last_probe;
  const busy = save.isPending || check.isPending;
  const pins = data.config?.pins || [];

  const port = (kind) => {
    const p = probe?.[kind];
    const trustKey = p?.trust || null;
    const tone = !p ? "idle" : p.ok ? "ok" : "bad";
    const color = { ok: "var(--status-ok)", bad: "var(--status-bad)", idle: "var(--text-3)" }[tone];
    const Icon = !p ? ShieldQuestion : p.ok ? ShieldCheck : ShieldAlert;
    const cert = p?.cert;
    return (
      <div key={kind} className="rounded-xl p-3.5 space-y-2.5 min-w-0" style={{ background: "var(--bg-inner)" }}>
        <div className="flex items-start gap-2.5">
          <Icon size={18} style={{ color }} className="flex-shrink-0 mt-0.5" aria-hidden />
          <div className="min-w-0">
            <div className="text-sm font-semibold" style={{ color: "var(--text-1)" }}>{A[kind]}</div>
            <div className="text-xs" style={{ color: "var(--text-3)" }}>
              {p ? `${p.host}:${p.port} · ${A.sec[p.security] || p.security}${p.seconds != null ? ` · ${fill(A.seconds, { s: p.seconds })}` : ""}` : A.never}
            </div>
            <div className="text-xs mt-1 font-medium" style={{ color }} role="status">
              {busy ? A.checking : !p ? A.never : p.ok ? (A.trust[trustKey] || A.ok) : (trustKey === "untrusted" ? A.trust.untrusted : `${A.bad}${p.message ? ` — ${p.message}` : ""}`)}
            </div>
          </div>
        </div>
        {cert && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            <dt style={{ color: "var(--text-3)" }}>{A.subject}</dt><dd className="break-all" style={{ color: "var(--text-1)" }}>{cert.subject || "—"}</dd>
            <dt style={{ color: "var(--text-3)" }}>{A.issuer}</dt><dd className="break-all" style={{ color: "var(--text-1)" }}>{cert.issuer || "—"}</dd>
            <dt style={{ color: "var(--text-3)" }}>{A.valid}</dt><dd style={{ color: "var(--text-1)" }}>{cert.not_after ? fill(A.until, { d: day(cert.not_after) }) : "—"}</dd>
            <dt style={{ color: "var(--text-3)" }}>{A.fp}</dt><dd className="font-mono break-all text-[11px]" style={{ color: "var(--text-1)" }}>{pretty(cert.sha256)}</dd>
          </dl>
        )}
        {!!p?.capabilities?.length && (
          <p className="text-[11px] break-words" style={{ color: "var(--text-3)" }}>{A.caps}: {p.capabilities.join(" ")}</p>
        )}
        {cert && trustKey === "untrusted" && (
          <Button variant="primary" tint icon={<Fingerprint size={15} />} onClick={() => { trust.reset(); setPin(cert.sha256); }}>{A.trustBtn}</Button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <SectionHead icon={Mail} title={A.title} />
        <div className="p-4 sm:p-5 space-y-4">
          <p className="text-sm" style={{ color: "var(--text-2)" }}>{A.sub}</p>
          <div className="grid gap-3 md:grid-cols-2">{port("imap")}{port("smtp")}</div>
          {probe?.at && <p className="text-xs" style={{ color: "var(--text-3)" }}>{fill(A.lastAt, { at: fmtAt(probe.at) })}</p>}

          <div className="grid gap-x-5 gap-y-4 md:grid-cols-2 items-start pt-1">
            {["imap", "smtp"].map((k) => (
              <div key={k} className="grid grid-cols-[1fr_96px] gap-x-2 gap-y-3 items-start min-w-0">
                <FormField label={`${A[k]} — ${A.host}`}>
                  <input className={input} style={inputStyle} value={cfg[`${k}_host`] || ""} onChange={(e) => set(`${k}_host`)(e.target.value)} aria-label={`${A[k]} ${A.host}`} />
                </FormField>
                <FormField label={A.port}>
                  <input className={input} style={inputStyle} inputMode="numeric" value={cfg[`${k}_port`] ?? ""}
                    onChange={(e) => set(`${k}_port`)(e.target.value.replace(/\D/g, "").slice(0, 5))} aria-label={`${A[k]} ${A.port}`} />
                </FormField>
                <div className="col-span-2">
                  <FormField label={A.security}>
                    <StyledSelect value={cfg[`${k}_security`] || "ssl"} onChange={set(`${k}_security`)}
                      options={[{ value: "ssl", label: A.sec.ssl }, { value: "starttls", label: A.sec.starttls }]} ariaLabel={`${A[k]} ${A.security}`} />
                  </FormField>
                </div>
              </div>
            ))}
            <FormField label={A.domain} hint={A.domainHint}>
              <input className={input} style={inputStyle} value={cfg.domain || ""} onChange={(e) => set("domain")(e.target.value)} aria-label={A.domain} />
            </FormField>
            <FormField label={A.saveSent} hint={A.saveSentHint}>
              <SegmentedToggle value={cfg.save_sent ? "yes" : "no"} onChange={(v) => set("save_sent")(v === "yes")}
                options={[["yes", A.yes], ["no", A.no]]} ariaLabel={A.saveSent} />
            </FormField>
          </div>

          <div className="flex flex-wrap gap-2 justify-end">
            <Button variant="secondary" size="lg" onClick={() => check.mutate()} loading={check.isPending} disabled={busy}>{A.check}</Button>
            <Button variant="primary" size="lg" onClick={() => save.mutate()} loading={save.isPending} disabled={!dirty || busy}>{A.save}</Button>
          </div>
        </div>
      </section>

      <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <SectionHead icon={Fingerprint} title={A.pins} />
        <div className="p-4 sm:p-5 space-y-2">
          {!pins.length && <p className="text-sm" style={{ color: "var(--text-3)" }}>{A.pinsNone}</p>}
          {pins.map((fp) => (
            <div key={fp} className="flex items-center gap-3 rounded-xl px-3 py-2" style={{ background: "var(--bg-inner)" }}>
              <span className="font-mono text-[11px] break-all flex-1 min-w-0" style={{ color: "var(--text-1)" }}>{pretty(fp)}</span>
              <Button variant="danger" tint onClick={() => untrust.mutate(fp)} loading={untrust.isPending && untrust.variables === fp}>{A.untrustBtn}</Button>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <SectionHead icon={Users} title={A.stats} />
        <div className="p-4 sm:p-5 grid gap-3 grid-cols-1 sm:grid-cols-3">
          <Figure label={A.connected} value={data.stats?.connected} />
          <Figure label={A.needs} value={data.stats?.needs_password} />
          <Figure label={A.refused} value={data.stats?.refused_24h} />
        </div>
      </section>

      <ConfirmDialog open={!!pin} title={A.trustTitle} confirmLabel={A.trustGo} loading={trust.isPending}
        error={trust.isError ? err(trust.error) : null}
        message={(
          <span className="block space-y-2">
            <span className="block">{A.trustText}</span>
            <span className="block font-mono text-xs break-all p-2 rounded-lg" style={{ background: "var(--bg-inner)", color: "var(--text-1)" }}>{pretty(pin)}</span>
          </span>
        )}
        onConfirm={() => trust.mutate(pin)} onCancel={() => setPin(null)} />
      {toastNode}
    </div>
  );
}
