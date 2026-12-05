// Shared per-column table-filter primitives.
// Used by the Staff "Requests"/Workers tables and the Overview supervisor table.
import { useState, useRef, useEffect, useLayoutEffect, isValidElement, createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { SlidersHorizontal, X, ChevronDown, ChevronRight, ArrowLeft, Check } from "lucide-react";
import { useLang } from "../../context/LangContext";
import { useDragSelect } from "../../hooks/useDragSelect";
import useLeaveRef from "../../hooks/useLeaveRef";
import Button from "./Button";

// A column header with a popover filter. Pass `label` to render it next to the
// trigger, or omit it when the header already renders its own (sortable) label.
// `quiet` makes the whole label the trigger and shows the filter glyph only
// while the header is pointed at, focused or filtered (always on touch, where
// nothing can be pointed at) — a row of ten glyphs read as noise (built for the retired /staff-live table;
// no caller uses it today).
// The glyph takes NO room (it hangs outside the label), so a quiet header lines
// up with its column exactly; `align="right"` hangs it on the left, for a
// right-aligned figure column.
export function ColFilter({ label, active, children, quiet = false, align = "left" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const popRef = useRef(null);
  const setPop = useLeaveRef(popRef);
  const [pos, setPos] = useState(null);
  useEffect(() => {
    if (!open) return;
    function h(e) {
      if (ref.current && ref.current.contains(e.target)) return;
      if (popRef.current && popRef.current.contains(e.target)) return;
      setOpen(false);
    }
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  useEffect(() => {
    if (!open) { setPos(null); return; }
    function update() {
      if (!ref.current) return;
      const rect = ref.current.getBoundingClientRect();
      const minWidth = 180;
      let left = rect.left;
      const maxLeft = window.innerWidth - minWidth - 8;
      if (left > maxLeft) left = Math.max(8, maxLeft);
      setPos({ top: rect.bottom + 6, left, minWidth });
    }
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative inline-flex items-center gap-1 select-none group/cf">
      {quiet ? (
        <button
          type="button"
          onClick={() => setOpen(o => !o)}
          aria-expanded={open}
          className="relative inline-flex items-center rounded font-[inherit] whitespace-nowrap"
          style={{ color: active ? "var(--brand-text)" : "var(--text-3)" }}
        >
          {label}
          <SlidersHorizontal size={11} aria-hidden="true"
            className={`absolute top-1/2 -translate-y-1/2 ${align === "right" ? "right-full mr-1" : "left-full ml-1"} ${
              active || open ? "" : "opacity-0 group-hover/cf:opacity-100 group-focus-within/cf:opacity-100 pointer-coarse:opacity-60 transition-opacity"}`} />
        </button>
      ) : (<>
      {label && <span style={{ color: "var(--text-3)" }}>{label}</span>}
      <button
        onClick={() => setOpen(o => !o)}
        className="p-0.5 rounded transition-colors"
        style={{
          color: active ? "var(--brand-text)" : "var(--text-4)",
          background: active ? "var(--brand-bg)" : "transparent",
        }}
      >
        <SlidersHorizontal size={10} />
      </button>
      </>)}
      {open && pos && createPortal(
        <div
          ref={setPop}
          className="pop rounded-xl p-3"
          style={{
            position: "fixed",
            top: pos.top,
            left: pos.left,
            zIndex: 1000,
            background: "var(--bg-card)",
            border: "1px solid var(--border-md)",
            boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
            minWidth: pos.minWidth,
          }}
          onClick={e => e.stopPropagation()}
        >
          {children}
        </div>,
        document.body
      )}
    </div>
  );
}

// A filter's search box takes focus on a desktop, where the dropdown holds ONE
// filter and typing is the next thing anyone does. Never on a touch screen: the
// phone sheet mounts every section at once, the LAST search box on the sheet
// won the focus, and the keyboard rose over the sheet before the reader had
// chosen anything — to type into a list they had not asked to search.
const autoFocusOk = () =>
  typeof window === "undefined" || !window.matchMedia?.("(pointer: coarse)").matches;

// TRUE inside the phone filter sheet (FilterSheet), where the list controls
// below behave as a phone needs (2026-11-20, the leader-phone audit F2–F4):
// nothing appears, disappears or changes height because of a tick (the sheet
// is anchored to the bottom edge, so any growth moved every row above it under
// the finger), the per-list «clear» footers give way to the sheet header's ONE
// «Hammasini tozalash», a search box shows only over a list long enough to need
// it, and footer text is readable (12px, not 10px). Every other surface — the
// md+ dropdowns, a ColFilter popover — is exactly as before.
// `"page"` (2026-12-01): the list is the WHOLE body of the sheet — one of its
// long sections opened on a page of its own — so it drops its height cap and
// the sheet's one scroller carries it, its search box pinned on top.
const InSheet = createContext(false);
// A list longer than this would scroll inside its section; in the phone sheet
// such a section is a ROW that opens the list on a page of its own instead
// (FilterSheet), so the sheet never holds a scroller inside a scroller.
const SHEET_LONG = 5;
// A search box helps from about this many options; under it, it is one more
// field between the reader and a list they can see whole.
const SHEET_SEARCH_MIN = 8;
// The first option is the list's «off» value («Barchasi», «All supervisors») by
// convention — it narrows nothing, so it is not counted as a choice.
const isAllOpt = (o) => o && (o.value === "" || o.value == null || o.value === "All" || o.value === "all" || o.value === "*");

export function TxtFilter({ value, onChange, placeholder }) {
  const { t } = useLang();
  return (
    <div className="relative">
      <input
        value={value} onChange={e => onChange(e.target.value)}
        placeholder={placeholder || t("staff.filter")} autoFocus={autoFocusOk()}
        className="w-full text-xs pl-2.5 py-1.5 pr-6 rounded-lg outline-none"
        style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-1)" }}
      />
      {value && (
        <button onClick={() => onChange("")} className="absolute right-1.5 top-1/2 -translate-y-1/2"
          style={{ color: "var(--text-4)" }}>
          <X size={10} />
        </button>
      )}
    </div>
  );
}

// A list's search box. On a sheet PAGE it is pinned to the top of the sheet's
// scroller, on the card's own ground, so the box stays under the thumb while
// the names scroll beneath it.
// A list's narrowing note, above it.
const ListNote = ({ note }) => (
  <p className="text-[11px] leading-snug mb-1.5" style={{ color: "var(--text-3)" }}>{note}</p>
);

// On a sheet page the box is pinned, with the list's note INSIDE it, and
// sticks 12px ABOVE the scroller's padding edge (`-top-3` + `pt-3`) so no row
// shows through the padding strip. It used to pull itself up with `-mt-3`
// instead, but a sticky box cannot leave its container: at rest it sat 12px
// lower than the layout counted and covered the first row — or the note's
// lower half (2026-12-02, «Tasker natijalari»).
function SheetSearch({ page, note, children }) {
  if (!page) return children;
  return (
    <div className="sticky -top-3 z-[1] -mx-4 px-4 pt-3 pb-1" style={{ background: "var(--bg-card)" }}>
      {note && <ListNote note={note} />}
      {children}
    </div>
  );
}

// `searchable` adds a filter box above the checkboxes — needed once a column's
// distinct values run into the hundreds (worker names, clock strings), where
// scrolling a raw list is useless. Typing narrows the visible checkboxes only;
// "select all" still means every option, not just the matching ones.
// `groupBy` (optional) buckets the rows under small caption headers — pass a
// fn returning an option's group label. Groups keep the order they first
// appear in `opts`, so the caller controls both the group and the row order.
// `labelOf` (optional) gives the plain-text label used for search and the row
// tooltip when `render` returns a node AND the option itself is an opaque id
// (a category uuid rendered as «name · count») — without it the search box
// would match the id, never the name.
export function OptsFilter({ opts, sel, onChange, render, searchable: searchableProp = false, groupBy = null, labelOf = null, note = null, empty = null }) {
  const { t } = useLang();
  const inSheet = useContext(InSheet);
  const searchable = searchableProp && (!inSheet || opts.length >= SHEET_SEARCH_MIN);
  const [q, setQ] = useState("");
  // `render` may return a node (chips, icons) — fall back to `labelOf`, then
  // the raw option, so search and the row tooltip stay meaningful instead of
  // "[object Object]".
  const label = (o) => {
    if (labelOf) return String(labelOf(o) ?? "");
    const r = render ? render(o) : o;
    return typeof r === "string" || typeof r === "number" ? String(r) : String(o ?? "");
  };
  // A row must never be able to take the page down. `render` may legitimately
  // return a node (chips, icons), so the child cannot simply be stringified —
  // but a PLAIN OBJECT reaching it throws React's "Objects are not valid as a
  // React child", which replaces the whole page with a crash screen over one
  // filter option. A caller that hands the list objects instead of values (the
  // «Xarajat» category fallback did, 2026-09-09) reads its own `label` here
  // instead of crashing.
  // With no `render` the row reads `labelOf` — it printed the raw option, so a
  // list of ids showed ids («Auditlar»' brigadirs, «Nuqsonlar»' units, 2026-12-05).
  const node = (o) => {
    const r = render ? render(o) : labelOf ? label(o) || "—" : (o || "—");
    if (r !== null && typeof r === "object" && !Array.isArray(r) && !isValidElement(r))
      return label(o);
    return r;
  };
  const shown = searchable && q.trim()
    ? opts.filter(o => label(o).toLowerCase().includes(q.trim().toLowerCase()))
    : opts;
  // [groupLabel, opts[]] in first-appearance order; null when ungrouped.
  const groups = groupBy
    ? [...shown.reduce((m, o) => {
        const g = groupBy(o) ?? "";
        (m.get(g) || m.set(g, []).get(g)).push(o);
        return m;
      }, new Map())]
    : null;
  // `onChange` replaces the whole array and can't compose functional updates, so
  // keep a working Set snapshotted for the duration of a drag.
  const selRef = useRef(sel);
  useEffect(() => { selRef.current = sel; });
  const workRef = useRef(null);
  const dragRow = useDragSelect(
    o => selRef.current.includes(o),
    (o, value) => {
      const work = workRef.current || new Set(selRef.current);
      workRef.current = work;
      if (work.has(o) === value) return;
      value ? work.add(o) : work.delete(o);
      onChange([...work]);
    },
    {
      onStart: () => { workRef.current = new Set(selRef.current); },
      onEnd:   () => { workRef.current = null; },
    },
  );
  const optRow = (o) => (
    <label key={o}
      {...dragRow(o)}
      title={label(o)}
      className="flex items-center gap-2 px-1.5 py-1 rounded-lg cursor-pointer text-xs max-sm:py-2.5 max-sm:text-[13px]"
      style={{ color: "var(--text-2)" }}
      onMouseEnter={e => e.currentTarget.style.background = "var(--bg-inner)"}
      onMouseLeave={e => e.currentTarget.style.background = "transparent"}
    >
      <input type="checkbox" checked={sel.includes(o)}
        onChange={() => onChange(sel.includes(o) ? sel.filter(v => v !== o) : [...sel, o])}
        style={{ accentColor: "var(--brand)" }} />
      <span className="truncate">{node(o)}</span>
    </label>
  );
  return (
    // `data-opt-few`: a list with at most one option cannot narrow anything —
    // the phone sheet leaves such a section out (FilterSheet).
    <div data-opt-few={opts.length <= 1 ? "" : undefined} data-opt-count={opts.length}>
      {/* Same contract as PickFilter's: a list narrowed by something OUTSIDE
          it says so above itself, or a short list reads as a dimension with
          nothing in it. */}
      {note && !(searchable && inSheet === "page") && <ListNote note={note} />}
      {searchable && (
        <SheetSearch page={inSheet === "page"} note={note}>
          <input
            value={q} onChange={e => setQ(e.target.value)}
            placeholder={t("common.search")} autoFocus={autoFocusOk()}
            className="w-full text-xs px-2.5 py-1.5 mb-1.5 rounded-lg outline-none max-sm:text-sm max-sm:py-2.5"
            style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-1)" }}
          />
        </SheetSearch>
      )}
      <div className={inSheet ? "space-y-0.5 mb-1" : "max-h-44 overflow-y-auto space-y-0.5 mb-1"}>
        {shown.length === 0 && (
          // Same contract as PickFilter's: a search that matched nothing gets
          // the plain message, while a list that had nothing to offer in the
          // first place gets `empty` — the way OUT of whatever narrowed it,
          // because there is nothing in here the reader can press instead.
          empty && !q.trim()
            ? <div className="py-1">{empty}</div>
            : <p className="text-xs text-center py-2" style={{ color: "var(--text-4)" }}>{t("staff.noOptionsShort")}</p>
        )}
        {groups
          ? groups.map(([g, items]) => (
              <div key={g}>
                <div className="px-1.5 pt-1.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wide"
                  style={{ color: "var(--text-4)" }}>{g}</div>
                <div className="space-y-0.5">{items.map(optRow)}</div>
              </div>
            ))
          : shown.map(optRow)}
      </div>
      {searchable && shown.length < opts.length && (
        <p className="text-[10px] text-center pb-1" style={{ color: "var(--text-4)" }}>
          {shown.length} / {opts.length}
        </p>
      )}
      {inSheet ? (
        // ONE footer row that never comes or goes: «select all» stays where it
        // is, dimmed once everything is ticked; clearing is the sheet header's.
        opts.length > 1 && (
          <button onClick={() => onChange([...opts])} disabled={sel.length >= opts.length}
            className="text-xs w-full text-center pt-2 pb-1 border-t min-h-[36px] disabled:opacity-40"
            style={{ color: "var(--text-3)", borderColor: "var(--border)" }}>
            {t("staff.selectAll")}
          </button>
        )
      ) : (<>
      {opts.length > 0 && sel.length < opts.length && (
        <button onClick={() => onChange([...opts])} className="text-[10px] w-full text-center pt-1 border-t"
          style={{ color: "var(--text-4)", borderColor: "var(--border)" }}>
          {t("staff.selectAll")}
        </button>
      )}
      {sel.length > 0 && (
        <button onClick={() => onChange([])} className="text-[10px] w-full text-center pt-1 border-t"
          style={{ color: "var(--text-4)", borderColor: "var(--border)" }}>
          {t("staff.clearAll")}
        </button>
      )}
      </>)}
    </div>
  );
}

export function RngFilter({ minV, maxV, onMin, onMax }) {
  const { t } = useLang();
  const inSheet = useContext(InSheet);
  const s = {
    background: "var(--bg-inner)", border: "1px solid var(--border-md)",
    color: "var(--text-1)", borderRadius: 6, padding: "4px 8px",
    fontSize: 12, width: "100%", outline: "none",
  };
  return (
    <div className="space-y-2">
      <div>
        <label className="text-[10px] block mb-0.5" style={{ color: "var(--text-4)" }}>{t("staff.min")}</label>
        <input type="number" step="any" value={minV} onChange={e => onMin(e.target.value)} style={s} />
      </div>
      <div>
        <label className="text-[10px] block mb-0.5" style={{ color: "var(--text-4)" }}>{t("staff.max")}</label>
        <input type="number" step="any" value={maxV} onChange={e => onMax(e.target.value)} style={s} />
      </div>
      {/* In the phone sheet the header's «Hammasini tozalash» clears it — a
          row appearing under the fields would lift the sheet. */}
      {!inSheet && (minV || maxV) && (
        <button onClick={() => { onMin(""); onMax(""); }}
          className="text-[10px] w-full text-center pt-1 border-t"
          style={{ color: "var(--text-4)", borderColor: "var(--border)" }}>
          {t("staff.clearAll")}
        </button>
      )}
    </div>
  );
}

// Single-select option list for FilterPanel sections (factory, supervisor,
// leader, cell, …) — the panel-embedded replacement for a toolbar
// <StyledSelect>. Radio semantics: picking a row REPLACES the value and closes
// the hosting dropdown (via `close`, passed by the panel surface — the mobile
// sheet passes a no-op so multi-filter adjustment stays one gesture).
// opts: [{ value, label, title? }] — `label` may be a node; `title` (or a
// string label) feeds search. The empty/default option belongs IN `opts`
// (e.g. «All supervisors») so the list always shows where "off" is.
// `note` explains WHY the list is this short — a level of a cascade that another
// filter narrowed says so at 11px/--text-3 above the list, because a silently
// shortened list reads as missing data. `empty` replaces the generic "nothing
// here" when the narrowing itself emptied it, so the page can offer the way out
// (clear the parent) right where the dead end is.
export function PickFilter({ opts, value, onChange, searchable: searchableProp = false, close, note = null, empty = null }) {
  const { t } = useLang();
  const inSheet = useContext(InSheet);
  const searchable = searchableProp && (!inSheet || opts.length >= SHEET_SEARCH_MIN);
  const choices = opts.length - (isAllOpt(opts[0]) ? 1 : 0);
  const [q, setQ] = useState("");
  const label = (o) => o.title ?? (typeof o.label === "string" ? o.label : String(o.value ?? ""));
  const shown = searchable && q.trim()
    ? opts.filter(o => label(o).toLowerCase().includes(q.trim().toLowerCase()))
    : opts;
  return (
    // `data-opt-few`: «all» plus at most ONE real choice narrows nothing — a
    // leader's own name as the only «Lider» — and the phone sheet leaves the
    // section out (FilterSheet).
    <div data-opt-few={choices <= 1 ? "" : undefined} data-opt-count={opts.length}>
      {note && !(searchable && inSheet === "page") && <ListNote note={note} />}
      {searchable && (
        <SheetSearch page={inSheet === "page"} note={note}>
          <input
            value={q} onChange={e => setQ(e.target.value)}
            placeholder={t("common.search")} autoFocus={autoFocusOk()}
            className="w-full text-xs px-2.5 py-1.5 mb-1.5 rounded-lg outline-none max-sm:text-sm max-sm:py-2.5"
            style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-1)" }}
          />
        </SheetSearch>
      )}
      {/* No height cap in the phone sheet: a short list shows whole, a long
          one is a page of its own — never a scroller inside the sheet's. */}
      <div className={inSheet ? "space-y-0.5" : "max-h-52 overflow-y-auto space-y-0.5"}>
        {shown.length === 0 && (
          // A search that matched nothing is the user's own doing — it always
          // gets the plain message. `empty` is for a list that had nothing to
          // show in the first place.
          empty && !q.trim()
            ? <div className="py-1">{empty}</div>
            : <p className="text-xs text-center py-2" style={{ color: "var(--text-4)" }}>{t("staff.noOptionsShort")}</p>
        )}
        {shown.map(o => {
          const sel = o.value === value;
          return (
            <button
              key={String(o.value)} title={label(o)}
              onClick={() => { onChange(o.value); close && close(); }}
              // Thumb-sized below sm (≈40px): at 28px the rows of a filter
              // sheet were the smallest targets on a phone page.
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-left max-sm:py-2.5 max-sm:text-[13px]"
              style={{
                background: sel ? "var(--brand-bg)" : "transparent",
                color: sel ? "var(--brand-text)" : "var(--text-2)",
                fontWeight: sel ? 600 : 400,
              }}
            >
              <span className="flex-1 truncate min-w-0">{o.label}</span>
              {sel && <Check size={12} style={{ flexShrink: 0 }} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Consolidated filter button ───────────────────────────────────────────────
// Table-toolbar filters, driven by a declarative `sections` list so the same
// filter content renders in every surface:
//   { key, icon, label, active, display, render: ({close}) => <control/>,
//     onClear?, static?, group? }
// `group` (a translated caption) splits the collapsed surfaces into labelled
// blocks in first-appearance order — a page with a scope CHAIN (plant → shift →
// brigadir → leader → cell) and a set of record filters reads as two short
// lists instead of one anonymous stack of ten. Sections without a `group` keep
// the flat list, so nothing changes for pages that don't set it.
// Three surfaces by available space:
//   · wide screens where the whole toolbar row fits on ONE line — each filter
//     unfolds into its own dropdown control;
//   · md+ where the row would wrap (tablet, many filters) — the single grouped
//     "Filtrlar" dropdown;
//   · below md — the grouped trigger opening a slide-up bottom sheet.
// The fit check measures the real toolbar row, so FilterPanel must be a DIRECT
// child of that flex row (no intermediate wrapper).
//
// Whenever the controls are NOT visible inline (mobile, or md+ grouped), every
// ACTIVE section renders as a CHIP in a flex-1 strip beside the trigger — the
// filter state stays readable and each chip's ✕ (`onClear`) resets just that
// filter without opening anything. Tapping the chip body opens the panel. A
// `static: true` section (a locked viewer's plant) is an inert chip: always
// visible, never counted, never clearable, absent from the panel itself.

// Sections bucketed by `group`, groups in the order they first appear. One
// bucket with an empty caption = the flat list every existing page renders.
function groupSections(list) {
  const out = [];
  const seen = new Map();
  for (const s of list) {
    const g = s.group || "";
    let bucket = seen.get(g);
    if (!bucket) { bucket = { key: g || "_", label: g, items: [] }; seen.set(g, bucket); out.push(bucket); }
    bucket.items.push(s);
  }
  return out;
}

// Caption over a block of filters. Sits one step above the per-filter labels
// (11px vs 10px, --text-3 vs --text-4) so the eye reads "group, then filters".
function GroupCaption({ label, first }) {
  if (!label) return null;
  return (
    <p className="text-[11px] font-semibold uppercase tracking-wider"
      style={{ color: "var(--text-3)", marginTop: first ? 0 : 4 }}>
      {label}
    </p>
  );
}

function CountBadge({ n }) {
  return (
    <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-full"
      style={{ background: "var(--brand)", color: "var(--on-brand)", lineHeight: 1.2 }}>
      {n}
    </span>
  );
}

// One collapsible filter row inside the desktop dropdown. Expands INLINE (not as
// an absolute overlay) so a long filter list scrolls within the height-capped
// panel instead of a bottom row's sub-menu spilling off the viewport.
// `renderContent({close})` lets single-pick controls collapse the row again
// after a choice — the pick is the last thing the user wanted here.
function PanelField({ icon: Icon, label, active, display, renderContent }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm transition-colors"
        style={{
          background: "var(--bg-card)",
          border: `1px solid ${open || active ? "var(--brand)" : "var(--border-md)"}`,
          color: active ? "var(--text-1)" : "var(--text-3)",
        }}
      >
        {Icon && <Icon size={13} style={{ color: "var(--text-4)", flexShrink: 0 }} />}
        <span className="flex-1 text-left truncate">{active && display ? display : label}</span>
        <ChevronDown size={13}
          style={{ color: "var(--text-4)", flexShrink: 0,
            transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
      </button>
      {open && (
        <div className="brk-in mt-1.5 rounded-xl p-3"
          style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)" }}>
          {renderContent && renderContent({ close: () => setOpen(false) })}
        </div>
      )}
    </div>
  );
}

// Active-filter chip for the collapsed surfaces. The body opens the panel; the
// ✕ resets just this filter (`onClear`). `static` sections (a locked viewer's
// plant) render inert: readable scope, no implied choice.
function FilterChip({ s, onOpen, className = "", wide = false }) {
  const { t } = useLang();
  const Icon = s.icon;
  const inert = !!s.static;
  const text = s.display || s.label;
  const clearable = !inert && !!s.onClear;
  // Below md the chip says WHAT it narrows, not only by how much (2026-11-20,
  // audit F8): «2 tanlangan» behind an icon was a count with no subject. A
  // phone prints «Holat: 2» — the section's name, then the value, a bare count
  // where the value was only «N tanlangan». md+ is unchanged.
  const phoneText = (() => {
    if (typeof s.label !== "string" || typeof text !== "string" || text === s.label) return null;
    const tpl = t("filter.selected");
    const m = typeof tpl === "string" && tpl.includes("{n}")
      ? text.match(new RegExp("^" + tpl.split("{n}").map(x => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("(\\d+)") + "$"))
      : null;
    return `${s.label}: ${m ? m[1] : text}`;
  })();
  return (
    <span
      className={`inline-flex items-center rounded-full flex-shrink-0 ${className}`}
      style={{
        background: inert ? "var(--bg-inner)" : "var(--brand-bg)",
        border: `1px solid ${inert ? "var(--border-md)" : "transparent"}`,
        color: inert ? "var(--text-2)" : "var(--brand-text)",
        height: 30,
      }}
    >
      <button
        type="button"
        onClick={inert ? undefined : onOpen}
        // The body fills the chip's height (it was the 16 px of its text line)
        // and, where the chips wrap, reaches the same 44 px pad as the ✕.
        className="relative self-stretch flex items-center gap-1.5 pl-2.5 text-xs font-medium min-w-0"
        style={{ color: "inherit", paddingRight: clearable ? 2 : 10, cursor: inert ? "default" : "pointer" }}
        title={typeof text === "string" ? text : undefined}
        // The section AND its value: «Zavod» alone names the control, not
        // what it is narrowed to.
        aria-label={typeof s.label === "string"
          ? (typeof text === "string" && text !== s.label ? `${s.label}: ${text}` : s.label)
          : undefined}
      >
        {Icon && <Icon size={12} style={{ flexShrink: 0, opacity: 0.85 }} />}
        {/* `wide`: the chip sits on a line of its own below md (see
            `chipsWrap`), so a person's name gets room to be read rather than
            the 130px a chip squeezed beside the trigger can spare. */}
        <span className={`truncate whitespace-nowrap ${wide ? "max-w-[130px] max-md:max-w-[240px]" : "max-w-[130px]"}`}>
          {phoneText ? <><span className="md:hidden">{phoneText}</span><span className="max-md:hidden">{text}</span></> : text}
        </span>
        {!inert && (
          <span aria-hidden="true" className={`absolute inset-x-0 ${
            wide === "always" ? "-top-[7px] -bottom-[7px]"
              : wide ? "top-0 bottom-0 max-md:-top-[7px] max-md:-bottom-[7px]" : "top-0 bottom-0"}`} />
        )}
      </button>
      {clearable && (
        <button
          type="button"
          onClick={s.onClear}
          // It clears THIS section — «Hammasini tozalash» (clear all) is the
          // panel's own button, and the two must not sound alike.
          aria-label={`${typeof s.label === "string" ? s.label : ""} — ${t("filter.clear")}`}
          className="relative flex items-center justify-center h-full pl-1.5 pr-2.5 max-md:pl-3 max-md:pr-4 rounded-r-full"
          style={{ color: "inherit" }}
        >
          {/* A finger needs ~44px: a 12px ✕ in a 30px chip is a target nobody
              hits. The pad reaches into the gap beside the chip and, where
              the chips WRAP (an overflow-visible row), above and below it —
              never over the chip's own label, which opens the panel. In a
              scrolling strip a taller pad would make the strip scroll. */}
          <span aria-hidden="true" className={`absolute left-0 -right-1.5 ${
            wide === "always" ? "-top-[7px] -bottom-[7px]"
              : wide ? "top-0 bottom-0 max-md:-top-[7px] max-md:-bottom-[7px]" : "top-0 bottom-0"}`} />
          <X size={12} />
        </button>
      )}
    </span>
  );
}

// Mobile slide-up sheet listing every filter expanded.
// Phone rules (2026-11-20, the leader-phone audit F2–F4, F9):
//   · NOTHING moves under the finger. The sheet hangs from the bottom edge, so
//     any growth of its content lifted every row above it — a tick that added a
//     «Tozalash» row moved the next option 40px. So: ONE «Hammasini tozalash»,
//     in the header, always there (disabled while nothing is set); no
//     per-section clear; the lists themselves add no rows on a tick (`InSheet`);
//     and once open, the sheet keeps the height it opened at — a list that
//     grows scrolls inside it, one that shrinks leaves room at the bottom.
//   · A section that cannot narrow anything (its list offers at most one real
//     choice — `data-opt-few`) is left out unless it is set, and a group caption
//     over a single remaining section is dropped: two headings over one list
//     said nothing twice.
//   · «Tayyor» at the bottom closes it under the thumb; the ✕ is named and
//     carries a 44px target. A pick never closes the sheet: setting two
//     filters is one visit.
//   · NO scroller inside a scroller (2026-12-01, the operator: «to scroll down
//     to a different section you need to scroll the whole list before, and
//     there are multiple sections with scrollable lists»). A section whose
//     list is longer than SHEET_LONG is ONE row — its name, what it is set to
//     («Barchasi» while off), › — and opens the list on a PAGE of the sheet:
//     ← back and its name in the header, the list as the sheet's only
//     scroller with its search pinned on top, the sheet at its full height. A
//     pick in a single-choice list comes back to the filters; Escape and ←
//     step back, focus returns to the row. Short lists and toggles stay
//     inline, so the list of filters fits one screen and never scrolls past
//     a list to reach the next filter.
function FilterSheet({ sections, anyActive, onClearAll, onClose }) {
  const { t } = useLang();
  // The dimmer fades and the sheet rides up from the bottom edge — and back
  // down again when it closes (motion system, index.css). The dimmer is its
  // own element because it BLURS the page: a blur cannot see through a parent
  // that is fading, so the root (`sheet-root`) only keeps time for the two.
  const leaveRef = useLeaveRef();
  const panelRef = useRef(null);
  // Decided ONCE when the sheet opens (null = not yet), so nothing appears,
  // vanishes or changes form mid-visit: `hidden` — sections left out (they
  // cannot narrow anything); `long` — sections whose list would scroll inside
  // the sheet, drawn as a ROW that opens the list on a page of its own.
  const [plan, setPlan] = useState(null);
  // The section open on its own page (a key), or null for the list of filters.
  const [page, setPage] = useState(null);
  const homeH = useRef(null);
  const rowRefs = useRef({});
  const backRef = useRef(null);
  const lastPage = useRef(null);
  const back = () => setPage(null);
  useEffect(() => {
    // Escape steps back out of a page first, and closes the sheet from the list.
    function onKey(e) { if (e.key === "Escape") (page ? back() : onClose()); }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);
  // Both run before the first paint: the first commit renders every section,
  // this reads which lists are too short or too long, the second commit draws
  // the sheet that stays, and its height is fixed from what is then on screen.
  useLayoutEffect(() => {
    const root = panelRef.current;
    if (!root) return;
    const hidden = new Set();
    const long = new Set();
    root.querySelectorAll("[data-fs-section]").forEach(el => {
      const key = el.dataset.fsSection;
      if (el.dataset.active !== "1" && el.querySelector("[data-opt-few]")) hidden.add(key);
      const list = el.querySelector("[data-opt-count]");
      if (list && Number(list.dataset.optCount) > SHEET_LONG) long.add(key);
    });
    // Never an empty sheet: if nothing would remain, show what there is.
    setPlan({ hidden: hidden.size >= sections.length ? new Set() : hidden, long });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (plan === null || !el) return;
    if (page) {
      // A list's page takes the sheet's full height — it is a list to scroll.
      el.style.height = "82vh";
    } else {
      if (homeH.current == null) { el.style.height = ""; homeH.current = el.offsetHeight; }
      el.style.height = `${homeH.current}px`;
    }
  }, [plan, page]);
  // Focus moves to ← on a page, and back to the row that opened it on return.
  useEffect(() => {
    if (page) { lastPage.current = page; backRef.current?.focus(); }
    else if (lastPage.current) { rowRefs.current[lastPage.current]?.focus(); lastPage.current = null; }
  }, [page]);
  const shown = plan ? sections.filter(s => !plan.hidden.has(s.key)) : sections;
  const opened = page ? sections.find(s => s.key === page) : null;
  return createPortal(
    <div ref={leaveRef} className="sheet-root" style={{ position: "fixed", inset: 0, zIndex: 9999, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
      <div onClick={onClose} className="fade-in"
        style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(3px)" }} />
      <div ref={panelRef} role="dialog" aria-modal="true" aria-label={t("filter.filters")} className="sheet" style={{
        position: "relative", background: "var(--bg-card)", borderRadius: "20px 20px 0 0",
        maxHeight: "82vh", display: "flex", flexDirection: "column",
        paddingBottom: "calc(12px + var(--tg-safe-bottom, 0px))",
      }}>
        <div className="flex justify-center pt-3 pb-1">
          <div style={{ width: 36, height: 4, borderRadius: 2, background: "var(--border-md)" }} />
        </div>
        <div className="flex items-center justify-between gap-2 px-4 pb-3 pt-1" style={{ borderBottom: "1px solid var(--border)" }}>
          {opened ? (
            // A section's page: back to the filters, and the section's name.
            <div className="flex items-center gap-1 min-w-0 -ml-2">
              <button ref={backRef} onClick={back} aria-label={t("profile.back")}
                className="relative w-9 h-9 flex items-center justify-center rounded-full flex-shrink-0"
                style={{ color: "var(--text-1)" }}>
                <span aria-hidden="true" className="absolute -inset-1" />
                <ArrowLeft size={18} />
              </button>
              <span className="text-base font-semibold truncate" style={{ color: "var(--text-1)" }}>{opened.label}</span>
            </div>
          ) : (
            <span className="text-base font-semibold" style={{ color: "var(--text-1)" }}>{t("filter.filters")}</span>
          )}
          <div className="flex items-center gap-2 flex-shrink-0">
            {!opened && (
              <button onClick={onClearAll} disabled={!anyActive}
                className="text-xs px-3 rounded-lg min-h-[36px] disabled:opacity-40"
                style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-2)" }}>
                {t("staff.clearAll")}
              </button>
            )}
            <button onClick={onClose} aria-label={t("ui.modal.close")}
              className="relative w-9 h-9 flex items-center justify-center rounded-full"
              style={{ background: "var(--bg-inner)", color: "var(--text-3)" }}>
              <span aria-hidden="true" className="absolute -inset-1" />
              <X size={16} />
            </button>
          </div>
        </div>
        {opened ? (
          // ONE scroller: the list itself, its search pinned on top. A pick in
          // a single-choice list comes back to the filters (its `close`).
          <InSheet.Provider value="page">
            <div key={opened.key} className="side-in px-4 py-3" style={{ overflowY: "auto", flex: 1, minHeight: 0 }}>
              {opened.render({ close: back })}
            </div>
          </InSheet.Provider>
        ) : (
          <InSheet.Provider value={true}>
            <div className={plan ? "fade-in" : undefined} style={{ overflowY: "auto", flex: 1, minHeight: 0 }}>
              {groupSections(shown).map((g, gi) => (
                <div key={g.key}>
                  {/* No border of its own — the previous section's bottom rule is
                      already there, and two hairlines meeting read as a defect. The
                      extra top padding is what separates one group from the next.
                      A caption over ONE section is that section's label twice. */}
                  {g.label && g.items.length > 1 && (
                    <div className={`px-4 pb-1 ${gi ? "pt-5" : "pt-4"}`}>
                      <GroupCaption label={g.label} first />
                    </div>
                  )}
                  {g.items.map(s => (plan?.long.has(s.key) ? (
                    // A long list is ONE row: its name, what it is set to, ›.
                    <button key={s.key} ref={el => { rowRefs.current[s.key] = el; }}
                      onClick={() => setPage(s.key)}
                      className="w-full flex items-center gap-3 px-4 min-h-[56px] text-left"
                      style={{ borderBottom: "1px solid var(--border)" }}>
                      <span className="flex-shrink-0 text-sm" style={{ color: "var(--text-1)" }}>{s.label}</span>
                      <span className="flex-1 min-w-0 truncate text-right text-sm"
                        style={{ color: s.active ? "var(--brand-text)" : "var(--text-3)", fontWeight: s.active ? 600 : 400 }}>
                        {s.active ? s.display : t("filter.all")}
                      </span>
                      <ChevronRight size={16} className="flex-shrink-0" style={{ color: "var(--text-3)" }} />
                    </button>
                  ) : (
                    <div key={s.key} data-fs-section={s.key} data-active={s.active ? "1" : "0"}
                      className="py-3 px-4" style={{ borderBottom: "1px solid var(--border)" }}>
                      <p className="text-sm mb-2" style={{ color: "var(--text-1)" }}>{s.label}</p>
                      {s.render({ close: () => {} })}
                    </div>
                  )))}
                </div>
              ))}
            </div>
          </InSheet.Provider>
        )}
        <div className="px-4 pt-3 flex-shrink-0">
          <Button variant="primary" size="lg" className="w-full min-h-[44px]" onClick={onClose}>
            {t("filter.done")}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}

const PANEL_WIDTH = 300;
const INLINE_POP_WIDTH = 240;
// Single canonical trigger size — SearchInput and md Button match its height (38px).
// min-h: an icon-only trigger (phones) computed 35px, off the 38px toolbar baseline.
const TRIGGER_CLS = "items-center gap-2 rounded-xl px-3 py-2 text-sm min-h-[38px]";

// One filter as its own toolbar dropdown — the unfolded form of a FilterPanel
// section on wide screens. Trigger matches the canonical toolbar-control size.
// `renderContent({close})` so single-pick controls close the dropdown on pick.
function InlineFilterField({ icon: Icon, label, active, display, renderContent }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const popRef = useRef(null);
  const setPop = useLeaveRef(popRef);
  const [pos, setPos] = useState(null);
  useEffect(() => {
    if (!open) return;
    function onOutside(e) {
      if (ref.current && ref.current.contains(e.target)) return;
      if (popRef.current && popRef.current.contains(e.target)) return;
      setOpen(false);
    }
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [open]);
  // Portaled like the grouped panel — the table card is `overflow-hidden`.
  useEffect(() => {
    if (!open) { setPos(null); return; }
    function update() {
      if (!ref.current) return;
      const rect = ref.current.getBoundingClientRect();
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - INLINE_POP_WIDTH - 8));
      setPos({ top: rect.bottom + 6, left });
    }
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [open]);
  return (
    <div ref={ref} className="flex-shrink-0">
      <button
        onClick={() => setOpen(o => !o)}
        className={`flex ${TRIGGER_CLS} transition-colors`}
        style={{
          background: "var(--bg-card)",
          border: `1px solid ${open || active ? "var(--brand)" : "var(--border-md)"}`,
          color: active ? "var(--text-1)" : "var(--text-3)",
        }}
      >
        {Icon && <Icon size={14} style={{ color: active ? "var(--brand)" : "var(--text-4)", flexShrink: 0 }} />}
        {/* Cap the label so a long active `display` doesn't reflow the row. */}
        <span className="whitespace-nowrap max-w-[150px] truncate">{active && display ? display : label}</span>
        <ChevronDown size={13}
          style={{ color: "var(--text-4)", flexShrink: 0,
            transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
      </button>
      {open && pos && createPortal(
        <div
          ref={setPop}
          className="pop rounded-xl p-3"
          style={{
            position: "fixed", top: pos.top, left: pos.left, zIndex: 1000,
            width: INLINE_POP_WIDTH,
            maxHeight: `calc(100vh - ${pos.top + 12}px)`, overflowY: "auto",
            background: "var(--bg-card)", border: "1px solid var(--border-md)",
            boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
          }}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider mb-2" style={{ color: "var(--text-4)" }}>{label}</p>
          {renderContent && renderContent({ close: () => setOpen(false) })}
        </div>,
        document.body
      )}
    </div>
  );
}

// Square clear-all control closing the inline row; height = canonical trigger.
function ClearAllBtn({ onClick, title }) {
  return (
    <button onClick={onClick} title={title}
      className="flex items-center justify-center rounded-xl flex-shrink-0 transition-colors"
      style={{ width: 38, height: 38, background: "var(--bg-card)",
        border: "1px solid var(--border-md)", color: "var(--text-3)" }}>
      <X size={14} />
    </button>
  );
}

export function FilterPanel({ sections, activeCount, anyActive, onClearAll, forceGroup = false, chipsWrap = false }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);        // grouped dropdown
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pos, setPos] = useState(null);
  // md+: grouped button (true) vs one dropdown per filter (false).
  const [collapsed, setCollapsed] = useState(true);
  const ref = useRef(null);        // grouped trigger wrapper
  const popRef = useRef(null);     // portaled grouped panel
  const setPop = useLeaveRef(popRef);
  const wrapRef = useRef(null);    // md+ container — a direct toolbar-row child
  const measureRef = useRef(null); // invisible natural-width copy of the inline row
  // The fit check's own answer can change the width it is measured against, so
  // it carries the state it last decided plus the flips it has already made —
  // see the loop breaker in the effect below.
  const fitRef = useRef({ collapsed: true, seen: new Set() });

  // Interactive vs inert scope sections; count/clear-all fall back to the
  // section metadata so pages don't have to duplicate the bookkeeping.
  const real = sections.filter(s => !s.static);
  const statics = sections.filter(s => s.static);
  // Sections the page PINS to the toolbar keep their own inline dropdown even
  // when everything else folds into the grouped «Filtrlar» button. On a page
  // carrying a dozen filters the fit check can never unfold the row, so the two
  // or three controls the reader actually steers the page with — the org chain
  // — sit a press away behind a button that says nothing about them. Pinning
  // names those; nothing else about the panel moves. Below md nothing is
  // pinned: there is no room for an inline control, so the sheet keeps them all.
  const pinned = real.filter(s => s.pinned);
  const rest = real.filter(s => !s.pinned);
  const cnt = activeCount ?? real.filter(s => s.active).length;
  const any = anyActive ?? cnt > 0;
  // The grouped button speaks for what it HOLDS. A pinned filter states itself
  // on the row, so counting it here would badge the panel over nothing.
  const restCnt = rest.filter(s => s.active).length;
  const restAny = restCnt > 0;
  const clearAll = onClearAll ?? (() => real.forEach(s => s.onClear && s.onClear()));
  const chips = real.filter(s => s.active);
  // A chip tap re-opens whichever collapsed surface this viewport uses.
  const openPanel = () => {
    if (window.matchMedia("(min-width: 768px)").matches) setOpen(true);
    else setSheetOpen(true);
  };

  // Close on click outside either the trigger or the portaled panel.
  useEffect(() => {
    if (!open) return;
    function onOutside(e) {
      if (ref.current && ref.current.contains(e.target)) return;
      if (popRef.current && popRef.current.contains(e.target)) return;
      setOpen(false);
    }
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [open]);

  // The table card is `overflow-hidden`, so the dropdown is rendered in a portal
  // with fixed positioning anchored to the trigger — otherwise it gets clipped.
  useEffect(() => {
    if (!open) return;
    function update() {
      if (!ref.current) return;
      const rect = ref.current.getBoundingClientRect();
      const left = Math.max(8, Math.min(rect.right - PANEL_WIDTH, window.innerWidth - PANEL_WIDTH - 8));
      setPos({ top: rect.bottom + 6, left });
    }
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [open]);

  // Unfolding removes the grouped trigger — drop its orphaned dropdown with it.
  useEffect(() => { if (!collapsed) setOpen(false); }, [collapsed]);

  // Fit check: the filters unfold only while the WHOLE toolbar row still fits on
  // one line — natural inline-row width (hidden measurer) + every sibling
  // control (flex-grow spacers contribute 0) vs the row's content width.
  // No deps: re-measures on every render so label/sibling changes are picked up.
  useLayoutEffect(() => {
    const fit = fitRef.current;
    fit.collapsed = collapsed;
    // Callers can pin the grouped button (e.g. filters parked on the right of a
    // toolbar whose left side already carries its own controls) — skip the unfold.
    if (forceGroup) { if (!collapsed) setCollapsed(true); return; }
    const wrap = wrapRef.current;
    const parent = wrap?.parentElement;
    if (!parent) return;
    function update() {
      const meas = measureRef.current;
      if (!meas) return;
      const cs = getComputedStyle(parent);
      const avail = parent.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      const gap = parseFloat(cs.columnGap) || 0;
      let total = meas.offsetWidth;
      let n = 1;
      for (const el of parent.children) {
        if (el === wrap || el.offsetWidth === 0) continue;
        if (parseFloat(getComputedStyle(el).flexGrow) > 0) continue;
        total += el.offsetWidth;
        n += 1;
      }
      const next = total + gap * (n - 1) > avail;
      // Settled — the measurement agrees with what is on screen, so whatever
      // flip history was being carried is over.
      if (next === fit.collapsed) { fit.seen.clear(); return; }
      // A toolbar row that SHRINK-WRAPS its children makes `avail` a function of
      // this very decision: unfolding widens the row, the wider row then says
      // everything fits, folding back narrows it again, forever. React sees an
      // endless nested update from a layout effect and throws #185 («maximum
      // update depth»), which is how /live crashed — its header parks the panel
      // in a `flex-wrap justify-end` group that has no width of its own. A state
      // already flipped INTO at this exact width is therefore a cycle, and the
      // panel stops on the GROUPED side: the button fits by construction, so it
      // is the safe end of the two. Never assume a caller's row has a width
      // independent of what is in it — most do, and the ones that do not must
      // still degrade to a working control rather than take the page down.
      const sig = `${next}@${Math.round(avail)}`;
      if (fit.seen.has(sig)) {
        fit.seen.clear();
        if (!fit.collapsed) { fit.collapsed = true; setCollapsed(true); }
        return;
      }
      if (fit.seen.size > 32) fit.seen.clear();
      fit.seen.add(sig);
      fit.collapsed = next;
      setCollapsed(next);
    }
    update();
    const ro = new ResizeObserver(update);
    ro.observe(parent);
    if (measureRef.current) ro.observe(measureRef.current);
    return () => ro.disconnect();
  });

  // Nothing left to open. A view whose whole scope is fixed — a locked viewer
  // pinned to one unit holding one cell — keeps only inert `static` chips, and
  // a trigger that opens an empty panel reads as a broken control rather than
  // as "there is nothing to narrow here". The chips still render: they are the
  // scope, and dropping them would leave the toolbar silent about it.
  if (real.length === 0) {
    if (!statics.length) return null;
    // Below md a static chip is not drawn at all (2026-11-20, the operator's
    // ruling on audit F10): a locked viewer's plant or brigadir carries no
    // action and cost the phone row its width. md+ keeps the inert chip.
    return (
      <div className="max-md:hidden flex items-center gap-1.5 flex-1 min-w-0 overflow-x-auto no-scrollbar self-center">
        {statics.map(s => <FilterChip key={s.key} s={s} />)}
      </div>
    );
  }

  return (
    <>
      {/* Mobile: bottom sheet. Once chips carry the filter state, the trigger
          drops its text — the chips explain themselves, the row stays short. */}
      <button
        onClick={() => setSheetOpen(true)}
        className={`flex md:hidden ${TRIGGER_CLS} transition-colors flex-shrink-0`}
        aria-label={t("filter.filters")}
        style={{
          background: "var(--bg-card)",
          border: `1px solid ${any ? "var(--brand)" : "var(--border-md)"}`,
          color: any ? "var(--text-1)" : "var(--text-3)",
        }}
      >
        <SlidersHorizontal size={14} style={{ color: any ? "var(--brand)" : "var(--text-4)", flexShrink: 0 }} />
        {/* Below md a static chip is not drawn, so only a real chip speaks
            for the trigger. */}
        {!chips.length && <span>{t("filter.filters")}</span>}
        {cnt > 0 && <CountBadge n={cnt} />}
      </button>

      {/* md+: separate per-filter dropdowns while the row fits, grouped otherwise */}
      <div ref={wrapRef} className="relative hidden md:flex items-center gap-2 flex-shrink-0">
        {/* 0×0 clip box so the measurer's natural width never leaks scrollable
            overflow (phantom scrollbars) into ancestors. */}
        <div aria-hidden style={{ position: "absolute", top: 0, left: 0, width: 0, height: 0, overflow: "hidden" }}>
          <div
            ref={measureRef}
            className="flex items-center gap-2"
            style={{ width: "max-content", visibility: "hidden", pointerEvents: "none" }}
          >
            {statics.map(s => <FilterChip key={s.key} s={s} />)}
            {real.map(s => (
              <InlineFilterField key={s.key} icon={s.icon} label={s.label} active={s.active} display={s.display} />
            ))}
            {any && <ClearAllBtn />}
          </div>
        </div>

        {!collapsed && statics.map(s => <FilterChip key={s.key} s={s} />)}
        {(collapsed ? pinned : real).map(s => (
          <InlineFilterField key={s.key} icon={s.icon} label={s.label} active={s.active} display={s.display}
            renderContent={({ close }) => s.render({ close })} />
        ))}
        {/* Clear-all lives on the row while there is no panel to carry it —
            unfolded, or collapsed with every section pinned. */}
        {(!collapsed || !rest.length) && any && <ClearAllBtn onClick={clearAll} title={t("staff.clearAll")} />}

        {collapsed && rest.length > 0 && (
          <div ref={ref} className="relative">
            <button
              onClick={() => setOpen(o => !o)}
              className={`flex ${TRIGGER_CLS} transition-colors`}
              style={{
                background: "var(--bg-card)",
                border: `1px solid ${open || restAny ? "var(--brand)" : "var(--border-md)"}`,
                color: restAny ? "var(--text-1)" : "var(--text-3)",
              }}
            >
              <SlidersHorizontal size={14} style={{ color: restAny ? "var(--brand)" : "var(--text-4)", flexShrink: 0 }} />
              <span className="whitespace-nowrap">{t("filter.filters")}</span>
              {restCnt > 0 && <CountBadge n={restCnt} />}
              <ChevronDown size={13}
                style={{ color: "var(--text-4)", flexShrink: 0, marginLeft: 2,
                  transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
            </button>
            {open && pos && createPortal(
              <div
                ref={setPop}
                className="pop rounded-xl p-3"
                style={{
                  position: "fixed", top: pos.top, left: pos.left, zIndex: 1000,
                  width: PANEL_WIDTH,
                  maxHeight: `calc(100vh - ${pos.top + 12}px)`, overflowY: "auto",
                  background: "var(--bg-card)", border: "1px solid var(--border-md)",
                  boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
                }}
              >
                <div className="flex items-center justify-between mb-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-4)" }}>
                    {t("filter.filters")}
                  </span>
                  {any && (
                    <button onClick={clearAll} className="text-[11px] flex items-center gap-1 px-2 py-1 rounded-lg"
                      style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-3)" }}>
                      <X size={11} /> {t("staff.clearAll")}
                    </button>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  {groupSections(rest).map((g, gi) => (
                    <div key={g.key} className="flex flex-col gap-2">
                      <GroupCaption label={g.label} first={gi === 0} />
                      {g.items.map(s => (
                        <PanelField key={s.key} icon={s.icon} label={s.label} active={s.active} display={s.display}
                          renderContent={({ close }) => s.render({ close })} />
                      ))}
                    </div>
                  ))}
                </div>
              </div>,
              document.body
            )}
          </div>
        )}
      </div>

      {/* Collapsed surfaces: the filter state as chips — always readable, each
          resettable in place. flex-1 so the strip doubles as the row's spacer;
          hidden while the md+ row is unfolded (the real controls are visible). */}
      {/* `chipsWrap` (below md only): the strip takes its CONTENT width as its
          basis instead of 0, so a set of chips that does not fit beside the
          period control and the trigger wraps onto a line of its own — and
          wraps inside it — instead of being clipped at the screen edge. A
          horizontal scroller with no scrollbar and no fade is invisible on a
          phone: the active filter the reader most needs to see was the part
          cut off. Opt-in because it needs a `flex-wrap` parent row to wrap
          into; md+ is untouched either way — unless it is `"always"`, for a
          page whose column is narrow enough that even on a laptop the
          collapsed chips do not fit beside its controls (/kelish). */}
      {/* Below md the chips ALWAYS wrap (2026-11-20, audit F1 — it was opt-in
          and four leader pages had not opted in, so the active filter was cut
          at the screen edge or hidden under the Excel button). The strip's
          `fp-chips` class makes its row wrap there too (index.css), so chips
          that do not fit beside the controls take a line of their own. A
          static chip is not drawn below md (audit F10). md+ is unchanged. */}
      {(chips.length > 0 || statics.length > 0) && (
        <div
          // A wrapping strip is NOT a scroller: `overflow-x-auto` beside
          // `overflow-visible` still made it one (one axis scrolling turns the
          // other's `visible` into `auto`), which clipped the chips' 44 px tap
          // pads to the strip's own height.
          className={`fp-chips ${collapsed ? "flex" : "flex md:hidden"} ${chips.length ? "" : "max-md:hidden"} items-center gap-1.5 flex-1 min-w-0 no-scrollbar self-center ${
            chipsWrap === "always" ? "flex-auto flex-wrap overflow-visible"
              : "md:overflow-x-auto max-md:flex-auto max-md:flex-wrap max-md:overflow-visible"}`}
        >
          {statics.map(s => <FilterChip key={s.key} s={s} className="max-md:hidden" wide={chipsWrap === "always" ? "always" : true} />)}
          {/* A pinned section carries its state in its own trigger from md+ —
              its chip would be the same fact twice. It stays below md, where
              the filter itself lives in the sheet. */}
          {chips.map(s => (
            <FilterChip key={s.key} s={s} onOpen={openPanel} className={s.pinned ? "md:hidden" : ""} wide={chipsWrap === "always" ? "always" : true} />
          ))}
        </div>
      )}

      {sheetOpen && (
        <FilterSheet sections={real} anyActive={any} onClearAll={clearAll} onClose={() => setSheetOpen(false)} />
      )}
    </>
  );
}
