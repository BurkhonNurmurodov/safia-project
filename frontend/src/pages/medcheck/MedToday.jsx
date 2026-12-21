import { useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock3, Users, CalendarDays, CalendarX2, ChevronRight, Hourglass } from "lucide-react";
import Layout from "../../components/layout/Layout";
import { FilterPanel } from "../../components/ui/ColumnFilter";
import Button from "../../components/ui/Button";
import ActionMenu from "../../components/ui/ActionMenu";
import CellLink from "../../components/ui/CellLink";
import EmptyState from "../../components/ui/EmptyState";
import { SectionHead } from "../../components/ui/DataTable";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { PersonLink } from "../../components/people/peopleUtil";
import { useFactoryParams } from "../../context/FactoryContext";
import api from "../../utils/api";
import { day, dayLong, dayShort, fill, useMedCheckT } from "../medCheckText";
import { useMedAppT } from "./medAppText";
import { MedAvatar, errCode, useMedNames, useMedScope } from "./medShared";

/**
 * «Tibbiy ko'rik · Bugun» — the medical check app's first screen
 * (services/med_plan.py `today_view`, docs/med-check.md «The app»).
 *
 * Insight: a leader at 08:00 needs to know who is standing at the line today
 * WITHOUT a valid check — that is the only problem that can't wait — and who
 * goes to the clinic today. Concept: the day as a short list of people, worst
 * first: at work and not allowed (each with one button that sends them to
 * the clinic today), today's trip (each with «Bordi»), the next six open days
 * as faces, and one line naming who is due soon with no day yet.
 */

const NO_PARAMS = {};
const card = { background: "var(--bg-card)", border: "1px solid var(--border)" };

function PersonRow({ r, name, full, line, lineInk, action, menu }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 sm:px-5 py-2.5 min-h-[60px]"
      style={{ borderTop: "1px solid var(--border)" }}>
      <MedAvatar r={r} name={name} size={32} />
      <div className="min-w-0 flex-1" title={full}>
        <div className="truncate text-sm font-medium" style={{ color: "var(--text-1)" }}>
          <PersonLink employeeId={r.id}>{name}</PersonLink>
        </div>
        <div className="truncate text-xs mt-0.5" style={{ color: lineInk || "var(--text-3)" }}>{line}</div>
      </div>
      <span className="text-xs tabular-nums flex-shrink-0"><CellLink id={r.cell}>{r.code}</CellLink></span>
      {menu}
      {action && <div className="max-sm:w-full max-sm:pl-11 flex-shrink-0">{action}</div>}
    </li>
  );
}

export default function MedToday() {
  const TM = useMedCheckT();
  const T = useMedAppT();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { show: toast, node: toastNode } = useToast();
  const query = useFactoryParams(NO_PARAMS);
  const res = useQuery({
    queryKey: ["med-check-today", query],
    queryFn: () => api.get("/api/med-check/today", { params: query }).then((r) => r.data),
    placeholderData: (prev) => prev,
    refetchInterval: 5 * 60 * 1000,
  });
  const D = res.data;
  const cells = D?.cells || {};
  const scope = useMedScope(cells, D?.units || {});
  const today = D?.today;
  const allRows = D?.rows || [];
  const names = useMedNames(allRows);
  const rows = useMemo(() => allRows.filter((r) => scope.covers(r.cell))
    .map((r) => ({ ...r, code: cells[r.cell]?.code ?? "" })),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [allRows, cells, scope.shift, scope.unit, scope.lead, scope.cell]);
  const nm = (r) => names[r.id]?.name || r.name;
  const full = (r) => names[r.id]?.full || r.name;

  const floor = useMemo(() => rows.filter((r) => r.floor)
    .sort((a, b) => (a.in || "99").localeCompare(b.in || "99") || nm(a).localeCompare(nm(b))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [rows, names]);
  const trip = useMemo(() => rows.filter((r) => r.plan?.date === today)
    .sort((a, b) => (a.visit ? 1 : 0) - (b.visit ? 1 : 0)
      || (a.plan.source === "floor" ? 0 : 1) - (b.plan.source === "floor" ? 0 : 1)
      || nm(a).localeCompare(nm(b))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [rows, today, names]);
  const week = D?.week || [];
  const byDay = useMemo(() => {
    const m = {};
    for (const r of rows) if (r.plan?.date && r.plan.date !== today) (m[r.plan.date] ||= []).push(r);
    return m;
  }, [rows, today]);
  const dueN = rows.filter((r) => r.due).length;
  const count = (ids) => (ids || []).filter((c) => scope.covers(c)).length;
  const nodateN = count(D?.nodate_in);
  const presentN = count(D?.present_in);
  const tripDone = trip.filter((r) => r.visit).length;

  // ── actions ──
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["med-check-today"] });
    qc.invalidateQueries({ queryKey: ["med-check-board"] });
    qc.invalidateQueries({ queryKey: ["med-check-plan"] });
  };
  const fail = (e) => toast(TM.err[errCode(e)?.code] || TM.err.other, "error");
  const send = useMutation({
    mutationFn: (r) => api.post("/api/med-check/send", { employee_id: r.id }).then(() => r),
    onSuccess: (r) => { refresh(); toast(fill(T.sendDone, { name: nm(r) }), "success"); },
    onError: fail,
  });
  const went = useMutation({
    mutationFn: (r) => api.post("/api/med-check/visit", { employee_id: r.id, date: today }).then(() => r),
    onSuccess: (r) => { refresh(); toast(fill(T.wentToast, { name: nm(r) }), "success"); },
    onError: fail,
  });
  const unplan = useMutation({
    mutationFn: (r) => api.delete(`/api/med-check/plan/${encodeURIComponent(r.id)}`).then(() => r),
    onSuccess: () => { refresh(); toast(T.unplanToast, "success"); },
    onError: fail,
  });
  const busy = (m, r) => m.isPending && m.variables?.id === r.id;

  const live = D?.live_at ? fill(T.liveAt, { at: new Date(D.live_at).toTimeString().slice(0, 5) }) : null;

  // ── the body ──
  let body = null;
  if (res.isLoading) {
    body = (
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-7 space-y-4">
          <SkeletonBlock className="h-56 rounded-2xl" />
          <SkeletonBlock className="h-40 rounded-2xl" />
        </div>
        <SkeletonBlock className="lg:col-span-5 h-64 rounded-2xl" />
      </div>
    );
  } else if (res.isError) {
    body = <EmptyState tone="danger" title={TM.loadFail} message="" showUploadLink={false}
      action={<Button size="lg" variant="secondary" onClick={() => res.refetch()}>{TM.retry}</Button>} />;
  } else if (!D.ready) {
    body = <EmptyState icon={Clock3} title={TM.notReady} message={TM.notReadyMsg} showUploadLink={false} height="h-72" />;
  }

  const floorLine = (r) => (r.came && r.in
    ? fill(T.floorLine, { date: dayShort(r.exp, TM), at: r.in })
    : fill(T.floorLineNight, { date: dayShort(r.exp, TM) }));
  const tripLine = (r) => {
    if (r.visit) return [T.wentDone, "var(--text-3)"];
    if (r.plan.source === "floor") return [T.tripFloor, "var(--status-bad)"];
    if (r.dgo != null && r.dgo < 0) return [fill(T.lateBy, { n: -r.dgo }), "var(--status-bad)"];
    return [fill(T.goBy, { date: day(r.go, TM) }), "var(--text-3)"];
  };

  const hero = (
    <section className="rounded-2xl overflow-hidden" aria-labelledby="mt-floor"
      style={{ ...card, ...(floor.length ? { borderColor: "rgba(239,68,68,0.35)" } : {}) }}>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1 px-4 sm:px-5 pt-4 pb-3.5">
        <div className="min-w-[200px] flex-1">
          <h2 id="mt-floor" className="text-[13px] font-medium" style={{ color: "var(--text-3)" }}>{T.floorTitle}</h2>
          {floor.length > 0 && (
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-[40px] leading-none font-semibold tabular-nums" style={{ color: "var(--status-bad)" }}>
                {floor.length}
              </span>
              <span className="text-[15px]" style={{ color: "var(--text-3)" }}>{T.people}</span>
            </div>
          )}
        </div>
        {floor.length > 0 && <span className="text-xs max-sm:hidden" style={{ color: "var(--text-3)" }}>{T.floorSub}</span>}
      </div>
      {floor.length > 0 ? (
        <ul>
          {floor.map((r) => (
            <PersonRow key={r.id} r={r} name={nm(r)} full={full(r)} line={floorLine(r)} lineInk="var(--status-bad)"
              action={r.mark && (
                <Button variant="danger" tint size="lg" className="max-sm:w-full" loading={busy(send, r)}
                  onClick={() => send.mutate(r)}>{T.send}</Button>
              )} />
          ))}
        </ul>
      ) : !D?.live_at ? (
        <div className="flex items-start gap-3 px-4 sm:px-5 pb-4">
          <span className="grid place-items-center w-9 h-9 rounded-xl flex-shrink-0"
            style={{ background: "rgba(148,163,184,0.14)", color: "var(--text-3)" }}>
            <Hourglass size={17} aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="text-[15px] font-semibold" style={{ color: "var(--text-1)" }}>{T.floorUnknown}</div>
            <div className="text-xs mt-0.5" style={{ color: "var(--text-3)" }}>{T.floorUnknownSub}</div>
          </div>
        </div>
      ) : (
        <div className="flex items-start gap-3 px-4 sm:px-5 pb-4">
          <span className="grid place-items-center w-9 h-9 rounded-xl flex-shrink-0"
            style={{ background: "rgba(34,197,94,0.12)", color: "var(--status-ok)" }}>
            <CheckCircle2 size={18} aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="text-[15px] font-semibold" style={{ color: "var(--text-1)" }}>{T.floorCalm}</div>
            <div className="text-xs mt-0.5" style={{ color: "var(--text-3)" }}>{fill(T.floorCalmSub, { n: presentN })}</div>
          </div>
        </div>
      )}
      {nodateN > 0 && (
        <div className="flex items-center gap-3 px-4 sm:px-5 py-3 text-xs" style={{ borderTop: "1px solid var(--border)", color: "var(--text-3)" }}>
          <span className="min-w-0 flex-1">{fill(T.nodateIn, { n: nodateN })}</span>
          <Link to="/med-check?v=none" className="cell-link flex-shrink-0">{T.nodateLink}</Link>
        </div>
      )}
    </section>
  );

  const tripCard = (
    <section className="rounded-2xl overflow-hidden" style={card}>
      <SectionHead icon={Users} title={T.tripTitle}
        right={trip.length ? <span className="tabular-nums">{tripDone} / {trip.length}</span> : null} />
      {trip.length ? (
        <ul className="-mt-px">
          {trip.map((r) => {
            const [line, ink] = tripLine(r);
            const canAct = r.mark && !r.visit;
            return (
              <PersonRow key={r.id} r={r} name={nm(r)} full={full(r)} line={line} lineInk={ink}
                menu={canAct ? (
                  <ActionMenu label={nm(r)} items={[{ key: "unplan", label: T.unplan, icon: CalendarX2, tone: "danger",
                    onSelect: () => unplan.mutate(r) }]} />
                ) : null}
                action={canAct ? (
                  <Button variant="primary" tint size="lg" className="max-sm:w-full" loading={busy(went, r)}
                    onClick={() => went.mutate(r)}>{T.went}</Button>
                ) : r.visit ? (
                  <CheckCircle2 size={18} aria-hidden style={{ color: "var(--status-ok)" }} className="max-sm:hidden" />
                ) : null} />
            );
          })}
        </ul>
      ) : (
        <div className="px-5 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>{T.tripEmpty}</div>
      )}
    </section>
  );

  const nextCard = (
    <section className="rounded-2xl overflow-hidden" style={card}>
      <SectionHead icon={CalendarDays} title={T.nextTitle}
        right={(
          <Link to="/med-check/plan" className="inline-flex items-center gap-1 text-xs font-medium" style={{ color: "var(--brand-text)" }}>
            {T.openPlan}<ChevronRight size={14} aria-hidden />
          </Link>
        )} />
      <div className="grid grid-cols-3 gap-2 p-3 sm:p-4">
        {week.map((d) => {
          const list = byDay[d] || [];
          return (
            <Link key={d} to="/med-check/plan" className="press flex flex-col gap-2.5 rounded-xl px-3 py-3 min-w-0"
              style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}
              title={list.map(nm).join(", ") || T.nextNone}>
              <span className="flex items-baseline justify-between gap-1.5 text-xs">
                <span className="font-semibold" style={{ color: "var(--text-2)" }}>{TM.wd[new Date(`${d}T00:00:00Z`).getUTCDay()]}</span>
                <span className="tabular-nums truncate" style={{ color: "var(--text-3)" }}>{dayShort(d, TM)}</span>
              </span>
              <span className="flex items-center justify-between gap-1.5 min-h-[24px]">
                <span className="flex min-w-0">
                  {list.slice(0, 3).map((r, i) => (
                    <span key={r.id} className="rounded-full" style={{ marginLeft: i ? -6 : 0, boxShadow: "0 0 0 2px var(--bg-inner)" }}>
                      <MedAvatar r={r} name={nm(r)} size={22} />
                    </span>
                  ))}
                </span>
                <span className="text-lg font-semibold tabular-nums" style={{ color: list.length ? "var(--text-1)" : "var(--text-4)" }}>
                  {list.length}
                </span>
              </span>
            </Link>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3 px-4 sm:px-5 py-3 text-[13px]" style={{ borderTop: "1px solid var(--border)" }}>
        {dueN > 0 ? (
          <>
            <span className="min-w-0 flex-1" style={{ color: "var(--text-2)" }}>
              {T.dueLine.split("{n}").map((part, i) => (
                <span key={i}>
                  {i > 0 && <span className="font-semibold tabular-nums" style={{ color: "var(--status-warn)" }}>{dueN}</span>}
                  {fill(part, { d: D?.soon_days ?? 14 })}
                </span>
              ))}
            </span>
            <Button size="md" variant="secondary" onClick={() => navigate("/med-check/plan")}>{T.dueAct}</Button>
          </>
        ) : (
          <span style={{ color: "var(--text-3)" }}>{fill(T.dueNone, { d: D?.soon_days ?? 14 })}</span>
        )}
      </div>
    </section>
  );

  return (
    <Layout title={TM.title} subtitle={T.tToday}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <FilterPanel sections={scope.sections} />
          <span className="sm:ml-auto max-sm:w-full text-xs truncate" style={{ color: "var(--text-3)" }}>
            {today ? dayLong(today, TM) : " "}{D?.ready ? ` · ${live || T.liveNone}` : ""}
          </span>
        </div>
        {body ?? (
          <div className="grid gap-4 lg:grid-cols-12 items-start">
            <div className="lg:col-span-7 space-y-4 min-w-0">
              {hero}
              {tripCard}
            </div>
            <div className="lg:col-span-5 min-w-0">{nextCard}</div>
          </div>
        )}
      </div>
      {toastNode}
    </Layout>
  );
}
