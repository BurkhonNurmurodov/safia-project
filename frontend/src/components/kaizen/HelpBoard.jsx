import { ArrowRight, CheckCircle2, CornerUpLeft, ListX } from "lucide-react";
import Button from "../ui/Button";
import { Face, PhaseStrip } from "./marks";
import { healthOf, lateDays, phaseNames, reasonText, roadOf, useKaizenNames } from "./kaizenUtil";
import { fill } from "../../pages/kaizenPageText";

const CLAMP2 = { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" };
const ICON = { rework: CornerUpLeft, earlier_phase: ListX };

/** The verdict of a card, large: the days past the deadline as a figure, or —
 *  nothing late — what was sent back, behind its own mark. */
function Trouble({ p, T }) {
  const days = lateDays(p);
  if (days) {
    return (
      <span className="flex items-baseline gap-1.5" style={{ color: "var(--status-bad)" }}>
        <b className="text-[28px] leading-none font-semibold tabular-nums tracking-tight">{days}</b>
        <span className="text-[13px] font-medium">{T.daysLate}</span>
      </span>
    );
  }
  const r = p.reasons[0];
  const Icon = ICON[r?.code] || CornerUpLeft;
  const h = healthOf[p.health];
  return (
    <span className="flex items-center gap-2 min-w-0" style={{ color: h.ink }}>
      <span aria-hidden className="grid place-items-center w-7 h-7 rounded-lg flex-shrink-0" style={{ background: `${h.color}26` }}><Icon size={15} /></span>
      <span className="text-[13px] font-medium leading-tight">{r ? reasonText(r, T) : T.health[p.health]}</span>
    </span>
  );
}

/**
 * «Yordam kerak» — the projects a manager is needed on (late, or work sent
 * back), the worst first and drawn large: who leads it, what it is, how far
 * behind. A phone shows three, a tablet four, a laptop six; «Hammasi» puts
 * every one of them in the list below.
 */
export default function HelpBoard({ rows, onOpen, onAll, T }) {
  const { text, person } = useKaizenNames();
  const shown = rows.slice(0, 6);
  return (
    <section aria-labelledby="kz-help">
      <div className="flex items-center justify-between gap-3 min-h-[32px] mb-2 px-1">
        <h2 id="kz-help" className="m-0 flex items-baseline gap-2 text-xs font-semibold uppercase tracking-[0.07em]" style={{ color: "var(--text-3)" }}>
          {T.helpTitle}
          {rows.length > 0 && <span className="text-sm tabular-nums normal-case tracking-normal" style={{ color: "var(--status-bad)" }}>{rows.length}</span>}
        </h2>
        {rows.length > 3 && (
          <Button size="sm" variant="ghost" onClick={onAll}>{T.helpAll}<ArrowRight size={13} className="ml-1" /></Button>
        )}
      </div>
      {!shown.length ? (
        <div className="rounded-2xl px-5 py-4 flex items-center gap-3 text-sm" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-1)" }}>
          <span aria-hidden className="grid place-items-center w-9 h-9 rounded-xl flex-shrink-0" style={{ background: "rgba(34,197,94,0.14)", color: "var(--status-ok)" }}><CheckCircle2 size={18} /></span>
          {T.helpNone}
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((p, i) => {
            const names = phaseNames(roadOf(p), T);
            const phase = `${p.phase}/${p.phases.length} · ${names[p.phase - 1]}`;
            return (
              <li key={p.id} className={i > 2 ? (i > 3 ? "max-xl:hidden" : "max-sm:hidden") : ""}>
                <button type="button" onClick={() => onOpen(p)}
                  className="w-full h-full text-left rounded-2xl px-4 sm:px-5 py-4 flex flex-col gap-3 hover:border-[var(--border-md)]"
                  style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Face who={p.responsible} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium" style={{ color: "var(--text-1)" }}>{person(p.responsible) || "—"}</span>
                      <span className="block truncate text-xs" style={{ color: "var(--text-3)" }}>{p.shift ? fill(T.shiftN, { n: p.shift.replace(/\D/g, "") }) : "\u00A0"}</span>
                    </span>
                  </span>
                  <span className="text-[15px] font-semibold leading-snug min-h-[2.75em]" style={{ color: "var(--text-1)", ...CLAMP2 }} title={text(p.title)}>{text(p.title)}</span>
                  <span className="mt-auto min-h-[30px] flex items-end"><Trouble p={p} T={T} /></span>
                  <PhaseStrip p={p} label={phase} />
                  <span className="flex items-center justify-between gap-3 text-xs" style={{ color: "var(--text-3)" }}>
                    <span className="truncate">{phase}</span>
                    {p.owes.length > 0 && <span className="flex-shrink-0">{fill(T.owedN, { n: p.owes.length })}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
