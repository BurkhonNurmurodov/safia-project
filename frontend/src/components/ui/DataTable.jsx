import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, ChevronsUpDown } from "lucide-react";

// What the enclosing TableCard tells its header cells. A `pageScroll` table
// scrolls with Layout's <main>, whose padding a `top: 0` sticky cell would
// stop short of — the header then hangs `--main-pad` below the screen edge
// with rows sliding past above it. Every Th offsets itself from here, so no
// caller has to remember the rule (Kelish draws its own cells and its own
// offset).
const TableCtx = createContext({ pageScroll: false });
const STICK_TO_MAIN = { top: "calc(var(--main-pad, 0px) * -1)" };

/**
 * Canonical data-table kit — THE template for every generic data table,
 * styled after the Production «Позиции» table:
 *   rounded-2xl card · SectionHead (icon + uppercase title + right slot)
 *   · optional toolbar row · scrollable body (max-h 70vh) · sticky bg-inner
 *   header cells with sort chevrons · vertical column separators · bordered
 *   rows with bg-inner hover · px-3 py-2 cells · tabular-nums for numbers.
 *
 * Unique visualisation tables (fleet heatmap, comparison/difference tables,
 * stat matrices) keep their own layouts — this kit is for generic lists.
 *
 * Composition:
 *   <TableCard icon={Boxes} title={t("…")} right={<count/>} toolbar={<SearchInput/>}>
 *     <thead><tr><Th label=… k="col" sort={sort} onSort={onSort} /></tr></thead>
 *     <tbody>…rows with <td className="px-3 py-2 …">…</tbody>
 *   </TableCard>
 */

// Uppercase card/section header — icon + title (optional lowercase subtitle
// under it) on the left, free slot on the right.
// `size="lg"` titles a whole card rather than labelling a table — a sentence-
// case title with the subtitle under it (the chat card on the appeal page, the
// «Muhokama» design). The default is the small uppercase label every table has.
// `onToggle` makes the head FOLD its card (2026-11-14, «Rahbariyat vazifalari»):
// the icon, title and subtitle become ONE button with a turning chevron and
// `aria-expanded={open}`, stretched to the head's full height for the tap; the
// `right` slot stays outside it, so its own buttons are never nested in it.
// The card decides what folding hides — the head only reports the press.
// It never DIPS (`press-none`): every button shrinks 3% while held, and on a
// button the width of the card that pulled its edges ~12px in, so a press on
// the chevron ended outside it and the browser dropped the click (2026-11-15,
// «this button is not working properly»). It answers with a wash instead, and
// its focus ring is drawn INSIDE it — the card clips anything outside
// (`.sec-fold` in index.css).
// `flush` drops the rule under the head and gives it the roomier 52px band —
// for a card whose rows each carry their own top rule (the «Tibbiy ko'rik»
// app's cards), where a rule under the head would double the first one.
export function SectionHead({ icon: Icon, title, subtitle, right, size = "sm", color, open, onToggle, flush = false }) {
  const lg = size === "lg";
  const ident = `flex ${color && !subtitle ? "items-center" : "items-start"} min-w-0 ${lg ? "gap-3" : "gap-2"}`;
  const Wrap = onToggle ? "button" : "div";
  const wrapProps = onToggle
    ? {
        type: "button",
        onClick: onToggle,
        "aria-expanded": !!open,
        className: `${ident} sec-fold press-none flex-1 self-stretch text-left -mx-2 px-2 ${lg ? "-my-3.5 sm:-my-4 py-3.5 sm:py-4" : "-my-2.5 py-2.5"}`,
      }
    : { className: ident };
  return (
    <div className={`flex items-center justify-between gap-2 flex-wrap ${lg ? "px-3 sm:px-6 py-3.5 sm:py-4" : flush ? "px-5 min-h-[52px] py-2" : "px-4 py-2.5"}`}
      style={flush ? undefined : { borderBottom: "1px solid var(--border)" }}>
      {/* The icon sits on the TITLE's line, whatever the subtitle under it
          does — centred on the whole block, a subtitle that wraps left it
          beside the subtitle instead. */}
      <Wrap {...wrapProps}>
        {onToggle && (
          <ChevronDown size={lg ? 18 : 15} aria-hidden="true" className={`flex-shrink-0 ${color && !subtitle ? "" : lg ? "mt-0.5" : "mt-1"}`}
            style={{ color: "var(--text-3)", transform: open ? "rotate(180deg)" : "none", transition: "transform .15s" }} />
        )}
        {/* `color` (a hex) seats the icon in a soft tint chip of that hue — a
            section with an identity of its own (the profile page's cards). */}
        {Icon && (color ? (
          <span className={`grid place-items-center flex-shrink-0 ${lg ? "w-9 h-9 rounded-xl" : "w-6 h-6 rounded-md"}`}
                style={{ background: `${color}1f`, color }}>
            <Icon size={lg ? 18 : 13} strokeWidth={2} />
          </span>
        ) : (
          <Icon size={lg ? 22 : 14} strokeWidth={lg ? 1.8 : 2} className={`flex-shrink-0 ${lg ? "-mt-0.5" : "mt-px"}`} style={{ color: "var(--brand-text)" }} />
        ))}
        <div className="min-w-0">
          <div className={lg ? "text-[15px] font-semibold leading-tight" : "text-xs font-semibold uppercase tracking-wider"}
            style={{ color: lg ? "var(--text-1)" : "var(--text-3)" }}>{title}</div>
          {subtitle && (
            <div className={lg ? "text-xs mt-0.5" : "text-[11px] mt-0.5"}
              style={{ color: lg ? "var(--text-2)" : "var(--text-3)" }}>{subtitle}</div>
          )}
        </div>
      </Wrap>
      {right}
    </div>
  );
}

// The sort a header click leads to — THREE states, ending with none: a new
// column starts at `first` ("asc" unless given), a second click flips it, a
// third takes the sort off (null) and the table returns to its own order
// (2026-12-18, the operator: a header clicked «no matter what» never came back
// unsorted). `onSort = (k) => setSort((s) => nextSort(s, k))`.
export function nextSort(sort, k, first = "asc") {
  if (sort?.key !== k) return { key: k, dir: first };
  if (sort.dir === first) return { key: k, dir: first === "asc" ? "desc" : "asc" };
  return null;
}

// Sort direction indicator for header cells.
export function SortIcon({ active, dir }) {
  if (!active) return <ChevronsUpDown size={12} style={{ opacity: 0.3 }} />;
  const Icon = dir === "asc" ? ChevronUp : ChevronDown;
  return <Icon size={12} style={{ color: "var(--brand-text)" }} />;
}

/**
 * Canonical header cell: sticky, bg-inner, sortable when `k` + `onSort` given.
 *   label / icon – header content
 *   k / sort / onSort – column key + {key, dir} state + toggle callback
 *                       (`nextSort` above is the asc → desc → none cycle)
 *   align  – "left" (default) | "center" | "right"
 *   hint   – tooltip text (title attribute)
 *   cls    – extra classes (e.g. responsive "hidden sm:table-cell")
 *   colSpan / alsoActive – one header over several lanes, sorted while any is
 */
export function Th({ label, icon: Icon, k, sort, onSort, align = "left", hint, cls = "", filter, colSpan, alsoActive = false }) {
  const { pageScroll } = useContext(TableCtx);
  const sortable = !!(k && onSort);
  // `colSpan` heads several lanes with ONE header (the shift board's «Sifat
  // nazorati %» over its «soch bilan» / «sochsiz» pair); `alsoActive` marks it
  // sorted while a lane under it — sorted by a control inside `label` — is.
  const active = sortable && (sort?.key === k || alsoActive);
  const alignCls = align === "center" ? "text-center" : align === "right" ? "text-right" : "text-left";
  const justify = align === "center" ? "justify-center" : align === "right" ? "justify-end" : "";
  return (
    <th
      title={hint}
      colSpan={colSpan}
      onClick={sortable ? () => onSort(k) : undefined}
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      className={`sticky top-0 z-10 px-3 py-2.5 font-semibold select-none whitespace-nowrap transition-colors ${sortable ? "cursor-pointer hover:bg-[var(--bg-accent)]" : ""} ${alignCls} ${cls}`}
      style={{ background: "var(--bg-inner)", color: "var(--text-3)", ...(pageScroll ? STICK_TO_MAIN : null) }}
    >
      <span className={`inline-flex items-center gap-1 ${justify}`}>
        {Icon && <Icon size={12} style={{ color: "var(--brand-text)" }} />}
        {label}
        {/* `sort` is null on a table nobody has sorted yet (Verifix's raw
            registers keep the order Verifix sent): no dir to read then. */}
        {sortable && <SortIcon active={active} dir={sort?.dir} />}
        {/* Optional per-column filter funnel (Google-Sheets style). Its own click
            must not fall through to the header's sort toggle. */}
        {filter && (
          <span className="inline-flex" onClick={(e) => e.stopPropagation()}>{filter}</span>
        )}
      </span>
    </th>
  );
}

/**
 * Card + header + toolbar + scrollable canonical table.
 *   icon / title / right – SectionHead (omitted when no title)
 *   headSize  – SectionHead size: "sm" (default, the uppercase table label) or
 *               "lg" when the card IS the page's subject and its subtitle
 *               carries something the reader must see (15px title, 12px line)
 *   color     – the SectionHead icon's tint chip hue (a card with an identity of its own)
 *   toolbar   – row under the header (search + filters), px-4 py-3, bordered
 *   maxHeight – scroll container cap (default "70vh")
 *   wrap      – allow cell text to wrap (default false = whitespace-nowrap)
 *   fixed     – table-layout:fixed so column widths come from the header
 *               (set each column's width via its Th `cls`, e.g. "w-[20%]"),
 *               NOT row content — keeps columns from re-sizing when rows are
 *               filtered/sorted. Give overflow-prone cells wrap/truncate.
 *   minWidth  – floor for the table's width (px number or CSS length). Pair it
 *               with `fixed` on wide tables: percentage columns resolve against
 *               max(container, minWidth), so narrow screens scroll horizontally
 *               instead of squeezing every column to nothing.
 *   hover     – row hover highlight (default true)
 *   mobile    – optional stacked-card list for phones: when given, the table
 *               renders from `sm:` up only and this node takes its place
 *               below `sm:` (same scroll cap)
 *   mobileMaxHeight – the phone list's own cap ("none" lets it grow with the
 *               page: a list whose rows open in place must not become a box
 *               scrolled inside the page). Defaults to `maxHeight`.
 *   mobileUntil – "sm" (default), "md", "lg" or "xl": the width BELOW which `mobile`
 *               replaces the table. "md" is the phone line the leader screens
 *               are designed to (2026-11-20) — a 700px phone in landscape gets
 *               the cards too; md+ always shows the table. "lg" for a fixed
 *               table that needs a laptop's width beside the pinned sidebar
 *               («Hub vazifalari», 2026-12-10).
 *   mobileCards – render the `mobile` node OUTSIDE the card as a stack of
 *               standalone cards (each child styles itself as a card); the
 *               card keeps only the header/toolbar on phones and the stack
 *               scrolls with the page instead of an inner scroll cap
 *   pageScroll – the table scrolls WITH the page instead of inside a scroller
 *               of its own (no `maxHeight` cap, the card clips with
 *               `overflow: clip`, which is not a scroll container). A phone
 *               then scrolls one thing, not a box inside a box. Sticky header
 *               / footer cells stick to Layout's <main> and must offset by its
 *               padding: `top` / `bottom: calc(var(--main-pad) * -1)`. Only
 *               for a table that fits its card's width (it never scrolls
 *               sideways). `"fit"` is for one that does not always: it page-
 *               scrolls while the table fits, and in a narrower card scrolls
 *               sideways only (the header then goes with the rows) — never a
 *               second vertical scrollbar, on the phone list either.
 *   footer    – bordered row UNDER the table for actions over the whole list
 *               (add / remove rows, a selection's bulk bar). It sits outside
 *               the scroll cap, so it stays in view however long the list is.
 *   head      – a node drawn IN PLACE of the SectionHead: the card's own
 *               header row when the card is an accordion (one per cell on
 *               /kelish). It owns its border against the table under it.
 *   collapsed – the card with its head only — no toolbar, table or footer. The
 *               head stays the same node either way, so the accordion's toggle
 *               keeps focus when it opens or shuts the card.
 *   scrollRef – a ref (object or callback) handed the table's own scroller:
 *               its clientWidth is the part of the card on screen. The
 *               /leaders-kpi ranking sizes its columns to it and pins an
 *               opened row's panel inside it while the table scrolls sideways.
 *   children  – <colgroup>? + <thead> + <tbody>
 */
const PAGE_SCROLL = { pageScroll: true };
const NO_PAGE_SCROLL = { pageScroll: false };

export default function TableCard({
  icon,
  color,
  title,
  subtitle,
  right,
  toolbar,
  maxHeight = "70vh",
  wrap = false,
  fixed = false,
  minWidth,
  hover = true,
  mobile,
  mobileCards = false,
  mobileMaxHeight,
  footer,
  headSize = "sm",
  pageScroll: scrollMode = false,
  head,
  collapsed = false,
  scrollRef,
  mobileUntil = "sm",
  className = "",
  children,
}) {
  const detached = mobile != null && mobileCards;
  // Whole class names, so Tailwind sees them: where the table shows, where the cards do.
  const showAt = { md: "hidden md:block", lg: "hidden lg:block", xl: "hidden xl:block" }[mobileUntil] ?? "hidden sm:block";
  const hideAt = { md: "md:hidden", lg: "lg:hidden", xl: "xl:hidden" }[mobileUntil] ?? "sm:hidden";
  // The visible width of the table, as `--tc-vw` on the card (its scroller is
  // exactly as wide, and the variable is inherited), so an `EmptyRow` centres
  // its message in the part of the table on screen — a colSpan cell is as wide
  // as the TABLE, and on a phone a «nothing found» centred in an 841px table
  // sat past the screen's right edge (audit T1).
  const cardRef = useRef(null);
  useEffect(() => {
    const el = cardRef.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const set = () => el.style.setProperty("--tc-vw", `${el.clientWidth}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fit = scrollMode === "fit";
  const tableRef = useRef(null);
  const [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    const table = tableRef.current;
    if (!fit || !table) return undefined;
    const box = table.parentElement;
    const measure = () => setFits(table.offsetWidth <= box.clientWidth + 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(table);
    ro.observe(box);
    return () => ro.disconnect();
  }, [fit, collapsed]);
  const pageScroll = fit ? fits : scrollMode;
  const card = (
    <div ref={cardRef} className={`rounded-2xl ${pageScroll ? "overflow-clip" : "overflow-hidden"} ${detached ? "" : className}`} style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      {head ?? (title != null && <SectionHead icon={icon} color={color} title={title} subtitle={subtitle} right={right} size={headSize} />)}
      {!collapsed && toolbar && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-3" style={{ borderBottom: "1px solid var(--border)" }}>
          {toolbar}
        </div>
      )}
      {!collapsed && <div ref={scrollRef} className={`${pageScroll ? "" : "overflow-auto"}${mobile != null ? ` ${showAt}` : ""}`} style={pageScroll || fit ? undefined : { maxHeight }}>
        <table
          ref={tableRef}
          className={`w-full text-xs ${fixed ? "table-fixed" : ""} ${wrap ? "" : "whitespace-nowrap"} [&_th:not(:last-child)]:border-r [&_td:not(:last-child)]:border-r [&_th]:border-[var(--border)] [&_td]:border-[var(--border)] [&_tbody_tr]:border-t [&_tbody_tr]:border-[var(--border)] ${hover ? "[&_tbody_tr:hover]:bg-[var(--bg-inner)]" : ""}`}
          style={{ color: "var(--text-1)", ...(minWidth ? { minWidth } : {}) }}
        >
          <TableCtx.Provider value={pageScroll ? PAGE_SCROLL : NO_PAGE_SCROLL}>{children}</TableCtx.Provider>
        </table>
      </div>}
      {!collapsed && mobile != null && !mobileCards && (
        <div className={`${hideAt} overflow-y-auto`} style={{ maxHeight: mobileMaxHeight ?? (fit ? "none" : maxHeight) }}>
          {mobile}
        </div>
      )}
      {!collapsed && footer && (
        <div className="flex flex-wrap items-center gap-2 px-4 py-3" style={{ borderTop: "1px solid var(--border)" }}>
          {footer}
        </div>
      )}
    </div>
  );
  if (!detached) return card;
  return (
    <div className={className}>
      {card}
      {!collapsed && <div className={`${hideAt} mt-3 space-y-3`}>{mobile}</div>}
    </div>
  );
}

/**
 * The «nothing here» row of a TableCard table — ONE cell across every column
 * whose content is centred in the part of the table ON SCREEN (`--tc-vw`, set
 * by TableCard), not in the table's full width: a wide table on a phone put a
 * centred «Mos vazifa topilmadi» past the right edge (2026-11-20, audit T1).
 *   colSpan – the table's column count
 *   className – the cell's padding (default "py-10")
 */
export function EmptyRow({ colSpan, className = "py-10", children }) {
  return (
    <tr>
      <td colSpan={colSpan} className={className} style={{ whiteSpace: "normal" }}>
        <div className="sticky left-0 flex justify-center px-4"
          style={{ width: "var(--tc-vw, 100%)", maxWidth: "100%" }}>
          <div className="min-w-0 max-w-full text-center">{children}</div>
        </div>
      </td>
    </tr>
  );
}
