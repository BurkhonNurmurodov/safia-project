import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, FlaskConical, KeyRound, Link2, Loader2, RefreshCw, Unlink, UserCog, UserRound } from "lucide-react";
import api from "../../utils/api";
import { copyText } from "../../utils/copyText";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import Button from "../../components/ui/Button";
import Modal from "../../components/ui/Modal";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import ActionMenu from "../../components/ui/ActionMenu";
import StyledSelect from "../../components/ui/StyledSelect";
import FormField from "../../components/ui/FormField";
import EmptyState from "../../components/ui/EmptyState";
import ProfileAvatar from "../../components/ui/ProfileAvatar";
import TableCard, { SectionHead, Th, EmptyRow } from "../../components/ui/DataTable";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { fmtAt } from "./VerifixParity";
import { useTestProfilesText, fill } from "./testProfilesText";

/**
 * «Test profillar» — the test brigadir and the test leader for tutorial videos
 * (docs/test-profiles.md). Ordinary profiles on a hidden plant: the card names
 * the plant and its last build (rebuilt every day at 05:00, or now), and for
 * each of the two signable profiles its browser login, a generated password
 * shown once, and the accounts it is attached to. Attaching puts the profile
 * into an existing account's ordinary profile switcher.
 */

const QK = ["admin-test-profiles"];
const card = { background: "var(--bg-card)", border: "1px solid var(--border)" };
const inputCls = "w-full px-3 py-2 rounded-xl text-sm outline-none font-mono";
const inputStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };

const err = (e) => e?.response?.data?.detail || String(e?.message || e);

function Fact({ label, children }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] uppercase tracking-wide" style={{ color: "var(--text-3)" }}>{label}</div>
      <div className="text-sm truncate" style={{ color: "var(--text-1)" }}>{children}</div>
    </div>
  );
}

function Shown({ label, value, T, onCopy }) {
  return (
    <FormField label={label}>
      <div className="flex items-center gap-2">
        <input readOnly value={value || ""} onFocus={(e) => e.target.select()} data-no-draft
          className={inputCls} style={inputStyle} />
        <Button size="lg" variant="secondary" onClick={() => onCopy(value)} aria-label={T.copy} title={T.copy}>
          <Copy size={16} />
        </Button>
      </div>
    </FormField>
  );
}

function AttachModal({ profile, T, onClose, onDone, toast }) {
  const { tl } = useTranslit();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState(null);
  const { data: found = [], isFetching } = useQuery({
    queryKey: [...QK, "accounts", q],
    queryFn: () => api.get("/api/admin/test-profiles/accounts", { params: { q } }).then((r) => r.data),
    placeholderData: keepPreviousData,
  });
  const label = (a) => `${tl(a.full_name || "")}${a.username ? ` · @${a.username}` : ""}`;
  const list = picked && !found.some((a) => a.telegram_id === picked.telegram_id) ? [picked, ...found] : found;
  const options = list.map((a) => ({ value: String(a.telegram_id), label: label(a), title: label(a) }));
  const attach = useMutation({
    mutationFn: () => api.post("/api/admin/test-profiles/attach",
      { key: profile.key, telegram_id: picked.telegram_id }).then((r) => r.data),
    onSuccess: (res) => { onDone(res); toast(T.attached, "success"); onClose(); },
    onError: (e) => toast(err(e), "error"),
  });
  return (
    <Modal onClose={onClose} title={T.attachTitle} subtitle={`${T.kind[profile.kind]} · ${tl(profile.name)}`}
      icon={<Link2 size={18} />} dirty={!!picked}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{T.cancel}</Button>
        <Button disabled={!picked} loading={attach.isPending} onClick={() => attach.mutate()}>{T.attachBtn}</Button>
      </>}>
      <FormField label={T.account} required hint={T.attachHint}>
        <StyledSelect
          value={picked ? String(picked.telegram_id) : ""}
          onChange={(v) => setPicked(list.find((a) => String(a.telegram_id) === v) || null)}
          options={options}
          placeholder={T.pickAccount}
          searchable
          searchPlaceholder={T.searchAccount}
          onQuery={setQ}
          searchEmpty={isFetching ? T.searching : T.notFound}
          ariaLabel={T.account}
        />
      </FormField>
    </Modal>
  );
}

function ProfileCard({ p, T, onPassword, pwBusy, onAttach, onDetach }) {
  const { tl } = useTranslit();
  const holders = p.holders || [];
  return (
    <TableCard
      icon={p.kind === "brigadir" ? UserCog : UserRound}
      title={T.kind[p.kind]}
      right={<span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{holders.length}</span>}
      toolbar={
        <div className="w-full space-y-3">
          <div className="flex items-center gap-3 min-w-0">
            <ProfileAvatar name={tl(p.name)} colorKey={p.name} profileKey={p.key} size={40} />
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate" style={{ color: "var(--text-1)" }}>{tl(p.name)}</div>
              <div className="text-xs truncate" style={{ color: "var(--text-3)" }}>
                {tl(p.unit?.name || "")}{p.unit?.shift ? ` · ${fill(T.shift, { n: p.unit.shift })}` : ""}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Fact label={T.cells}>{p.cells?.length ? p.cells.join(", ") : "—"}</Fact>
            <Fact label={T.login}>
              {p.login
                ? <span className="font-mono">{p.login}</span>
                : <span style={{ color: "var(--text-3)" }}>{T.noLogin}</span>}
            </Fact>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="lg" variant="primary" tint icon={<KeyRound size={15} />} loading={pwBusy}
              onClick={() => onPassword(p)}>{T.newPassword}</Button>
            <Button size="lg" variant="primary" tint icon={<Link2 size={15} />}
              onClick={() => onAttach(p)}>{T.attach}</Button>
          </div>
        </div>
      }
      maxHeight="none"
    >
      <thead>
        <tr>
          <Th label={T.account} />
          <Th label={T.telegram} />
          <th className="px-3 py-2 w-12" style={{ background: "var(--bg-inner)" }}><span className="sr-only">{T.actions}</span></th>
        </tr>
      </thead>
      <tbody>
        {holders.length === 0 ? (
          <EmptyRow colSpan={3} className="py-6">
            <span className="text-xs" style={{ color: "var(--text-3)" }}>{T.noHolders}</span>
          </EmptyRow>
        ) : holders.map((h) => {
          const name = tl(h.full_name || "") || `#${h.telegram_id}`;
          return (
            <tr key={h.telegram_id}>
              <td className="px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ProfileAvatar name={name} colorKey={h.full_name || String(h.telegram_id)} photoVer={null} size={24} />
                  <span className="truncate">{name}</span>
                </div>
              </td>
              <td className="px-3 py-2 tabular-nums" style={{ color: "var(--text-2)" }}>
                {h.username ? `@${h.username}` : h.telegram_id}
              </td>
              <td className="px-3 py-2 text-right">
                <ActionMenu label={fill(T.rowActions, { name })} items={[
                  { key: "detach", label: T.detach, icon: Unlink, tone: "danger", onSelect: () => onDetach(p, h, name) },
                ]} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </TableCard>
  );
}

export default function TestProfiles() {
  const T = useTestProfilesText();
  const { lang } = useLang();
  const { tl, tx } = useTranslit();
  const qc = useQueryClient();
  const { show: toast, node: toastNode } = useToast({ position: "bottom" });
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: QK,
    queryFn: () => api.get("/api/admin/test-profiles").then((r) => r.data),
    refetchInterval: (q) => (q.state.data?.running ? 4000 : false),
  });
  const stored = (res) => { if (res && "profiles" in res) qc.setQueryData(QK, res); };

  const [confirmReset, setConfirmReset] = useState(false);
  const [attachFor, setAttachFor] = useState(null);
  const [detachWhat, setDetachWhat] = useState(null);   // {p, h, name}
  const [pw, setPw] = useState(null);                   // {username, password}

  const create = useMutation({
    mutationFn: () => api.post("/api/admin/test-profiles/create").then((r) => r.data),
    onSuccess: (res) => { stored(res); toast(T.created, "success"); },
    onError: (e) => toast(err(e) === "seed_unavailable" ? T.seedMissing : err(e), "error"),
  });
  const reset = useMutation({
    mutationFn: () => api.post("/api/admin/test-profiles/reset").then((r) => r.data),
    onSuccess: (res) => {
      setConfirmReset(false);
      toast(res.started ? T.resetStarted : T.resetBusy, res.started ? "success" : "info");
      qc.invalidateQueries({ queryKey: QK });
    },
  });
  const password = useMutation({
    mutationFn: (p) => api.post("/api/admin/test-profiles/password", { key: p.key }).then((r) => r.data),
    onSuccess: (res) => { setPw(res); qc.invalidateQueries({ queryKey: QK }); },
    onError: (e) => toast(err(e), "error"),
  });
  const detach = useMutation({
    mutationFn: ({ p, h }) => api.delete(
      `/api/admin/test-profiles/attach/${encodeURIComponent(p.key)}/${h.telegram_id}`).then((r) => r.data),
    onSuccess: (res) => { stored(res); setDetachWhat(null); toast(T.detached, "success"); },
  });
  const copy = async (v) => {
    const ok = await copyText(v);
    toast(ok ? T.copied : T.copyFailed, ok ? "success" : "error");
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-36 rounded-2xl" />
        <SkeletonBlock className="h-64 rounded-2xl" />
        <SkeletonBlock className="h-64 rounded-2xl" />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <EmptyState tone="danger" showUploadLink={false} title={T.plantTitle} message={err(error)}
        action={<Button size="lg" variant="secondary" onClick={() => refetch()}>{T.retry}</Button>} />
    );
  }

  const plantName = data.plant
    ? tx(data.plant.names?.[lang] || data.plant.names?.ru || data.plant.name || "")
    : T.plantTitle;

  return (
    <div className="space-y-4">
      {/* ── the plant and its build ─────────────────────────────────────── */}
      <div className="rounded-2xl overflow-hidden" style={card}>
        <SectionHead icon={FlaskConical} title={plantName}
          right={data.exists && (
            <Button size="lg" variant="primary" icon={<RefreshCw size={15} />}
              disabled={data.running} onClick={() => setConfirmReset(true)}>{T.reset}</Button>
          )} />
        <div className="p-4 sm:p-5 space-y-2">
          <p className="text-sm" style={{ color: "var(--text-2)" }}>{T.howTo}</p>
          {data.exists && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: "var(--text-3)" }}>
              {data.running ? (
                <span className="inline-flex items-center gap-1.5" role="status">
                  <Loader2 size={13} className="animate-spin" />{T.building}
                </span>
              ) : (
                <span>{data.built_at ? fill(T.builtAt, { at: fmtAt(data.built_at) }) : T.neverBuilt}</span>
              )}
              <span>{T.daily}</span>
            </div>
          )}
        </div>
      </div>

      {!data.exists ? (
        <div className="rounded-2xl" style={card}>
          <EmptyState icon={FlaskConical} showUploadLink={false} title={T.noneTitle} message={T.noneMsg}
            action={<Button size="lg" variant="primary" loading={create.isPending}
              onClick={() => create.mutate()}>{T.create}</Button>} />
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
          {(data.profiles || []).map((p) => (
            <ProfileCard key={p.key} p={p} T={T}
              pwBusy={password.isPending && password.variables?.key === p.key}
              onPassword={(x) => password.mutate(x)}
              onAttach={setAttachFor}
              onDetach={(pp, h, name) => { detach.reset(); setDetachWhat({ p: pp, h, name }); }} />
          ))}
        </div>
      )}

      <ConfirmDialog open={confirmReset} tone="warning" title={T.resetTitle} message={T.resetMsg}
        confirmLabel={T.reset} cancelLabel={T.cancel} icon={<RefreshCw size={18} />}
        loading={reset.isPending} error={reset.isError ? err(reset.error) : null}
        onCancel={() => { setConfirmReset(false); reset.reset(); }} onConfirm={() => reset.mutate()} />

      <ConfirmDialog open={!!detachWhat} tone="danger" title={T.detachTitle}
        message={detachWhat ? fill(T.detachMsg, { profile: tl(detachWhat.p.name), account: detachWhat.name }) : ""}
        confirmLabel={T.detach} cancelLabel={T.cancel} icon={<Unlink size={18} />}
        loading={detach.isPending} error={detach.isError ? err(detach.error) : null}
        onCancel={() => setDetachWhat(null)} onConfirm={() => detach.mutate(detachWhat)} />

      {attachFor && (
        <AttachModal profile={attachFor} T={T} toast={toast} onDone={stored} onClose={() => setAttachFor(null)} />
      )}

      {pw && (
        <Modal onClose={() => setPw(null)} title={T.pwTitle} icon={<KeyRound size={18} />}
          footer={<Button onClick={() => setPw(null)}>{T.close}</Button>}>
          <Shown label={T.username} value={pw.username} T={T} onCopy={copy} />
          <Shown label={T.password} value={pw.password} T={T} onCopy={copy} />
          <p className="text-[11px]" style={{ color: "var(--text-3)" }}>{T.pwNote}</p>
        </Modal>
      )}

      {toastNode}
    </div>
  );
}
