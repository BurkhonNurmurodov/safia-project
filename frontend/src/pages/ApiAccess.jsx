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
import SearchInput from "../components/ui/SearchInput";
import ActionMenu from "../components/ui/ActionMenu";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { ToggleChip, EndpointTags, ApiTags, EndpointPicker, ProfilePicker } from "../components/api/ApiPieces";
import { API_META, EP_DESC, metaOf, apiOfMap } from "../components/api/apiMeta";

/**
 * «API» (/tokens) — tokens for the external read API, per profile and per API
 * (2026-11-27; routers/api_tokens.py, docs/ext-api.md).
 *
 * Concept: each API wears one hue everywhere — its tab, its endpoints on a
 * token, its label on a profile — so who reads what is seen at a glance.
 * Tabs: «Tokenlar» (everyone here: their own tokens; an admin: all of them),
 * «Profillar» (admins: who has the page and which APIs), then one tab per API
 * the viewer has (its endpoints and its own manual). A token's owner copies it
 * again at any time; nobody else can.
 */
const MANUAL_LANGS = [["uz", "O'zbekcha"], ["uz_cyrl", "Ўзбекча"], ["ru", "Русский"], ["en", "English"]];
const p2 = (n) => String(n).padStart(2, "0");
const day = (iso) => { const d = new Date(iso); return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`; };
const stamp = (iso) => { const d = new Date(iso); return `${day(iso)} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const errOf = (e, t) => detailToText(e?.response?.data?.detail) || t("apiAccess.failed");

function TabLabel({ k, t }) {
  const m = metaOf(k);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="w-2 h-2 rounded-full" style={{ background: m.color }} />
      {t(m.label)}
    </span>
  );
}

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
  const myTabs = data?.tabs || [];
  const apiOf = useMemo(() => apiOfMap(apis), [apis]);
  const rows = data?.tokens || [];

  const tabs = [
    ["tokens", t("apiAccess.tokens")],
    ...(manages ? [["profiles", t("apiAccess.tabProfiles")]] : []),
    ...myTabs.map((k) => [k, <TabLabel key={k} k={k} t={t} />]),
  ];
  const [tabPick, setTab] = usePersistentState("apiAccess.tab", "tokens");
  const tab = tabs.some(([k]) => k === tabPick) ? tabPick : "tokens";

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

  const manual = async (format) => {
    setBusy(format);
    try {
      const how = await exportXlsx("/api/api-tokens/manual", {
        method: "get", params: { lang: docLang, format, part: tab },
        fallbackName: `safia-ims-api-${tab}-${docLang}.${format}`,
      });
      toast.success(t(how === "download" ? "apiAccess.downloaded" : "apiAccess.sentToChat"));
    } catch (e) {
      toast.error(errOf(e, t));
    } finally {
      setBusy(null);
    }
  };

  const openCreate = () => {
    create.reset();
    setForm({ name: "", days: 90, who: "me", profiles: [],
      endpoints: apis.filter((a) => myTabs.includes(a.key)).flatMap((a) => a.endpoints) });
  };
  const dayOptions = (data?.days || [30, 90, 365, 0]).map((d) =>
    [d, d === 0 ? t("apiAccess.never") : d === 365 ? t("apiAccess.year") : t("apiAccess.days").replace("{n}", d)]);

  const cols = manages ? 9 : 8;
  return (
    <Layout title={t("nav.api")}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <SegmentedToggle asTabs options={tabs} value={tab} onChange={setTab} />
          {tab === "tokens" && (
            <Button size="lg" className="ml-auto" icon={Plus} disabled={!myTabs.length} onClick={openCreate}>
              {t("apiAccess.create")}
            </Button>
          )}
        </div>

        {tab === "tokens" && (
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

        {tab === "profiles" && manages && <ProfilesTab apis={apis} toast={toast} />}

        {API_META[tab] && myTabs.includes(tab) && (() => {
          const a = apis.find((x) => x.key === tab);
          const m = metaOf(tab);
          return (
            <>
              <div className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                <SectionHead icon={m.icon} color={m.color} title={t(m.title)} />
                <ul>
                  {(a?.endpoints || []).map((e) => (
                    <li key={e} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2.5"
                      style={{ borderTop: "1px solid var(--border)" }}>
                      <code className="text-sm font-mono" style={{ color: "var(--text-1)" }}>
                        <span className="font-semibold" style={{ color: m.color }}>GET</span> /api/ext/v1/{e}
                      </code>
                      <span className="text-sm" style={{ color: "var(--text-3)" }}>{t(EP_DESC[e] || e)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                <SectionHead icon={BookOpen} title={t("apiAccess.manual")} />
                <div className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <SegmentedToggle options={MANUAL_LANGS} value={docLang} onChange={setDocLang} />
                    <Button size="lg" variant="secondary" icon={Download} loading={busy === "pdf"} disabled={!!busy}
                      onClick={() => manual("pdf")}>
                      {t("apiAccess.pdf")}
                    </Button>
                    <Button size="lg" variant="secondary" icon={Download} loading={busy === "md"} disabled={!!busy}
                      onClick={() => manual("md")}>
                      {t("apiAccess.md")}
                    </Button>
                  </div>
                </div>
              </div>
            </>
          );
        })()}
      </div>

      {form && (() => {
        const offered = form.who === "me" ? apis.filter((a) => myTabs.includes(a.key)) : apis;
        const ok = form.name.trim() && form.endpoints.length && (form.who === "me" || form.profiles.length);
        const submit = () => {
          const body = { name: form.name.trim(), days: form.days, endpoints: form.endpoints };
          if (form.who === "others") {
            body.profiles = form.profiles;
            body.tabs = [...new Set(form.endpoints.map((e) => apiOf[e]).filter(Boolean))];
          }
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
                    endpoints: who === "me" ? apis.filter((a) => myTabs.includes(a.key)).flatMap((a) => a.endpoints) : [],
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

/** «Profillar» — who has the page and which APIs; add, change, remove. */
function ProfilesTab({ apis, toast }) {
  const { t } = useLang();
  const { tl } = useTranslit();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(null);      // {mode: "add"|"set", profiles, tabs, name?}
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
              onClick={() => { save.reset(); setEdit({ mode: "add", profiles: [], tabs: [] }); }}>
              {t("apiAccess.addProfiles")}
            </Button>
          </>
        )}
      >
        <thead>
          <tr>
            <Th label={t("apiAccess.colProfile")} />
            <Th label={t("apiAccess.colRole")} />
            <Th label="API" />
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
              <td className="px-3 py-2"><ApiTags tabs={r.tabs} /></td>
              <td className="px-3 py-2 tabular-nums text-right">{r.tokens}</td>
              <td className="px-1 py-0.5 w-10 text-center">
                <ActionMenu
                  label={`${t("apiAccess.actions")}: ${tl(r.name)}`}
                  items={[
                    { key: "edit", label: t("apiAccess.editApis"), icon: Pencil,
                      onSelect: () => { save.reset(); setEdit({ mode: "set", profiles: [r.key], tabs: r.tabs, name: r.name }); } },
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
          dirty={edit.mode === "add" ? edit.profiles.length > 0 || edit.tabs.length > 0 : undefined}
          footer={(
            <>
              <Button variant="secondary" onClick={() => setEdit(null)}>{t("common.cancel")}</Button>
              <Button loading={save.isPending} disabled={!edit.profiles.length || !edit.tabs.length}
                onClick={() => save.mutate({ profiles: edit.profiles, tabs: edit.tabs, mode: edit.mode })}>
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
          <FormField label="API" required error={save.isError ? errOf(save.error, t) : null}>
            <div className="flex flex-wrap gap-2">
              {apis.map((a) => {
                const m = metaOf(a.key);
                const on = edit.tabs.includes(a.key);
                return (
                  <ToggleChip key={a.key} color={m.color} on={on}
                    onClick={() => setEdit({ ...edit, tabs: on ? edit.tabs.filter((x) => x !== a.key) : [...edit.tabs, a.key] })}>
                    {t(m.label)}
                  </ToggleChip>
                );
              })}
            </div>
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
