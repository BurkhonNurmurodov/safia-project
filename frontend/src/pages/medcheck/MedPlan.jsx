import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarX2, Clock3, Download, Sparkles, X, Settings2 } from "lucide-react";
import Layout from "../../components/layout/Layout";
import { FilterPanel } from "../../components/ui/ColumnFilter";
import Button from "../../components/ui/Button";
import Modal from "../../components/ui/Modal";
import FormField from "../../components/ui/FormField";
import CountStepper from "../../components/ui/CountStepper";
import EmptyState from "../../components/ui/EmptyState";
import { SectionHead } from "../../components/ui/DataTable";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { hasOpenDialog } from "../../components/ui/dialogLayers";
import { useFactoryParams } from "../../context/FactoryContext";
import { useLang } from "../../context/LangContext";
import useIsMobile from "../../hooks/useIsMobile";
import api from "../../utils/api";
import { exportXlsx } from "../../utils/exportXlsx";
import { day, dayShort, fill, useMedCheckT } from "../medCheckText";
import { useMedAppT } from "./medAppText";
import { CodeChip, MedAvatar, errCode, useMedNames, useMedScope } from "./medShared";

/**
 * «Tibbiy ko'rik · Klinika rejasi» (services/med_plan.py, docs/med-check.md
 * «The app»).
 *
 * Insight: the clinic takes so many people a day and a cell can spare only
 * one or two at once, so «go before your last day» works only if somebody
 * spreads the visits over the days. Concept: the people with no day on the
 * left, three working weeks on the right; pick a person and the days that
 * still have room light up; «Avto reja» does the same for everyone at once
 * (two days before each last day, never past a limit). Nothing is stored
 * until «Saqlash» — the draft sits under the calendar.
 */

const NO_PARAMS = {};
const card = { background: "var(--bg-card)", border: "1px solid var(--border)" };
const MAX_FACES = 8;

export default function MedPlan() {
  const TM = useMedCheckT();
  const T = useMedAppT();
  const { lang } = useLang();
  const qc = useQueryClient();
  const phone = useIsMobile();
  const { show: toast, node: toastNode } = useToast();
  const query = useFactoryParams(NO_PARAMS);
  const board = useQuery({
    queryKey: ["med-check-board", query],
    queryFn: () => api.get("/api/med-check/board", { params: query }).then((r) => r.data),
    placeholderData: (prev) => prev,
    refetchInterval: 10 * 60 * 1000,
  });
  const cal = useQuery({
    queryKey: ["med-check-plan"],
    queryFn: () => api.get("/api/med-check/plan").then((r) => r.data),
    refetchInterval: 5 * 60 * 1000,
  });
  const B = board.data;
  const C = cal.data;
  const cells = B?.cells || {};
  const scope = useMedScope(cells, B?.units || {});
  const allRows = B?.rows || [];
  const names = useMedNames(allRows);
  const nm = (r) => names[r.id]?.name || r.name;
  const today = C?.today || B?.today;
  const days = C?.days || [];
  const first = days[0]?.date;
  const last = days[days.length - 1]?.date;
  const S = C?.settings;

  const [draft, setDraft] = useState({});           // employee id → the day picked here, not saved yet
  const [picked, setPicked] = useState(null);       // the employee id being placed
  const [setOpen, setSetOpen] = useState(false);
  const calRef = useRef(null);

  const byId = useMemo(() => Object.fromEntries(allRows.map((r) => [r.id, r])), [allRows]);
  const inScope = useMemo(() => allRows.filter((r) => scope.covers(r.cell)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [allRows, cells, scope.shift, scope.unit, scope.lead, scope.cell]);
  // The plants the picks reach: the clinic's limit is per plant.
  const plants = useMemo(() => [...new Set(inScope.map((r) => cells[r.cell]?.factory_id).filter((x) => x != null))],
    [inScope, cells]);
  const capOf = (fid) => {
    const v = S?.per_day?.[String(fid)];
    return Number.isInteger(v) ? v : (S?.default_per_day ?? 12);
  };
  const perCell = S?.per_cell ?? 2;
  const capScope = plants.reduce((s, fid) => s + capOf(fid), 0) || (S?.default_per_day ?? 12);

  // ── the loads: saved (the calendar's per-plant counts, everybody's; the
  //    board's rows per cell) moved by the draft ──
  const eff = (r) => draft[r.id] ?? r.plan?.date ?? null;
  const loads = useMemo(() => {
    const plant = {};   // `${date}|${fid}` → n
    const cell = {};    // `${date}|${cell}` → n
    for (const d of days) for (const [fid, n] of Object.entries(d.plants || {})) plant[`${d.date}|${fid}`] = n;
    for (const r of allRows) if (r.plan?.date) cell[`${r.plan.date}|${r.cell}`] = (cell[`${r.plan.date}|${r.cell}`] || 0) + 1;
    for (const [eid, nd] of Object.entries(draft)) {
      const r = byId[eid];
      if (!r) continue;
      const fid = cells[r.cell]?.factory_id;
      const old = r.plan?.date;
      if (old) {
        plant[`${old}|${fid}`] = Math.max(0, (plant[`${old}|${fid}`] || 0) - 1);
        cell[`${old}|${r.cell}`] = Math.max(0, (cell[`${old}|${r.cell}`] || 0) - 1);
      }
      plant[`${nd}|${fid}`] = (plant[`${nd}|${fid}`] || 0) + 1;
      cell[`${nd}|${r.cell}`] = (cell[`${nd}|${r.cell}`] || 0) + 1;
    }
    return { plant, cell };
  }, [days, allRows, draft, byId, cells]);
  const usedScope = (d) => plants.reduce((s, fid) => s + (loads.plant[`${d}|${fid}`] || 0), 0);
  const fits = (d, r) => {
    if (eff(r) === d) return true;
    const fid = cells[r.cell]?.factory_id;
    return (loads.plant[`${d}|${fid}`] || 0) < capOf(fid) && (loads.cell[`${d}|${r.cell}`] || 0) < perCell;
  };

  // ── the queue: who this viewer may plan and has no day from today on ──
  const queue = useMemo(() => inScope.filter((r) => r.mark && r.next && !r.visit && draft[r.id] == null
    && !(r.plan?.date && r.plan.date >= today) && (r.go && (!last || r.go <= last)))
    .sort((a, b) => a.go.localeCompare(b.go) || nm(a).localeCompare(nm(b))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [inScope, draft, today, last, names]);
  const pr = picked ? byId[picked] : null;
  useEffect(() => {
    if (!picked) return undefined;
    const onKey = (e) => { if (e.key === "Escape" && !hasOpenDialog()) setPicked(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked]);
  const pick = (id) => {
    setPicked((p) => (p === id ? null : id));
    if (phone && id !== picked) setTimeout(() => calRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  };
  const put = (d) => {
    if (!pr) return;
    setDraft((x) => {
      const nx = { ...x };
      if (pr.plan?.date === d) delete nx[pr.id]; else nx[pr.id] = d;
      return nx;
    });
    setPicked(null);
  };
  const dropDraft = (id) => { setDraft((x) => { const nx = { ...x }; delete nx[id]; return nx; }); setPicked(null); };

  // ── who stands on each day ──
  const onDay = useMemo(() => {
    const m = {};
    for (const r of inScope) {
      const d = eff(r);
      if (d) (m[d] ||= []).push(r);
    }
    for (const d in m) m[d].sort((a, b) => (draft[a.id] ? 1 : 0) - (draft[b.id] ? 1 : 0) || nm(a).localeCompare(nm(b)));
    return m;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inScope, draft, names]);

  // ── writes ──
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["med-check-board"] });
    qc.invalidateQueries({ queryKey: ["med-check-plan"] });
    qc.invalidateQueries({ queryKey: ["med-check-today"] });
  };
  const errText = (e) => {
    const c = errCode(e);
    if (c?.code === "full") {
      return c.what === "cell" ? fill(T.fullCell, { date: day(c.date, TM), n: c.cap })
        : fill(T.full, { date: day(c.date, TM) });
    }
    return TM.err[c?.code] || TM.err.other;
  };
  const save = useMutation({
    mutationFn: () => api.post("/api/med-check/plan", {
      items: Object.entries(draft).map(([employee_id, date]) => ({ employee_id, date })),
    }).then((r) => r.data),
    onSuccess: () => { setDraft({}); refresh(); toast(T.saved, "success"); },
    onError: (e) => toast(errText(e), "error"),
  });
  const unplan = useMutation({
    mutationFn: (id) => api.delete(`/api/med-check/plan/${encodeURIComponent(id)}`),
    onSuccess: () => { setPicked(null); refresh(); toast(T.unplanToast, "success"); },
    onError: (e) => toast(errText(e), "error"),
  });
  const auto = useMutation({
    mutationFn: () => api.post("/api/med-check/plan/auto", {
      until: last, draft: Object.entries(draft).map(([employee_id, date]) => ({ employee_id, date })),
    }, { params: query }).then((r) => r.data),
    onSuccess: (res) => {
      const mine = (res.items || []).filter((it) => byId[it.employee_id] && scope.covers(byId[it.employee_id].cell));
      if (!mine.length) { toast(T.autoNone, "info"); return; }
      setDraft((x) => ({ ...x, ...Object.fromEntries(mine.map((it) => [it.employee_id, it.date])) }));
      const left = (res.left || []).filter((id) => byId[id] && scope.covers(byId[id].cell)).length;
      toast(fill(T.autoDone, { n: mine.length }) + (left ? ` · ${fill(T.autoLeft, { n: left })}` : ""), left ? "warning" : "success");
    },
    onError: (e) => toast(errText(e), "error"),
  });
  const [xl, setXl] = useState(false);
  const excel = async () => {
    setXl(true);
    try {
      const how = await exportXlsx("/api/med-check/plan.xlsx", {
        method: "get", params: { from: today && first < today ? today : first, to: last, lang, ...query },
        fallbackName: "klinika.xlsx",
      });
      toast(how === "telegram" ? T.excelSent : T.excelDone, "success");
    } catch (e) {
      toast(errText(e), "error");
    } finally { setXl(false); }
  };

  const draftN = Object.keys(draft).length;
  const queueLine = (r) => {
    if (r.plan?.date && r.plan.date < today) return [fill(T.missed, { date: dayShort(r.plan.date, TM) }), "var(--status-bad)"];
    if (r.dgo != null && r.dgo < 0) return [fill(T.lateBy, { n: -r.dgo }), "var(--status-bad)"];
    return [fill(T.lastShort, { date: day(r.go, TM) }), r.dgo <= (B?.warn_days ?? 5) ? "var(--status-warn)" : "var(--text-3)"];
  };

  // ── the page ──
  let body = null;
  if (board.isLoading || cal.isLoading) {
    body = (
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <SkeletonBlock className="h-96 rounded-2xl" />
        <SkeletonBlock className="h-[520px] rounded-2xl" />
      </div>
    );
  } else if (board.isError || cal.isError) {
    body = <EmptyState tone="danger" title={TM.loadFail} message="" showUploadLink={false}
      action={<Button size="lg" variant="secondary" onClick={() => { board.refetch(); cal.refetch(); }}>{TM.retry}</Button>} />;
  } else if (!B.ready) {
    body = <EmptyState icon={Clock3} title={TM.notReady} message={TM.notReadyMsg} showUploadLink={false} height="h-72" />;
  }

  // The design's chips: a quiet word, the number bold.
  const bold = (text, n) => text.split("{n}").map((part, i) => (
    <span key={i}>{i > 0 && <b className="font-semibold" style={{ color: "var(--text-1)" }}>{n}</b>}{part}</span>
  ));
  const chipCls = "inline-flex items-center gap-1.5 h-[30px] px-2.5 rounded-[9px] text-xs tabular-nums whitespace-nowrap";
  const chipStyle = { background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-2)" };
  const capChip = (text) => (C?.can_settings ? (
    <button type="button" onClick={() => setSetOpen(true)} className={chipCls} style={chipStyle} title={T.settings}>{text}</button>
  ) : <span className={chipCls} style={chipStyle}>{text}</span>);

  const queueCard = (
    <section className="rounded-2xl lg:sticky lg:top-4" aria-labelledby="mp-queue" style={card}>
      <SectionHead flush title={<span id="mp-queue">{T.queueTitle}</span>}
        right={<span className="text-[13px] tabular-nums" style={{ color: "var(--text-3)" }}>{queue.length}</span>} />
      {queue.length ? (
        <div className="px-2.5 pb-3">
          <div className="px-2.5 pb-2.5">
            <Button variant="primary" size="lg" className="w-full justify-center" icon={<Sparkles size={15} />}
              loading={auto.isPending} onClick={() => auto.mutate()}>{T.auto}</Button>
          </div>
          <ul className="max-h-[60vh] lg:max-h-[calc(100vh-300px)] overflow-y-auto">
            {queue.map((r) => {
              const [line, ink] = queueLine(r);
              const on = picked === r.id;
              return (
                <li key={r.id}>
                  <button type="button" onClick={() => pick(r.id)} aria-pressed={on}
                    className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-left min-h-[52px]"
                    style={{ background: on ? "var(--bg-accent)" : "transparent", border: `1px solid ${on ? "var(--brand)" : "transparent"}` }}>
                    <MedAvatar r={r} name={nm(r)} size={28} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium" style={{ color: "var(--text-1)" }}>{nm(r)}</span>
                      <span className="block truncate text-xs mt-0.5" style={{ color: ink }}>{line}</span>
                    </span>
                    <CodeChip small id={null} code={cells[r.cell]?.code} />
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mx-2.5 mt-1.5 text-xs leading-relaxed" style={{ color: "var(--text-3)" }}>
            {pr ? fill(T.pickTipOn, { name: nm(pr) }) : T.pickTip}
          </p>
        </div>
      ) : (
        <p className="px-5 pt-1 pb-5 text-[13px] leading-relaxed" style={{ color: "var(--text-2)" }}>
          {T.queueEmpty}. {fill(T.queueEmptySub, { until: day(last, TM) })}
        </p>
      )}
    </section>
  );

  const dayCell = (d) => {
    const list = onDay[d.date] || [];
    const used = usedScope(d.date);
    const isToday = d.date === today;
    const off = !d.open;
    const can = pr && !off && !d.past && fits(d.date, pr);
    const after = can && pr.go && pr.go >= today && d.date > pr.go;
    const dim = pr && !can;
    const full = used >= capScope;
    const wd = TM.wd[new Date(`${d.date}T00:00:00Z`).getUTCDay()];
    return (
      <div key={d.date} className="relative flex flex-col gap-2 rounded-xl p-2.5 min-h-[116px] min-w-0"
        style={{
          background: off ? "repeating-linear-gradient(135deg, var(--bg-inner) 0 8px, var(--bg-card) 8px 16px)" : can ? "var(--bg-accent)" : "var(--bg-inner)",
          border: `1px solid ${can ? (after ? "rgba(234,179,8,0.6)" : "rgba(200,151,63,0.7)") : isToday ? "rgba(200,151,63,0.55)" : "var(--border)"}`,
          opacity: dim ? 0.4 : d.past && !pr ? 0.45 : 1,
        }}>
        <div className="flex items-baseline justify-between gap-1">
          <span className="text-[13px] font-semibold tabular-nums whitespace-nowrap flex-shrink-0" style={{ color: isToday ? "var(--brand-text)" : "var(--text-1)" }}>
            <span className="lg:hidden">{wd}, </span>{d.date.slice(0, 7) === first?.slice(0, 7) ? Number(d.date.slice(8)) : dayShort(d.date, TM)}
          </span>
          <span className="text-[11px] truncate min-w-0" style={{ color: "var(--text-3)" }}>
            {off ? (d.holiday ? T.holiday : "") : isToday ? T.today : ""}
          </span>
        </div>
        {after && <div className="-mt-1.5 text-[11px] truncate" style={{ color: "var(--status-warn)" }}>{T.afterGo}</div>}
        {!off && (
          <>
            <div className="flex flex-wrap gap-1 min-h-[24px]">
              {list.slice(0, MAX_FACES).map((r) => {
                const isDraft = draft[r.id] != null;
                return (
                  <button key={r.id} type="button" title={`${nm(r)} · ${cells[r.cell]?.code ?? ""}`}
                    aria-label={`${nm(r)} · ${dayShort(d.date, TM)}`}
                    disabled={!r.mark || !!pr} onClick={() => pick(r.id)}
                    className="rounded-full press-none">
                    <MedAvatar r={r} name={nm(r)} size={24}
                      ring={isDraft ? "var(--brand)" : picked === r.id ? "var(--text-2)" : undefined} />
                  </button>
                );
              })}
              {list.length > MAX_FACES && (
                <span className="text-[11px] self-center tabular-nums" style={{ color: "var(--text-3)" }}>+{list.length - MAX_FACES}</span>
              )}
            </div>
            <div className="mt-auto">
              <div className="h-1 rounded-sm overflow-hidden" style={{ background: "var(--border-md)" }}>
                <div className="h-full" style={{ width: `${Math.min(100, Math.round((used / capScope) * 100))}%`,
                  background: used >= capScope - 1 ? "#eab308" : "#64748b" }} />
              </div>
              <div className="text-[11px] mt-1 tabular-nums" style={{ color: full ? "var(--status-warn)" : "var(--text-3)" }}>
                {fill(T.capOf, { n: used, cap: capScope })}
              </div>
            </div>
          </>
        )}
        {can && (
          <button type="button" onClick={() => put(d.date)} className="absolute inset-0 rounded-xl press-none"
            aria-label={`${fill(T.pick, { name: nm(pr) })}: ${day(d.date, TM)}`} />
        )}
      </div>
    );
  };

  const pickBar = pr && (
    // Pinned while the days scroll under it — a phone's 18 days are a long list.
    <div className="sticky z-10 flex flex-wrap items-center gap-2 rounded-xl px-3 py-2"
      style={{ top: "calc(var(--main-pad, 0px) * -1 + 8px)", background: "var(--bg-card)", border: "1px solid rgba(200,151,63,0.55)",
        boxShadow: "0 6px 20px rgba(0,0,0,0.18)" }}>
      <MedAvatar r={pr} name={nm(pr)} size={24} />
      <span className="min-w-0 flex-1 text-[13px]" style={{ color: "var(--text-1)" }}>
        <span className="font-medium">{fill(T.pick, { name: nm(pr) })}</span>
        <span className="max-sm:hidden" style={{ color: "var(--text-3)" }}> · {eff(pr) ? T.moveHint : T.pickHint}</span>
      </span>
      {draft[pr.id] != null ? (
        <Button size="md" variant="secondary" onClick={() => dropDraft(pr.id)}>{T.cancel}</Button>
      ) : pr.plan?.date ? (
        <Button size="md" variant="danger" tint icon={<CalendarX2 size={14} />} loading={unplan.isPending}
          onClick={() => unplan.mutate(pr.id)}>{T.unplan}</Button>
      ) : null}
      <button type="button" onClick={() => setPicked(null)} aria-label={T.close}
        className="grid place-items-center w-8 h-8 rounded-lg" style={{ color: "var(--text-3)" }}>
        <X size={16} />
      </button>
    </div>
  );

  return (
    <Layout title={TM.title} subtitle={T.tPlan}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <FilterPanel sections={scope.sections} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {first && last && (
            <span className={`${chipCls} max-sm:hidden`} style={chipStyle}>
              <b className="font-semibold" style={{ color: "var(--text-1)" }}>{dayShort(first, TM)} – {dayShort(last, TM)}</b>
            </span>
          )}
          {S && capChip(bold(T.cap, capScope))}
          {S && <span className="max-sm:hidden">{capChip(bold(T.capCell, perCell))}</span>}
          <Button size="lg" variant="secondary" className="ml-auto" icon={<Download size={16} />}
            loading={xl} disabled={!last} onClick={excel}>
            <span className="max-sm:hidden">{T.excel}</span>
          </Button>
        </div>
        {body ?? (
          <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)] items-start">
            {queueCard}
            <section ref={calRef} aria-label={T.tPlan} className="space-y-2 min-w-0 scroll-mt-4">
              {pickBar}
              <div className="hidden lg:grid grid-cols-6 gap-2 px-0.5 text-[11px] font-semibold uppercase tracking-[0.06em]" style={{ color: "var(--text-3)" }}>
                {days.slice(0, 6).map((d) => <span key={d.date}>{TM.wd[new Date(`${d.date}T00:00:00Z`).getUTCDay()]}</span>)}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                {days.map(dayCell)}
              </div>
              {draftN > 0 && (
                <div className="flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3"
                  style={{ ...card, borderColor: "rgba(200,151,63,0.4)" }}>
                  <span className="min-w-[220px] flex-1 text-sm">
                    <b className="font-semibold" style={{ color: "var(--text-1)" }}>{fill(T.draftWho, { n: draftN })}</b>{" "}
                    <span style={{ color: "var(--text-2)" }}>{T.draftLine}</span>
                  </span>
                  <Button size="lg" variant="secondary" onClick={() => { setDraft({}); setPicked(null); }}>{T.cancel}</Button>
                  <Button size="lg" variant="primary" loading={save.isPending} onClick={() => save.mutate()}>{T.save}</Button>
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {setOpen && S && (
        <SettingsModal T={T} S={S} C={C} lang={lang} onClose={() => setSetOpen(false)}
          onSaved={() => { setSetOpen(false); refresh(); toast(T.settingsSaved, "success"); }} />
      )}
      {toastNode}
    </Layout>
  );
}

function SettingsModal({ T, S, C, lang, onClose, onSaved }) {
  const TM = useMedCheckT();
  const facs = Object.entries(C?.factories || {});
  const [cell, setCell] = useState(S.per_cell);
  const [per, setPer] = useState(() => Object.fromEntries(facs.map(([id]) => [id,
    Number.isInteger(S.per_day?.[id]) ? S.per_day[id] : S.default_per_day])));
  const [err, setErr] = useState("");
  const ok = Number.isInteger(cell) && cell >= 1 && cell <= 500
    && facs.every(([id]) => Number.isInteger(per[id]) && per[id] >= 1 && per[id] <= 500);
  const m = useMutation({
    mutationFn: () => api.put("/api/med-check/settings", { per_cell: cell, per_day: per }),
    onSuccess: onSaved,
    onError: (e) => setErr(TM.err[errCode(e)?.code] || TM.err.other),
  });
  const plantName = (f) => f[lang] || f.ru || f.uz || f.code || "";
  return (
    <Modal open onClose={onClose} title={T.settings} subtitle={T.settingsSub} icon={Settings2}
      dismissable={!m.isPending}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{T.cancel}</Button>
          <Button variant="primary" loading={m.isPending} disabled={!ok} onClick={() => m.mutate()}>{T.save}</Button>
        </>
      )}>
      {facs.map(([id, f]) => (
        <FormField key={id} label={fill(T.perDay, { plant: plantName(f) })} required>
          <CountStepper value={per[id]} min={1} max={500} onChange={(v) => setPer((x) => ({ ...x, [id]: v }))} />
        </FormField>
      ))}
      <FormField label={T.perCell} required error={err || undefined}>
        <CountStepper value={cell} min={1} max={500} onChange={setCell} />
      </FormField>
    </Modal>
  );
}
