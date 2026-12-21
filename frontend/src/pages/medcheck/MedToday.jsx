import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Check, CheckCircle2, Clock3, CalendarX2, Hourglass } from "lucide-react";
import Layout from "../../components/layout/Layout";
import { FilterPanel } from "../../components/ui/ColumnFilter";
import Button from "../../components/ui/Button";
import ActionMenu from "../../components/ui/ActionMenu";
import EmptyState from "../../components/ui/EmptyState";
import { SectionHead } from "../../components/ui/DataTable";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { PersonLink } from "../../components/people/peopleUtil";
import { useFactoryParams } from "../../context/FactoryContext";
import useIsMobile from "../../hooks/useIsMobile";
import api from "../../utils/api";
import { day, dayLong, dayShort, fill, useMedCheckT } from "../medCheckText";
import { useMedAppT } from "./medAppText";
import { CodeChip, MedAvatar, errCode, useMedNames, useMedScope } from "./medShared";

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
const RED_EDGE = "rgba(239,68,68,0.35)";
const GREEN_EDGE = "rgba(34,197,94,0.3)";

/** One person on a card, as the design draws it: face, name over a quiet
 *  line, the cell's chip, then whatever the row offers. */
function PersonRow({ r, name, full, line, lineInk, extra, action, menu }) {
  return (
    <li className="flex items-center gap-3 px-5 min-h-[60px] py-2" style={{ borderTop: "1px solid var(--border)" }}>
      <MedAvatar r={r} name={name} size={32} />
      <div className="min-w-0 flex-1" title={full}>
        <div className="truncate text-sm font-medium" style={{ color: "var(--text-1)" }}>
          <PersonLink employeeId={r.id}>{name}</PersonLink>
        </div>
        <div className="truncate text-xs mt-0.5" style={{ color: lineInk || "var(--text-3)" }}>{line}</div>
      </div>
      <CodeChip id={r.cell} code={r.code} />
      {extra}
      {action}
      {menu}
    </li>
  );
}

export default function MedToday() {
  const TM = useMedCheckT();
  const T = useMedAppT();
  const qc = useQueryClient();
  const phone = useIsMobile();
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

  const liveClock = D?.live_at ? new Date(D.live_at).toTimeString().slice(0, 5) : null;
  const live = liveClock ? fill(T.liveAt, { at: liveClock }) : null;
  const presentCells = new Set((D?.present_in || []).filter((c) => scope.covers(c))).size;

  // ── the body ──
  let body = null;
  if (res.isLoading) {
    body = (
      <div className="space-y-5">
        <SkeletonBlock className="h-56 rounded-2xl" />
        <div className="grid gap-5 lg:grid-cols-2">
          <SkeletonBlock className="h-48 rounded-2xl" />
          <SkeletonBlock className="h-48 rounded-2xl" />
        </div>
      </div>
    );
  } else if (res.isError) {
    body = <EmptyState tone="danger" title={TM.loadFail} message="" showUploadLink={false}
      action={<Button size="lg" variant="secondary" onClick={() => res.refetch()}>{TM.retry}</Button>} />;
  } else if (!D.ready) {
    body = <EmptyState icon={Clock3} title={TM.notReady} message={TM.notReadyMsg} showUploadLink={false} height="h-72" />;
  }

  const why = (r) => fill(T.whyExp, { date: dayShort(r.exp, TM) });
  const inLine = (r) => (r.came && r.in ? fill(T.inAt, { at: r.in }) : T.inNight);
  const tripLine = (r) => {
    if (r.visit) return [T.wentDone, "var(--text-3)"];
    if (r.plan.source === "floor") return [T.tripFloor, "var(--status-bad)"];
    if (r.dgo != null && r.dgo < 0) return [fill(T.lateBy, { n: -r.dgo }), "var(--status-bad)"];
    if (r.go === today) return [T.lastToday, "var(--status-warn)"];
    return [fill(T.lastDay, { date: day(r.go, TM) }), "var(--text-3)"];
  };
  const tripMenu = (r) => (r.mark && !r.visit ? (
    <ActionMenu label={nm(r)} items={[{ key: "unplan", label: T.unplan, icon: CalendarX2, tone: "danger",
      onSelect: () => unplan.mutate(r) }]} />
  ) : null);
  const wentMark = (
    <span className="inline-flex items-center gap-1.5 h-[34px] text-[13px] flex-shrink-0" style={{ color: "var(--text-2)" }}>
      <Check size={15} strokeWidth={2.6} aria-hidden style={{ color: "var(--status-ok)" }} />{T.went}
    </span>
  );
  const nodateFoot = nodateN > 0 && (
    <div className="flex items-center gap-3 px-5 py-3 text-xs" style={{ borderTop: "1px solid var(--border)", color: "var(--text-3)" }}>
      <span className="min-w-0 flex-1">{fill(T.nodateIn, { n: nodateN })}</span>
      <Link to="/med-check?v=none" className="cell-link flex-shrink-0">{T.nodateLink}</Link>
    </div>
  );
  const heroEdge = floor.length ? RED_EDGE : D?.live_at ? GREEN_EDGE : "var(--border)";

  // ── a computer: the design's «Bugun» ──
  const hero = (
    <section className="rounded-2xl overflow-hidden" aria-labelledby="mt-floor" style={{ ...card, borderColor: heroEdge }}>
      <div className="flex flex-wrap items-end gap-4 px-5 pt-5 pb-[18px]">
        <div className="flex flex-col gap-1.5 flex-1 min-w-[240px]">
          <h2 id="mt-floor" className="text-[13px] font-medium" style={{ color: "var(--text-2)" }}>{T.floorTitle}</h2>
          {floor.length > 0 ? (
            <span className="text-[40px] leading-[1.1] font-semibold tabular-nums tracking-tight" style={{ color: "var(--status-bad)" }}>
              {floor.length}
              <span className="text-[15px] font-medium ml-2 tracking-normal" style={{ color: "var(--text-3)" }}>{T.heroUnit}</span>
            </span>
          ) : D?.live_at ? (
            <span className="flex items-center gap-2.5 text-[22px] font-semibold" style={{ color: "var(--status-ok)" }}>
              <CheckCircle2 size={24} strokeWidth={2.4} aria-hidden />{T.floorCalm}
            </span>
          ) : (
            <span className="flex items-center gap-2.5 text-[18px] font-semibold" style={{ color: "var(--text-2)" }}>
              <Hourglass size={20} aria-hidden />{T.floorUnknown}
            </span>
          )}
        </div>
        <span className="text-xs" style={{ color: "var(--text-3)" }}>
          {D?.live_at ? fill(T.heroSub, { n: presentN, c: presentCells }) : T.floorUnknownSub}
        </span>
      </div>
      {floor.length > 0 && (
        <ul>
          {floor.map((r) => (
            <PersonRow key={r.id} r={r} name={nm(r)} full={full(r)} line={why(r)}
              extra={<span className="w-24 text-[13px] tabular-nums flex-shrink-0" style={{ color: "var(--text-2)" }}>{inLine(r)}</span>}
              action={r.mark && (
                <Button variant="danger" tint size="md" loading={busy(send, r)} onClick={() => send.mutate(r)}>{T.send}</Button>
              )} />
          ))}
        </ul>
      )}
      {nodateFoot}
    </section>
  );

  const tripCard = (
    <section className="rounded-2xl overflow-hidden" aria-labelledby="mt-trip" style={card}>
      <SectionHead flush title={<span id="mt-trip">{T.tripTitle}</span>}
        right={trip.length ? (
          <span className="text-[13px] tabular-nums" style={{ color: "var(--text-3)" }}>
            {fill(T.tripCount, { done: tripDone, n: trip.length })}
          </span>
        ) : null} />
      {trip.length ? (
        <ul>
          {trip.map((r) => {
            const [line, ink] = tripLine(r);
            return (
              <PersonRow key={r.id} r={r} name={nm(r)} full={full(r)} line={line} lineInk={ink}
                action={r.mark && !r.visit ? (
                  <Button variant="primary" tint size="md" loading={busy(went, r)} onClick={() => went.mutate(r)}>{T.went}</Button>
                ) : r.visit ? wentMark : null}
                menu={tripMenu(r)} />
            );
          })}
        </ul>
      ) : (
        <div className="px-5 pb-8 pt-4 text-center text-sm" style={{ color: "var(--text-3)", borderTop: "1px solid var(--border)" }}>{T.tripEmpty}</div>
      )}
    </section>
  );

  // Today first — gold-edged — then the next open days, six in all.
  const days = today ? [today, ...week.filter((d) => d !== today)].slice(0, 6) : week.slice(0, 6);
  const onDay = (d) => (d === today ? trip : byDay[d] || []);
  const dueText = (
    <p className="text-[13px]" style={{ color: "var(--text-2)" }}>
      {dueN > 0 ? fill(T.dueLine, { d: D?.soon_days ?? 14 }).split("{who}").map((part, i) => (
        <span key={i}>
          {i > 0 && <span className="font-semibold tabular-nums" style={{ color: "var(--status-warn)" }}>{fill(T.draftWho, { n: dueN })}</span>}
          {part}
        </span>
      )) : fill(T.dueNone, { d: D?.soon_days ?? 14 })}
    </p>
  );
  const weekCard = (
    <section className="rounded-2xl overflow-hidden" aria-labelledby="mt-week" style={card}>
      <SectionHead flush title={<span id="mt-week">{T.nextTitle}</span>} right={(
        <Link to="/med-check/plan" className="inline-flex items-center gap-1.5 text-[13px] font-medium" style={{ color: "var(--brand-text)" }}>
          {T.openPlan}<ArrowRight size={14} aria-hidden />
        </Link>
      )} />
      <div className="px-5 pb-5 flex flex-col gap-3.5">
      <div className="grid grid-cols-3 gap-2.5">
        {days.map((d) => {
          const list = onDay(d);
          const now = d === today;
          return (
            <Link key={d} to="/med-check/plan" className="press flex flex-col gap-2.5 rounded-xl px-3 py-3.5 min-w-0"
              style={{ background: now ? "var(--bg-accent)" : "var(--bg-inner)",
                border: `1px solid ${now ? "rgba(200,151,63,0.55)" : "var(--border)"}` }}
              title={list.map(nm).join(", ") || T.nextNone}>
              <span className="flex items-baseline justify-between gap-1.5 text-xs">
                <span className="font-semibold" style={{ color: now ? "var(--brand-text)" : "var(--text-2)" }}>{TM.wd[new Date(`${d}T00:00:00Z`).getUTCDay()]}</span>
                <span className="tabular-nums truncate" style={{ color: "var(--text-3)" }}>{dayShort(d, TM)}</span>
              </span>
              <span className="flex items-center justify-between gap-1.5 min-h-[22px]">
                <span className="flex min-w-0">
                  {list.slice(0, 4).map((r, k) => (
                    <span key={r.id} style={{ marginLeft: k ? -6 : 0 }}>
                      <MedAvatar r={r} name={nm(r)} size={22} ring={now ? "var(--bg-accent)" : "var(--bg-inner)"} />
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
      {dueText}
      </div>
    </section>
  );

  // ── a phone: the design's phone «Bugun» ──
  const phoneHero = floor.length > 0 ? (
    <section className="rounded-2xl p-4 flex flex-col gap-3.5" aria-labelledby="mt-floor-p" style={{ ...card, borderColor: "rgba(239,68,68,0.4)" }}>
      {floor.length > 1 && (
        <h2 id="mt-floor-p" className="flex items-baseline gap-2 text-[13px] font-medium" style={{ color: "var(--text-2)" }}>
          {T.floorTitle}<span className="text-base font-semibold tabular-nums" style={{ color: "var(--status-bad)" }}>{floor.length}</span>
        </h2>
      )}
      {floor.map((r, k) => (
        <div key={r.id} className={`flex flex-col gap-3.5 ${k ? "pt-3.5" : ""}`} style={k ? { borderTop: "1px solid var(--border)" } : undefined}>
          <div className="flex items-center gap-3 min-w-0">
            <MedAvatar r={r} name={nm(r)} size={36} />
            <div className="min-w-0 flex-1">
              <div id={floor.length === 1 ? "mt-floor-p" : undefined} className="text-base font-semibold truncate" style={{ color: "var(--text-1)" }}>
                {floor.length === 1 ? fill(T.floorIsIn, { name: nm(r) }) : <PersonLink employeeId={r.id}>{nm(r)}</PersonLink>}
              </div>
              <div className="text-[13px] mt-0.5 truncate" style={{ color: "var(--status-bad)" }}>
                {why(r)} · {inLine(r)} · {r.code}
              </div>
            </div>
          </div>
          {r.mark && (
            <Button variant="danger" tint size="lg" className="w-full h-11 text-[15px]" loading={busy(send, r)}
              onClick={() => send.mutate(r)}>{T.send}</Button>
          )}
        </div>
      ))}
      {nodateN > 0 && (
        <div className="flex items-center gap-3 text-xs pt-3" style={{ borderTop: "1px solid var(--border)", color: "var(--text-3)" }}>
          <span className="min-w-0 flex-1">{fill(T.nodateIn, { n: nodateN })}</span>
          <Link to="/med-check?v=none" className="cell-link flex-shrink-0">{T.nodateLink}</Link>
        </div>
      )}
    </section>
  ) : (
    <section className="rounded-2xl p-4 flex flex-col gap-3" style={{ ...card, borderColor: D?.live_at ? GREEN_EDGE : "var(--border)" }}>
      <div className="flex items-center gap-3">
        {D?.live_at
          ? <CheckCircle2 size={28} strokeWidth={2.2} aria-hidden style={{ color: "var(--status-ok)" }} className="flex-shrink-0" />
          : <Hourglass size={26} aria-hidden style={{ color: "var(--text-3)" }} className="flex-shrink-0" />}
        <div className="min-w-0">
          <div className="text-base font-semibold" style={{ color: "var(--text-1)" }}>{D?.live_at ? T.calmPhone : T.floorUnknown}</div>
          <div className="text-[13px] mt-0.5" style={{ color: "var(--text-2)" }}>
            {D?.live_at ? fill(T.calmPhoneSub, { n: presentN, live }) : T.floorUnknownSub}
          </div>
        </div>
      </div>
      {nodateN > 0 && (
        <div className="flex items-center gap-3 text-xs pt-3" style={{ borderTop: "1px solid var(--border)", color: "var(--text-3)" }}>
          <span className="min-w-0 flex-1">{fill(T.nodateIn, { n: nodateN })}</span>
          <Link to="/med-check?v=none" className="cell-link flex-shrink-0">{T.nodateLink}</Link>
        </div>
      )}
    </section>
  );
  const phoneTrip = (
    <section className="rounded-2xl px-4 py-3.5 flex flex-col gap-3" aria-labelledby="mt-trip-p" style={card}>
      <div className="flex items-center">
        <h2 id="mt-trip-p" className="flex-1 text-xs font-semibold uppercase tracking-[0.07em]" style={{ color: "var(--text-2)" }}>{T.tripTitle}</h2>
        <span className="text-[13px] tabular-nums" style={{ color: "var(--text-3)" }}>{trip.length ? fill(T.tripCount, { done: tripDone, n: trip.length }) : ""}</span>
      </div>
      {trip.length ? trip.map((r) => {
        const [line, ink] = tripLine(r);
        return (
          <div key={r.id} className="flex flex-col gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <MedAvatar r={r} name={nm(r)} size={36} />
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-medium truncate" style={{ color: "var(--text-1)" }}><PersonLink employeeId={r.id}>{nm(r)}</PersonLink></div>
                <div className="text-[13px] mt-0.5 truncate" style={{ color: ink }}>{line}</div>
              </div>
              {tripMenu(r)}
            </div>
            {r.mark && !r.visit ? (
              <Button variant="primary" size="lg" className="w-full h-11 text-[15px]" loading={busy(went, r)} onClick={() => went.mutate(r)}>{T.went}</Button>
            ) : r.visit ? (
              <span className="flex items-center justify-center gap-2 h-11 rounded-xl text-sm" style={{ background: "var(--bg-inner)", color: "var(--text-2)" }}>
                <Check size={16} strokeWidth={2.6} aria-hidden style={{ color: "var(--status-ok)" }} />{T.wentDone}
              </span>
            ) : null}
          </div>
        );
      }) : <p className="text-sm py-2" style={{ color: "var(--text-3)" }}>{T.tripEmpty}</p>}
    </section>
  );
  const nextList = days.filter((d) => d !== today).flatMap((d) => (byDay[d] || []).map((r) => ({ d, r }))).slice(0, 6);
  const phoneNext = (
    <section className="rounded-2xl px-4 pt-1.5 pb-1" aria-labelledby="mt-next-p" style={card}>
      <h2 id="mt-next-p" className="text-xs font-semibold uppercase tracking-[0.07em] pt-2.5 pb-1.5" style={{ color: "var(--text-2)" }}>{T.nextTitle}</h2>
      {nextList.length ? nextList.map(({ d, r }) => (
        <div key={r.id} className="flex items-center gap-3 min-h-[48px]" style={{ borderTop: "1px solid var(--border)" }}>
          <span className="w-14 text-[13px] tabular-nums flex-shrink-0" style={{ color: "var(--text-2)" }}>
            {TM.wd[new Date(`${d}T00:00:00Z`).getUTCDay()]}, {Number(d.slice(8))}
          </span>
          <span className="flex-1 min-w-0 truncate text-sm" style={{ color: "var(--text-1)" }}>{nm(r)}</span>
        </div>
      )) : (
        <p className="text-sm py-3" style={{ color: "var(--text-3)", borderTop: "1px solid var(--border)" }}>{T.nextNone}</p>
      )}
      <div className="py-3 text-[13px]" style={{ borderTop: "1px solid var(--border)" }}>{dueText}</div>
    </section>
  );

  return (
    <Layout title={TM.title} subtitle={T.tToday}>
      <div className="flex flex-col gap-5 max-sm:gap-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <FilterPanel sections={scope.sections} />
        </div>
        <p className="text-[13px] -mt-1.5" style={{ color: "var(--text-3)" }}>
          {today ? dayLong(today, TM) : " "}{D?.ready ? ` · ${live || T.liveNone}` : ""}
        </p>
        {body ?? (phone ? (
          <>
            {phoneHero}
            {phoneTrip}
            {phoneNext}
            <Link to="/med-check" className="flex items-center justify-center gap-1.5 h-11 text-sm font-medium" style={{ color: "var(--brand-text)" }}>
              {T.allWorkers}<ArrowRight size={14} aria-hidden />
            </Link>
          </>
        ) : (
          <>
            {hero}
            <div className="grid gap-5 items-start" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))" }}>
              {tripCard}
              {weekCard}
            </div>
          </>
        ))}
      </div>
      {toastNode}
    </Layout>
  );
}
