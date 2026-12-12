import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ScanSearch, PlugZap, CheckCircle2, XCircle, AlertTriangle, Info, Loader2, Pencil, Ban, X } from "lucide-react";
import api from "../../utils/api";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { useLeaveGuard } from "../../hooks/useLeaveGuard";
import Button from "../../components/ui/Button";
import FormField from "../../components/ui/FormField";
import TableCard, { SectionHead, Th } from "../../components/ui/DataTable";
import CellLink from "../../components/ui/CellLink";
import ActionMenu from "../../components/ui/ActionMenu";
import Modal from "../../components/ui/Modal";
import StyledSelect from "../../components/ui/StyledSelect";
import SegmentedToggle from "../../components/ui/SegmentedToggle";
import DateRangePicker from "../../components/ui/DateRangePicker";
import { cellLabel } from "../../utils/cellName";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { fill, fmtAt } from "./VerifixParity";

/**
 * «Tasker» — the connection to the Service Desk «Задачник (фабрика)» API
 * (docs/tasker.md). Phase 1: the token, a connection TEST that counts what
 * the API returns for yesterday, and each department's CELLS — stored, edited
 * per row (a department holds several cells, a cell sits in one). Nothing here
 * scores anything — task 4 stays a screenshot.
 *
 * The token is stored sealed and SHOWN here in plain text — the operator's call
 * (2026-11-12): a masked token can't be checked against the one Tasker issued.
 * Admin-only and never grantable (no capKey in ADMIN_NAV), like the Verifix card.
 */

const QK = ["admin-tasker"];
const STEPS = ["departments", "daily", "checklists"];
const inputCls = "w-full px-3 py-2 rounded-xl text-sm outline-none";
const inputStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };
const toneOf = (v) => (v === "ok" ? "#22c55e" : v === "partial" || v === "no_departments" ? "#eab308"
  : v === "no_token" ? "#94a3b8" : "#ef4444");
const pct = (v) => (v == null ? "—" : `${Number(v).toFixed(2).replace(/\.?0+$/, "")}%`);

function StepRow({ s, t, tx, matched }) {
  // A step's own wording for its error, then a generic line.
  const pick = (...keys) => keys.map((k) => [k, t(k)]).find(([k, v]) => v !== k)?.[1];
  let figures = "";
  if (s.ok && s.key === "departments") figures = fill(t("tasker.f.departments"), { total: s.total, matched: matched ?? s.matched });
  if (s.ok && s.key === "daily") {
    figures = fill(t("tasker.f.daily"), { n: s.with_value, rev: s.revisions, avg: pct(s.avg), min: pct(s.min) });
  }
  if (s.ok && s.key === "checklists") figures = fill(t("tasker.f.count"), { n: s.total });
  const Icon = s.ok ? CheckCircle2 : XCircle;
  const color = s.ok ? "#22c55e" : "#ef4444";
  const lists = s.ok && s.key === "checklists" ? [["types", s.types], ["obxod", s.obxod]] : [];
  return (
    <li className="flex items-start gap-2.5 px-4 py-2.5" style={{ borderTop: "1px solid var(--border)" }}>
      <Icon size={16} className="mt-0.5 flex-shrink-0" style={{ color }} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3 flex-wrap">
          <span className="text-sm font-medium" style={{ color: "var(--text-1)" }}>{t(`tasker.s.${s.key}`)}</span>
          {s.ok && <span className="text-sm tabular-nums" style={{ color: "var(--text-2)" }}>{figures}</span>}
        </div>
        {!s.ok && (
          <div className="text-xs mt-1" style={{ color: "var(--text-3)" }}>
            {fill(pick(`tasker.e.${s.code}`, "tasker.e.other"), { s: s.retry_after || "60" })}
            {(s.status || s.message) && (
              <span className="block mt-0.5 font-mono break-words" style={{ color: "var(--text-3)" }}>
                {[s.status, s.message].filter(Boolean).join(" · ")}
              </span>
            )}
          </div>
        )}
        {lists.map(([key, items]) => (
          <details key={key} className="mt-1">
            <summary className="text-xs cursor-pointer" style={{ color: "var(--text-3)" }}>
              {fill(t(`tasker.${key}`), { n: items?.length || 0 })}
            </summary>
            {items?.length > 0 ? (
              <ul className="mt-1 text-xs space-y-0.5" style={{ color: "var(--text-2)" }}>
                {items.map((it) => (
                  <li key={it.name} className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 truncate" title={tx(it.name)}>{tx(it.name)}</span>
                    <span className="tabular-nums flex-shrink-0">{it.count}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="mt-1 text-xs" style={{ color: "var(--text-3)" }}>{t("tasker.none")}</div>
            )}
          </details>
        ))}
      </div>
    </li>
  );
}

function CellsDialog({ dept, data, t, tl, tx, onClose, onSaved, toast }) {
  const own = (data.dept_cells || []).find((d) => d.id === dept.id);
  const [picked, setPicked] = useState(() => (own?.cells || []).map((c) => String(c.id)));
  const takenBy = {};
  for (const d of data.dept_cells || []) {
    if (d.id !== dept.id) for (const c of d.cells) takenBy[c.id] = d.name;
  }
  const options = (data.cells || []).map((c) => ({
    value: String(c.id),
    label: cellLabel(c.code, c.leader ? tl(c.leader) : ""),
    disabled: !!takenBy[c.id],
    title: takenBy[c.id] ? fill(t("tasker.cellTaken"), { dept: tx(takenBy[c.id]) }) : undefined,
  }));
  const codeOf = Object.fromEntries([...(data.cells || []), ...(own?.cells || [])].map((c) => [String(c.id), c.code]));
  const save = useMutation({
    mutationFn: () => api.put("/api/admin/tasker/cells", {
      branch_id: dept.id, name: dept.name, cells: picked.map(Number),
    }).then((r) => r.data),
    onSuccess: onSaved,
    onError: (e) => toast(e?.response?.data?.detail || String(e?.message || e), "error"),
  });
  return (
    <Modal open onClose={onClose} title={tx(dept.name)} icon={Pencil}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>{t("common.save")}</Button>
        </>
      )}>
      <FormField label={t("tasker.cells")}>
        <StyledSelect multiple searchable hideSelectAll value={picked} onChange={setPicked} options={options}
          allLabel={t("tasker.noCells")} countLabel={(n) => fill(t("tasker.nCells"), { n })}
          searchPlaceholder={t("common.search")} />
      </FormField>
      <div className="text-sm font-mono break-words" style={{ color: "var(--text-2)" }}>
        {picked.map((v) => codeOf[v] || v).sort().join(", ") || "—"}
      </div>
    </Modal>
  );
}

// The four КРУ sections task 4 judges — `tasker.SECTIONS`, spelled as stored.
const SECTIONS = ["Сырье", "Цехни текшируви", "Логистика", "Мойка"];
const tashkentToday = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Tashkent" });
const dmy = (iso) => (iso || "").split("-").reverse().join(".");

function RemovedDialog({ dept, data, t, tx, onClose, onSaved, toast }) {
  const [cards, setCards] = useState(() => data.removed?.[dept.id]?.cards || []);
  const [add, setAdd] = useState({ shift: 1, round: 1, section: SECTIONS[0], from: tashkentToday() });
  const key = (c) => `${c.shift}-${c.round}-${c.section}`;
  const save = useMutation({
    mutationFn: () => api.put("/api/admin/tasker/removed", {
      branch_id: dept.id, name: dept.name, cards,
    }).then((r) => r.data),
    onSuccess: onSaved,
    onError: (e) => toast(e?.response?.data?.detail || String(e?.message || e), "error"),
  });
  const push = () => setCards((cs) => [...cs.filter((c) => key(c) !== key(add)), { ...add }]
    .sort((a, b) => a.shift - b.shift || a.round - b.round
      || SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section)));
  return (
    <Modal open onClose={onClose} title={tx(dept.name)} subtitle={t("tasker.removedSub")} icon={Ban}
      dirty={JSON.stringify(cards) !== JSON.stringify(data.removed?.[dept.id]?.cards || [])}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>{t("common.save")}</Button>
        </>
      )}>
      <ul className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border)" }}>
        {cards.length ? cards.map((c, i) => (
          <li key={key(c)} className="flex items-center gap-3 px-3 py-1.5 text-sm"
            style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
            <span className="min-w-0 flex-1 truncate" style={{ color: "var(--text-1)" }}>
              {fill(t("tasker.shiftN"), { n: c.shift })} · {c.round}. {tx(c.section)}
            </span>
            <span className="tabular-nums text-xs" style={{ color: "var(--text-3)" }}>
              {fill(t("tasker.since"), { d: dmy(c.from) })}
            </span>
            <Button size="sm" variant="ghost" aria-label={t("common.delete")} title={t("common.delete")}
              onClick={() => setCards((cs) => cs.filter((x) => key(x) !== key(c)))}><X size={14} /></Button>
          </li>
        )) : (
          <li className="px-3 py-2.5 text-sm" style={{ color: "var(--text-3)" }}>{t("tasker.removedNone")}</li>
        )}
      </ul>
      <div className="grid sm:grid-cols-2 gap-3">
        <FormField label={t("tasker.shift")}>
          <SegmentedToggle fill value={add.shift} onChange={(v) => setAdd((a) => ({ ...a, shift: v }))}
            options={[1, 2].map((n) => [n, fill(t("tasker.shiftN"), { n })])} />
        </FormField>
        <FormField label={t("tasker.round")}>
          <SegmentedToggle fill value={add.round} onChange={(v) => setAdd((a) => ({ ...a, round: v }))}
            options={[1, 2, 3].map((n) => [n, String(n)])} />
        </FormField>
        <FormField label={t("tasker.card")}>
          <StyledSelect value={add.section} onChange={(v) => setAdd((a) => ({ ...a, section: v }))}
            options={SECTIONS.map((x) => ({ value: x, label: tx(x) }))} />
        </FormField>
        <FormField label={t("tasker.fromDay")}>
          <DateRangePicker single dateFrom={add.from} dateTo={add.from}
            setDateFrom={(v) => setAdd((a) => ({ ...a, from: v || tashkentToday() }))}
            setDateTo={() => {}} triggerClassName="px-3 py-2 text-sm" />
        </FormField>
      </div>
      <div className="flex justify-end">
        <Button variant="secondary" onClick={push}>{t("tasker.addCard")}</Button>
      </div>
    </Modal>
  );
}

export default function TaskerSettings() {
  const { t } = useLang();
  const { tx, tl } = useTranslit();
  const qc = useQueryClient();
  const { show: toast, node: toastNode } = useToast({ position: "bottom" });

  const { data, isLoading } = useQuery({
    queryKey: QK,
    queryFn: () => api.get("/api/admin/tasker").then((r) => r.data),
  });

  // Both fields show what is stored until edited (null = untouched).
  const [baseDraft, setBase] = useState(null);
  const base = baseDraft ?? (data?.base || data?.default_base || "");
  const [tokenDraft, setToken] = useState(null);
  const token = tokenDraft ?? (data?.token || "");
  const [result, setResult] = useState(null);
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null);

  const tokenEdited = !!data && token.trim() !== (data.token || "");
  const dirty = !!data && ((base.trim() || data.default_base) !== (data.base || data.default_base) || tokenEdited);
  useLeaveGuard(dirty);

  const err = (e) => e?.response?.data?.detail || String(e?.message || e);
  const afterSave = (res, msg) => {
    setBase(null);
    setToken(null);
    setResult(null);
    qc.setQueryData(QK, res);
    toast(msg, "success");
  };
  const save = useMutation({
    mutationFn: (body) => api.put("/api/admin/tasker", body).then((r) => r.data),
    onSuccess: (res) => afterSave(res, t("tasker.saved")),
    onError: (e) => toast(err(e), "error"),
  });
  const test = useMutation({
    mutationFn: () => api.post("/api/admin/tasker/test").then((r) => r.data),
    onSuccess: (res) => {
      setResult(res);
      qc.setQueryData(QK, (old) => (old ? { ...old, last_test: res } : old));
    },
    onError: (e) => toast(err(e), "error"),
  });

  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <SkeletonBlock className="h-64 rounded-2xl" />
        <SkeletonBlock className="h-40 rounded-2xl" />
      </div>
    );
  }

  const configured = data.token_set && data.token_readable !== false;
  const shown = result || data.last_test || null;
  const byKey = Object.fromEntries((shown?.steps || []).map((s) => [s.key, s]));
  const steps = STEPS.map((k) => byKey[k]).filter(Boolean);
  // The test's departments, plus any stored one a cleared test no longer lists.
  const stored = Object.fromEntries((data.dept_cells || []).map((d) => [d.id, d]));
  const tested = shown?.departments || [];
  const deps = [...tested, ...(data.dept_cells || []).filter((d) => !tested.some((x) => x.id === d.id))
    .map((d) => ({ id: d.id, name: d.name }))].sort((a, b) => a.name.localeCompare(b.name));
  const verdict = shown?.verdict;
  const vColor = toneOf(verdict);
  const vText = t(`tasker.v.${verdict}`) !== `tasker.v.${verdict}` ? t(`tasker.v.${verdict}`) : t("tasker.v.partial");

  return (
    <div className="space-y-4">
      {/* ── the connection ─────────────────────────────────────────────── */}
      <div className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <SectionHead icon={ScanSearch} title={t("tasker.title")} />
        <div className="p-4 sm:p-5 space-y-4">
          <p className="text-[13px] leading-relaxed flex gap-2" style={{ color: "var(--text-3)" }}>
            <Info size={15} className="mt-0.5 flex-shrink-0" />
            <span>{t("tasker.explain")}</span>
          </p>
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label={t("tasker.token")} required
              hint={data.token_readable === false ? undefined : t("tasker.tokenHint")}
              error={data.token_readable === false ? t("tasker.tokenUnreadable") : undefined}>
              <input value={token} onChange={(e) => setToken(e.target.value)}
                autoComplete="off" spellCheck={false} placeholder="tsk_…"
                className={`${inputCls} font-mono`} style={inputStyle} />
            </FormField>
            <FormField label={t("tasker.base")} hint={t("tasker.baseHint")}>
              <input value={base} onChange={(e) => setBase(e.target.value)}
                autoComplete="off" spellCheck={false} placeholder={data.default_base}
                className={`${inputCls} font-mono`} style={inputStyle} />
            </FormField>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button size="lg" variant="primary" loading={save.isPending} disabled={!dirty}
              onClick={() => save.mutate({
                base: base.trim(),
                // An emptied field removes the stored token.
                ...(tokenEdited ? (token.trim() ? { token: token.trim() } : { clear_token: true }) : {}),
              })}>
              {t("tasker.save")}
            </Button>
          </div>
        </div>
      </div>

      {/* ── the test ───────────────────────────────────────────────────── */}
      <div className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <SectionHead icon={PlugZap} title={t("tasker.testTitle")}
          right={(
            <Button size="md" variant="secondary" loading={test.isPending}
              disabled={!configured || dirty || test.isPending} onClick={() => test.mutate()}>
              {t("tasker.test")}
            </Button>
          )} />
        <div className="px-4 py-3 text-xs" style={{ color: "var(--text-3)" }}>
          {test.isPending ? (
            <span className="flex items-center gap-2"><Loader2 size={14} className="animate-spin" /> {t("tasker.testing")}</span>
          ) : dirty ? t("tasker.saveFirst") : !configured ? t("tasker.v.no_token") : t("tasker.testHint")}
        </div>
        {shown && !test.isPending && (
          <>
            <div className="mx-4 mb-3 rounded-xl px-3 py-2.5 text-sm flex items-start gap-2"
              style={{ background: `${vColor}14`, border: `1px solid ${vColor}55`, color: "var(--text-1)" }}>
              {verdict === "ok"
                ? <CheckCircle2 size={16} className="mt-0.5 flex-shrink-0" style={{ color: vColor }} />
                : <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" style={{ color: vColor }} />}
              <div className="min-w-0">
                <div>{vText}</div>
                <div className="text-xs mt-0.5 break-words" style={{ color: "var(--text-3)" }}>
                  {fill(t("tasker.lastRun"), {
                    at: fmtAt(shown.at), by: shown.by || "—", day: shown.day || "—",
                    s: Math.max(1, Math.round((shown.ms || 0) / 1000)),
                  })}
                  {shown.base ? ` · ${shown.base}` : ""}
                </div>
              </div>
            </div>
            {steps.length > 0 && <ul className="pb-1">{steps.map((s) => <StepRow key={s.key} s={s} t={t} tx={tx}
              matched={tested.filter((d) => stored[d.id]?.cells?.length).length} />)}</ul>}
          </>
        )}
        {!shown && !test.isPending && configured && !dirty && (
          <div className="px-4 pb-4 text-xs" style={{ color: "var(--text-3)" }}>{t("tasker.never")}</div>
        )}
      </div>

      {/* ── departments ↔ our cells (stored, never scored) ──────────────── */}
      {deps.length > 0 && !test.isPending && (
        <TableCard icon={ScanSearch} title={t("tasker.deps")} subtitle={t("tasker.depsHint")} headSize="lg"
          right={<span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{deps.length}</span>}>
          <thead>
            <tr>
              <Th label={t("tasker.col.dept")} />
              <Th label={t("tasker.col.cell")} />
              <Th label={fill(t("tasker.col.value"), { day: shown?.day || "" })} align="right" />
              <Th label={t("tasker.col.revisions")} align="right" />
              <Th label={t("tasker.col.checklists")} align="right" />
              <Th label="" />
            </tr>
          </thead>
          <tbody>
            {deps.map((d) => (
              <tr key={d.id}>
                <td className="px-3 py-2 max-w-[320px] truncate" title={tx(d.name)}>{tx(d.name)}</td>
                <td className="px-3 py-2 font-mono max-w-[280px] truncate"
                  title={(stored[d.id]?.cells || []).map((c) => c.code).join(", ") || undefined}>
                  {stored[d.id]?.cells?.length ? stored[d.id].cells.map((c, i) => (
                    <span key={c.id}>{i ? ", " : ""}<CellLink id={c.id}>{c.code}</CellLink></span>
                  )) : <span style={{ color: "var(--text-3)" }}>{t("tasker.unmatched")}</span>}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{pct(d.value)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{d.revisions ?? "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{d.checklists ?? "—"}</td>
                <td className="px-1 py-1 w-10">
                  <ActionMenu label={tx(d.name)} items={[
                    { key: "cells", label: t("tasker.editCells"), icon: Pencil, onSelect: () => setEditing(d) },
                    { key: "removed", icon: Ban, onSelect: () => setRemoving(d),
                      label: data.removed?.[d.id]?.cards?.length
                        ? `${t("tasker.editRemoved")} (${data.removed[d.id].cards.length})` : t("tasker.editRemoved") },
                  ]} />
                </td>
              </tr>
            ))}
          </tbody>
        </TableCard>
      )}

      {editing && (
        <CellsDialog dept={editing} data={data} t={t} tl={tl} tx={tx} toast={toast}
          onClose={() => setEditing(null)}
          onSaved={(res) => { qc.setQueryData(QK, res); setEditing(null); toast(t("tasker.cellsSaved"), "success"); }} />
      )}

      {removing && (
        <RemovedDialog dept={removing} data={data} t={t} tx={tx} toast={toast}
          onClose={() => setRemoving(null)}
          onSaved={(res) => { qc.setQueryData(QK, res); setRemoving(null); toast(t("tasker.removedSaved"), "success"); }} />
      )}

      {toastNode}
    </div>
  );
}
