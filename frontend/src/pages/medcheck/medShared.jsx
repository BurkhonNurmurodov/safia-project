import { useMemo } from "react";
import { Layers, UserCog, UserRound, LayoutGrid } from "lucide-react";
import { PickFilter } from "../../components/ui/ColumnFilter";
import { useFactorySection } from "../../components/ui/FactorySelect";
import SegmentedToggle from "../../components/ui/SegmentedToggle";
import Button from "../../components/ui/Button";
import ProfileAvatar, { nameHue, nameInitials } from "../../components/ui/ProfileAvatar";
import CellLink from "../../components/ui/CellLink";
import { usePersistentState } from "../../hooks/usePersistentState";
import { nameCase } from "../../utils/personName";
import { useTranslit } from "../../utils/transliterate";
import { fill, useMedCheckT } from "../medCheckText";

/**
 * What the «Tibbiy ko'rik» app's four screens share (docs/med-check.md «The
 * app»): the scope chain, the short names and the avatars.
 *
 * The chain is the «Liderlar» pages' — plant → shift → brigadir → leader →
 * cell, one pick each, every level cut by the ones above it and saying so.
 * Its picks are remembered per browser under ONE set of keys, so a brigadir
 * picked on «Bugun» is still picked on «Klinika rejasi», «Xodimlar» and
 * «Tahlil».
 */
export function useMedScope(cells = {}, units = {}) {
  const T = useMedCheckT();
  const { tl } = useTranslit();
  const [shiftPick, setShiftPick] = usePersistentState("medCheck.shift", null);
  const [unitPick, setUnitPick] = usePersistentState("medCheck.unit", null);
  const [leadPick, setLeadPick] = usePersistentState("medCheck.leader", null);
  const [cellPick, setCellPick] = usePersistentState("medCheck.cell", null);
  const factorySection = useFactorySection();

  const person = (raw) => nameCase(tl(raw || ""));
  const two = (raw) => person(raw).split(" ").filter(Boolean).slice(0, 2).join(" ");
  const unitList = useMemo(() => Object.values(units).sort((a, b) => (a.name || "").localeCompare(b.name || "")), [units]);
  const cellList = useMemo(() => Object.values(cells)
    .sort((a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true })), [cells]);
  const shifts = useMemo(() => [...new Set(cellList.map((c) => c.shift).filter((x) => x != null))].sort(), [cellList]);
  const leadersOf = (list) => {
    const seen = new Map();
    for (const c of list) if (c.leader_id != null && !seen.has(c.leader_id)) seen.set(c.leader_id, { id: c.leader_id, name: c.leader });
    return [...seen.values()].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
  };
  const allLeaders = useMemo(() => leadersOf(cellList), [cellList]);
  const shift = shifts.includes(shiftPick) ? shiftPick : null;
  const unitOpts = unitList.filter((u) => shift == null || u.shift === shift);
  const unit = unitOpts.some((u) => u.id === unitPick) ? unitPick : null;
  const leadOpts = leadersOf(cellList.filter((c) => (shift == null || c.shift === shift) && (unit == null || c.unit === unit)));
  const lead = leadOpts.some((l) => l.id === leadPick) ? leadPick : null;
  const cellOpts = cellList.filter((c) => (shift == null || c.shift === shift) && (unit == null || c.unit === unit)
    && (lead == null || c.leader_id === lead));
  const cell = cellOpts.some((c) => c.id === cellPick) ? cellPick : null;
  const unitName = (id) => two(units[id]?.name || "—");
  const leadName = (id) => two(allLeaders.find((l) => l.id === id)?.name || "—");
  const setShift = (v) => { setShiftPick(v); setUnitPick(null); setLeadPick(null); setCellPick(null); };
  const setUnit = (v) => { setUnitPick(v); setLeadPick(null); setCellPick(null); };
  const setLead = (v) => { setLeadPick(v); setCellPick(null); };
  const shiftLabel = (v) => fill(T.shiftN, { n: v });
  // The note names only the NEAREST narrowing level — the control to touch.
  const chainNote = (parents, n) => {
    const p = parents.filter(Boolean).pop();
    return p ? `${fill(T.narrowedBy, { x: p })} · ${n}` : null;
  };
  const widenTo = (label, onClick) => (
    <div className="text-center py-1">
      <p className="text-xs mb-2" style={{ color: "var(--text-3)" }}>{T.noneInScope}</p>
      <Button size="sm" variant="secondary" onClick={onClick}>{label}</Button>
    </div>
  );
  const sLabel = shift != null ? shiftLabel(shift) : null;
  const uLabel = unit != null ? unitName(unit) : null;
  const lLabel = lead != null ? leadName(lead) : null;
  const sections = [
    factorySection && { ...factorySection, group: T.grpWhere },
    shifts.length > 1 && {
      key: "shift", icon: Layers, label: T.fShift, group: T.grpWhere, active: shift != null,
      display: sLabel || "", onClear: () => setShift(null),
      render: () => (
        <SegmentedToggle fill value={shift ?? "all"} onChange={(v) => setShift(v === "all" ? null : v)}
          options={[["all", T.all], ...shifts.map((v) => [v, shiftLabel(v)])]} />
      ),
    },
    unitList.length > 1 && {
      key: "unit", icon: UserCog, label: T.fUnit, group: T.grpWhere, active: unit != null, pinned: true,
      display: uLabel || "", onClear: () => setUnit(null),
      render: ({ close } = {}) => (
        <PickFilter searchable close={close} value={unit ?? ""}
          note={chainNote([sLabel], unitOpts.length)}
          empty={sLabel ? widenTo(T.all, () => setShift(null)) : null}
          opts={[{ value: "", label: T.allUnits },
            ...unitOpts.map((u) => ({ value: u.id, label: unitName(u.id), title: person(u.name) }))]}
          onChange={(v) => setUnit(v === "" ? null : v)} />
      ),
    },
    allLeaders.length > 1 && {
      key: "leader", icon: UserRound, label: T.fLeader, group: T.grpWhere, active: lead != null, pinned: true,
      display: lLabel || "", onClear: () => setLead(null),
      render: ({ close } = {}) => (
        <PickFilter searchable close={close} value={lead ?? ""}
          note={chainNote([sLabel, uLabel], leadOpts.length)}
          empty={uLabel ? widenTo(T.allUnits, () => setUnit(null)) : sLabel ? widenTo(T.all, () => setShift(null)) : null}
          opts={[{ value: "", label: T.allLeaders },
            ...leadOpts.map((l) => ({ value: l.id, label: two(l.name), title: person(l.name) }))]}
          onChange={(v) => setLead(v === "" ? null : v)} />
      ),
    },
    cellList.length > 1 && {
      key: "cell", icon: LayoutGrid, label: T.fCell, group: T.grpWhere, active: cell != null,
      display: cell != null ? String(cells[cell]?.code ?? "") : "", onClear: () => setCellPick(null),
      render: ({ close } = {}) => (
        <PickFilter searchable close={close} value={cell ?? ""}
          note={chainNote([sLabel, uLabel, lLabel], cellOpts.length)}
          empty={lLabel ? widenTo(T.allLeaders, () => setLead(null))
            : uLabel ? widenTo(T.allUnits, () => setUnit(null)) : null}
          opts={[{ value: "", label: T.allCells },
            ...cellOpts.map((c) => ({ value: c.id, label: String(c.code) }))]}
          onChange={(v) => setCellPick(v === "" ? null : v)} />
      ),
    },
  ].filter(Boolean);

  // Does a cell (by id) fall inside the picks?
  const covers = (cellId) => {
    const c = cells[cellId];
    if (!c) return false;
    if (shift != null && c.shift !== shift) return false;
    if (unit != null && c.unit !== unit) return false;
    if (lead != null && c.leader_id !== lead) return false;
    if (cell != null && c.id !== cell) return false;
    return true;
  };
  // «Tahlil» ranks the level BELOW the deepest pick: brigadirs, then a
  // brigadir's leaders, then a leader's cells.
  const level = cell != null ? null : lead != null ? "cell" : unit != null ? "leader" : "unit";

  return {
    sections, covers, level, shift, unit, lead, cell, unitName, leadName,
    setShift, setUnit, setLead, setCell: setCellPick, clear: () => setShift(null),
  };
}

/** Surname + given name, as a leader knows their people; the patronymic comes
 *  back only where two workers would read alike (/kelish's rule). */
export function useMedNames(rows) {
  const { tl } = useTranslit();
  return useMemo(() => {
    const out = {};
    const seen = {};
    for (const r of rows || []) {
      const full = nameCase(tl(r.name));
      const short = full.split(" ").filter(Boolean).slice(0, 2).join(" ");
      out[r.id] = { full, short };
      seen[short] = (seen[short] || 0) + 1;
    }
    for (const id in out) out[id].name = seen[out[id].short] > 1 ? out[id].full : out[id].short;
    return out;
  }, [rows, tl]);
}

/** A worker's avatar: their Verifix face where it exists, else their initials
 *  in a soft tint of their own hue — the app's design (the canvas), so a row
 *  of faces reads calm and only the status colours stand out. `ring` is the
 *  outline an overlapping stack draws around each face. */
export function MedAvatar({ r, name, size = 28, className = "", ring }) {
  const h = nameHue(r.name || name || "");
  const style = ring ? { boxShadow: `0 0 0 2px ${ring}` } : undefined;
  const soft = (
    <span aria-hidden className={`chat-ink rounded-full flex items-center justify-center font-semibold flex-shrink-0 select-none ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.36)),
        background: `hsla(${h}, 70%, 55%, 0.17)`, "--ink": `hsl(${h}, 72%, 58%)`, ...style }}>
      {nameInitials(name || "")}
    </span>
  );
  return (
    <ProfileAvatar name={name} colorKey={r.name} size={size} className={`flex-shrink-0 ${className}`} style={style}
      fallback={soft}
      photoUrl={r.photo ? `/api/med-check/photo/${encodeURIComponent(r.id)}?size=96` : undefined} />
  );
}

/** A cell's code as the design draws it: a small chip on the inner surface,
 *  the code itself THE pressable cell reference (`CellLink`). */
export function CodeChip({ id, code, small = false }) {
  return (
    <span className={`inline-flex items-center flex-shrink-0 rounded-md font-semibold tabular-nums ${small ? "px-1.5 text-[11px] leading-[18px]" : "px-2 py-0.5 text-xs"}`}
      style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" }}>
      <CellLink id={id}>{code}</CellLink>
    </span>
  );
}

/** One figure of the app's tiles (the design's): a sentence-case label, the
 *  number large with its unit quiet beside it, and a line — or a bar — under
 *  it. `dot` puts a status dot before the label; `onClick` makes the tile a
 *  filter (`on` = the filter it stands for is applied). */
export function MedTile({ label, value, unit, ink, dot, children, sub, onClick, on, ariaLabel, compact = false }) {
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

/** The calendar day `n` days after `iso` (UTC arithmetic on a plain date). */
export function addDays(iso, n) {
  const [y, m, d] = String(iso).split("-").map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return x.toISOString().slice(0, 10);
}

/** The error code a refused request carries, if any. */
export function errCode(e) {
  const raw = e?.response?.data?.detail_raw ?? e?.response?.data?.detail;
  return raw && typeof raw === "object" ? raw : null;
}
