import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Send, ShieldCheck, EyeOff, Plug, History, KeyRound, Copy, Check, LogOut, AlertTriangle, Info, X, ListChecks,
} from "lucide-react";
import api from "../utils/api";
import { useLang } from "../context/LangContext";
import { copyText } from "../utils/copyText";
import Layout from "../components/layout/Layout";
import TableCard, { SectionHead, Th } from "../components/ui/DataTable";
import Button from "../components/ui/Button";
import FormField from "../components/ui/FormField";
import Modal from "../components/ui/Modal";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import SearchInput from "../components/ui/SearchInput";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";

/**
 * «Telegram → Claude» (/telegram-claude, page key `telegram-claude`;
 * routers/tg_claude.py, docs/telegram-claude.md, 2026-12-18).
 *
 * A person connects THEIR OWN Telegram account (phone → code → 2FA password);
 * Claude then reaches it through the MCP connector whose URL this page gives.
 * A connection starts READ-ONLY — «Yuborish va boshqarish» is the person's
 * own switch — and the chats ticked under «Claude ko'rmaydigan chatlar» are
 * invisible to Claude. Below: the Claude connections (each revocable) and
 * what Claude did (tool and chat, never a message's text). The page's admins
 * also keep the platform's Telegram API application (api_id / api_hash).
 */

const QK = ["tg-claude"];
const card = "rounded-2xl overflow-hidden";
const cardStyle = { background: "var(--bg-card)", border: "1px solid var(--border)" };
const inputCls = "w-full px-3 py-2 rounded-xl text-base md:text-sm outline-none";
const inputStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => (p[k] ?? ""));
const HUE = { account: "#3b82f6", perm: "#6366f1", ex: "#a855f7", claude: "#f97316", log: "#14b8a6", api: "#64748b" };

const MONTHS = {
  en:      ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  ru:      ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
  uz:      ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
  uz_cyrl: ["январ", "феврал", "март", "апрел", "май", "июн", "июл", "август", "сентябр", "октябр", "ноябр", "декабр"],
};
const TASHKENT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Tashkent", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

/** «18-dekabr, 11:25» — Tashkent wall clock, month names as the comments thread prints them. */
function when(iso, lang) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const p = Object.fromEntries(TASHKENT.formatToParts(d).map((x) => [x.type, x.value]));
  const mn = (MONTHS[lang] || MONTHS.uz)[Number(p.month) - 1];
  const day = lang === "en" || lang === "ru" ? `${p.day} ${mn}` : `${p.day}-${mn}`;
  return `${day}, ${p.hour}:${p.minute}`;
}

/** A refusal from the server («code» or «code|extra») in the reader's words. */
function useErr() {
  const { t } = useLang();
  return (e) => {
    const raw = String(e?.response?.data?.detail || e?.message || "error");
    const [code, extra] = raw.split("|");
    const key = `tgc.err.${code}`;
    const said = t(key);
    if (said !== key) return fill(said, { s: extra || "", m: extra || "" });
    return extra || raw;
  };
}

function Card({ children }) {
  return <section className={card} style={cardStyle}>{children}</section>;
}

function Body({ children, className = "" }) {
  return <div className={`px-4 pb-4 pt-3 space-y-3 ${className}`}>{children}</div>;
}

function Note({ tone = "info", children }) {
  const ink = tone === "warn" ? "var(--status-warn)" : tone === "bad" ? "var(--status-bad)" : "var(--text-3)";
  const Icon = tone === "info" ? Info : AlertTriangle;
  return (
    <p className="flex items-start gap-2 text-xs" style={{ color: tone === "info" ? "var(--text-3)" : "var(--text-2)" }}>
      <Icon size={14} className="mt-0.5 flex-shrink-0" style={{ color: ink }} />
      <span>{children}</span>
    </p>
  );
}

// ── the account card ─────────────────────────────────────────────────────────

function AccountCard({ data, onState, toast }) {
  const { t, lang } = useLang();
  const err = useErr();
  const acc = data.account || { status: "none" };
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(null);
  const [hint, setHint] = useState(null);
  const [fieldErr, setFieldErr] = useState(null);
  const [askOut, setAskOut] = useState(false);

  const call = (path, body) => api.post(`/api/tg-claude/${path}`, body).then((r) => r.data);
  const onFail = (e) => setFieldErr(err(e));
  const start = useMutation({
    mutationFn: () => call("login/start", { phone }),
    onSuccess: (d) => { setSent(d.sent); setCode(""); setFieldErr(null); onState(d); },
    onError: onFail,
  });
  const confirm = useMutation({
    mutationFn: () => call("login/code", { code }),
    onSuccess: (d) => {
      setFieldErr(null); setHint(d.hint || null); onState(d);
      if (d.next === "done") toast(t("tgc.acc.done"), "success");
    },
    onError: onFail,
  });
  const pass = useMutation({
    mutationFn: () => call("login/password", { password }),
    onSuccess: (d) => { setFieldErr(null); setPassword(""); onState(d); toast(t("tgc.acc.done"), "success"); },
    onError: onFail,
  });
  const cancel = useMutation({
    mutationFn: () => call("login/cancel"),
    onSuccess: (d) => { setFieldErr(null); setSent(null); onState(d); },
  });
  const out = useMutation({
    mutationFn: () => call("disconnect"),
    onSuccess: (d) => { setAskOut(false); setSent(null); onState(d); toast(t("tgc.acc.disconnected"), "success"); },
  });

  const blocked = !data.api_ready;
  const imp = data.impersonated;
  const via = sent?.kind ? t(`tgc.acc.via.${sent.kind}`) : t("tgc.acc.via.app");

  let body;
  if (acc.status === "connected") {
    body = (
      <>
        <div className="flex items-center gap-3 rounded-xl px-3 py-2.5" style={{ background: "var(--bg-inner)" }}>
          <span className="w-9 h-9 rounded-full grid place-items-center flex-shrink-0" style={{ background: "rgba(59,130,246,0.14)" }}>
            <Send size={16} style={{ color: HUE.account }} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold truncate" style={{ color: "var(--text-1)" }}>
              {acc.name || "—"}{acc.username ? <span className="font-normal" style={{ color: "var(--text-3)" }}> · @{acc.username}</span> : null}
            </div>
            <div className="text-xs truncate" style={{ color: "var(--text-3)" }}>
              {[acc.phone, fill(t("tgc.acc.since"), { d: when(acc.connected_at, lang) })].filter(Boolean).join(" · ")}
            </div>
          </div>
          <span className="text-xs font-medium flex-shrink-0" style={{ color: "var(--status-ok)" }}>{t("tgc.acc.connected")}</span>
        </div>
        <p className="text-xs" style={{ color: "var(--text-3)" }}>
          {acc.last_used_at ? fill(t("tgc.acc.lastUsed"), { d: when(acc.last_used_at, lang) }) : t("tgc.acc.neverUsed")}
          {" · "}{t("tgc.acc.devices")}
        </p>
        <div className="flex justify-end">
          <Button variant="danger" tint icon={<LogOut size={14} />} disabled={imp} onClick={() => setAskOut(true)}>
            {t("tgc.acc.disconnect")}
          </Button>
        </div>
      </>
    );
  } else if (acc.status === "pending_code") {
    body = (
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (code.trim()) confirm.mutate(); }}>
        <p className="text-sm" style={{ color: "var(--text-2)" }}>{fill(t("tgc.acc.codeSent"), { where: via, phone: acc.phone || "" })}</p>
        <FormField label={t("tgc.acc.code")} hint={t("tgc.acc.codeHint")} error={fieldErr}>
          <input className={inputCls} style={inputStyle} value={code} onChange={(e) => setCode(e.target.value)}
            inputMode="numeric" autoComplete="one-time-code" maxLength={12} placeholder="12345" />
        </FormField>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => cancel.mutate()} disabled={cancel.isPending}>{t("tgc.acc.cancel")}</Button>
          {phone && <Button variant="ghost" onClick={() => start.mutate()} loading={start.isPending}>{t("tgc.acc.resend")}</Button>}
          <Button type="submit" variant="primary" loading={confirm.isPending} disabled={!code.trim()}>{t("tgc.acc.confirm")}</Button>
        </div>
      </form>
    );
  } else if (acc.status === "pending_password") {
    body = (
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (password) pass.mutate(); }}>
        <FormField label={t("tgc.acc.password")} error={fieldErr}
          hint={hint ? fill(t("tgc.acc.passwordHint"), { hint }) : t("tgc.acc.passwordNoHint")}>
          <input className={inputCls} style={inputStyle} type="password" value={password} autoComplete="current-password"
            onChange={(e) => setPassword(e.target.value)} />
        </FormField>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => cancel.mutate()} disabled={cancel.isPending}>{t("tgc.acc.cancel")}</Button>
          <Button type="submit" variant="primary" loading={pass.isPending} disabled={!password}>{t("tgc.acc.confirm")}</Button>
        </div>
      </form>
    );
  } else {
    body = (
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (phone.trim() && !blocked) start.mutate(); }}>
        {acc.status === "revoked" ? <Note tone="bad">{t("tgc.acc.revoked")}</Note>
          : <p className="text-sm" style={{ color: "var(--text-2)" }}>{t("tgc.acc.none")}</p>}
        {blocked && <Note tone="warn">{data.can_admin ? t("tgc.acc.noApiAdmin") : t("tgc.acc.noApi")}</Note>}
        {acc.status === "revoked" ? (
          <div className="flex justify-end">
            <Button variant="primary" loading={out.isPending} disabled={imp} onClick={() => out.mutate()}>{t("tgc.acc.reconnect")}</Button>
          </div>
        ) : (
          <>
            <FormField label={t("tgc.acc.phone")} hint={t("tgc.acc.phoneHint")} error={fieldErr}>
              <input className={inputCls} style={inputStyle} value={phone} onChange={(e) => setPhone(e.target.value)}
                inputMode="tel" autoComplete="tel" placeholder="+998 90 123 45 67" disabled={blocked || imp} />
            </FormField>
            <Note>{t("tgc.acc.risk")}</Note>
            <div className="flex justify-end">
              <Button type="submit" variant="primary" icon={<Send size={14} />} loading={start.isPending}
                disabled={blocked || imp || !phone.trim()}>{t("tgc.acc.sendCode")}</Button>
            </div>
          </>
        )}
      </form>
    );
  }

  return (
    <Card>
      <SectionHead icon={Send} color={HUE.account} title={t("tgc.acc.title")} />
      <Body>
        {imp && <Note tone="warn">{t("tgc.err.impersonated")}</Note>}
        {body}
      </Body>
      {askOut && (
        <ConfirmDialog tone="danger" title={t("tgc.acc.disconnectTitle")} message={t("tgc.acc.disconnectBody")}
          confirmLabel={t("tgc.acc.disconnect")} loading={out.isPending} error={out.error ? err(out.error) : null}
          onCancel={() => setAskOut(false)} onConfirm={() => out.mutate()} />
      )}
    </Card>
  );
}

// ── what Claude may do ───────────────────────────────────────────────────────

function PermCard({ data, onState }) {
  const { t } = useLang();
  const err = useErr();
  const allow = !!data.account?.allow_write;
  const [ask, setAsk] = useState(false);
  const save = useMutation({
    mutationFn: (v) => api.put("/api/tg-claude/write", { allow: v }).then((r) => r.data),
    onSuccess: (d) => { setAsk(false); onState(d); },
  });
  const pick = (v) => {
    if (v === "write" && !allow) setAsk(true);
    else if (v === "read" && allow) save.mutate(false);
  };
  return (
    <Card>
      <SectionHead icon={ShieldCheck} color={HUE.perm} title={t("tgc.perm.title")} />
      <Body>
        <SegmentedToggle fill value={allow ? "write" : "read"} onChange={pick}
          ariaLabel={t("tgc.perm.title")}
          options={[["read", t("tgc.perm.read")], ["write", t("tgc.perm.write")]]} />
        <p className="text-sm" style={{ color: "var(--text-2)" }}>{allow ? t("tgc.perm.writeHint") : t("tgc.perm.readHint")}</p>
      </Body>
      {ask && (
        <ConfirmDialog title={t("tgc.perm.confirmTitle")} message={t("tgc.perm.confirmBody")}
          confirmLabel={t("tgc.perm.allow")} loading={save.isPending} error={save.error ? err(save.error) : null}
          onCancel={() => setAsk(false)} onConfirm={() => save.mutate(true)} />
      )}
    </Card>
  );
}

// ── chats Claude never sees ──────────────────────────────────────────────────

function TypeTag({ type }) {
  const { t } = useLang();
  const key = `tgc.type.${type}`;
  const said = t(key);
  return <span className="text-[11px] flex-shrink-0" style={{ color: "var(--text-3)" }}>{said === key ? "" : said}</span>;
}

function PickChats({ data, onClose, onState }) {
  const { t } = useLang();
  const err = useErr();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState(() => new Map((data.excluded || []).map((c) => [c.id, c])));
  const chats = useQuery({
    queryKey: ["tg-claude-chats"],
    queryFn: () => api.get("/api/tg-claude/chats").then((r) => r.data.chats),
    staleTime: 60_000,
  });
  const save = useMutation({
    mutationFn: () => api.put("/api/tg-claude/excluded", { chats: [...picked.values()].map((c) => ({ id: c.id, title: c.title, type: c.type })) })
      .then((r) => r.data),
    onSuccess: (d) => { onState(d); onClose(); },
  });
  const rows = useMemo(() => {
    const known = new Map((chats.data || []).map((c) => [c.id, c]));
    for (const c of picked.values()) if (!known.has(c.id)) known.set(c.id, c);
    const f = q.trim().toLowerCase();
    return [...known.values()].filter((c) => !f || `${c.title || ""} ${c.username || ""}`.toLowerCase().includes(f));
  }, [chats.data, picked, q]);
  const flip = (c) => setPicked((m) => {
    const n = new Map(m);
    if (n.has(c.id)) n.delete(c.id); else n.set(c.id, c);
    return n;
  });
  return (
    <Modal open onClose={onClose} title={t("tgc.ex.dialogTitle")} subtitle={t("tgc.ex.dialogSub")} icon={EyeOff}
      maxWidth="max-w-xl"
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>{t("common.save")}</Button>
        </>
      )}>
      <div data-no-draft>
        <SearchInput value={q} onChange={setQ} placeholder={t("common.search")} />
      </div>
      <div className="text-xs" style={{ color: "var(--text-3)" }}>
        {fill(t("tgc.ex.nPicked"), { n: picked.size })}{chats.data ? ` · ${fill(t("tgc.ex.nFound"), { n: chats.data.length })}` : ""}
      </div>
      {save.error && <Note tone="bad">{err(save.error)}</Note>}
      {chats.isLoading ? (
        <div className="space-y-2">
          <p className="text-xs" style={{ color: "var(--text-3)" }}>{t("tgc.ex.loading")}</p>
          <SkeletonBlock className="h-64 rounded-xl" />
        </div>
      ) : chats.error ? (
        <Note tone="bad">{fill(t("tgc.ex.failed"), { m: err(chats.error) })}</Note>
      ) : (
        <ul className="rounded-xl overflow-y-auto" style={{ border: "1px solid var(--border)", maxHeight: "50vh" }}>
          {rows.map((c, i) => {
            const on = picked.has(c.id);
            return (
              <li key={c.id} style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
                <label className="flex items-center gap-3 px-3 py-2 cursor-pointer text-sm min-h-[40px]">
                  <input type="checkbox" checked={on} onChange={() => flip(c)} className="flex-shrink-0" />
                  <span className="min-w-0 flex-1 truncate" title={c.title || ""} style={{ color: on ? "var(--text-1)" : "var(--text-2)" }}>
                    {c.title || c.username || c.id}
                    {c.username ? <span style={{ color: "var(--text-3)" }}> · {c.username}</span> : null}
                  </span>
                  <TypeTag type={c.type} />
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}

function ExcludedCard({ data, onState }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const list = data.excluded || [];
  const drop = useMutation({
    mutationFn: (id) => api.put("/api/tg-claude/excluded", { chats: list.filter((c) => c.id !== id) }).then((r) => r.data),
    onSuccess: onState,
  });
  return (
    <Card>
      <SectionHead icon={EyeOff} color={HUE.ex} title={t("tgc.ex.title")} subtitle={t("tgc.ex.sub")}
        right={<Button variant="secondary" icon={<ListChecks size={14} />} disabled={data.impersonated}
          onClick={() => setOpen(true)}>{t("tgc.ex.pick")}</Button>} />
      <Body>
        {list.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--text-3)" }}>{t("tgc.ex.none")}</p>
        ) : (
          <ul className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border)" }}>
            {list.map((c, i) => (
              <li key={c.id} className="flex items-center gap-3 px-3 py-1.5 text-sm"
                style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
                <span className="min-w-0 flex-1 truncate" title={c.title || ""} style={{ color: "var(--text-1)" }}>{c.title || c.id}</span>
                <TypeTag type={c.type} />
                <button type="button" className="w-8 h-8 grid place-items-center rounded-lg flex-shrink-0"
                  aria-label={`${t("tgc.ex.remove")}: ${c.title || c.id}`} title={t("tgc.ex.remove")}
                  disabled={drop.isPending || data.impersonated} onClick={() => drop.mutate(c.id)}>
                  <X size={14} style={{ color: "var(--text-3)" }} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Body>
      {open && <PickChats data={data} onClose={() => setOpen(false)} onState={onState} />}
    </Card>
  );
}

// ── Claude ───────────────────────────────────────────────────────────────────

function ClaudeCard({ data, onState, toast }) {
  const { t, lang } = useLang();
  const err = useErr();
  const [copied, setCopied] = useState(false);
  const [ask, setAsk] = useState(null);
  const revoke = useMutation({
    mutationFn: (id) => api.delete(`/api/tg-claude/connections/${id}`).then((r) => r.data),
    onSuccess: (d) => { setAsk(null); onState(d); },
  });
  const copy = async () => {
    const ok = await copyText(data.connector_url);
    if (ok === false) { toast(t("tgc.cl.copyFailed"), "error"); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  const conns = data.connections || [];
  return (
    <Card>
      <SectionHead icon={Plug} color={HUE.claude} title={t("tgc.cl.title")} />
      <Body>
        <FormField label={t("tgc.cl.url")}>
          <div className="flex gap-2">
            <input readOnly value={data.connector_url} className={`${inputCls} font-mono`} style={inputStyle}
              onFocus={(e) => e.target.select()} aria-label={t("tgc.cl.url")} />
            <Button variant="secondary" size="lg" className="whitespace-nowrap flex-shrink-0" icon={copied ? <Check size={14} /> : <Copy size={14} />} onClick={copy}>
              {copied ? t("tgc.cl.copied") : t("tgc.cl.copy")}
            </Button>
          </div>
        </FormField>
        <ol className="list-decimal pl-5 space-y-1 text-sm" style={{ color: "var(--text-2)" }}>
          <li>{t("tgc.cl.step1")}</li>
          <li>{t("tgc.cl.step2")}</li>
          <li>{t("tgc.cl.step3")}</li>
          <li>{t("tgc.cl.step4")}</li>
        </ol>
        <div className="pt-1">
          <div className="text-[11px] font-semibold uppercase tracking-wide mb-1.5" style={{ color: "var(--text-3)" }}>
            {t("tgc.cl.connections")}
          </div>
          {conns.length === 0 ? (
            <p className="text-sm" style={{ color: "var(--text-3)" }}>{t("tgc.cl.none")}</p>
          ) : (
            <ul className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border)" }}>
              {conns.map((c, i) => (
                <li key={c.id} className="flex items-center gap-3 px-3 py-2 text-sm"
                  style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
                  <span className="min-w-0 flex-1 truncate" style={{ color: "var(--text-1)" }}>
                    {c.client}
                    <span style={{ color: "var(--text-3)" }}>
                      {" · "}{fill(t("tgc.cl.created"), { d: when(c.created_at, lang) })}
                      {c.last_used_at ? ` · ${fill(t("tgc.cl.used"), { d: when(c.last_used_at, lang) })}` : ""}
                    </span>
                  </span>
                  <Button variant="danger" tint size="sm" disabled={data.impersonated} onClick={() => setAsk(c)}>{t("tgc.cl.revoke")}</Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Body>
      {ask && (
        <ConfirmDialog tone="danger" title={t("tgc.cl.revokeTitle")} message={t("tgc.cl.revokeBody")}
          confirmLabel={t("tgc.cl.revoke")} loading={revoke.isPending} error={revoke.error ? err(revoke.error) : null}
          onCancel={() => setAsk(null)} onConfirm={() => revoke.mutate(ask.id)} />
      )}
    </Card>
  );
}

function LogCard() {
  const { t, lang } = useLang();
  const q = useQuery({
    queryKey: ["tg-claude-log"],
    queryFn: () => api.get("/api/tg-claude/log").then((r) => r.data.rows),
    refetchInterval: 30_000,
  });
  const rows = q.data || [];
  const label = (tool) => {
    const k = `tgc.tool.${tool}`;
    const v = t(k);
    return v === k ? tool : v;
  };
  const res = (code) => {
    const k = `tgc.res.${code}`;
    const v = t(k);
    return v === k ? code : v;
  };
  return (
    <TableCard icon={History} color={HUE.log} title={t("tgc.log.title")} subtitle={t("tgc.log.sub")}
      right={<span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{rows.length}</span>}
      maxHeight="420px">
      <thead>
        <tr>
          <Th label={t("tgc.log.when")} />
          <Th label={t("tgc.log.tool")} />
          <Th label={t("tgc.log.chat")} />
          <Th label={t("tgc.log.result")} />
        </tr>
      </thead>
      <tbody>
        {q.isLoading ? (
          [0, 1, 2].map((i) => (
            <tr key={i}><td colSpan={4} className="px-3 py-2"><SkeletonBlock className="h-4 rounded" /></td></tr>
          ))
        ) : rows.length === 0 ? (
          <tr><td colSpan={4} className="px-3 py-6 text-center text-sm" style={{ color: "var(--text-3)" }}>{t("tgc.log.none")}</td></tr>
        ) : rows.map((r) => (
          <tr key={r.id}>
            <td className="px-3 py-2 text-sm whitespace-nowrap tabular-nums" style={{ color: "var(--text-2)" }}>{when(r.at, lang)}</td>
            <td className="px-3 py-2 text-sm whitespace-nowrap" style={{ color: "var(--text-1)" }}>{label(r.tool)}</td>
            <td className="px-3 py-2 text-sm max-w-[220px] truncate" title={r.chat || ""} style={{ color: "var(--text-2)" }}>{r.chat || "—"}</td>
            <td className="px-3 py-2 text-sm max-w-[320px] truncate" title={r.error || ""}
              style={{ color: r.ok ? "var(--status-ok)" : "var(--status-bad)" }}>
              {r.ok ? t("tgc.log.ok") : res((r.error || "").split(":")[0])}
            </td>
          </tr>
        ))}
      </tbody>
    </TableCard>
  );
}

// ── the platform's Telegram API application (page admins) ────────────────────

function ApiCard({ data, onState, toast }) {
  const { t } = useLang();
  const err = useErr();
  const api0 = data.api || {};
  const [apiId, setApiId] = useState(api0.api_id ? String(api0.api_id) : "");
  const [hash, setHash] = useState("");
  const [askClear, setAskClear] = useState(false);
  const save = useMutation({
    mutationFn: (body) => api.put("/api/tg-claude/api", body).then((r) => r.data),
    onSuccess: (d) => { setHash(""); setAskClear(false); onState(d); toast(t("tgc.saved"), "success"); },
  });
  const ready = data.api_ready;
  const submit = (e) => {
    e.preventDefault();
    const body = {};
    if (apiId.trim() && Number(apiId) !== api0.api_id) body.api_id = Number(apiId);
    if (hash.trim()) body.api_hash = hash.trim();
    if (Object.keys(body).length) save.mutate(body);
  };
  return (
    <Card>
      <SectionHead icon={KeyRound} color={HUE.api} title={t("tgc.api.title")} subtitle={t("tgc.api.sub")}
        right={<span className="text-xs font-medium" style={{ color: ready ? "var(--status-ok)" : "var(--text-3)" }}>
          {ready ? t("tgc.api.ready") : t("tgc.api.notReady")}</span>} />
      <Body>
        <form className="space-y-3" onSubmit={submit}>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="api_id">
              <input className={inputCls} style={inputStyle} value={apiId} inputMode="numeric"
                onChange={(e) => setApiId(e.target.value.replace(/\D/g, ""))} placeholder="1234567" />
            </FormField>
            <FormField label="api_hash" hint={api0.hash_readable === false ? t("tgc.api.unreadable") : undefined}>
              <input className={`${inputCls} font-mono`} style={inputStyle} value={hash} autoComplete="off"
                onChange={(e) => setHash(e.target.value)} type="password"
                placeholder={api0.hash_set ? t("tgc.api.hashSet") : "0123456789abcdef0123456789abcdef"} />
            </FormField>
          </div>
          {save.error && <Note tone="bad">{err(save.error)}</Note>}
          <div className="flex justify-end gap-2">
            {(api0.api_id || api0.hash_set) && (
              <Button variant="danger" tint onClick={() => setAskClear(true)}>{t("tgc.api.clear")}</Button>
            )}
            <Button type="submit" variant="primary" loading={save.isPending}
              disabled={!(hash.trim() || (apiId.trim() && Number(apiId) !== api0.api_id))}>{t("common.save")}</Button>
          </div>
        </form>
      </Body>
      {askClear && (
        <ConfirmDialog tone="danger" title={t("tgc.api.clearTitle")} message={t("tgc.api.clearBody")}
          confirmLabel={t("tgc.api.clear")} loading={save.isPending}
          onCancel={() => setAskClear(false)} onConfirm={() => save.mutate({ clear: true })} />
      )}
    </Card>
  );
}

// ── the page ─────────────────────────────────────────────────────────────────

export default function TelegramClaude() {
  const { t } = useLang();
  const qc = useQueryClient();
  const { show: toast, node: toastNode } = useToast({ position: "bottom" });
  const { data, isLoading, error } = useQuery({
    queryKey: QK,
    queryFn: () => api.get("/api/tg-claude").then((r) => r.data),
  });
  const onState = (d) => {
    if (d && d.account) qc.setQueryData(QK, (old) => ({ ...(old || {}), ...d }));
    qc.invalidateQueries({ queryKey: ["tg-claude-log"] });
  };
  const connected = data?.account?.status === "connected";

  return (
    <Layout title={t("nav.telegramClaude")}>
      <div className="max-w-3xl mx-auto space-y-4">
        <p className="text-sm" style={{ color: "var(--text-2)" }}>{t("tgc.sub")}</p>
        {isLoading ? (
          <>
            <SkeletonBlock className="h-48 rounded-2xl" />
            <SkeletonBlock className="h-40 rounded-2xl" />
          </>
        ) : error ? (
          <Note tone="bad">{String(error?.response?.data?.detail || error?.message || "error")}</Note>
        ) : (
          <>
            <AccountCard data={data} onState={onState} toast={toast} />
            {connected && <PermCard data={data} onState={onState} />}
            {connected && <ExcludedCard data={data} onState={onState} />}
            <ClaudeCard data={data} onState={onState} toast={toast} />
            <LogCard />
            {data.can_admin && <ApiCard key={`${data.api?.api_id}-${data.api?.hash_set}`} data={data} onState={onState} toast={toast} />}
          </>
        )}
      </div>
      {toastNode}
    </Layout>
  );
}
