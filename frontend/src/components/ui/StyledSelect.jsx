import { Fragment, useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Check, Minus, Trash2, Search, Plus } from "lucide-react";
import { useLang } from "../../context/LangContext";
import { useMarkDraft } from "./dialogLayers";
import useLeaveRef from "../../hooks/useLeaveRef";
import { searchFold, matchScore } from "../../utils/searchFold";

/**
 * Styled custom select — dropdown is rendered via createPortal so it is never
 * clipped by an ancestor's overflow:hidden (e.g. modal cards with rounded
 * corners).  Position is computed from the trigger's getBoundingClientRect()
 * and flips upward automatically when there is not enough space below.
 *
 * Props:
 *   value        – current selected value (string)
 *   onChange     – (value: string) => void
 *   options      – string[] | { value, label, title?, disabled? }[]; `label` may
 *                  be a node, `title` is the plain-text tooltip (and what
 *                  `searchable` matches on) for labels that ellipsise in the
 *                  panel. A `disabled` option is listed, dimmed and cannot be
 *                  picked (put the reason in its `title`); «select all» skips it.
 *                  `short` (string/node) is what the TRIGGER shows for the
 *                  picked option, when the panel label carries a note the
 *                  closed control has no room for («<model> · eng aniq» in
 *                  the panel, «<model>» on the trigger — the AI keys tab)
 *   placeholder  – text shown when nothing is selected (optional)
 *   className    – extra classes on the wrapper element (optional)
 *   triggerClassName – size/spacing classes for the trigger button; override to
 *                  match a compact toolbar (default "px-3 py-2 text-sm")
 *   style        – extra inline styles on the trigger button (optional)
 *   disabled     – boolean (optional)
 *   onRemove     – (option) => void; when set, options flagged `removable: true`
 *                  render a small trash button that calls this instead of
 *                  selecting the option (optional)
 *   removeTitle  – tooltip text for the remove button (optional)
 *   searchable   – boolean; renders a filter box pinned to the top of the
 *                  dropdown and narrows the list by label as you type, in either
 *                  alphabet and any word order («Nafi» finds «Нафиса» —
 *                  utils/searchFold.js). Use for long option lists (optional)
 *   searchPlaceholder – placeholder text for the search box (optional)
 *   onQuery      – (query: string) => void; SERVER-SIDE search for a list too
 *                  long to hold (thousands of workers): the box's text goes to
 *                  the caller on every keystroke (and "" on open), and the
 *                  dropdown shows `options` exactly as given, unfiltered. Keep
 *                  the picked option among `options`, or the trigger cannot name
 *                  it. Pair with `searchable` (optional)
 *   searchEmpty  – node shown when the search matches nothing (default «—»),
 *                  e.g. a hint to type more (optional)
 *   multiple     – boolean; Google-Sheets-style multi-select. `value` becomes a
 *                  string[] and `onChange` receives the next array. Rows carry
 *                  square checkboxes, the panel stays open while you tick, and a
 *                  sticky tri-state "select all" row sits on top (it flips to
 *                  "deselect all" once everything is ticked). An empty array
 *                  means "no filter" → the trigger shows `allLabel`.
 *   allLabel     – trigger text in `multiple` mode when nothing (or everything)
 *                  is selected, e.g. "All categories" (optional)
 *   countLabel   – (n) => string; trigger text in `multiple` mode when 2+ options
 *                  are ticked. Defaults to the shared "n selected" key.
 *   hideSelectAll – boolean; suppress the tri-state "select all" row in `multiple`
 *                  mode (use when selecting every option would be nonsensical, e.g.
 *                  assigning a pool of cells to one owner) (optional)
 *   creatable    – boolean; render a sticky "create" row under the search box that
 *                  calls `onCreate(query)` — for combobox-style pickers that also
 *                  mint new options. Pair with `searchable` so the query seeds the
 *                  new value (optional)
 *   onCreate     – (query: string) => void; invoked by the creatable row, then the
 *                  dropdown closes so the parent can open its create flow (optional)
 *   createLabel  – (query: string) => node; label for the creatable row, e.g.
 *                  q => `Create "${q}"`. Defaults to the raw query. Returning
 *                  `null` hides the row for that query — nothing typed yet, or
 *                  the text already names an option (the lesson label picker)
 *                  (optional)
 *   ariaLabel    – accessible name for the trigger when no visible label names
 *                  it, e.g. "Sort by: Created" (optional)
 */
export default function StyledSelect({
  value,
  onChange,
  options = [],
  placeholder,
  className = "",
  triggerClassName = "px-3 py-2 text-sm",
  style = {},
  disabled = false,
  onRemove,
  removeTitle,
  searchable = false,
  searchPlaceholder,
  onQuery,
  searchEmpty,
  multiple = false,
  allLabel,
  countLabel,
  hideSelectAll = false,
  creatable = false,
  onCreate,
  createLabel,
  ariaLabel,
}) {
  const { t } = useLang();
  const markDraft = useMarkDraft();
  const [open, setOpen]           = useState(false);
  const [dropStyle, setDropStyle] = useState({});
  const [query, setQuery]         = useState("");
  const triggerRef                = useRef(null);
  const listRef                   = useRef(null);
  // The list drops out of the trigger and eases back as it closes.
  const setList                   = useLeaveRef(listRef);
  const searchRef                 = useRef(null);

  // Normalise options → [{ value, label }]
  const opts = options.map((o) =>
    typeof o === "string" ? { value: o, label: o } : o,
  );

  // Filtered view when searchable — match against the option's plain text: the
  // label when it is a string, else the `title` a node label should carry.
  const q = query.trim().toLowerCase();
  const plain = (o) => String((typeof o.label === "string" ? o.label : o.title) ?? "");
  // The text as typed, or the same words in the other alphabet: a name is drawn
  // in the UI's language, so «Nafi» must still find «Нафиса».
  const folded = searchable && q && !onQuery ? searchFold(q) : "";
  const shown = searchable && q && !onQuery
    ? opts.filter((o) => plain(o).toLowerCase().includes(q)
        || matchScore(folded, [searchFold(plain(o))]) > 0)
    : opts;

  // Multi mode keeps the selection as an array; single mode as before.
  const picked      = multiple ? (Array.isArray(value) ? value : []) : [];
  const isPicked    = (v) => (multiple ? picked.includes(v) : v === value);
  const selectedOpt = multiple ? null : opts.find((o) => o.value === value);
  const pickable    = opts.filter((o) => !o.disabled);
  const allPicked   = multiple && pickable.length > 0 && pickable.every((o) => picked.includes(o.value));

  // Trigger label in multi mode: nothing (or everything) ticked reads as "all".
  const multiLabel = (() => {
    if (picked.length === 0 || allPicked) return allLabel ?? placeholder ?? "—";
    if (picked.length === 1) return opts.find((o) => o.value === picked[0])?.label ?? picked[0];
    return countLabel ? countLabel(picked.length) : `${picked.length} ${t("select.selected")}`;
  })();

  // ── position helpers ────────────────────────────────────────────────────────
  function computeDropStyle() {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return {};
    const vw         = window.innerWidth;
    const vh         = window.innerHeight;
    const spaceBelow = vh - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const maxH       = Math.min(300, Math.max(spaceBelow, spaceAbove, 120));
    const openUp     = spaceBelow < 160 && spaceAbove > spaceBelow;
    // Grow to fit the option rows (label + radio dot) instead of being locked to
    // a narrow trigger — a 4-char select like a year picker would otherwise clip
    // its rows. Never narrower than the trigger; anchor to whichever edge keeps
    // the menu on-screen (right-anchor once the trigger is past the midline).
    // Multi-select lists carry descriptive labels ("Cat A — …"), so they get a
    // wider cap; anything past it truncates with an ellipsis + title tooltip.
    const rightAnchored = rect.left > vw / 2;
    return {
      position:  "fixed",
      ...(rightAnchored ? { right: vw - rect.right } : { left: rect.left }),
      minWidth:  rect.width,
      width:     "max-content",
      maxWidth:  Math.min(multiple ? 420 : 340, vw - 16),
      zIndex:    9999,
      maxHeight: maxH,
      ...(openUp
        ? { bottom: vh - rect.top + 4 }
        : { top: rect.bottom + 4 }),
    };
  }

  function openDropdown() {
    setQuery("");
    onQuery?.("");
    setDropStyle(computeDropStyle());
    setOpen(true);
  }

  function toggle() {
    if (open) setOpen(false);
    else openDropdown();
  }

  // ── close / reposition on scroll ───────────────────────────────────────────
  useEffect(() => {
    if (!open) return;

    const onDown = (e) => {
      const inTrigger = triggerRef.current?.contains(e.target);
      const inList    = listRef.current?.contains(e.target);
      if (!inTrigger && !inList) setOpen(false);
    };
    // Handled here — the dialog this select sits in must not close with it.
    const onKey    = (e) => { if (e.key === "Escape") { e.preventDefault(); setOpen(false); } };
    const onScroll = () => setDropStyle(computeDropStyle());

    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown",   onKey);
    window.addEventListener("scroll",      onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown",   onKey);
      window.removeEventListener("scroll",      onScroll, true);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Scroll selected option into view when list opens
  useEffect(() => {
    if (!open || !listRef.current) return;
    const el = listRef.current.querySelector("[data-selected='true']");
    if (el) el.scrollIntoView({ block: "nearest" });
  }, [open]);

  // Focus the search box as soon as the searchable dropdown opens.
  useEffect(() => {
    if (open && searchable) searchRef.current?.focus();
  }, [open, searchable]);

  function pick(val) {
    markDraft();
    // Multi mode toggles and keeps the panel open — ticking several boxes in a
    // row is the whole point; closing after each one would defeat it.
    if (multiple) {
      onChange(picked.includes(val) ? picked.filter((v) => v !== val) : [...picked, val]);
      return;
    }
    onChange(val);
    setOpen(false);
  }

  // Tick-box / radio dot — `state` is "on" | "off" | "some" (partial, multi only)
  const Box = ({ state }) => (
    <span
      style={{
        flexShrink:     0,
        width:          18,
        height:         18,
        borderRadius:   multiple ? 5 : "50%",
        border:         state === "off"
          ? "2px solid var(--text-4)"
          : "2px solid var(--brand, #C8973F)",
        display:        "flex",
        alignItems:     "center",
        justifyContent: "center",
        background:     state === "off" ? "transparent" : "var(--brand, #C8973F)",
        transition:     "all 0.1s",
      }}
    >
      {state === "on"   && <Check size={10} strokeWidth={3} color="#fff" />}
      {state === "some" && <Minus size={10} strokeWidth={3} color="#fff" />}
    </span>
  );

  // The creatable row's label for the current query; `null` from the caller's
  // `createLabel` means "nothing to create for this text" and hides the row.
  const createText = creatable
    ? (createLabel ? createLabel(query.trim()) : (query.trim() || "+"))
    : null;

  // ── portal dropdown ─────────────────────────────────────────────────────────
  const dropdown = open
    ? createPortal(
        <div
          ref={setList}
          className="pop"
          data-side={dropStyle.bottom != null ? "top" : undefined}
          style={{
            ...dropStyle,
            background:   "var(--bg-card)",
            border:       "1px solid var(--border-md)",
            borderRadius: 12,
            boxShadow:    "0 8px 32px rgba(0,0,0,0.35)",
            overflowY:    "auto",
          }}
        >
          {/* Sticky search box for long lists */}
          {searchable && (
            <div
              className="sticky top-0 flex items-center gap-2 px-3 py-2"
              style={{ background: "var(--bg-card)", borderBottom: "1px solid var(--border)", zIndex: 1 }}
            >
              <Search size={14} style={{ flexShrink: 0, color: "var(--text-4)" }} />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => { setQuery(e.target.value); onQuery?.(e.target.value); }}
                placeholder={searchPlaceholder}
                className="w-full bg-transparent text-sm outline-none"
                style={{ color: "var(--text-1)" }}
              />
            </div>
          )}

          {/* Creatable row: seeds the parent's create flow with the current search
              text, then closes so a create modal can take over. Pinned under the
              search box (same offset the select-all uses). */}
          {creatable && createText != null && (
            <button
              type="button"
              onClick={() => { onCreate?.(query.trim()); setOpen(false); }}
              className="sticky w-full text-left px-3 py-2.5 text-sm font-semibold flex items-center gap-2 transition-colors"
              style={{
                top:          searchable ? 37 : 0,
                background:   "var(--bg-card)",
                borderBottom: "1px solid var(--border)",
                color:        "var(--brand-text, #C8973F)",
                zIndex:       2,
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "var(--bg-inner)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "var(--bg-card)"; }}
            >
              <Plus size={14} style={{ flexShrink: 0 }} />
              <span className="min-w-0 flex-1 truncate">
                {createText}
              </span>
            </button>
          )}

          {/* Multi mode: one tri-state select-all row pinned under the search box.
              Same geometry as an option row so the tick-boxes line up; ticking it
              selects everything, unticking clears. */}
          {multiple && !hideSelectAll && opts.length > 1 && (
            <button
              type="button"
              onClick={() => {
                markDraft();
                // With a search query active this adds the visible rows to the
                // selection rather than silently ticking hidden ones too.
                onChange(allPicked ? [] : [...new Set([...picked, ...shown.filter((o) => !o.disabled).map((o) => o.value)])]);
              }}
              className="sticky w-full text-left px-3 py-2.5 text-sm font-semibold flex items-center justify-between gap-3 transition-colors"
              style={{
                top:          searchable ? 37 : 0,
                background:   "var(--bg-card)",
                borderBottom: "1px solid var(--border)",
                color:        "var(--text-2)",
                zIndex:       1,
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "var(--bg-inner)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "var(--bg-card)"; }}
            >
              <span className="min-w-0 flex-1 truncate">
                {allPicked ? t("filter.deselectAll") : t("filter.selectAll")}
              </span>
              <Box state={allPicked ? "on" : picked.length ? "some" : "off"} />
            </button>
          )}

          {/* Optional placeholder row */}
          {placeholder && (
            <div
              className="px-3 py-2.5 text-sm"
              style={{ color: "var(--text-4)", borderBottom: "1px solid var(--border)" }}
            >
              {placeholder}
            </div>
          )}

          {searchable && shown.length === 0 && (
            <div className="px-4 py-4 text-sm text-center" style={{ color: searchEmpty ? "var(--text-3)" : "var(--text-4)" }}>
              {searchEmpty ?? "—"}
            </div>
          )}

          {shown.map((opt, i) => {
            const isSelected = isPicked(opt.value);
            const off = !!opt.disabled;
            return (
              <Fragment key={opt.value}>
              {opt.group && opt.group !== shown[i - 1]?.group && (
                <div className="px-3 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wider truncate"
                  style={{ color: "var(--text-3)", borderTop: i ? "1px solid var(--border)" : undefined }}>
                  {opt.group}
                </div>
              )}
              <button
                type="button"
                data-selected={isSelected}
                title={opt.title}
                disabled={off}
                aria-disabled={off || undefined}
                onClick={() => { if (!off) pick(opt.value); }}
                className={`w-full text-left px-3 py-2.5 text-sm flex items-center justify-between gap-3 transition-colors ${off ? "cursor-not-allowed" : ""}`}
                style={{
                  background: isSelected
                    ? "var(--brand-hover, rgba(200,151,63,.12))"
                    : "transparent",
                  // Multi rows say "picked" with the tick-box, so the label keeps
                  // its normal colour — gold-on-gold is unreadable at this size.
                  color: off
                    ? "var(--text-3)"
                    : isSelected && !multiple
                      ? "var(--brand-text, #C8973F)"
                      : "var(--text-1)",
                  opacity: off ? 0.6 : undefined,
                }}
                onMouseEnter={(e) => {
                  if (!isSelected && !off) e.currentTarget.style.background = "var(--bg-inner)";
                }}
                onMouseLeave={(e) => {
                  if (!isSelected) e.currentTarget.style.background = "transparent";
                }}
              >
                {/* min-w-0 lets the label actually shrink — without it the flex
                    item keeps its intrinsic width and shoves the tick-box off
                    the panel edge instead of ellipsising. */}
                <span className="leading-snug min-w-0 flex-1 truncate">{opt.label}</span>
                <span style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 8 }}>
                  {onRemove && opt.removable && (
                    <span
                      role="button"
                      tabIndex={0}
                      title={removeTitle}
                      onClick={(e) => { e.stopPropagation(); onRemove(opt); }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault(); e.stopPropagation(); onRemove(opt);
                        }
                      }}
                      style={{
                        display:        "flex",
                        alignItems:     "center",
                        justifyContent: "center",
                        width:          22,
                        height:         22,
                        borderRadius:   6,
                        color:          "var(--text-4)",
                        transition:     "all 0.1s",
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = "rgba(239,68,68,0.12)";
                        e.currentTarget.style.color = "#ef4444";
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = "transparent";
                        e.currentTarget.style.color = "var(--text-4)";
                      }}
                    >
                      <Trash2 size={13} />
                    </span>
                  )}
                  {/* square tick-box for multi-select, radio dot for single */}
                  <Box state={isSelected ? "on" : "off"} />
                </span>
              </button>
              </Fragment>
            );
          })}
        </div>,
        document.body,
      )
    : null;

  // ── render ──────────────────────────────────────────────────────────────────
  return (
    <div className={`relative ${className}`} style={style}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        onClick={toggle}
        className={`w-full flex items-center justify-between gap-2 rounded-lg text-left outline-none transition-colors ${triggerClassName}`}
        style={{
          background: "var(--bg-inner)",
          border:     `1px solid ${open ? "var(--brand)" : "var(--border-md)"}`,
          color:      (multiple ? picked.length > 0 : selectedOpt) ? "var(--text-1)" : "var(--text-4)",
          cursor:     disabled ? "not-allowed" : "pointer",
          opacity:    disabled ? 0.5 : 1,
        }}
      >
        <span className="truncate min-w-0">
          {multiple ? multiLabel : (selectedOpt?.short ?? selectedOpt?.label ?? placeholder ?? "—")}
        </span>
        <ChevronDown
          size={14}
          style={{
            flexShrink: 0,
            color:      "var(--text-4)",
            transform:  open ? "rotate(180deg)" : "rotate(0deg)",
            transition: "transform 0.15s ease",
          }}
        />
      </button>

      {dropdown}
    </div>
  );
}
