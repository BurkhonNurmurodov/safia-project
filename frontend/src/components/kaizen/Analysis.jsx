import { useState } from "react";
import { FileWarning, Milestone, Users } from "lucide-react";
import { SectionHead } from "../ui/DataTable";
import { RankHead, RankRow, SplitLegend } from "../ui/Meter";
import SegmentedToggle from "../ui/SegmentedToggle";
import Button from "../ui/Button";
import EmptyState from "../ui/EmptyState";
import { Face } from "./marks";
import { TYPE_COLOR, needsHelp, phaseKey, phaseNames, useKaizenNames, peopleOf } from "./kaizenUtil";
import { CATEGORY_COLORS } from "../../utils/chartPalette";
import { fill } from "../../pages/kaizenPageText";

const KINDS = ["kaizen", "seasonal-production", "retail"];
const TOP = 8;
const card = { background: "var(--bg-card)", border: "1px solid var(--border)" };

/** How many need help, in the tail of a row: red when anybody does. */
const Help = ({ n }) => (n ? <b className="font-semibold" style={{ color: "var(--status-bad)" }}>{n}</b> : <span style={{ color: "var(--text-4)" }}>—</span>);

/**
 * «Tahlil» — the active projects as three pictures, every bar split by the
 * kind of project in its own hue: where they stand phase by phase, who holds
 * how many (and how many of those need help), and which artifacts most of them
 * still owe. A row opens the list narrowed to it.
 */
export default function Analysis({ live, T, names, shiftName, onPhase, onWho, onOwed }) {
  const { text, person } = useKaizenNames();
  const [by, setBy] = useState("leader");
  const [all, setAll] = useState(false);
  if (!live.length) return <EmptyState title={T.none} message="" showUploadLink={false} height="h-72" />;

  const kindParts = (list) => KINDS.map((k) => ({ key: k, label: T.type[k], value: list.filter((p) => p.type === k).length, color: TYPE_COLOR[k] }));
  const legend = kindParts(live).filter((k) => k.value);

  // ── where they stand: the six phases, then Retail Improvement's own four ──
  const roads = [["main", 6], ["retail", 4]].map(([road, n]) => ({
    road, rows: Array.from({ length: n }, (_, i) => live.filter((p) => phaseKey(p) === `${road}:${i + 1}`)),
  })).filter((r) => r.rows.some((x) => x.length));
  const topPhase = Math.max(1, ...roads.flatMap((r) => r.rows.map((x) => x.length)));

  // ── who holds them ──
  const keyOf = { leader: (p) => peopleOf(p.responsible).map((x) => x.uz), tracker: (p) => p.trackers.map((x) => x.uz), shift: (p) => (p.shift ? [p.shift] : []) };
  const groups = new Map();
  for (const p of live) for (const k of keyOf[by](p)) groups.set(k, [...(groups.get(k) || []), p]);
  const people = [...groups].map(([k, list]) => ({ k, list, help: list.filter(needsHelp).length }))
    .sort((a, b) => b.help - a.help || b.list.length - a.list.length || a.k.localeCompare(b.k));
  const topWho = Math.max(1, ...people.map((x) => x.list.length));
  const whoName = (k) => (by === "shift" ? shiftName(k) : person(names[k]));

  // ── what is owed (Retail Improvement asks for no artifacts) ──
  const owing = live.filter((p) => p.type !== "retail");
  const owed = new Map();
  for (const p of owing) for (const k of new Set(p.owes.map((o) => o.name.uz))) owed.set(k, (owed.get(k) || 0) + 1);
  const artifacts = [...owed].sort((a, b) => b[1] - a[1]).slice(0, TOP);

  return (
    <div className="space-y-4">
      <section className="rounded-2xl overflow-hidden" style={card}>
        <SectionHead icon={Milestone} color={CATEGORY_COLORS[8]} title={T.an.phases} flush right={<SplitLegend parts={legend} className="justify-end max-sm:hidden" />} />
        {roads.map(({ road, rows }) => (
          <div key={road}>
            <RankHead stack title={road === "retail" ? T.type.retail : T.an.phase} figure={T.an.projects} tail={T.helpTitle} />
            <ul>
              {rows.map((list, i) => (
                <RankRow stack key={i} label={`${i + 1}. ${phaseNames(road, T)[i]}`} parts={kindParts(list)} value={(100 * list.length) / topPhase}
                  valueText={list.length} tail={<Help n={list.filter(needsHelp).length} />}
                  onClick={list.length ? () => onPhase(`${road}:${i + 1}`) : undefined} />
              ))}
            </ul>
          </div>
        ))}
      </section>

      {people.length > 0 && (
        <section className="rounded-2xl overflow-hidden" style={card}>
          <SectionHead icon={Users} color={CATEGORY_COLORS[2]} title={T.an.people} flush
            right={<SegmentedToggle size="sm" value={by} onChange={(v) => { setBy(v); setAll(false); }} options={["leader", "tracker", "shift"].map((k) => [k, T.f[k]])} />} />
          <RankHead stack title={T.f[by]} figure={T.an.projects} tail={T.helpTitle} />
          <ul>
            {(all ? people : people.slice(0, TOP)).map(({ k, list, help }) => (
              <RankRow stack key={k} lead={by === "shift" ? undefined : <Face who={names[k]} size={28} />} label={whoName(k)} title={whoName(k)}
                parts={kindParts(list)} value={(100 * list.length) / topWho} valueText={list.length} tail={<Help n={help} />}
                onClick={() => onWho(by, k)} />
            ))}
          </ul>
          {people.length > TOP && (
            <div className="px-4 py-2.5 text-center" style={{ borderTop: "1px solid var(--border)" }}>
              <Button size="sm" variant="ghost" onClick={() => setAll((v) => !v)}>{all ? T.an.less : fill(T.an.more, { n: people.length })}</Button>
            </div>
          )}
        </section>
      )}

      {artifacts.length > 0 && (
        <section className="rounded-2xl overflow-hidden" style={card}>
          <SectionHead icon={FileWarning} color={CATEGORY_COLORS[4]} title={T.an.owed} flush />
          <RankHead stack title={T.an.artifact} figure={T.an.projects} tail={T.an.share} />
          <ul>
            {artifacts.map(([k, n]) => (
              <RankRow stack key={k} label={text(names[`owed:${k}`])} title={text(names[`owed:${k}`])} value={(100 * n) / artifacts[0][1]} color={CATEGORY_COLORS[4]}
                valueText={n} tail={<span style={{ color: "var(--text-3)" }}>{Math.round((100 * n) / owing.length)}%</span>} onClick={() => onOwed(k)} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
