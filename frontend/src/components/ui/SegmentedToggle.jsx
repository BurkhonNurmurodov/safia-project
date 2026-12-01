import { useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * SegmentedToggle — THE template for the app's inline "pill" toggles
 * (min/hrs, P·A·P−A, workload/headcount/idle, theme switch, shift, view
 * switch, …).
 *
 * Recessed-track pill look: a RECESSED track (--bg-inner + a subtle border)
 * holds the segments with a small inset; the SELECTED segment is a brand-gold
 * (--brand) pill with a white --on-brand label; the rest are transparent with muted
 * --text-3 labels. No divider lines. This is ALSO the style for page-level
 * "view tabs" (Production view switch, Staff Workers/Requests) — same
 * component, not a hand-rolled copy. Never hand-roll this bar — use this so
 * every toggle shares the app's button height. Outer heights mirror Button:
 *   size="md" (default) → 38px  (= Button md / toolbar baseline)
 *   size="sm"           → 30px  (= Button sm)
 *   size="lg"           → 52px  — a phone's page-level view tabs, where the
 *                         toggle IS the navigation: each SEGMENT is the 44px
 *                         touch target (the track's inset is not tappable);
 *                         toolbars keep md
 *
 * THE TRACK CAN NEVER OVERFLOW ITS CONTAINER. Labels are `whitespace-nowrap`,
 * so an option set that is wider than the box it sits in used to run straight
 * out of it — a `fill` toggle's segments are `flex-1`, but a flex item's
 * automatic minimum size is its CONTENT width, so they refuse to shrink and
 * push the track past the edge (a three-option «Ҳаммаси · Смена 1 · Смена 2»
 * inside a 240px filter dropdown), and a shrink-wrapped toolbar toggle had no
 * width cap at all. Either way the last label was clipped by whatever ancestor
 * was `overflow-hidden` and the surface around it grew a stray horizontal
 * scrollbar. So the track is ALWAYS a horizontal scroller capped at its
 * container: it shrink-wraps exactly as before while the options fit (`max-w-full`
 * and `overflow-x-auto` cost nothing then), and once they do not it scrolls,
 * scrolls the SELECTED segment into view, and fades whichever edge still has
 * content off-screen. This is deliberately NOT opt-in: it was, and 105 of the
 * 123 call sites had not opted in — the ones inside a narrow dropdown or a
 * phone toolbar least of all.
 *
 * Never wrap this in your own `overflow-x-auto` div: a bare wrapper hides the
 * scrollbar without replacing the affordance and leaves the selected segment
 * off-screen, at which point nothing looks selected and the user cannot tell
 * where they are.
 *
 * THE PILL SLIDES. The selected fill is ONE element (`.seg-ind`, index.css)
 * laid under the labels and moved to the chosen segment, so a change of value
 * is seen travelling from where it was to where it is — not a fill vanishing
 * in one place and appearing in another. It is measured from the selected
 * button after every render and whenever the track or a label resizes, and it
 * only GLIDES when the value changed: a resize or a label growing re-seats it
 * at once. Until it has a measurement — the first frame, a toggle mounted
 * inside something hidden — the selected segment carries its own fill, as it
 * always did, so a segment is never selected and unmarked.
 *
 * Props:
 *   value     – the currently selected option value (compared with ===)
 *   onChange  – (value) => void, called with the clicked option's value
 *   options   – array of either [value, label] tuples or
 *               { value, label, title, disabled } objects. `label` may be a
 *               string or a node (e.g. an icon for icon-only segments).
 *               An object may also carry `activeBg` / `activeFg`: the colours
 *               its pill takes WHEN SELECTED instead of brand gold — for a
 *               set whose options are verdicts (Pass / No pass), where the
 *               chosen one must read as a status at a glance. Unselected
 *               segments look the same as everywhere else. `idleFg` tints an
 *               UNSELECTED segment's label (the verdicts read green / red
 *               before either is picked, rather than as a greyed-out pair).
 *   size      – "md" (default) | "sm" | "lg"
 *   fill      – when true, the track spans its container full-width and every
 *               segment grows to an equal share (flex-1). Use for form-panel
 *               fields (stacked in a flex column) so the pill fills the row
 *               instead of leaving dead track space on the right. Toolbars
 *               leave this off so the toggle shrink-wraps to its labels.
 *   asTabs    – give the track tablist/tab semantics with aria-selected and
 *               arrow-key navigation, for when the toggle switches VIEWS rather
 *               than setting a value. (Plain toggles get aria-pressed instead.)
 *   ariaLabel – accessible name for the group/tablist
 *   className – extra classes for the OUTER box (widths / shrink / margins
 *               only) — never the track's own skin.
 */
export default function SegmentedToggle({
  value,
  onChange,
  options = [],
  size = "md",
  fill = false,
  asTabs = false,
  ariaLabel,
  className = "",
}) {
  // A 4px track inset gives the selected pill a little breathing room from the
  // track border on every side; with the segment padding below the OUTER height
  // lands exactly on Button md 38px / Button sm 30px so toggles align with the
  // rest of the toolbar controls.
  const seg = size === "sm" ? "px-2.5 py-[2px] text-xs"
    : size === "lg" ? "px-4 py-[12px] text-sm"
    : "px-3 py-[6px] text-xs";
  const items = options.map((o) =>
    Array.isArray(o) ? { value: o[0], label: o[1], title: o[2] } : o
  );

  const trackRef = useRef(null);
  const activeRef = useRef(null);
  const btnRefs = useRef([]);
  const [edges, setEdges] = useState({ start: false, end: false });
  // The sliding pill: where the selected segment sits inside the track, or
  // null while that cannot be measured. `anim` is whether to glide there.
  const [ind, setInd] = useState(null);
  const lastValue = useRef(value);

  const syncEdges = () => {
    const el = trackRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setEdges({ start: el.scrollLeft > 2, end: el.scrollLeft < max - 2 });
  };

  // Keep the selected segment visible. Deliberately manual scrollLeft rather
  // than scrollIntoView: the latter also scrolls ANCESTORS, so on mount it
  // yanks the whole page down to the toggle.
  //
  // Clear of the FADE, not merely of the edge: the fades below are 32px wide,
  // so a segment parked 12px from the edge sat half under one and read as
  // clipped — the state the scroller exists to prevent.
  const revealActive = () => {
    const track = trackRef.current;
    const btn = activeRef.current;
    if (!track || !btn || track.scrollWidth <= track.clientWidth) return;
    const pad = 36;
    const bLeft = btn.offsetLeft;
    const bRight = bLeft + btn.offsetWidth;
    const vLeft = track.scrollLeft;
    const vRight = vLeft + track.clientWidth;
    if (bLeft < vLeft + pad) track.scrollLeft = Math.max(0, bLeft - pad);
    else if (bRight > vRight - pad) track.scrollLeft = bRight - track.clientWidth + pad;
  };
  useLayoutEffect(() => {
    revealActive();
    syncEdges();
  }, [value, items.length]);

  // Seat the pill on the selected segment. offsetLeft/Top are measured from
  // the track (it is `relative`) and ignore its scroll, and the pill is the
  // track's own child — so it scrolls with the segments and needs no maths.
  const syncInd = (glide) => {
    const btn = activeRef.current;
    const w = btn?.offsetWidth;
    const h = btn?.offsetHeight;
    const next = btn?.isConnected && w && h ? { x: btn.offsetLeft, y: btn.offsetTop, w, h } : null;
    setInd((cur) => {
      if (!next) return null;
      if (cur && cur.x === next.x && cur.y === next.y && cur.w === next.w && cur.h === next.h) return cur;
      // Glide only from a pill that was already seated, and only for a
      // change of value — never for a resize, a font swap or a label that grew.
      return { ...next, anim: Boolean(glide && cur) };
    });
  };
  // Every render: a label can change with no change of value or count.
  useLayoutEffect(() => {
    const changed = lastValue.current !== value;
    lastValue.current = value;
    // A value no option holds (a date picked beside its quick picks) selects
    // nothing: without this the pill stayed on the segment that was last active.
    if (!items.some((o) => o.value === value)) activeRef.current = null;
    syncInd(changed);
  });

  useEffect(() => {
    syncEdges();
    const el = trackRef.current;
    if (!el) return undefined;
    const onScroll = () => syncEdges();
    el.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    // The box a toggle sits in can change width without the WINDOW changing —
    // a filter dropdown opening, a card resizing, a modal switching tabs — and
    // the fades have to follow, or an overflowing track shows no hint that it
    // scrolls until the next resize.
    //
    // The SEGMENTS are watched too. Labels grow after mount — a count badge
    // arriving with its query («AI tekshiruvi 5571»), the web font swapping
    // in — and every segment before the selected one pushes it further right
    // with nothing re-running the reveal above, so a tab opened from a saved
    // state landed half off-screen behind the fade.
    let ro;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => { revealActive(); syncEdges(); syncInd(false); });
      ro.observe(el);
      for (const b of btnRefs.current) if (b) ro.observe(b);
    }
    return () => {
      el.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      ro?.disconnect();
    };
  }, [items.length]);

  const enabledIdx = items.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);
  const activeItem = items.find((o) => o.value === value);

  const onKeyDown = (e) => {
    if (!asTabs) return;
    const cur = items.findIndex((o) => o.value === value);
    const pos = enabledIdx.indexOf(cur);
    let next = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = enabledIdx[(pos + 1) % enabledIdx.length];
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = enabledIdx[(pos - 1 + enabledIdx.length) % enabledIdx.length];
    else if (e.key === "Home") next = enabledIdx[0];
    else if (e.key === "End") next = enabledIdx[enabledIdx.length - 1];
    if (next == null || next === cur) return;
    e.preventDefault();
    onChange?.(items[next].value);
    btnRefs.current[next]?.focus();
  };

  return (
    <div
      className={`relative ${
        // The fades are positioned against THIS box, so it has to be the width
        // of the track and not of the row: a block wrapper would park the end
        // fade at the far edge of the page while the track ended mid-row.
        // `fill` keeps the full-width block the track itself used to be, so a
        // toggle in a form column still fills its row.
        fill ? "w-full" : "inline-flex max-w-full min-w-0 align-top"
      } ${className}`}
    >
      <div
        ref={trackRef}
        role={asTabs ? "tablist" : "group"}
        aria-label={ariaLabel}
        onKeyDown={onKeyDown}
        // min-w-0 is what lets the track shrink below its content inside the
        // inline-flex wrapper above — without it the flex item keeps its
        // max-content width and overflows instead of scrolling.
        className={`relative ${fill ? "flex w-full" : "inline-flex max-w-full"} min-w-0 overflow-x-auto no-scrollbar items-center gap-1 rounded-xl p-[4px]`}
        style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}
      >
        {ind && (
          <span
            aria-hidden="true"
            className="seg-ind rounded-lg"
            style={{
              width: ind.w,
              height: ind.h,
              transform: `translate(${ind.x}px, ${ind.y}px)`,
              background: activeItem?.activeBg || "var(--brand)",
              ...(ind.anim ? null : { transition: "none" }),
            }}
          />
        )}
        {items.map((o, i) => {
          const active = value === o.value;
          return (
            <button
              key={String(o.value)}
              ref={(el) => {
                btnRefs.current[i] = el;
                if (active) activeRef.current = el;
              }}
              type="button"
              role={asTabs ? "tab" : undefined}
              aria-selected={asTabs ? active : undefined}
              aria-pressed={asTabs ? undefined : active}
              // Roving tabindex: one stop for the whole tablist, arrows move within.
              // With no tab selected (a view picked elsewhere, the «API» page's
              // endpoint picker) the first enabled one keeps the stop.
              tabIndex={asTabs ? (active || (!activeItem && i === enabledIdx[0]) ? 0 : -1) : undefined}
              title={o.title}
              disabled={o.disabled}
              onClick={() => !o.disabled && onChange?.(o.value)}
              // `flex-1` keeps the equal shares `fill` promises WHILE the labels
              // fit; a flex item's automatic minimum size then floors each
              // segment at its own text, so a set that does not fit overflows
              // the scroller instead of being squeezed into unreadable slivers.
              // `relative z-[1]`: the label rides over the pill. `seg-btn`
              // (index.css) times the label's colour to the pill's journey: a
              // label turns white as its ground arrives and lets go of white
              // as it leaves — white on the bare track is unreadable on the
              // light theme.
              className={`seg-btn ${fill ? "flex-1" : "flex-shrink-0"} relative z-[1] inline-flex items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap ${seg}`}
              style={
                active
                  ? { background: ind ? "transparent" : (o.activeBg || "var(--brand)"), color: o.activeFg || "var(--on-brand)", fontWeight: 600 }
                  : { background: "transparent", color: o.idleFg || "var(--text-3)", opacity: o.disabled ? 0.45 : 1 }
              }
            >
              {o.label}
            </button>
          );
        })}
      </div>
      {/* Edge fades stand in for the scrollbar the track hides — without them an
          overflowing set of options gives no hint that more exist off-screen. */}
      {edges.start && (
        <div
          className="pointer-events-none absolute inset-y-0 left-0 w-8 rounded-l-xl"
          style={{ background: "linear-gradient(to right, var(--bg-inner), transparent)" }}
        />
      )}
      {edges.end && (
        <div
          className="pointer-events-none absolute inset-y-0 right-0 w-8 rounded-r-xl"
          style={{ background: "linear-gradient(to left, var(--bg-inner), transparent)" }}
        />
      )}
    </div>
  );
}
