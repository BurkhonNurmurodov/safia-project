/**
 * THE spreadsheet cell of the platform — a typed quantity a person edits in a
 * table (`QtyCell`, the <td> itself) or on a phone card (`QtyField`). Moved
 * out of `pages/Production.jsx` unchanged (2026-11-30) so «Nuqsonlar»
 * (`pages/Defects.jsx`) types its counts the way «Zagruzka fayli» types ПЛАН.
 */
import { useEffect, useRef, useState } from "react";
import { Pencil } from "lucide-react";

const fmt = (v, d = 1) =>
  v === null || v === undefined || Number.isNaN(v) ? "—" : Number(v).toLocaleString("ru-RU", { maximumFractionDigits: d });

// ── editable qty cells (ПЛАН / Факт) — Excel-style: the CELL is the editor ───
// Grid coordinates live in the DOM, not in React state: every editable cell tags
// itself with its column key and row index, so sorting, filtering or hiding a
// column can never leave a stale coordinate behind. `qCells` reads them back in
// document order.
const qCells = (el) => Array.from(el.closest("table")?.querySelectorAll("[data-qcol]") ?? []);
// Tab walks them in reading order — …, ПЛАН, Факт, next row's ПЛАН.
const stepCell = (el, delta) => { const all = qCells(el); all[all.indexOf(el) + delta]?.focus(); };
// Enter and the arrows keep the column and move by row (clamped, never wrapped).
const moveCell = (el, dCol, dRow) => {
  const all = qCells(el);
  const cols = [...new Set(all.map((n) => n.dataset.qcol))];
  const col = cols[Math.min(cols.length - 1, Math.max(0, cols.indexOf(el.dataset.qcol) + dCol))];
  const row = Number(el.dataset.qrow) + dRow;
  all.find((n) => n.dataset.qcol === col && Number(n.dataset.qrow) === row)?.focus();
};

// It works like a spreadsheet (the operator, 2026-11-24: «not first click edit
// it or smth else — like a spreadsheet»): ONE click or tap opens the cell with
// its whole value selected, so whatever is typed replaces it. Enter commits and
// drops to the cell below, Tab steps right, ↑ ↓ commit and move by row, ← →
// move once the caret is at the edge, Escape cancels. A cell reached by the
// keys is SELECTED (gold ring): typing a digit opens it on that digit, Enter /
// F2 open it on its value, Delete clears it. Pasting a block copied from Excel
// (tabs and new lines) fills the grid from this cell right and down — each
// cell saved, and undone, on its own.
// What a typed quantity means: «+20» adds 20 to what the cell holds, «50+20»
// sums as typed, a blank clears (null). `undefined` = not a number — nothing
// is saved. ONE reading for the table's cell and the phone card's field.
const parseQty = (draft, value) => {
  const raw = String(draft ?? "").trim();
  const parts = raw.replace(/,/g, ".").split("+");
  if (parts[0].trim() === "") parts[0] = String(value ?? 0);
  const num = raw === "" ? null : parts.reduce((s, p) => s + Number(p), 0);
  return raw !== "" && Number.isNaN(num) ? undefined : num;
};

// A copied spreadsheet block → rows of cells; one bare value is NOT a block.
const pastedGrid = (text) => {
  const rows = String(text ?? "").replace(/\r/g, "").replace(/\n+$/, "").split("\n");
  if (rows.length === 1 && !rows[0].includes("\t")) return null;
  return rows.map((line) => line.split("\t"));
};
// Fill the grid from `el`: column by column right, row by row down. A cell the
// block reaches that is not editable (a closed day, another column) is skipped.
const pasteGrid = (el, grid) => {
  const all = qCells(el);
  const cols = [...new Set(all.map((n) => n.dataset.qcol))];
  const c0 = cols.indexOf(el.dataset.qcol);
  const r0 = Number(el.dataset.qrow);
  grid.forEach((line, dr) => line.forEach((v, dc) => {
    const col = cols[c0 + dc];
    if (col === undefined) return;
    const cell = all.find((n) => n.dataset.qcol === col && Number(n.dataset.qrow) === r0 + dr);
    cell?._qsave?.(v.trim().replace(/\s/g, ""));
  }));
};

// `text` makes it a WORDS cell (the «Faza» column): what is typed is saved as
// typed, trimmed — no sums, no number parsing — and a blank clears it.
export function QtyCell({ col, row, value, onSave, readOnly = false, title, warn = false, decimals = 0, text = false, className = "", mark = null }) {
  const read = (raw, v) => (text ? String(raw ?? "").trim() : parseQty(raw, v));
  const same = (num, v) => (text ? num === String(v ?? "").trim() : num === (v ?? null));
  const show = (v) => (text ? (v == null || v === "" ? "—" : v) : fmt(v, decimals));
  const tdRef = useRef(null);
  const [editing, setEditing] = useState(false);
  const [sel, setSel] = useState(false);
  const [draft, setDraft] = useState("");
  const closed = useRef(false);   // this edit already committed or cancelled
  const grab = useRef(false);     // open the editor with its whole value selected
  const nav = useRef(null);       // where focus goes once the editor unmounts

  // What a pasted block writes into this cell — read at paste time, so it is
  // never a stale value or handler from an earlier render.
  const live = useRef({});
  live.current = { value, onSave };
  useEffect(() => {
    const el = tdRef.current;
    if (!el) return undefined;
    el._qsave = (raw) => {
      const { value: v, onSave: save } = live.current;
      const num = read(raw, v);
      if (num !== undefined && !same(num, v)) save(num);
    };
    return () => { delete el._qsave; };
  }, [readOnly]);

  // `seed` = the character that opened the editor — typing over a selected cell
  // replaces its contents, as in Excel. Opened without one (a click, Enter,
  // F2), the editor shows the value with all of it selected: the next key
  // replaces it, a click inside places the caret.
  const start = (seed) => {
    if (editing) return;
    closed.current = false;
    grab.current = seed === undefined;
    setDraft(seed ?? (value === null || value === undefined ? "" : String(value)));
    setEditing(true);
  };
  // `where` is where focus goes next — nothing means "leave focus alone", which
  // is what a blur needs: the click that closed this editor has its own target.
  const finish = (save, where) => {
    if (closed.current) return;
    closed.current = true;
    nav.current = where ?? null;
    setEditing(false);
    if (!save) return;
    // «+20» adds 20 to what the cell holds; «50+20» sums as typed.
    const num = read(draft, value);
    if (num === undefined) return;
    if (!same(num, value)) onSave(num);
  };

  // Focus moves only once the editor has actually unmounted — doing it inside the
  // key handler hands focus back to <body> the moment the input goes away.
  useEffect(() => {
    if (editing || !tdRef.current) return;
    const next = nav.current;
    nav.current = null;
    // No target = the editor was closed by a blur, and focus went wherever the
    // click that closed it landed. Removing a FOCUSED input fires no focusout of
    // its own, so the ring is re-read off the DOM rather than trusted to an
    // event that may never come.
    if (!next) { setSel(document.activeElement === tdRef.current); return; }
    if (next.step) stepCell(tdRef.current, next.step);
    else if (next.d) moveCell(tdRef.current, next.d[0], next.d[1]);
    else tdRef.current.focus();
  }, [editing]);

  // Keys on the SELECTED cell (the editor has its own handler below).
  const onKeyDown = (e) => {
    if (editing) return;
    const k = e.key;
    if (k === "Enter" || k === "F2") { e.preventDefault(); start(); }
    else if (k === "Delete" || k === "Backspace") { e.preventDefault(); if (value != null && value !== "") onSave(text ? "" : null); }
    else if (k === "Tab") { e.preventDefault(); stepCell(e.currentTarget, e.shiftKey ? -1 : 1); }
    else if (k === "ArrowDown") { e.preventDefault(); moveCell(e.currentTarget, 0, 1); }
    else if (k === "ArrowUp") { e.preventDefault(); moveCell(e.currentTarget, 0, -1); }
    else if (k === "ArrowRight") { e.preventDefault(); moveCell(e.currentTarget, 1, 0); }
    else if (k === "ArrowLeft") { e.preventDefault(); moveCell(e.currentTarget, -1, 0); }
    else if (k.length === 1 && (text ? k !== " " : /[\d.,+-]/.test(k)) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); start(k); }
  };

  // A selected cell takes a paste too: one value is that cell's, a block fills
  // the grid from it.
  const onCellPaste = (e) => {
    if (editing) return;
    const pasted = e.clipboardData?.getData("text/plain");
    if (!pasted) return;
    e.preventDefault();
    const grid = pastedGrid(pasted);
    if (grid) pasteGrid(e.currentTarget, grid);
    else e.currentTarget._qsave?.(text ? pasted.trim() : pasted.trim().replace(/\s/g, ""));
  };

  // A day the unit has signed off on is read-only, and it renders as an ORDINARY
  // cell: no grid coordinates, no cursor, no tab stop. Leaving the affordances
  // on a cell whose save the API refuses teaches the operator that editing here
  // silently does nothing.
  if (readOnly) {
    return (
      <td title={title || undefined} className={`px-3 py-2 text-center tabular-nums ${className}`} style={{ color: warn ? "#ef4444" : "var(--text-1)" }}>
        {show(value)}{mark}
      </td>
    );
  }

  // The caret sits at an edge of the editor (or the whole value is selected,
  // as it is on opening) — ← / → then leave the cell instead of moving inside.
  const atEdge = (input, dir) => {
    const { selectionStart: a, selectionEnd: b, value: v } = input;
    if (a === 0 && b === v.length) return true;
    return a === b && (dir < 0 ? a === 0 : a === v.length);
  };

  return (
    <td
      ref={tdRef}
      tabIndex={0}
      data-qcol={col}
      data-qrow={row}
      title={title || undefined}
      onKeyDown={onKeyDown}
      onPaste={onCellPaste}
      // The cell's OWN focus only. React's onFocus/onBlur are focusin/focusout,
      // which bubble — unguarded, the editor's focus marked the cell selected and
      // its unmount fired no focusout to unmark it.
      onFocus={(e) => { if (e.target === e.currentTarget) setSel(true); }}
      onBlur={(e) => { if (e.target === e.currentTarget) setSel(false); }}
      onClick={(e) => {
        e.stopPropagation();          // never toggles the row's action strip
        start();
      }}
      className={`qty-cell px-3 py-2 text-center relative select-none outline-none ${className}`}
      style={{
        cursor: "text",
        touchAction: "manipulation",  // a quick second tap never zooms the page
        boxShadow: sel && !editing ? "inset 0 0 0 2px var(--brand)" : undefined,
      }}
    >
      {/* A typed value is displayed as ANY REGULAR CELL — no colour, no weight,
          no dot. What the operator entered IS the figure for that day. */}
      <span className="tabular-nums"
        style={{ color: warn ? "#ef4444" : "var(--text-1)", fontWeight: warn ? 700 : undefined }}>
        {show(value)}
      </span>{mark}
      {/* the editor covers the cell's whole box — inset-0 resolves against the
          td's padding box, so the table's own grid lines stay visible around it */}
      {editing && (
        <input
          autoFocus
          value={draft}
          inputMode={text ? "text" : "decimal"}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => { if (grab.current) e.target.select(); }}
          onBlur={() => finish(true)}
          onClick={(e) => e.stopPropagation()}
          onPaste={(e) => {
            const grid = pastedGrid(e.clipboardData?.getData("text/plain"));
            if (!grid) return;          // one value — the input takes it as typed
            e.preventDefault();
            const el = tdRef.current;
            finish(false, {});
            pasteGrid(el, grid);
          }}
          onKeyDown={(e) => {
            const k = e.key;
            if (k === "Enter") { e.preventDefault(); finish(true, { d: [0, e.shiftKey ? -1 : 1] }); }
            else if (k === "Tab") { e.preventDefault(); finish(true, { step: e.shiftKey ? -1 : 1 }); }
            else if (k === "Escape") { e.preventDefault(); finish(false, {}); }
            else if (k === "ArrowDown") { e.preventDefault(); finish(true, { d: [0, 1] }); }
            else if (k === "ArrowUp") { e.preventDefault(); finish(true, { d: [0, -1] }); }
            else if (k === "ArrowRight" && atEdge(e.currentTarget, 1)) { e.preventDefault(); finish(true, { d: [1, 0] }); }
            else if (k === "ArrowLeft" && atEdge(e.currentTarget, -1)) { e.preventDefault(); finish(true, { d: [-1, 0] }); }
          }}
          className={`absolute inset-0 w-full h-full text-center text-xs px-2 outline-none tabular-nums ${className}`}
          style={{ background: "var(--bg-card)", border: "2px solid var(--brand)", borderRadius: 4, color: "var(--text-1)" }}
        />
      )}
    </td>
  );
}

// ── a quantity on a phone card (the positions list below md) ─────────────────
// The table's QtyCell is a spreadsheet cell — a <td> opened by a second tap.
// On a card it is a labelled 44px field: ONE tap opens the number keyboard on
// the whole value, Enter or leaving the field saves through the very same
// `onSave` (and `parseQty`), Escape puts it back. A closed day draws the
// figure alone, like the table's read-only cell.
export function QtyField({ label, value, onSave, readOnly = false, aria, decimals = 0 }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const closed = useRef(false);
  const open = () => {
    if (readOnly || editing) return;
    closed.current = false;
    setDraft(value === null || value === undefined ? "" : String(value));
    setEditing(true);
  };
  const finish = (save) => {
    if (closed.current) return;
    closed.current = true;
    setEditing(false);
    if (!save) return;
    const num = parseQty(draft, value);
    if (num === undefined) return;
    if (num !== (value ?? null)) onSave(num);
  };
  const box = "w-full min-h-[44px] rounded-lg px-2.5 text-base tabular-nums text-left";
  return (
    <label className="flex flex-col gap-1 min-w-0">
      {label != null && <span className="text-xs font-medium" style={{ color: "var(--text-3)" }}>{label}</span>}
      {editing ? (
        <input
          autoFocus
          value={draft}
          inputMode="decimal"
          aria-label={aria}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => e.target.select()}
          onBlur={() => finish(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); finish(true); }
            else if (e.key === "Escape") { e.preventDefault(); finish(false); }
          }}
          className={`${box} outline-none`}
          style={{ background: "var(--bg-card)", border: "2px solid var(--brand)", color: "var(--text-1)" }}
        />
      ) : readOnly ? (
        <span className={`${box} flex items-center`} style={{ color: "var(--text-1)" }}>{fmt(value, decimals)}</span>
      ) : (
        <button
          type="button"
          onClick={open}
          aria-label={aria}
          className={`${box} flex items-center justify-between gap-1`}
          style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-1)" }}
        >
          <span>{fmt(value, decimals)}</span>
          <Pencil size={13} aria-hidden="true" style={{ color: "var(--text-4)" }} />
        </button>
      )}
    </label>
  );
}
