// The inside of an opened hour on the split board (2026-12-01, the operator, on
// «Brigadir qabulini kutmoqda»: «I meant the inside part … work inside hours»
// — the admins' alone for its first hours, everybody's on the split board since
// that evening; the `PartBlock` cards it replaced are gone).
//
// Opened, an hour was a grid of tall cards — every brigadir's every cell with
// its workshop and room, three lines a cell: seven brigadirs were three screens
// on a laptop, and the one thing the section is about — who confirmed — was a
// chip somewhere on each card. Here the hour reads as ONE short list:
//   • a line of the hour's state: how many wait, arrived, came short;
//   • a row per brigadir — who · how many of each type (columns on a PC, so a
//     type reads straight down; words on a phone) · where · the state;
//   • those still WAITING first, then the short ones, then the arrived (dimmed);
//   • a tap on a row unfolds what was always shown: its cells, each with its
//     workshop and room, and who confirmed, when and why fewer.
import { useState } from "react";
import { AlertTriangle, Check, ChevronRight, Clock, MapPin } from "lucide-react";
import { useTranslit } from "../../utils/transliterate";
import { bolimLine } from "../../utils/bolim";
import { nameHue } from "../ui/ProfileAvatar";
import { KEYS, TYPE_COLORS, CellList, Chip, countsText, fmt, hhmm } from "./flowUtil";

// a brigadir's own hue — the one the board's cards and the chat paint them in
const unitInk = (name) => `hsl(${nameHue(name || "")}, 58%, 55%)`;

const stateOf = (p) => {
  if (!p.received) return "wait";
  return KEYS.some((k) => (p.received[k] ?? 0) < (p.counts[k] ?? 0)) ? "short" : "all";
};
const ORDER = { wait: 0, short: 1, all: 2 };
const TONE = { wait: ["warn", Clock], short: ["bad", AlertTriangle], all: ["ok", Check] };

export default function PartsList({ r, t, tl, shops, places }) {
  const { tx, lang } = useTranslit();
  const [open, setOpen] = useState(() => new Set());
  const toggle = (id) => setOpen((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const types = KEYS.filter((k) => r.parts.some((p) => p.counts[k]));
  const rows = r.parts.map((p) => ({ p, st: stateOf(p) }))
    .sort((a, b) => ORDER[a.st] - ORDER[b.st] || (a.p.unit || "").localeCompare(b.p.unit || ""));
  const n = (st) => rows.filter((x) => x.st === st).length;
  // the rooms a brigadir's containers go to, in one line
  const where = (p) => [...new Set(Object.keys(p.cells ?? {})
    .map((c) => (places?.[c] ? bolimLine(t, tx, lang, places[c]) : "")).filter(Boolean))].join("; ");
  // PC: who · a column per type · where · state
  const cols = `minmax(150px,1.5fr) repeat(${types.length}, 104px) minmax(0,1fr) auto`;
  const grid = "grid items-center gap-x-3 gap-y-0.5 grid-cols-[minmax(0,1fr)_auto] md:[grid-template-columns:var(--cols)]";
  return (
    <div className="flex flex-col gap-2 pt-2.5" style={{ borderTop: "1px solid var(--border)" }}>
      {/* the hour at a glance */}
      <div className="flex flex-wrap items-center gap-1.5">
        {["wait", "all", "short"].map((st) => (n(st) > 0 || st !== "short") && (
          <Chip key={st} tone={n(st) ? TONE[st][0] : undefined} icon={TONE[st][1]}>
            {t(`cflow.rcv.st.${st}`)}: {n(st)}
          </Chip>
        ))}
      </div>
      <div className="rounded-xl overflow-hidden" style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
        {/* a PC's column heads: a type reads straight down */}
        <div className={`hidden md:grid ${grid} px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide`}
          style={{ "--cols": cols, color: "var(--text-3)", borderBottom: "1px solid var(--border)" }}>
          <span className="pl-5">{t("containers.brigadir")}</span>
          {types.map((k) => (
            <span key={k} className="inline-flex items-center justify-end gap-1.5">
              <span className="h-2 w-2 rounded-full" aria-hidden style={{ background: TYPE_COLORS[k] }} />
              {t(`cflow.ct.${k}`)}
            </span>
          ))}
          <span>{t("cflow.parts.where")}</span>
          <span className="text-right">{t("cflow.status")}</span>
        </div>
        {rows.map(({ p, st }, i) => {
          const ink = unitInk(p.unit);
          const isOpen = open.has(p.manager_id);
          const room = where(p);
          const [tone, Icon] = TONE[st];
          const bodyId = `cflow-part-${r.id}-${p.manager_id}`;
          return (
            <div key={p.manager_id} style={{ borderTop: i ? "1px solid var(--border)" : "none", opacity: st === "all" ? 0.72 : 1 }}>
              <button type="button" aria-expanded={isOpen} aria-controls={bodyId} onClick={() => toggle(p.manager_id)}
                className={`press-none w-full text-left px-3 py-2 ${grid}`}
                style={{ "--cols": cols, boxShadow: `inset 3px 0 0 ${ink}` }}>
                <span className="order-1 md:order-none min-w-0 flex items-center gap-1.5">
                  <ChevronRight size={14} className="shrink-0 transition-transform" aria-hidden
                    style={{ color: "var(--text-3)", transform: isOpen ? "rotate(90deg)" : "none" }} />
                  <span className="chat-ink min-w-0 truncate text-[13px] font-semibold" style={{ "--ink": ink }}>{tl(p.unit) || "—"}</span>
                </span>
                {types.map((k) => (
                  <span key={k} className="hidden md:block text-right text-sm tabular-nums"
                    style={{ color: p.counts[k] ? "var(--text-1)" : "var(--text-4)", fontWeight: p.counts[k] ? 600 : 400 }}>
                    {p.counts[k] ? fmt(p.counts[k]) : "—"}
                  </span>
                ))}
                <span className={`order-4 md:order-none col-span-2 md:col-span-1 min-w-0 items-center gap-1 pl-5 md:pl-0 text-xs ${room ? "flex" : "hidden md:flex"}`}
                  style={{ color: "var(--text-2)" }} title={room || undefined}>
                  {room && <MapPin size={12} className="shrink-0" aria-hidden style={{ color: "var(--brand-text)" }} />}
                  <span className="min-w-0 truncate">{room || " "}</span>
                </span>
                <span className="order-2 md:order-none justify-self-end">
                  <Chip tone={tone} icon={Icon}>
                    {st === "wait" ? t("cflow.rcv.st.wait") : `${t(`cflow.rcv.st.${st}`)} · ${hhmm(p.received_at)}`}
                  </Chip>
                </span>
                {/* a phone has no room for columns: the counts in words */}
                <span className="order-3 md:hidden col-span-2 pl-5 text-xs tabular-nums" style={{ color: "var(--text-1)" }}>
                  {countsText(t, p.counts)}
                </span>
              </button>
              {isOpen && (
                <div id={bodyId} className="px-3 pb-2.5 pl-8 flex flex-col gap-1.5">
                  {(p.received || p.reminded_at) && (
                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs" style={{ color: "var(--text-3)" }}>
                      {p.received && <span>{t("cflow.rcv.by").replace("{x}", tl(p.received_by) || "—").replace("{at}", hhmm(p.received_at))}</span>}
                      {st === "short" && (
                        <span className="font-medium tabular-nums" style={{ color: "var(--status-bad)" }}>
                          {t("cflow.board.got").replace("{x}", countsText(t, p.received) || "0")}
                          {p.received_reason ? ` — ${t(`cflow.reason.${p.received_reason}`)}` : ""}
                          {p.received_comment ? ` — ${p.received_comment}` : ""}
                        </span>
                      )}
                      {!p.received && p.reminded_at && (
                        <span style={{ color: "var(--status-warn)" }}>{t("cflow.rcv.reminded").replace("{at}", hhmm(p.reminded_at))}</span>
                      )}
                    </div>
                  )}
                  <CellList t={t} cells={p.cells} workshops={shops} places={places} />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
