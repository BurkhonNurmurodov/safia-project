import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Send, ShieldCheck, EyeOff, Plug, History, KeyRound, Copy, Check, LogOut, AlertTriangle, Info, X, ListChecks,
  Lock, LockOpen, Fingerprint, Trash2, ExternalLink, Plus,
} from "lucide-react";
import api from "../utils/api";
import { inAndroidApp, inTelegram } from "../utils/session";
import { openExternal } from "../utils/openLink";
import ActionMenu from "../components/ui/ActionMenu";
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
 *
 * «Qulf» (2026-12-19, services/tg_vault.py) sits above all of it: the
 * session is sealed with the person's OWN key, opened by their passkey or
 * passphrase and closed by them alone — closed, nobody (Claude, a developer,
 * the server) can open their Telegram.
 */

const QK = ["tg-claude"];
const card = "rounded-2xl overflow-hidden";
const cardStyle = { background: "var(--bg-card)", border: "1px solid var(--border)" };
const inputCls = "w-full px-3 py-2 rounded-xl text-base md:text-sm outline-none";
const inputStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };
const fill = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => (p[k] ?? ""));
const HUE = { lock: "#e11d48", account: "#3b82f6", perm: "#6366f1", ex: "#a855f7", claude: "#f97316", log: "#14b8a6", api: "#64748b" };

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

// ── the lock (services/tg_vault.py) ──────────────────────────────────────────
// A passkey here is WebAuthn's PRF extension: after Face ID / a fingerprint
// the device hands out a secret tied to the passkey and a salt we keep; the
// server unwraps the vault key with it and never stores it. Nothing is
// verified by signature — a wrong secret simply does not open the lock.

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const b64u = (buf) => b64(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function unb64(s) {
  const t = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(t + "===".slice((t.length + 3) % 4)), (c) => c.charCodeAt(0));
}
const rnd = (n = 32) => crypto.getRandomValues(new Uint8Array(n));

/** Where a passkey can be made and used: "ok", or why not here. */
function passkeyWhere() {
  if (typeof window === "undefined" || !window.PublicKeyCredential || !navigator.credentials?.create
      || !window.isSecureContext) return "none";
  if (inTelegram()) return "telegram";
  if (inAndroidApp()) return "android";
  return "ok";
}

function deviceLabel() {
  const ua = navigator.userAgent || "";
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Android";
  if (/Mac OS X|Macintosh/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows";
  return "Passkey";
}

async function prfKnownMissing() {
  try {
    const caps = await window.PublicKeyCredential.getClientCapabilities?.();
    return !!caps && "extension:prf" in caps && !caps["extension:prf"];
  } catch { return false; }
}

/** Make a passkey and read its PRF secret once — what the server wraps the key with. */
async function makePasskey({ userHandle, userName, exclude }) {
  if (await prfKnownMissing()) throw new Error("prf_unsupported");
  const salt = rnd();
  const rpId = window.location.hostname;
  const cred = await navigator.credentials.create({ publicKey: {
    rp: { id: rpId, name: "Safia IMS — Telegram" },
    user: { id: unb64(userHandle), name: userName, displayName: userName },
    challenge: rnd(),
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    authenticatorSelection: { residentKey: "preferred", userVerification: "required" },
    excludeCredentials: exclude.map((id) => ({ type: "public-key", id: unb64(id) })),
    timeout: 120000,
    extensions: { prf: { eval: { first: salt } } },
  } });
  const ext = cred.getClientExtensionResults?.() || {};
  if (ext.prf && ext.prf.enabled === false) throw new Error("prf_unsupported");
  let out = ext.prf?.results?.first;
  if (!out) {
    const a = await navigator.credentials.get({ publicKey: {
      rpId, challenge: rnd(), userVerification: "required", timeout: 120000,
      allowCredentials: [{ type: "public-key", id: cred.rawId }],
      extensions: { prf: { eval: { first: salt } } },
    } });
    out = a.getClientExtensionResults?.()?.prf?.results?.first;
  }
  if (!out) throw new Error("prf_unsupported");
  return { credential_id: b64u(cred.rawId), salt: b64(salt), prf: b64(out) };
}

/** Ask the device for the secret of any of the person's passkeys. */
async function readPasskey(passkeys) {
  const a = await navigator.credentials.get({ publicKey: {
    rpId: window.location.hostname, challenge: rnd(), userVerification: "required", timeout: 120000,
    allowCredentials: passkeys.map((k) => ({ type: "public-key", id: unb64(k.credential_id) })),
    extensions: { prf: { evalByCredential: Object.fromEntries(passkeys.map((k) => [k.credential_id, { first: unb64(k.salt) }])) } },
  } });
  const out = a.getClientExtensionResults?.()?.prf?.results?.first;
  const key = passkeys.find((k) => k.credential_id === b64u(a.rawId));
  if (!out || !key) throw new Error("prf_unsupported");
  return { key_id: key.id, prf: b64(out) };
}

function StatusRow({ icon: Icon, ink, bg, title, sub }) {
  return (
    <div className="flex items-center gap-3 rounded-xl px-3 py-2.5" style={{ background: "var(--bg-inner)" }}>
      <span className="w-9 h-9 rounded-full grid place-items-center flex-shrink-0" style={{ background: bg }}>
        <Icon size={17} style={{ color: ink }} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold" style={{ color: "var(--text-1)" }}>{title}</div>
        {sub && <div className="text-xs" style={{ color: "var(--text-3)" }}>{sub}</div>}
      </div>
    </div>
  );
}

function PassphraseForm({ mode, busy, onSubmit, onCancel, error }) {
  const { t } = useLang();
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const making = mode !== "open";
  const short = making && p1 && p1.length < 12;
  const differ = making && p2 && p1 !== p2;
  const ok = making ? p1.length >= 12 && p1 === p2 : !!p1;
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (ok && !busy) onSubmit(p1, () => { setP1(""); setP2(""); }); }}>
      <div className={making ? "grid sm:grid-cols-2 gap-3" : ""}>
        <FormField label={t(making ? "tgc.lock.newPass" : "tgc.lock.pass")}
          error={short ? t("tgc.err.vault_pass_short") : (!making ? error : null)}>
          <input className={inputCls} style={inputStyle} type="password" value={p1} onChange={(e) => setP1(e.target.value)}
            autoComplete={making ? "new-password" : "current-password"} />
        </FormField>
        {making && (
          <FormField label={t("tgc.lock.repeatPass")} error={differ ? t("tgc.lock.passDiffer") : error}>
            <input className={inputCls} style={inputStyle} type="password" value={p2} onChange={(e) => setP2(e.target.value)}
              autoComplete="new-password" />
          </FormField>
        )}
      </div>
      {making && <p className="text-[11px]" style={{ color: "var(--text-3)" }}>{t("tgc.lock.passHint")}</p>}
      <div className="flex justify-end gap-2">
        {onCancel && <Button variant="secondary" onClick={onCancel}>{t("common.cancel")}</Button>}
        <Button type="submit" variant="primary" icon={making ? <KeyRound size={14} /> : <LockOpen size={14} />}
          loading={busy} disabled={!ok}>
          {t(mode === "open" ? "tgc.lock.open" : mode === "create" ? "tgc.lock.setPass" : "tgc.lock.addPass")}
        </Button>
      </div>
    </form>
  );
}

function PasskeyHere({ where }) {
  const { t } = useLang();
  if (where === "ok") return null;
  if (where === "none") return <Note>{t("tgc.lock.pkNone")}</Note>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Note>{t("tgc.lock.pkBrowser")}</Note>
      <Button variant="secondary" icon={<ExternalLink size={14} />} onClick={() => openExternal(window.location.href)}>
        {t("tgc.lock.inBrowser")}
      </Button>
    </div>
  );
}

function LockCard({ data, onState, toast }) {
  const { t, lang } = useLang();
  const err = useErr();
  const v = data.vault || { set: false, open: false, keys: [] };
  const imp = data.impersonated;
  const acc = data.account || { status: "none" };
  const where = passkeyWhere();
  const passkeys = (v.keys || []).filter((k) => k.kind === "passkey");
  const hasPass = (v.keys || []).some((k) => k.kind === "passphrase");
  const [fieldErr, setFieldErr] = useState(null);
  const [adding, setAdding] = useState(false);
  const [askRemove, setAskRemove] = useState(null);
  const [askReset, setAskReset] = useState(false);

  const post = (path, body) => api.post(`/api/tg-claude/vault/${path}`, body).then((r) => r.data);
  const pkErr = (e) => {
    const name = e?.name || "";
    if (e?.message === "prf_unsupported") return t("tgc.lock.pkNoPrf");
    if (name === "NotAllowedError" || name === "AbortError") return t("tgc.lock.pkCancelled");
    if (name === "InvalidStateError") return t("tgc.lock.pkExists");
    if (name === "SecurityError" || name === "NotSupportedError") return t("tgc.lock.pkNone");
    return err(e);
  };
  const done = (msg) => (d) => { setFieldErr(null); setAdding(false); onState(d); if (msg) toast(msg, "success"); };

  const addPasskey = useMutation({
    mutationFn: async () => {
      const made = await makePasskey({
        userHandle: v.user_handle, userName: data.profile_name || acc.name || "Safia IMS",
        exclude: passkeys.map((k) => k.credential_id),
      });
      return post("keys", { kind: "passkey", label: deviceLabel(), ...made });
    },
    onSuccess: done(v.set ? t("tgc.lock.added") : t("tgc.lock.created")),
    onError: (e) => setFieldErr(pkErr(e)),
  });
  const addPass = useMutation({
    mutationFn: ({ p }) => post("keys", { kind: "passphrase", passphrase: p }),
    onSuccess: (d, { clear }) => { clear(); done(v.set ? t("tgc.lock.added") : t("tgc.lock.created"))(d); },
    onError: (e) => setFieldErr(err(e)),
  });
  const openPk = useMutation({
    mutationFn: async () => post("open", await readPasskey(passkeys)),
    onSuccess: done(t("tgc.lock.opened")),
    onError: (e) => setFieldErr(pkErr(e)),
  });
  const openPass = useMutation({
    mutationFn: ({ p }) => post("open", { passphrase: p }),
    onSuccess: (d, { clear }) => { clear(); done(t("tgc.lock.opened"))(d); },
    onError: (e) => setFieldErr(err(e)),
  });
  const close = useMutation({
    mutationFn: () => post("close"),
    onSuccess: done(t("tgc.lock.closedToast")),
    onError: (e) => setFieldErr(err(e)),
  });
  const remove = useMutation({
    mutationFn: (id) => api.delete(`/api/tg-claude/vault/keys/${id}`).then((r) => r.data),
    onSuccess: (d) => { setAskRemove(null); onState(d); },
  });
  const reset = useMutation({
    mutationFn: () => post("reset"),
    onSuccess: (d) => { setAskReset(false); onState(d); },
  });

  const status = !v.set ? { text: t("tgc.lock.stNone"), ink: "var(--text-3)" }
    : v.open ? { text: t("tgc.lock.stOpen"), ink: "var(--status-warn)" }
      : { text: t("tgc.lock.stClosed"), ink: "var(--status-ok)" };
  const waitNote = v.wait_until ? <Note tone="warn">{fill(t("tgc.lock.wait"), { d: when(v.wait_until, lang) })}</Note> : null;
  const errNote = fieldErr ? <Note tone="bad">{fieldErr}</Note> : null;

  let body;
  if (!v.set) {
    body = (
      <>
        <p className="text-sm" style={{ color: "var(--text-2)" }}>{t("tgc.lock.intro")}</p>
        {acc.status === "connected" && <Note tone="warn">{t("tgc.lock.legacy")}</Note>}
        <div className="rounded-xl p-3 space-y-2" style={{ background: "var(--bg-inner)" }}>
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: "var(--text-1)" }}>
            <Fingerprint size={16} style={{ color: HUE.lock }} />{t("tgc.lock.pkTitle")}
          </div>
          <p className="text-xs" style={{ color: "var(--text-3)" }}>{t("tgc.lock.pkText")}</p>
          <PasskeyHere where={where} />
          {where === "ok" && (
            <div className="flex justify-end">
              <Button variant="primary" icon={<Fingerprint size={14} />} loading={addPasskey.isPending}
                disabled={imp} onClick={() => { setFieldErr(null); addPasskey.mutate(); }}>{t("tgc.lock.makePk")}</Button>
            </div>
          )}
        </div>
        <div className="rounded-xl p-3 space-y-2" style={{ background: "var(--bg-inner)" }}>
          <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: "var(--text-1)" }}>
            <KeyRound size={16} style={{ color: HUE.lock }} />{t("tgc.lock.passTitle")}
          </div>
          <p className="text-xs" style={{ color: "var(--text-3)" }}>{t("tgc.lock.passText")}</p>
          {!imp && <PassphraseForm mode="create" busy={addPass.isPending}
            onSubmit={(p, clear) => { setFieldErr(null); addPass.mutate({ p, clear }); }} />}
        </div>
        {errNote}
      </>
    );
  } else if (!v.open) {
    body = (
      <>
        <StatusRow icon={Lock} ink="var(--status-ok)" bg="rgba(34,197,94,0.14)" title={t("tgc.lock.closedTitle")}
          sub={v.closed_at ? fill(t("tgc.lock.closedSince"), { d: when(v.closed_at, lang) }) : null} />
        <p className="text-xs" style={{ color: "var(--text-3)" }}>{t("tgc.lock.closedText")}</p>
        {waitNote}
        {passkeys.length > 0 && <PasskeyHere where={where} />}
        {passkeys.length > 0 && where === "ok" && (
          <div className="flex justify-end">
            <Button variant="primary" size="lg" icon={<Fingerprint size={16} />} loading={openPk.isPending}
              disabled={imp || !!v.wait_until} onClick={() => { setFieldErr(null); openPk.mutate(); }}>
              {t("tgc.lock.openPk")}
            </Button>
          </div>
        )}
        {hasPass && !imp && (
          <PassphraseForm mode="open" busy={openPass.isPending} error={null}
            onSubmit={(p, clear) => { setFieldErr(null); openPass.mutate({ p, clear }); }} />
        )}
        {errNote}
      </>
    );
  } else {
    body = (
      <>
        <StatusRow icon={LockOpen} ink="var(--status-warn)" bg="rgba(234,179,8,0.16)" title={t("tgc.lock.openTitle")}
          sub={v.opened_at ? fill(t("tgc.lock.openSince"), { d: when(v.opened_at, lang) }) : null} />
        <p className="text-xs" style={{ color: "var(--text-3)" }}>{t("tgc.lock.openText")}</p>
        {errNote}
        <div className="flex justify-end">
          <Button variant="primary" size="lg" icon={<Lock size={16} />} loading={close.isPending} disabled={imp}
            onClick={() => close.mutate()}>{t("tgc.lock.close")}</Button>
        </div>
      </>
    );
  }

  const ways = v.set ? (
    <div className="space-y-2 pt-1">
      <div className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>{t("tgc.lock.ways")}</div>
      <ul className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border)" }}>
        {v.keys.map((k, i) => (
          <li key={k.id} className="flex items-center gap-3 px-3 py-2" style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
            {k.kind === "passkey" ? <Fingerprint size={16} style={{ color: "var(--text-3)" }} />
              : <KeyRound size={16} style={{ color: "var(--text-3)" }} />}
            <div className="min-w-0 flex-1">
              <div className="text-sm truncate" style={{ color: "var(--text-1)" }}>
                {k.kind === "passkey" ? `${t("tgc.lock.pkTitle")} · ${k.label}` : t("tgc.lock.passTitle")}
              </div>
              <div className="text-xs truncate" style={{ color: "var(--text-3)" }}>
                {[fill(t("tgc.lock.addedOn"), { d: when(k.created_at, lang) }),
                  k.last_used_at ? fill(t("tgc.lock.usedOn"), { d: when(k.last_used_at, lang) }) : null].filter(Boolean).join(" · ")}
              </div>
            </div>
            {imp ? <span className="w-8" /> : (
              <ActionMenu label={`${t("tgc.lock.ways")}: ${k.label || ""}`} items={[{
                key: "rm", label: t("tgc.lock.remove"), icon: Trash2, tone: "danger",
                disabled: v.keys.length <= 1, title: v.keys.length <= 1 ? t("tgc.err.vault_last_key") : undefined,
                onSelect: () => setAskRemove(k),
              }]} />
            )}
          </li>
        ))}
      </ul>
      {!imp && (v.open ? (
        adding ? (
          <PassphraseForm mode="add" busy={addPass.isPending} onCancel={() => setAdding(false)}
            onSubmit={(p, clear) => { setFieldErr(null); addPass.mutate({ p, clear }); }} />
        ) : (
          <div className="flex flex-wrap justify-end gap-2">
            {where === "ok" && (
              <Button variant="secondary" icon={<Plus size={14} />} loading={addPasskey.isPending}
                onClick={() => { setFieldErr(null); addPasskey.mutate(); }}>{t("tgc.lock.addPk")}</Button>
            )}
            <Button variant="secondary" icon={<Plus size={14} />} onClick={() => setAdding(true)}>{t("tgc.lock.addPass")}</Button>
          </div>
        )
      ) : (
        <p className="text-xs" style={{ color: "var(--text-3)" }}>
          {t("tgc.lock.addNeedsOpen")}
        </p>
      ))}
      {!imp && v.set && !v.open && acc.status === "none" && (
        <div className="flex justify-end">
          <Button variant="danger" tint size="sm" icon={<Trash2 size={13} />} onClick={() => setAskReset(true)}>
            {t("tgc.lock.reset")}
          </Button>
        </div>
      )}
    </div>
  ) : null;

  return (
    <Card>
      <SectionHead icon={v.open ? LockOpen : Lock} color={HUE.lock} title={t("tgc.lock.title")} subtitle={t("tgc.lock.sub")}
        right={<span className="text-xs font-medium" style={{ color: status.ink }}>{status.text}</span>} />
      <Body>
        {imp && <Note tone="warn">{t("tgc.err.impersonated")}</Note>}
        {body}
        {ways}
      </Body>
      {askRemove && (
        <ConfirmDialog tone="danger" title={t("tgc.lock.removeTitle")} message={t("tgc.lock.removeBody")}
          confirmLabel={t("tgc.lock.remove")} loading={remove.isPending} error={remove.error ? err(remove.error) : null}
          onCancel={() => setAskRemove(null)} onConfirm={() => remove.mutate(askRemove.id)} />
      )}
      {askReset && (
        <ConfirmDialog tone="danger" title={t("tgc.lock.resetTitle")} message={t("tgc.lock.resetBody")}
          confirmLabel={t("tgc.lock.reset")} loading={reset.isPending} error={reset.error ? err(reset.error) : null}
          onCancel={() => setAskReset(false)} onConfirm={() => reset.mutate()} />
      )}
    </Card>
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
    onSuccess: (d) => {
      setAskOut(false); setSent(null); onState(d);
      if (d.logged_out === false) toast(t("tgc.acc.disconnectedNotTold"), "warning", 12000);
      else toast(t("tgc.acc.disconnected"), "success");
    },
  });

  const blocked = !data.api_ready;
  const locked = !data.vault?.open;      // a login needs the lock open (tg_vault.key_for)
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
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (phone.trim() && !blocked && !locked) start.mutate(); }}>
        {acc.status === "revoked" ? <Note tone="bad">{t("tgc.acc.revoked")}</Note>
          : <p className="text-sm" style={{ color: "var(--text-2)" }}>{t("tgc.acc.none")}</p>}
        {blocked && <Note tone="warn">{data.can_admin ? t("tgc.acc.noApiAdmin") : t("tgc.acc.noApi")}</Note>}
        {!blocked && locked && <Note tone="warn">{t(data.vault?.set ? "tgc.acc.needOpen" : "tgc.acc.needLock")}</Note>}
        {acc.status === "revoked" ? (
          <div className="flex justify-end">
            <Button variant="primary" loading={out.isPending} disabled={imp} onClick={() => out.mutate()}>{t("tgc.acc.reconnect")}</Button>
          </div>
        ) : (
          <>
            <FormField label={t("tgc.acc.phone")} hint={t("tgc.acc.phoneHint")} error={fieldErr}>
              <input className={inputCls} style={inputStyle} value={phone} onChange={(e) => setPhone(e.target.value)}
                inputMode="tel" autoComplete="tel" placeholder="+998 90 123 45 67" disabled={blocked || locked || imp} />
            </FormField>
            <Note>{t("tgc.acc.risk")}</Note>
            <div className="flex justify-end">
              <Button type="submit" variant="primary" icon={<Send size={14} />} loading={start.isPending}
                disabled={blocked || locked || imp || !phone.trim()}>{t("tgc.acc.sendCode")}</Button>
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
            <LockCard data={data} onState={onState} toast={toast} />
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
