import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Hourglass, Users, Percent, Library, PenLine, CheckCircle2, AlertTriangle } from "lucide-react";
import KPICard from "../ui/KPICard";
import { Meter, SplitBar, SplitLegend, FigureList } from "../ui/Meter";
import { SkeletonBlock } from "../ui/Skeleton";
import { FOLD_COLOR } from "../../utils/chartPalette";
import { surnameInitial } from "../../utils/personName";
import api from "../../utils/api";
import { fill, pct0, VERDICT } from "./assessmentUtil";

const SEAT_ORDER = ["kaizen", "production", "tb", "hr", "okk"];

// Today on the PLANT's clock — a sitting's age is counted in Tashkent days,
// whatever zone the reader's phone is in.
const plantToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tashkent" }).format(new Date());
const daysSince = (iso, today) => {
  const d = String(iso || "").slice(0, 10);
  if (!d) return null;
  return Math.max(0, Math.round((Date.parse(today) - Date.parse(d)) / 864e5));
};

/**
 * The four figures above «Baholashlar» (2026-12-11, the operator asked for
 * four info cards). They count the WHOLE register, never the Ochiq / Yopilgan
 * toggle under them — «O'rtacha natija» would be empty whenever «Ochiq» is on.
 *
 *   Ochiq baholashlar  how many sittings are open, and the three waiting longest
 *   Hay'at varaqlari   the open sittings' scorecards: in · being graded · free,
 *                      and the department owing the most
 *   O'rtacha natija    the mean pass share of the CLOSED sittings — only those
 *                      whose result the reader is shown (`results_hidden` is
 *                      skipped, so a judge with an open scorecard learns
 *                      nothing from it); no target, no traffic light: no pass
 *                      mark exists
 *   4th card           an admin: the bank — does it fill the next ticket
 *                      (`GET /api/assessment/pool`); a judge (who never sees
 *                      the bank): their own scorecards still to send
 *
 * Colour stays a verdict's alone (the page's rule): neutral chips, green only
 * for a submitted scorecard (as the seat squares) and the bank's ready / short.
 */
export default function AssessmentCards({ rows, loading, isAdmin, T, tl, onStatus, onOpenBank, onOpen }) {
  const pool = useQuery({
    queryKey: ["assessment-pool"],
    queryFn: () => api.get("/api/assessment/pool").then((r) => r.data),
    enabled: isAdmin,
  });

  const s = useMemo(() => {
    const all = rows || [];
    const today = plantToday();
    const open = all.filter((r) => r.status === "open");
    const closed = all.filter((r) => r.status !== "open");

    // 1 — the open sittings, oldest first (by the day they are held, then the
    // ticket). One with no day yet has no age, so it is not listed as waiting.
    const oldest = open.filter((r) => r.held_on)
      .sort((a, b) => String(a.held_on || "").localeCompare(String(b.held_on || "")) || a.id - b.id)
      .slice(0, 3)
      .map((r) => ({ r, days: daysSince(r.held_on, today) }));

    // 2 — every seat of the open sittings
    const seats = { submitted: 0, grading: 0, free: 0 };
    const owed = Object.fromEntries(SEAT_ORDER.map((d) => [d, 0]));
    for (const r of open) {
      for (const st of r.seats || []) {
        if (st.submitted) seats.submitted += 1;
        else {
          seats[st.judge_name ? "grading" : "free"] += 1;
          if (st.department in owed) owed[st.department] += 1;
        }
      }
    }
    const seatTotal = seats.submitted + seats.grading + seats.free;
    const most = Math.max(0, ...Object.values(owed));
    const mostDepts = most ? SEAT_ORDER.filter((d) => owed[d] === most) : [];

    // 3 — the closed sittings' results, as far as the reader is shown them
    const shown = closed.filter((r) => !r.results_hidden && r.overall);
    const hidden = closed.filter((r) => r.results_hidden).length;
    const mean = shown.length ? shown.reduce((t, r) => t + r.overall.pct, 0) / shown.length : null;

    // 4 (a judge) — the reader's own scorecards not sent yet, oldest sitting first
    const mine = [...open]
      .map((r) => ({ r, depts: (r.seats || []).filter((st) => st.mine && !st.submitted).map((st) => st.department) }))
      .filter((x) => x.depts.length)
      .sort((a, b) => String(a.r.held_on || "9999").localeCompare(String(b.r.held_on || "9999")) || a.r.id - b.r.id);
    const mineSeats = mine.reduce((t, x) => t + x.depts.length, 0);

    return { open, closed, oldest, seats, seatTotal, mostDepts, most, shown, hidden, mean, mine, mineSeats };
  }, [rows]);

  const busy = loading || !rows;
  const loadingVal = <SkeletonBlock className="h-8 max-sm:h-7 w-14" />;
  const ghostRows = [0, 1, 2].map((i) => ({ key: i, label: <SkeletonBlock className="inline-block align-middle h-2.5 w-24" />, value: "—" }));
  const ticketName = (r) => `${r.ticket_no == null ? "—" : fill(T.ticketShort, { n: r.ticket_no })} · ${surnameInitial(tl(r.candidate?.full_name || "—"))}`;
  const ageText = (d) => (d == null ? "—" : d === 0 ? T.kpiToday : fill(T.kpiDays, { n: d }));

  // ── 2: who the open sittings are waiting on
  const owedText = !s.open.length ? T.kpiNoOpen
    : !s.most ? T.kpiAllIn
      : s.mostDepts.length === SEAT_ORDER.length ? fill(T.kpiOwedEvery, { n: s.most })
        // three or four tied: a count, not a list — the list ran to two lines
        : s.mostDepts.length > 2 ? fill(T.kpiOwedSome, { k: s.mostDepts.length, n: s.most })
          : fill(s.mostDepts.length === 1 ? T.kpiOwedOne : T.kpiOwedMany,
            { depts: s.mostDepts.map((d) => T.dept[d]).join(", "), n: s.most });
  const split = [
    { key: "submitted", label: T.kpiSeatIn, value: s.seats.submitted, color: VERDICT.pass.hex },
    { key: "grading", label: T.kpiSeatGrading, value: s.seats.grading, color: "var(--text-3)" },
    { key: "free", label: T.kpiSeatFree, value: s.seats.free, color: "var(--text-4)" },
  ];

  // ── 3: the result line under the mean
  const resultSub = !s.closed.length ? T.kpiNoClosed
    : !s.shown.length ? (s.hidden ? fill(T.kpiHiddenAll, { n: s.hidden }) : T.kpiNoResults)
      : [fill(T.kpiOverClosed, { n: s.shown.length }), s.hidden ? fill(T.kpiHiddenN, { n: s.hidden }) : null].filter(Boolean).join(" · ");

  // ── 4 (admin): the bank — ready, or what it lacks; else its thinnest part
  const p = pool.data?.pool;
  const partName = (blockKey, part) => part.department
    ? `${T.dept[part.department]} · ${T.type[part.qtype]}`
    : part.qtype ? `${T.block[blockKey]} · ${T.type[part.qtype]}` : T.block[blockKey];
  const parts = (p?.blocks || []).flatMap((b) => b.parts.map((part) => ({ ...part, name: partName(b.key, part) })));
  const short = parts.filter((x) => x.have < x.need);
  const thinnest = [...parts].sort((a, b) => a.have / a.need - b.have / b.need)[0];
  const bankSub = !p ? " "
    : short.length ? short.map((x) => `${x.name} ${x.have}/${x.need}`).join(" · ")
      : thinnest ? fill(T.kpiBankThin, { part: thinnest.name, have: thinnest.have, need: thinnest.need }) : " ";

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      <KPICard
        label={T.kpiOpen}
        tooltip={T.kpiOpenTip}
        icon={Hourglass}
        color={FOLD_COLOR}
        valueColor="var(--text-1)"
        value={busy ? loadingVal : s.open.length}
        pressable
        onValueClick={busy ? undefined : () => onStatus("open")}
      >
        <FigureList
          rows={busy ? ghostRows : s.oldest.map(({ r, days }) => ({
            key: r.id, label: ticketName(r), title: tl(r.candidate?.full_name || ""), value: ageText(days),
          }))}
          empty={s.open.length ? T.kpiNoDates : T.kpiNoOpen}
        />
      </KPICard>

      <KPICard
        label={T.kpiSeats}
        tooltip={T.kpiSeatsTip}
        icon={Users}
        color={FOLD_COLOR}
        valueColor="var(--text-1)"
        value={busy ? loadingVal : s.seatTotal ? s.seats.submitted : "—"}
        unit={busy || !s.seatTotal ? undefined : fill(T.kpiSeatsUnit, { n: s.seatTotal })}
        sub={busy ? " " : owedText}
      >
        <SplitBar parts={busy ? [] : split} height={8} />
        <SplitLegend className="mt-2" parts={busy ? split.map((x) => ({ ...x, text: "—" })) : split} />
      </KPICard>

      <KPICard
        label={T.kpiResult}
        tooltip={T.kpiResultTip}
        icon={Percent}
        color={FOLD_COLOR}
        valueColor="var(--text-1)"
        value={busy ? loadingVal : pct0(s.mean)}
        sub={busy ? " " : resultSub}
        pressable
        onValueClick={busy || !s.closed.length ? undefined : () => onStatus("closed")}
      >
        <Meter value={busy || s.mean == null ? 0 : s.mean} height={8}
          label={s.mean == null ? undefined : `${T.kpiResult}: ${pct0(s.mean)}`} />
      </KPICard>

      {isAdmin ? (
        <KPICard
          label={T.kpiBank}
          tooltip={T.kpiBankTip}
          icon={Library}
          color={FOLD_COLOR}
          valueColor="var(--text-1)"
          value={pool.isLoading ? loadingVal : pool.data ? pool.data.active : "—"}
          unit={pool.data ? T.kpiBankUnit : undefined}
          sub={pool.isError ? T.loadFailed : bankSub}
          pressable
          onValueClick={pool.data ? onOpenBank : undefined}
        >
          {p ? (
            <div className="flex items-center gap-1.5 text-xs font-semibold"
              style={{ color: p.ready ? VERDICT.pass.ink : VERDICT.fail.ink }}>
              {p.ready ? <CheckCircle2 size={14} aria-hidden="true" /> : <AlertTriangle size={14} aria-hidden="true" />}
              {p.ready ? T.kpiBankReady : T.kpiBankShort}
            </div>
          ) : pool.isLoading ? <SkeletonBlock className="h-4 w-32" /> : null}
        </KPICard>
      ) : (
        <KPICard
          label={T.kpiMine}
          tooltip={T.kpiMineTip}
          icon={PenLine}
          color={FOLD_COLOR}
          valueColor="var(--text-1)"
          value={busy ? loadingVal : s.mineSeats}
          unit={busy ? undefined : T.kpiMineUnit}
          pressable
          // The figure opens the sitting waiting on the reader the longest.
          onValueClick={busy || !s.mine.length ? undefined : () => onOpen(s.mine[0].r)}
        >
          <FigureList
            rows={busy ? ghostRows : s.mine.slice(0, 3).map(({ r, depts }) => ({
              key: r.id, label: ticketName(r), title: tl(r.candidate?.full_name || ""),
              value: depts.length === 1 ? T.dept[depts[0]] : fill(T.kpiSeatsN, { n: depts.length }),
            }))}
            empty={T.kpiMineNone}
          />
        </KPICard>
      )}
    </div>
  );
}
