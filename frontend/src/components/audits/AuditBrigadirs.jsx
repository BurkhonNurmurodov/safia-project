import { useRef, useState } from "react";
import { UsersRound, ArrowRight } from "lucide-react";
import { RankRow } from "../ui/Meter";
import { SectionHead } from "../ui/DataTable";
import Button from "../ui/Button";
import { useTranslit } from "../../utils/transliterate";
import { givenInitial } from "../../utils/personName";
import { fill } from "../../pages/auditsText";
import { bandColor, fmtPct } from "./auditUtil";

/**
 * «Eng ko'p minus olgan brigadirlar» on «Tahlil» (2026-12-05, the operator:
 * «top brigadirs with the most minuses and the top minus reasons»).
 *
 * Insight: whoever runs quality calls a BRIGADIR, not a workshop — and the
 * call is «you lost points 87 times, mostly on these three things». Concept:
 * who → why in one card. The brigadirs ranked by minuses on the left; the one
 * picked (the first by default) fills the right with the reasons they lost
 * points on most; a reason opens «Ro'yxat» on that brigadir and that question.
 * The accent marks the pick: its bar and its reasons are gold, the rest slate.
 *
 * Fed by `analysis.brigadirs` (`panel_audits._by_brigadir` — the filters' own
 * placement); one brigadir in scope shows the reasons alone, none hides the card.
 */

const card = "rounded-2xl overflow-hidden min-w-0";
const cardStyle = { background: "var(--bg-card)", border: "1px solid var(--border)" };
const idle = "color-mix(in srgb, var(--text-3) 45%, transparent)";

export default function AuditBrigadirs({ A, f, T, onOpen }) {
  const { tl, tx } = useTranslit();
  const [pick, setPick] = useState(null);
  const paneRef = useRef(null);
  const list = A.brigadirs || [];
  if (!list.length) return null;

  const sel = list.find((b) => b.id === pick) || list[0];
  const solo = list.length === 1;
  const short = (b) => givenInitial(tl(b.name || "")) || `#${b.id}`;
  const showShift = f.shift == null;
  const bMax = Math.max(1, ...list.map((b) => b.minuses));
  const rMax = Math.max(1, ...sel.reasons.map((r) => r.minuses));
  const more = Math.max(0, (sel.reasons_n || 0) - sel.reasons.length);

  const choose = (id) => {
    setPick(id);
    // Below lg the reasons sit UNDER the list: bring them into view, or the tap looks idle.
    if (window.matchMedia?.("(max-width: 1023.98px)").matches) {
      const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      requestAnimationFrame(() => paneRef.current?.scrollIntoView({ block: "nearest", behavior: smooth ? "smooth" : "auto" }));
    }
  };

  const facts = [
    fill(T.minusN, { n: sel.minuses.toLocaleString("ru-RU") }),
    fill(T.inspN, { n: sel.inspections }),
    sel.cells > 0 && fill(T.cellsN, { n: sel.cells }),
  ].filter(Boolean).join(" · ");

  const right = list.length < (A.brigadirs_n || 0)
    ? fill(T.brigOf, { shown: list.length, n: A.brigadirs_n })
    : fill(T.brigN, { n: list.length });

  return (
    <div className={card} style={cardStyle}>
      <SectionHead icon={UsersRound}
        title={solo ? fill(T.reasonsOf, { name: short(sel) }) : T.brigTitle}
        subtitle={solo ? T.reasonsSub : T.brigSub}
        right={solo ? null : <span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>{right}</span>} />
      <div className={solo ? "" : "grid lg:grid-cols-12"}>
        {/* ── who: ranked by minuses — a row picks, it does not leave ───── */}
        {!solo && (
          <div className="lg:col-span-5 min-w-0">
            <ul>
              {list.map((b, i) => {
                const on = b.id === sel.id;
                return (
                  <RankRow key={b.id} pressed={on} onClick={() => choose(b.id)} title={tl(b.name || "")}
                    label={(
                      <>
                        <span className="inline-block w-5 tabular-nums text-xs" style={{ color: "var(--text-3)" }}>{i + 1}</span>
                        <span style={{ fontWeight: on ? 600 : 400 }}>{short(b)}</span>
                      </>
                    )}
                    value={(b.minuses / bMax) * 100} color={on ? "var(--brand)" : idle}
                    valueText={b.minuses.toLocaleString("ru-RU")}
                    sub={showShift && b.shift ? fill(T.shiftN, { n: b.shift }) : fill(T.inspN, { n: b.inspections })} />
                );
              })}
            </ul>
            {A.unplaced > 0 && (
              <p className="px-4 py-2.5 text-[11px]" style={{ borderTop: "1px solid var(--border)", color: "var(--text-3)" }}>
                {fill(T.unplaced, { n: A.unplaced.toLocaleString("ru-RU") })}
              </p>
            )}
          </div>
        )}

        {/* ── why: the picked brigadir's reasons — a reason opens its rows ─ */}
        <div ref={paneRef} className={`${solo ? "" : "lg:col-span-7 border-t lg:border-t-0 lg:border-l"} min-w-0 scroll-mt-4`}
          style={{ borderColor: "var(--border)" }} aria-live="polite">
          {/* Below sm the door drops under the facts — beside them it cut the brigadir's name. */}
          <div className="flex flex-col sm:flex-row items-start sm:justify-between gap-1 sm:gap-3 px-4 py-3" style={solo ? { borderTop: "1px solid var(--border)" } : null}>
            <div className="min-w-0">
              {!solo && (
                <div className="text-[15px] font-semibold truncate" style={{ color: "var(--text-1)" }} title={tl(sel.name || "")}>
                  {fill(T.reasonsOf, { name: short(sel) })}
                </div>
              )}
              <div className={`text-xs tabular-nums ${solo ? "" : "mt-0.5"}`} style={{ color: "var(--text-3)" }}>
                {facts}
                {sel.avg != null && (
                  <>{" · "}<span className="whitespace-nowrap" style={{ color: bandColor(sel.avg) }}>{fill(T.avgV, { v: fmtPct(sel.avg) })}</span></>
                )}
              </div>
            </div>
            <Button size="sm" variant="ghost" className="flex-shrink-0 -ml-2 sm:ml-0" onClick={() => onOpen({ manager: [sel.id] })}>
              {T.openList}<ArrowRight size={14} />
            </Button>
          </div>
          <ul>
            {sel.reasons.map((r) => (
              <RankRow key={r.name} label={tx(r.name)} title={tx(r.name)} value={(r.minuses / rMax) * 100}
                valueText={r.minuses} sub={`${Math.round((r.minuses / sel.minuses) * 100)}%`} color="var(--brand)"
                onClick={() => onOpen(r.name === "—" ? { manager: [sel.id] } : { manager: [sel.id], question: r.name })} />
            ))}
          </ul>
          {more > 0 && (
            <p className="px-4 py-2.5 text-[11px]" style={{ borderTop: "1px solid var(--border)", color: "var(--text-3)" }}>
              {fill(T.reasonsMore, { n: more })}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
