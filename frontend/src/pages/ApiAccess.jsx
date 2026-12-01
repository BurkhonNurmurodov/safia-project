import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Plus, Copy, Check, BookOpen, Download, Trash2, Users, Pencil } from "lucide-react";
import api, { detailToText } from "../utils/api";
import { useLang } from "../context/LangContext";
import { usePersistentState } from "../hooks/usePersistentState";
import { useTranslit } from "../utils/transliterate";
import { ROLE_LABEL_KEYS } from "../config/pages";
import { copyText } from "../utils/copyText";
import { exportXlsx } from "../utils/exportXlsx";
import Layout from "../components/layout/Layout";
import TableCard, { SectionHead, Th } from "../components/ui/DataTable";
import Button from "../components/ui/Button";
import Modal from "../components/ui/Modal";
import FormField from "../components/ui/FormField";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import StyledSelect from "../components/ui/StyledSelect";
import SearchInput from "../components/ui/SearchInput";
import ActionMenu from "../components/ui/ActionMenu";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { EndpointTags, EndpointPicker, ProfilePicker } from "../components/api/ApiPieces";
import { EP_DESC, metaOf, apiOfMap } from "../components/api/apiMeta";
import { CATEGORY_COLORS } from "../utils/chartPalette";

/**
 * «API» (/tokens) — tokens for the external read API, per profile and per API
 * (2026-11-27; routers/api_tokens.py, docs/ext-api.md).
 *
 * Concept: each API wears one hue everywhere — its endpoints in the picker,
 * its endpoints on a token, its label on a profile — so who reads what is seen
 * at a glance. Two tabs: «Tokenlar» (everyone here: their own tokens; an
 * admin: all of them) and «Profillar» (admins: who has the page and which
 * APIs). Beside them ONE endpoint picker (2026-12-01 — «we'll add lots of
 * endpoints»): every endpoint of the viewer's APIs, grouped under its API,
 * opens that endpoint's reference. A token's owner copies it again at any
 * time; nobody else can.
 */
const MANUAL_LANGS = [["uz", "O'zbekcha"], ["uz_cyrl", "Ўзбекча"], ["ru", "Русский"], ["en", "English"]];
const p2 = (n) => String(n).padStart(2, "0");
const day = (iso) => { const d = new Date(iso); return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`; };
const stamp = (iso) => { const d = new Date(iso); return `${day(iso)} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const errOf = (e, t) => detailToText(e?.response?.data?.detail) || t("apiAccess.failed");

const Dot = ({ color, className = "" }) => (
  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${className}`} style={{ background: color }} aria-hidden="true" />
);

export default function ApiAccess() {
  const { t, lang } = useLang();
  const { tl } = useTranslit();
  const qc = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ["api-tokens"],
    queryFn: () => api.get("/api/api-tokens").then((r) => r.data),
  });
  const manages = !!data?.manages;
  const apis = useMemo(() => data?.apis || [], [data]);
  const myTabs = useMemo(() => data?.tabs || [], [data]);
  const apiOf = useMemo(() => apiOfMap(apis), [apis]);
  const rows = data?.tokens || [];
  // the endpoints this viewer may read (per endpoint since 1 Dec); each API with only those
  const myEps = useMemo(() => data?.endpoints
    ?? apis.filter((a) => myTabs.includes(a.key)).flatMap((a) => a.endpoints), [data, apis, myTabs]);
  const myApis = useMemo(() => apis.map((a) => ({ ...a, endpoints: a.endpoints.filter((e) => myEps.includes(e)) }))
    .filter((a) => a.endpoints.length), [apis, myEps]);

  const tabs = [
    ["tokens", t("apiAccess.tokens")],
    ...(manages ? [["profiles", t("apiAccess.tabProfiles")]] : []),
  ];
  // one remembered view: a tab, or an endpoint picked beside the tabs
  const [viewPick, setView] = usePersistentState("apiAccess.tab", "tokens");
  const view = tabs.some(([k]) => k === viewPick) || myEps.includes(viewPick) ? viewPick : "tokens";
  const ep = myEps.includes(view) ? view : null;
  const epOptions = myApis.flatMap((a) => {
    const m = metaOf(a.key);
    return a.endpoints.map((e) => ({
      value: e,
      group: t(m.label),
      title: `/${e} — ${t(EP_DESC[e] || e)}`,
      short: (
        <span className="inline-flex items-center gap-2 min-w-0">
          <Dot color={m.color} />
          <span className="font-mono text-[13px] truncate" style={{ color: "var(--text-1)" }}>/{e}</span>
        </span>
      ),
      label: (
        <span className="flex items-start gap-2.5 min-w-0">
          <Dot color={m.color} className="mt-[6px]" />
          <span className="min-w-0">
            <span className="block font-mono text-[13px]">/{e}</span>
            <span className="block truncate text-xs mt-0.5" style={{ color: "var(--text-3)" }}>{t(EP_DESC[e] || e)}</span>
          </span>
        </span>
      ),
    }));
  });

  const [form, setForm] = useState(null);         // the create dialog
  const [made, setMade] = useState(null);         // the token just made for oneself
  const [copied, setCopied] = useState(false);
  const [revoke, setRevoke] = useState(null);
  const [docLang, setDocLang] = useState(MANUAL_LANGS.some(([c]) => c === lang) ? lang : "ru");
  const [busy, setBusy] = useState(null);         // "pdf" | "md" while a manual is on its way
  const [copying, setCopying] = useState(null);   // token id being copied

  const refresh = () => qc.invalidateQueries({ queryKey: ["api-tokens"] });

  const create = useMutation({
    mutationFn: (body) => api.post("/api/api-tokens", body).then((r) => r.data),
    onSuccess: (res) => {
      setForm(null);
      refresh();
      if (res.token) { setCopied(false); setMade(res); }
      else toast.success(t("apiAccess.madeFor").replace("{n}", (res.made || []).length));
    },
  });
  const drop = useMutation({
    mutationFn: (row) => api.delete(`/api/api-tokens/${row.id}`).then((r) => r.data),
    onSuccess: () => { setRevoke(null); refresh(); toast.success(t("apiAccess.revoked")); },
  });

  const copyMade = async () => {
    const ok = await copyText(made?.token);
    setCopied(ok);
    if (!ok) toast.error(t("apiAccess.copyFailed"));
  };
  const copyRow = async (row) => {
    setCopying(row.id);
    try {
      const { token } = await api.post(`/api/api-tokens/${row.id}/reveal`).then((r) => r.data);
      const ok = await copyText(token);
      if (ok) toast.success(t("apiAccess.copiedToast"));
      else toast.error(t("apiAccess.copyFailed"));
    } catch (e) {
      toast.error(errOf(e, t));
    } finally {
      setCopying(null);
    }
  };

  // an endpoint's manual is its API's: one document per API
  const manual = async (format) => {
    const part = apiOf[ep];
    setBusy(format);
    try {
      const how = await exportXlsx("/api/api-tokens/manual", {
        method: "get", params: { lang: docLang, format, part },
        fallbackName: `safia-ims-api-${part}-${docLang}.${format}`,
      });
      toast.success(t(how === "download" ? "apiAccess.downloaded" : "apiAccess.sentToChat"));
    } catch (e) {
      toast.error(errOf(e, t));
    } finally {
      setBusy(null);
    }
  };

  // `eps`: preselected endpoints (an endpoint's card offers its own); none = all of mine
  const openCreate = (eps) => {
    create.reset();
    setForm({ name: "", days: 90, who: "me", profiles: [], endpoints: eps || myEps });
  };
  const dayOptions = (data?.days || [30, 90, 365, 0]).map((d) =>
    [d, d === 0 ? t("apiAccess.never") : d === 365 ? t("apiAccess.year") : t("apiAccess.days").replace("{n}", d)]);

  const cols = manages ? 9 : 8;
  return (
    <Layout title={t("nav.api")}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedToggle asTabs options={tabs} value={view} onChange={setView} />
          {epOptions.length > 0 && (
            <StyledSelect
              className="w-[220px] max-w-full"
              value={ep || ""}
              onChange={setView}
              options={epOptions}
              // the control's own name, readable at rest — a --text-4 placeholder is too faint to find
              placeholder={<span style={{ color: "var(--text-2)" }}>{t("apiAccess.endpoints")}</span>}
              ariaLabel={t("apiAccess.endpoints")}
              searchable={epOptions.length > 8}
            />
          )}
          {view === "tokens" && (
            <Button size="lg" className="ml-auto" icon={Plus} disabled={!myEps.length} onClick={() => openCreate()}>
              {t("apiAccess.create")}
            </Button>
          )}
        </div>

        {view === "tokens" && (
          <TableCard
            icon={KeyRound}
            title={t("apiAccess.tokens")}
            right={<span className="text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>{rows.length}</span>}
          >
            <thead>
              <tr>
                <Th label={t("apiAccess.colName")} />
                <Th label={t("apiAccess.colToken")} />
                {manages && <Th label={t("apiAccess.colOwner")} />}
                <Th label={t("apiAccess.endpoints")} />
                <Th label={t("apiAccess.colCreated")} />
                <Th label={t("apiAccess.colExpires")} />
                <Th label={t("apiAccess.colUsed")} />
                <Th label="" />
                <Th label="" />
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                [...Array(2)].map((_, i) => (
                  <tr key={i}><td colSpan={cols} className="px-3 py-2.5"><SkeletonBlock className="h-4 w-full" /></td></tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={cols} className="px-3 py-8 text-center text-sm whitespace-normal" style={{ color: "var(--text-3)" }}>
                    {t("apiAccess.empty")}
                  </td>
                </tr>
              ) : rows.map((r) => {
                const expired = r.state === "expired";
                return (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-semibold max-w-[220px] truncate" title={r.name}>{r.name}</td>
                    <td className="px-3 py-2 font-mono" style={{ color: "var(--text-2)" }}>{r.prefix}…</td>
                    {manages && (
                      <td className="px-3 py-2 max-w-[220px] truncate" title={r.owner ? tl(r.owner) : ""}>
                        {r.owner ? tl(r.owner) : "—"}
                        {r.owner_role && r.owner_role !== "admin" && (
                          <span className="ml-1.5 text-[11px]" style={{ color: "var(--text-3)" }}>{t(ROLE_LABEL_KEYS[r.owner_role] || r.owner_role)}</span>
                        )}
                      </td>
                    )}
                    <td className="px-3 py-2"><EndpointTags endpoints={r.endpoints} apiOf={apiOf} /></td>
                    <td className="px-3 py-2 tabular-nums">{day(r.created_at)}</td>
                    <td className="px-3 py-2 tabular-nums" style={expired ? { color: "#ef4444", fontWeight: 600 } : undefined}>
                      {r.never ? t("apiAccess.never") : day(r.expires_at)}{expired ? ` · ${t("apiAccess.expired")}` : ""}
                    </td>
                    <td className="px-3 py-2 tabular-nums" style={r.last_used_at ? undefined : { color: "var(--text-3)" }}>
                      {r.last_used_at ? stamp(r.last_used_at) : t("apiAccess.neverUsed")}
                    </td>
                    <td className="px-1 py-0.5 w-24 text-center">
                      {r.mine && (
                        <Button size="sm" variant="secondary" icon={Copy} loading={copying === r.id}
                          disabled={!r.copyable} title={r.copyable ? undefined : t("apiAccess.notSealed")}
                          onClick={() => copyRow(r)}>
                          {t("apiAccess.copy")}
                        </Button>
                      )}
                    </td>
                    <td className="px-1 py-0.5 w-10 text-center">
                      <ActionMenu
                        label={`${t("apiAccess.actions")}: ${r.name}`}
                        items={[{ key: "revoke", label: t("apiAccess.revoke"), icon: Trash2, tone: "danger",
                                  onSelect: () => { drop.reset(); setRevoke(r); } }]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableCard>
        )}

        {view === "profiles" && manages && <ProfilesTab apis={apis} toast={toast} />}

        {ep && (
          <EndpointCard
            apiKey={apiOf[ep]}
            endpoint={ep}
            tokens={rows}
            copying={copying}
            onCopyToken={copyRow}
            onCreate={openCreate}
            manualHead={(
              <div className="flex flex-wrap items-center gap-2">
                <StyledSelect
                  value={docLang}
                  onChange={setDocLang}
                  ariaLabel={t("apiAccess.manual")}
                  triggerClassName="px-2.5 py-1.5 text-xs"
                  options={MANUAL_LANGS.map(([value, label]) => ({
                    value, label,
                    short: <span className="inline-flex items-center gap-1.5"><BookOpen size={13} aria-hidden="true" />{label}</span>,
                  }))}
                />
                <Button variant="secondary" icon={Download} loading={busy === "pdf"} disabled={!!busy}
                  title={t("apiAccess.pdf")} aria-label={t("apiAccess.pdf")} onClick={() => manual("pdf")}>
                  PDF
                </Button>
                <Button variant="secondary" icon={Download} loading={busy === "md"} disabled={!!busy}
                  title={t("apiAccess.md")} aria-label={t("apiAccess.md")} onClick={() => manual("md")}>
                  MD
                </Button>
              </div>
            )}
            toast={toast}
          />
        )}
      </div>

      {form && (() => {
        const offered = form.who === "me" ? myApis : apis;
        const ok = form.name.trim() && form.endpoints.length && (form.who === "me" || form.profiles.length);
        const submit = () => {
          const body = { name: form.name.trim(), days: form.days, endpoints: form.endpoints };
          if (form.who === "others") body.profiles = form.profiles;   // they are granted these endpoints
          create.mutate(body);
        };
        return (
          <Modal
            onClose={() => setForm(null)}
            icon={<KeyRound size={18} />}
            title={t("apiAccess.createTitle")}
            dirty={!!form.name.trim() || form.profiles.length > 0}
            footer={(
              <>
                <Button variant="secondary" onClick={() => setForm(null)}>{t("common.cancel")}</Button>
                <Button loading={create.isPending} disabled={!ok} onClick={submit}>{t("apiAccess.create")}</Button>
              </>
            )}
          >
            {manages && (
              <FormField label={t("apiAccess.forWhom")}>
                <SegmentedToggle fill value={form.who}
                  options={[["me", t("apiAccess.forMe")], ["others", t("apiAccess.forOthers")]]}
                  onChange={(who) => setForm({
                    ...form, who, profiles: [],
                    endpoints: who === "me" ? myEps : [],
                  })} />
              </FormField>
            )}
            {form.who === "others" && (
              <FormField label={t("apiAccess.tabProfiles")} required>
                <ProfilePicker value={form.profiles} onChange={(profiles) => setForm({ ...form, profiles })} />
              </FormField>
            )}
            <FormField label={t("apiAccess.endpoints")} required
              error={create.isError ? errOf(create.error, t) : null}>
              <EndpointPicker apis={offered} value={form.endpoints} onChange={(endpoints) => setForm({ ...form, endpoints })} />
            </FormField>
            <FormField label={t("apiAccess.name")} required>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                maxLength={80}
                placeholder={t("apiAccess.namePlaceholder")}
                autoComplete="off"
                className="w-full rounded-xl px-3 py-2 text-base md:text-sm outline-none"
                style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" }}
              />
            </FormField>
            <FormField label={t("apiAccess.lifetime")} hint={form.days === 0 ? t("apiAccess.neverHint") : undefined}>
              <SegmentedToggle fill options={dayOptions} value={form.days} onChange={(d) => setForm({ ...form, days: d })} />
            </FormField>
          </Modal>
        );
      })()}

      {made && (
        <Modal
          onClose={() => setMade(null)}
          dismissable={false}
          icon={<KeyRound size={18} />}
          title={t("apiAccess.madeTitle")}
          subtitle={made.name}
          footer={<Button onClick={() => setMade(null)}>{t("apiAccess.done")}</Button>}
        >
          <EndpointTags endpoints={made.endpoints || []} apiOf={apiOf} />
          <div className="rounded-xl px-3 py-2.5 font-mono text-sm break-all select-all"
            style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" }}>
            {made.token}
          </div>
          <Button size="lg" variant={copied ? "success" : "primary"} icon={copied ? Check : Copy} className="w-full" onClick={copyMade}>
            {t(copied ? "apiAccess.copied" : "apiAccess.copy")}
          </Button>
        </Modal>
      )}

      {revoke && (
        <ConfirmDialog
          tone="danger"
          title={t("apiAccess.revokeTitle")}
          message={t("apiAccess.revokeMsg").replace("{name}", revoke.name)}
          confirmLabel={t("apiAccess.revoke")}
          loading={drop.isPending}
          error={drop.isError ? errOf(drop.error, t) : null}
          onCancel={() => setRevoke(null)}
          onConfirm={() => drop.mutate(revoke)}
        />
      )}
      {toast.node}
    </Layout>
  );
}

// A field's type in its own ink, like code: text blue, numbers teal, a list of
// allowed values purple, arrays/objects indigo; «| null» stays quiet.
const TYPE_HUE = { string: CATEGORY_COLORS[2], integer: CATEGORY_COLORS[6], number: CATEGORY_COLORS[6],
  boolean: CATEGORY_COLORS[7], array: CATEGORY_COLORS[8], object: CATEGORY_COLORS[8] };
function TypeInk({ type }) {
  if (!type) return null;
  const parts = type.split(" | ");
  const nullable = parts.length > 1 && parts[parts.length - 1] === "null";
  const core = nullable ? parts.slice(0, -1) : parts;
  return (
    <>
      <span className="chat-ink" style={{ "--ink": TYPE_HUE[core[0]] || CATEGORY_COLORS[5] }}>{core.join(" | ")}</span>
      {nullable && <span style={{ color: "var(--text-3)" }}> | null</span>}
    </>
  );
}

const LINE = { borderTop: "1px solid var(--border)" };
const ROW = "grid grid-cols-[auto_minmax(0,1fr)] md:grid-cols-[minmax(0,190px)_minmax(0,150px)_minmax(0,1fr)] gap-x-3.5 gap-y-0.5 items-baseline py-2 pr-3 sm:pr-6";

/** One reference row: a name, its type (or example), what it means. */
function RefRow({ name, kind, text, indent, nameStyle }) {
  return (
    <li className={`${ROW} ${indent ? "pl-7 sm:pl-10" : "pl-3 sm:pl-6"}`} style={LINE}>
      <code className="text-[13px] font-mono break-words" style={nameStyle || { color: "var(--text-1)" }}>{name}</code>
      <code className="text-xs font-mono break-words" style={{ color: "var(--text-3)" }}>{kind}</code>
      <span className="col-span-2 md:col-span-1 text-sm leading-relaxed" style={{ color: "var(--text-2)" }}>{text}</span>
    </li>
  );
}

function RefHead({ children }) {
  return <div className="px-3 sm:px-6 pt-4 pb-2 flex flex-wrap items-baseline gap-x-3 gap-y-0.5" style={LINE}>{children}</div>;
}

/**
 * One endpoint's reference (2026-11-30 as one API's tab, one endpoint since
 * 2026-12-01): the request with its header and the reader's own token, then
 * the endpoint's parameters, what it returns and its errors — read from the
 * manual's words (GET /api/api-tokens/reference, asked per API so its
 * endpoints share one read), so the page and the PDF never disagree. The
 * API's manual downloads sit in the card's head.
 */
function EndpointCard({ apiKey, endpoint, tokens, copying, onCopyToken, onCreate, manualHead, toast }) {
  const { t, lang } = useLang();
  const m = metaOf(apiKey);
  const endpoints = [endpoint];
  const { data: ref, isLoading, isError } = useQuery({
    queryKey: ["api-reference", apiKey, lang],
    queryFn: () => api.get("/api/api-tokens/reference", { params: { part: apiKey, lang } }).then((r) => r.data),
    staleTime: 10 * 60 * 1000,
  });

  // the reader's live token that reaches this endpoint — the one used last
  const tok = tokens
    .filter((r) => r.mine && r.state !== "expired" && (r.endpoints || []).some((e) => endpoints.includes(e)))
    .sort((a, b) => (b.last_used_at || b.created_at).localeCompare(a.last_used_at || a.created_at))[0];

  const copyUrl = async (url) => {
    if (await copyText(url)) toast.success(t("apiAccess.copied"));
    else toast.error(t("apiAccess.copyFailed"));
  };
  const base = ref?.base_url || "";
  const epRef = ref?.endpoints.find((e) => e.path === endpoint);
  // the parameters this route takes (a server before 1 Dec names none: all)
  const params = (ref?.params || []).filter((p) => !epRef?.params || epRef.params.includes(p.name));

  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SectionHead size="lg" icon={m.icon} color={m.color} right={manualHead}
        title={<span className="font-mono">/{endpoint}</span>}
        subtitle={`${t(m.label)} · ${t(EP_DESC[endpoint] || endpoint)}`} />

      <div className="m-3 sm:mx-6 sm:my-4 rounded-xl overflow-hidden font-mono text-[13px]"
        style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
        {endpoints.map((e) => (
          <div key={e} className="flex items-center gap-2.5 pl-3.5 pr-1.5 py-1.5" style={{ minHeight: 44 }}>
            <span className="font-semibold flex-shrink-0" style={{ color: m.color }}>GET</span>
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]" style={{ color: "var(--text-1)" }}>
              {base ? `${base}/${e}` : `/api/ext/v1/${e}`}
            </span>
            <Button variant="ghost" icon={Copy} disabled={!base} className="flex-shrink-0"
              aria-label={`${t("apiAccess.copyUrl")}: /${e}`} title={t("apiAccess.copyUrl")}
              onClick={() => copyUrl(`${base}/${e}`)} />
          </div>
        ))}
        <div className="px-3.5 pt-1 pb-3 [overflow-wrap:anywhere]" style={{ color: "var(--text-3)" }}>
          Authorization: <span className="chat-ink" style={{ "--ink": CATEGORY_COLORS[5] }}>Bearer</span>{" "}
          <span style={{ color: "var(--text-2)" }}>{tok ? `${tok.prefix}…` : "<token>"}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 px-3.5 py-2.5 font-sans text-sm" style={LINE}>
          {tok ? (
            <>
              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: "#22c55e" }} aria-hidden="true" />
              <span className="min-w-0 truncate" style={{ color: "var(--text-1)" }}>
                {t("apiAccess.yourToken").replace("{name}", tok.name)}
              </span>
              <span className="tabular-nums" style={{ color: "var(--text-3)" }}>
                {tok.last_used_at ? t("apiAccess.usedAt").replace("{t}", stamp(tok.last_used_at)) : t("apiAccess.neverUsed")}
              </span>
              <Button variant="secondary" icon={Copy} className="ml-auto" loading={copying === tok.id}
                disabled={!tok.copyable} title={tok.copyable ? undefined : t("apiAccess.notSealed")}
                onClick={() => onCopyToken(tok)}>
                {t("apiAccess.copy")}
              </Button>
            </>
          ) : (
            <>
              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ border: "1.5px solid #94a3b8" }} aria-hidden="true" />
              <span style={{ color: "var(--text-2)" }}>{t("apiAccess.noTokenFor")}</span>
              <Button icon={Plus} className="ml-auto" onClick={() => onCreate(endpoints)}>{t("apiAccess.create")}</Button>
            </>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="px-3 sm:px-6 pb-5 space-y-3">
          {[...Array(6)].map((_, i) => <SkeletonBlock key={i} className="h-4 w-full" />)}
        </div>
      ) : isError || !epRef ? (
        <div className="px-3 sm:px-6 pb-5 text-sm" style={{ color: "var(--text-3)" }}>{t("apiAccess.failed")}</div>
      ) : (
        <>
          {params.length > 0 && (
            <>
              <RefHead><span className="text-[13px] font-semibold">{ref.h_params}</span></RefHead>
              <ul>{params.map((p) => <RefRow key={p.name} name={p.name} kind={p.example} text={p.text} />)}</ul>
            </>
          )}
          <RefHead><span className="text-[13px] font-semibold">{t("apiAccess.response")}</span></RefHead>
          {epRef.groups.map((g, gi) => (
            <ul key={gi}>
              {g.caption && (
                <li className="pl-3 sm:pl-6 pr-3 pt-3 pb-1.5 text-xs font-semibold" style={{ ...LINE, color: "var(--text-2)" }}>{g.caption}</li>
              )}
              {g.fields.map((f) => (
                <RefRow key={f.name} name={f.name} kind={<TypeInk type={f.type} />} text={f.text} indent={!!g.caption} />
              ))}
            </ul>
          ))}
          <RefHead><span className="text-[13px] font-semibold">{ref.h_errors}</span></RefHead>
          <ul className="pb-2">
            {ref.errors.map((er) => (
              <RefRow key={er.status} name={er.status} kind={er.code} text={er.text}
                nameStyle={{ color: "#ef4444", fontWeight: 600 }} />
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/** «Profillar» — who has the page and which APIs; add, change, remove. */
function ProfilesTab({ apis, toast }) {
  const { t } = useLang();
  const { tl } = useTranslit();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(null);      // {mode: "add"|"set", profiles, endpoints, name?}
  const [gone, setGone] = useState(null);      // a row to remove

  const { data, isLoading } = useQuery({
    queryKey: ["api-tokens", "access"],
    queryFn: () => api.get("/api/api-tokens/access").then((r) => r.data),
  });
  const after = (res) => {
    qc.setQueryData(["api-tokens", "access"], res);
    qc.invalidateQueries({ queryKey: ["api-tokens"] });
  };
  const save = useMutation({
    mutationFn: (body) => api.put("/api/api-tokens/access", body).then((r) => r.data),
    onSuccess: (res) => { setEdit(null); after(res); toast.success(t("apiAccess.saved")); },
  });
  const remove = useMutation({
    mutationFn: (row) => api.delete(`/api/api-tokens/access/${encodeURIComponent(row.key)}`).then((r) => r.data),
    onSuccess: (res) => { setGone(null); after(res); },
  });

  const apiOf = useMemo(() => apiOfMap(apis), [apis]);
  // a row from a server before 1 Dec names its APIs only: every endpoint of them
  const epsOf = (r) => r.endpoints ?? apis.filter((a) => (r.tabs || []).includes(a.key)).flatMap((a) => a.endpoints);
  const all = data?.profiles || [];
  const needle = q.trim().toLowerCase();
  const shown = needle ? all.filter((r) => tl(r.name).toLowerCase().includes(needle) || r.name.toLowerCase().includes(needle)) : all;

  return (
    <>
      <TableCard
        icon={Users}
        title={t("apiAccess.tabProfiles")}
        right={<span className="text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>{shown.length}</span>}
        toolbar={(
          <>
            <SearchInput value={q} onChange={setQ} placeholder={t("apiAccess.searchProfiles")} className="w-full sm:w-72" />
            <Button size="lg" className="ml-auto" icon={Plus}
              onClick={() => { save.reset(); setEdit({ mode: "add", profiles: [], endpoints: [] }); }}>
              {t("apiAccess.addProfiles")}
            </Button>
          </>
        )}
      >
        <thead>
          <tr>
            <Th label={t("apiAccess.colProfile")} />
            <Th label={t("apiAccess.colRole")} />
            <Th label={t("apiAccess.endpoints")} />
            <Th label={t("apiAccess.tokens")} align="right" />
            <Th label="" />
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            [...Array(3)].map((_, i) => (
              <tr key={i}><td colSpan={5} className="px-3 py-2.5"><SkeletonBlock className="h-4 w-full" /></td></tr>
            ))
          ) : shown.length === 0 ? (
            <tr>
              <td colSpan={5} className="px-3 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>
                {needle ? t("apiAccess.noMatch") : t("apiAccess.profilesEmpty")}
              </td>
            </tr>
          ) : shown.map((r) => (
            <tr key={r.key}>
              <td className="px-3 py-2 font-semibold max-w-[260px] truncate" title={tl(r.name)}>{tl(r.name)}</td>
              <td className="px-3 py-2" style={{ color: "var(--text-2)" }}>{t(ROLE_LABEL_KEYS[r.role] || r.role)}</td>
              <td className="px-3 py-2"><EndpointTags endpoints={epsOf(r)} apiOf={apiOf} /></td>
              <td className="px-3 py-2 tabular-nums text-right">{r.tokens}</td>
              <td className="px-1 py-0.5 w-10 text-center">
                <ActionMenu
                  label={`${t("apiAccess.actions")}: ${tl(r.name)}`}
                  items={[
                    { key: "edit", label: t("apiAccess.editApis"), icon: Pencil,
                      onSelect: () => { save.reset(); setEdit({ mode: "set", profiles: [r.key], endpoints: epsOf(r), name: r.name }); } },
                    { key: "remove", label: t("apiAccess.removeAccess"), icon: Trash2, tone: "danger",
                      onSelect: () => { remove.reset(); setGone(r); } },
                  ]}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </TableCard>

      {edit && (
        <Modal
          onClose={() => setEdit(null)}
          icon={<Users size={18} />}
          title={edit.mode === "add" ? t("apiAccess.addProfiles") : t("apiAccess.editApis")}
          subtitle={edit.name ? tl(edit.name) : undefined}
          dirty={edit.mode === "add" ? edit.profiles.length > 0 || edit.endpoints.length > 0 : undefined}
          footer={(
            <>
              <Button variant="secondary" onClick={() => setEdit(null)}>{t("common.cancel")}</Button>
              <Button loading={save.isPending} disabled={!edit.profiles.length || !edit.endpoints.length}
                onClick={() => save.mutate({ profiles: edit.profiles, endpoints: edit.endpoints, mode: edit.mode })}>
                {t("common.save")}
              </Button>
            </>
          )}
        >
          {edit.mode === "add" && (
            <FormField label={t("apiAccess.tabProfiles")} required>
              <ProfilePicker value={edit.profiles} onChange={(profiles) => setEdit({ ...edit, profiles })} />
            </FormField>
          )}
          <FormField label={t("apiAccess.endpoints")} required error={save.isError ? errOf(save.error, t) : null}>
            <EndpointPicker apis={apis} value={edit.endpoints} onChange={(endpoints) => setEdit({ ...edit, endpoints })} />
          </FormField>
        </Modal>
      )}

      {gone && (
        <ConfirmDialog
          tone="danger"
          title={t("apiAccess.removeTitle")}
          message={t("apiAccess.removeMsg").replace("{name}", tl(gone.name))}
          confirmLabel={t("apiAccess.removeAccess")}
          loading={remove.isPending}
          error={remove.isError ? errOf(remove.error, t) : null}
          onCancel={() => setGone(null)}
          onConfirm={() => remove.mutate(gone)}
        />
      )}
    </>
  );
}
