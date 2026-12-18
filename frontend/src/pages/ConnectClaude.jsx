import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useLocation, useNavigate } from "react-router-dom";
import { Plug, Send, ShieldCheck, Loader2, Ban } from "lucide-react";
import api from "../utils/api";
import { useLang } from "../context/LangContext";
import Button from "../components/ui/Button";
import ErrorScreen from "../components/ui/ErrorScreen";
import { SkeletonBlock } from "../components/ui/Skeleton";

/**
 * «Claude Telegram'ingizga ulansinmi?» — the OAuth consent of the Telegram
 * MCP connector (/connect/claude; docs/telegram-claude.md, 2026-12-18).
 *
 * claude.ai sends the person here (through /api/mcp/oauth/authorize) in a
 * browser window of its own; AuthGate signs them in to the IMS first if the
 * window has no session. «Ruxsat berish» mints a code for the signed-in
 * PROFILE and sends the window back to Claude; «Rad etish» sends a refusal.
 * Drawn without the app shell: the window exists for this one question, and
 * the answer always leaves it (the redirect is the way out — no back needed).
 */

const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => (p[k] ?? ""));
const KEYS = ["response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method", "state", "scope", "resource"];

export default function ConnectClaude() {
  const { t } = useLang();
  const { search } = useLocation();
  const navigate = useNavigate();
  const params = useMemo(() => {
    const sp = new URLSearchParams(search);
    return Object.fromEntries(KEYS.filter((k) => sp.get(k)).map((k) => [k, sp.get(k)]));
  }, [search]);
  const [leaving, setLeaving] = useState(false);

  const info = useQuery({
    queryKey: ["tg-claude-consent", search],
    queryFn: () => api.get("/api/tg-claude/oauth/client", { params }).then((r) => r.data),
    retry: false,
  });
  // A malformed request is answered to Claude straight away.
  useEffect(() => {
    if (info.data?.redirect) {
      setLeaving(true);
      window.location.assign(info.data.redirect);
    }
  }, [info.data]);

  const answer = useMutation({
    mutationFn: (approve) => api.post("/api/tg-claude/oauth/approve", { params, approve }).then((r) => r.data),
    onSuccess: (d) => { setLeaving(true); window.location.assign(d.redirect); },
  });

  const shell = (children) => (
    <div className="min-h-[100dvh] flex items-center justify-center p-4"
      style={{ background: "var(--bg-base)", paddingTop: "calc(var(--tg-safe-top, 0px) + 16px)" }}>
      <div className="w-full max-w-md rounded-2xl p-6 space-y-4" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        {children}
      </div>
    </div>
  );

  if (info.isLoading || leaving) {
    return shell(
      <div className="space-y-3" aria-busy="true">
        {leaving ? (
          <p className="flex items-center gap-2 text-sm" style={{ color: "var(--text-2)" }}>
            <Loader2 size={16} className="animate-spin" /> {t("tgc.cs.redirecting")}
          </p>
        ) : (
          <>
            <SkeletonBlock className="h-10 w-10 rounded-xl" />
            <SkeletonBlock className="h-6 rounded" />
            <SkeletonBlock className="h-24 rounded-xl" />
          </>
        )}
      </div>,
    );
  }
  const d = info.data || {};
  if (info.error || d.error || !params.client_id) {
    return (
      <ErrorScreen tone="warning" icon={Ban} title={t("tgc.cs.bad")}
        message={d.message || t("tgc.cs.badBody")}
        action={{ label: t("tgc.cs.openPage"), onClick: () => navigate("/telegram-claude") }} />
    );
  }

  const acc = d.account || {};
  const connected = acc.status === "connected";
  return shell(
    <>
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-xl grid place-items-center flex-shrink-0" style={{ background: "rgba(249,115,22,0.14)" }}>
          <Plug size={20} style={{ color: "#f97316" }} />
        </span>
        <h1 className="text-lg font-semibold leading-snug" style={{ color: "var(--text-1)" }}>{t("tgc.cs.title")}</h1>
      </div>
      <p className="text-sm" style={{ color: "var(--text-2)" }}>{fill(t("tgc.cs.body"), { client: d.client || "Claude" })}</p>

      <div className="rounded-xl px-3 py-2.5 space-y-1" style={{ background: "var(--bg-inner)" }}>
        <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>{t("tgc.cs.account")}</div>
        {connected ? (
          <div className="flex items-center gap-2 text-sm" style={{ color: "var(--text-1)" }}>
            <Send size={14} style={{ color: "#3b82f6" }} />
            <span className="truncate">{acc.name}{acc.username ? ` · @${acc.username}` : ""}</span>
          </div>
        ) : (
          <p className="text-sm" style={{ color: "var(--text-2)" }}>{t("tgc.cs.noAccount")}</p>
        )}
        {d.who && <p className="text-xs" style={{ color: "var(--text-3)" }}>{fill(t("tgc.cs.as"), { who: d.who })}</p>}
      </div>

      <p className="flex items-start gap-2 text-sm" style={{ color: "var(--text-2)" }}>
        <ShieldCheck size={16} className="mt-0.5 flex-shrink-0" style={{ color: "var(--status-ok)" }} />
        <span>{t("tgc.cs.can")}</span>
      </p>
      {d.redirect_host && <p className="text-xs" style={{ color: "var(--text-3)" }}>{fill(t("tgc.cs.returns"), { host: d.redirect_host })}</p>}
      {d.impersonated && <p className="text-sm" style={{ color: "var(--status-bad)" }}>{t("tgc.cs.imp")}</p>}
      {answer.error && (
        <p className="text-sm" style={{ color: "var(--status-bad)" }}>
          {String(answer.error?.response?.data?.detail || answer.error?.message || "").split("|").pop()}
        </p>
      )}

      <div className="flex justify-end gap-2 pt-1">
        <Button variant="secondary" size="lg" disabled={answer.isPending} onClick={() => answer.mutate(false)}>{t("tgc.cs.deny")}</Button>
        <Button variant="primary" size="lg" loading={answer.isPending} disabled={d.impersonated} onClick={() => answer.mutate(true)}>
          {t("tgc.cs.allow")}
        </Button>
      </div>
    </>,
  );
}
