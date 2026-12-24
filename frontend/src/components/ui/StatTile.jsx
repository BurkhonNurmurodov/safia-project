/**
 * THE figure tile (2026-12-24; drawn first as «Tibbiy ko'rik»'s `MedTile`,
 * moved here when «Kaizen loyihalari» took the same tile): a sentence-case
 * label, the number large with its `unit` quiet beside it, then `children` (a
 * bar, a split) and a `sub` line under it. `dot` puts a status dot before the
 * label and `ink` colours the number; `onClick` makes the tile a FILTER
 * (`on` = the filter it stands for is applied — a pressed look, never a size
 * change). `compact` is a phone's row of three: the number over its label, no
 * unit, no note.
 */
export default function StatTile({ label, value, unit, ink, dot, children, sub, onClick, on, ariaLabel, compact = false }) {
  const Tag = onClick ? "button" : "div";
  const frame = {
    type: onClick ? "button" : undefined, onClick, "aria-pressed": onClick ? !!on : undefined, "aria-label": ariaLabel,
    style: { background: on ? "var(--bg-accent)" : "var(--bg-card)", border: `1px solid ${on ? "var(--brand)" : "var(--border)"}` },
  };
  // `compact` — a phone's row of three: the number over its label, no unit,
  // no note (the canvas design's «Xodimlar» on a phone)
  if (compact) {
    return (
      <Tag {...frame} className="rounded-[14px] p-3 min-h-[96px] flex flex-col gap-1 text-left min-w-0">
        <span className="text-[26px] leading-[1.1] font-semibold tabular-nums" style={{ color: ink || "var(--text-3)" }}>{value}</span>
        <span className="text-xs leading-snug" style={{ color: value ? "var(--text-2)" : "var(--text-3)" }}>{label}</span>
      </Tag>
    );
  }
  return (
    <Tag {...frame} className="rounded-2xl px-5 py-[18px] flex flex-col gap-2 text-left min-w-0">
      <span className="flex items-center gap-2 text-[13px] font-medium min-w-0" style={{ color: "var(--text-3)" }}>
        {dot && <span aria-hidden className="w-[7px] h-[7px] rounded-full flex-shrink-0" style={{ background: dot }} />}
        <span className="truncate">{label}</span>
      </span>
      <span className="text-[34px] leading-[1.15] font-semibold tabular-nums tracking-tight" style={{ color: ink || "var(--text-1)" }}>
        {value}
        {unit && <span className="text-sm font-medium ml-1.5" style={{ color: "var(--text-3)" }}>{unit}</span>}
      </span>
      {children}
      {sub && <span className="text-xs" style={{ color: "var(--text-3)" }}>{sub}</span>}
    </Tag>
  );
}
