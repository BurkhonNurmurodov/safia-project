// «Zagruzka fayli» · the day in FOUR figures (2026-12-28, the «today first»
// layout — the admins' alone for now; record: docs/production-quantities.md).
// The seven tiles the page had (five + the two SAP twins on a line of their
// own) said four things, so there are four: completion with its minutes and
// SAP's figure under it, the average load with SAP's, the people against the
// staffing list, and the planned lines nobody has typed a fact for — the one
// figure that is also a way in: it cuts the table to those lines.
//
// Presentational: every figure is the server's `totals` or a count the page
// made; nothing is worked out here but a ratio for a bar.
import StatTile from "../ui/StatTile";
import { Meter } from "../ui/Meter";
import { SkeletonBlock } from "../ui/Skeleton";
import { useLang } from "../../context/LangContext";
import { GREEN, vypColor, vypTone, loadColor, loadTone } from "../../utils/statusBands";

const ink = (tone) => (tone ? `var(--status-${tone})` : undefined);
const ratio = (v) => (v == null || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * 100));
// One line under every tile, drawn even when it has nothing to say: four tiles
// of one height, whatever the day holds.
const NOTE = " ";
// A tile is a quarter of a laptop's column or half a phone: «71%» and its
// minutes do not fit side by side there, and a unit wrapping in its middle made
// one tile taller than its neighbours. So below 2xl the unit is the figure's
// second line, whole — in every tile, which keeps the four bars on one line.
const under = (text) => (text
  ? <span className="whitespace-nowrap max-2xl:block max-2xl:mt-1 max-2xl:truncate">{text}</span>
  : undefined);

/**
 * totals      the dashboard's totals
 * sap         show SAP's own completion and load under ours
 * star        a headcount is missing somewhere: the people-based figures carry «*»
 * noFact      { count, of } — planned lines with no fact typed, of the planned ones
 * noFactOn    the table is cut to those lines now
 * onNoFact    cut it / put it back
 * fmt, pct    the page's own number printers
 */
export default function DayTiles({ loading, totals, sap, star, noFact, noFactOn, onNoFact, fmt, pct }) {
  const { t } = useLang();
  if (loading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="rounded-2xl px-5 py-[18px] min-h-[146px]"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <SkeletonBlock className="h-3.5 w-24 mb-4" />
            <SkeletonBlock className="h-8 w-28 mb-4" />
            <SkeletonBlock className="h-1.5 w-full" />
          </div>
        ))}
      </div>
    );
  }
  const mark = star ? <sup className="text-sm font-medium" style={{ color: "var(--text-3)" }}>*</sup> : null;
  const min = t("production.pos.min");
  const people = totals.total_people, staff = totals.total_shtatka;
  const gap = people == null || !staff ? null : Math.round((staff - people) * 10) / 10;
  const left = noFact.count;
  // No planned minutes — nothing to complete: «—», never the engine's 0 ÷ 0 = 0%
  // painted red over a day that simply has no plan yet.
  const done = (totals.total_plan_labor || 0) > 0 ? totals.completion : null;
  // SAP's own figure is said only where the file gave one.
  const bySap = (v) => (sap && v != null ? `${t("production.day.bySap")}: ${pct(v)}` : NOTE);
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
      <StatTile label={t("production.day.done")} value={pct(done)} ink={ink(vypTone(done))}
        unit={under(done == null ? null : `${fmt(totals.total_actual_labor, 0)} / ${fmt(totals.total_plan_labor, 0)} ${min}`)}
        sub={bySap(totals.sap_completion)}>
        <Meter value={ratio(done)} color={vypColor(done)} label={`${t("production.day.done")}: ${pct(done)}`} />
      </StatTile>

      <StatTile label={t("production.day.load")} value={<>{pct(totals.avg_load)}{totals.avg_load != null && mark}</>}
        ink={ink(loadTone(totals.avg_load))} unit={under(t("production.day.ofShift"))}
        sub={bySap(totals.sap_avg_load)}>
        <Meter value={ratio(totals.avg_load)} color={loadColor(totals.avg_load)}
          label={`${t("production.day.load")}: ${pct(totals.avg_load)}`} />
      </StatTile>

      <StatTile label={t("production.day.people")} value={<>{fmt(people, 0)}{people != null && mark}</>}
        unit={under(staff ? t("production.day.ofStaff").replace("{n}", fmt(staff, 0)) : null)}
        sub={people == null ? t("production.day.peopleNone")
          : gap == null ? NOTE
          : gap > 0 ? t("production.day.vacant").replace("{n}", fmt(gap, 1))
          : gap < 0 ? t("production.day.extra").replace("{n}", fmt(-gap, 1))
          : t("production.day.staffFull")}>
        <Meter value={people == null || !staff ? null : (people / staff) * 100}
          label={`${t("production.day.people")}: ${fmt(people, 0)}`} />
      </StatTile>

      <StatTile label={t("production.day.noFact")} value={noFact.of ? fmt(left, 0) : "—"}
        ink={noFact.of && left === 0 ? "var(--status-ok)" : undefined}
        unit={under(noFact.of ? t("production.day.ofPlanned").replace("{n}", fmt(noFact.of, 0)) : null)}
        onClick={noFact.of ? onNoFact : undefined} on={noFactOn}
        ariaLabel={`${t("production.day.noFact")}: ${fmt(left, 0)}`}
        sub={!noFact.of ? t("production.day.noPlanYet")
          : noFactOn ? t("production.day.showAll")
          : left > 0 ? t("production.day.showThese") : t("production.day.allTyped")}>
        <Meter value={noFact.of ? ((noFact.of - left) / noFact.of) * 100 : null}
          color={left === 0 && noFact.of ? GREEN : undefined}
          label={`${t("production.day.noFact")}: ${fmt(left, 0)}`} />
      </StatTile>
    </div>
  );
}
