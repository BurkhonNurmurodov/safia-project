import { useState, useMemo, useRef, useEffect, useCallback, Fragment } from "react";
import { createPortal } from "react-dom";
import useLeaveRef from "../hooks/useLeaveRef";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import ReactApexChart from "react-apexcharts";
import {
  Plus, Pencil, Trash2, AlertTriangle, Loader2, ClipboardList, ChevronDown,
  Check, Eye, CalendarClock, UserRound, UserCheck, ShieldCheck, FileText,
  CircleDot, Clock, Hourglass, Gauge, TrendingUp, PieChart, Timer, Layers,
  ArrowUp, ArrowDown, ArrowRight, ArrowLeftRight, History, LayoutGrid, Tag,
  MessageSquare, Hash, FileSpreadsheet, Presentation
} from "lucide-react";
import Layout from "../components/layout/Layout";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import StyledSelect from "../components/ui/StyledSelect";
import DateRangePicker, { ALL_TIME_FROM } from "../components/ui/DateRangePicker";
import Modal from "../components/ui/Modal";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import Button from "../components/ui/Button";
import Field from "../components/ui/FormField";
import SearchInput from "../components/ui/SearchInput";
import TableCard, { Th, SectionHead } from "../components/ui/DataTable";
import Pagination from "../components/ui/Pagination";
import CommentsModal, { CommentsButton } from "../components/ui/CommentsModal";
import ColumnsPicker from "../components/ui/ColumnsPicker";
import { FilterPanel, OptsFilter, RngFilter } from "../components/ui/ColumnFilter";
import { SkeletonBlock, SkeletonChart } from "../components/ui/Skeleton";
import CellLink from "../components/ui/CellLink";
import { useToast } from "../components/ui/Toast";
import {
  LEVEL_COLOR, LevelChip, InsightCard, Metric, Subject, ChartCard, Chart, NoChart,
  Empty, StackLegend, RankedList, useRowFit,
} from "../components/ui/AnalysisBoard";
import api from "../utils/api";
import { exportXlsx } from "../utils/exportXlsx";
import { useAuth } from "../context/AuthContext";
import { useCapabilities } from "../hooks/useCapabilities";
import { useLang } from "../context/LangContext";
import { useTranslit } from "../utils/transliterate";
import { useChartTheme } from "../hooks/useChartTheme";
import { usePersistentState } from "../hooks/usePersistentState";
import { useUrlScope } from "../hooks/useUrlScope";
import { useOpenParam } from "../hooks/useOpenParam";
import { dayParam, idsParam, listParam, shiftParam } from "../utils/scopeLinks";
import { useFactorySection } from "../components/ui/FactorySelect";
import { useFactory, inFactory } from "../context/FactoryContext";
import { padChartFrom } from "../utils/chartRange";
import { bucketTrend, bucketTick, bucketTitle } from "../utils/trendBuckets";
import { CATEGORIES, CATEGORY_COLOR, CATEGORY_ICON } from "../utils/concernCategories";
import { shortPerson } from "../utils/personName";
import { cellLabel } from "../utils/cellName";
import ActionMenu from "../components/ui/ActionMenu";
import useIsMobile from "../hooks/useIsMobile";
import useLeaderPhone from "../hooks/useLeaderPhone";
import { phoneText, phoneDay } from "./concernsPhoneText";

const STATUSES = ["todo", "doing", "done"];

// Department categories, their identity hues and their icons all come from
// utils/concernCategories — the ONE definition, shared with /cell-concerns.

// Escalation chain, bottom → top. A concern OPENS at "supervisor" and moves one
// step at a time by whoever can't solve it (see the uplift/send-back actions);
// the level column shows who currently holds it. "leader" is the bottom step and
// a send-back destination only — nothing is created there, but a supervisor can
// hand a concern down to its leader, who then holds it like any other level.
const LEVELS = ["leader", "supervisor", "shift-manager", "top-manager"];

// responsible_name names ONE picked person per row — every path that lands a
// concern on a step (create, uplift, send-back, admin retarget) requires the
// holder. Only rows written before the shift-manager picker became mandatory
// can still fall back to a comma-joined pair, hence the split.
const splitResponsible = (s) => (s || "").split(",").map((x) => x.trim()).filter(Boolean);

// Compact person label: `utils/personName.js#shortPerson`, the platform's ONE
// rule — the SURNAME down to an initial and the given name in full
// ("Xidirova Zebo Ravshan qizi" → "X. Zebo"). This page used to spell the rule
// itself, the other way round ("Z. Xidirova"), which is how the concerns
// register came to name one person differently from every other table on the
// platform — the plant knows its leaders by their given name, so the half this
// page spelled out was the half nobody uses. Only ever a DISPLAY form: search,
// sort and every filter list still run on the full name.

// Bucket key for a row that names nobody (only legacy rows can). It is a real
// key, not a blank, because a blank is what the aggregator skips — and a row
// with no holder is a gap somebody has to close, not a row to drop off the
// board.
const NO_RESP = "__none__";

// status → traffic-light tint from the admin-panel palette. Not-started stays
// neutral grey on purpose (a project exists but no process yet):
// todo grey · doing yellow · done green (overdue red lives in the charts).
const STATUS_COLOR = { todo: "#94a3b8", doing: "#eab308", done: "#22c55e" };

// Chart-only palette — same status language as the Kaizen page: red is the
// alarm hue for overdue, still-within-deadline "todo" stays the neutral grey.
const CHART_BRAND = "#C8973F";
const CHART_TODO = "#94a3b8";
const CHART_OVERDUE = "#ef4444";
// Opened/unresolved series in the multi-series bar charts — first generic
// category hue (red); gold never sits among category series.
const CHART_OPEN = "#ef4444";

// Localized ISO-date formatter (mirrors the Leaders page) — turns 2026-07-02
// into "2-iyul, 2026" / "2 июля 2026" / "2nd July, 2026" per the active lang.
const MONTHS = {
  en:      ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  ru:      ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"],
  uz:      ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"],
  uz_cyrl: ["январ", "феврал", "март", "апрел", "май", "июн", "июл", "август", "сентябр", "октябр", "ноябр", "декабр"],
};
// `withYear = false` drops the year — for a second date under a first one that
// already carries it.
const fmtDate = (iso, lang, withYear = true) => {
  if (!iso) return "";
  const [y, m, d] = String(iso).split(/[T ]/)[0].split("-").map(Number);
  if (!y || !m || !d) return iso;
  const mn = (MONTHS[lang] || MONTHS.uz)[m - 1];
  if (lang === "en" || lang === "ru") return withYear ? `${d} ${mn} ${y}` : `${d} ${mn}`;  // 2 July 2026 / 2 июля 2026
  return withYear ? `${d}-${mn}, ${y}` : `${d}-${mn}`;       // 2-iyul, 2026 / 2-июл, 2026
};

// The concern's register number — assigned by the backend in creation order and
// carried on the row, so it is the same number on every screen. `id` is the
// floor for a row written before the number existed (the backend serves the
// same fallback): an honest number beats a blank cell in a column whose whole
// job is to name the row.
const concernNo = (r) => r.seq ?? r.id;

// Register column catalog — the ONE source of order, labels and header icons for
// the concerns table. Cells are rendered by a per-key switch (`listCell` below),
// so the ColumnsPicker's hide/reorder comes for free.
const COLS = [
  // The concern's REGISTER NUMBER (`seq`, handed out by the backend in creation
  // order) — a property of the concern, not of the view: it survives every sort,
  // filter and period, so a row can be named to somebody looking at a different
  // screen. It therefore SORTS (that ordering is "oldest raised first", which
  // nothing else on the table offers — the date sort reads the day a concern
  // reached its current holder), and a filtered register shows gaps. It used to
  // be the row's position in the current view, which made the newest concern
  // "1" under the default date-desc sort and renumbered everything on a filter.
  { key: "num",        labelKey: "concerns.colNum",        icon: Hash,          align: "center", hintKey: "concerns.colNumHint" },
  // The day the concern reached whoever holds it now (see rowDay) — the header
  // says so, because the same column printed the filing day until 2026-09-28.
  { key: "date",       labelKey: "concerns.colDate",       icon: CalendarClock, hintKey: "concerns.colDateHint" },
  { key: "cell",       labelKey: "concerns.colCell",       icon: LayoutGrid },
  { key: "category",   labelKey: "concerns.colCategory",   icon: Tag },
  { key: "owner",      labelKey: "concerns.colOwner",      icon: UserRound },
  { key: "concern",    labelKey: "concerns.colConcern",    icon: FileText },
  { key: "status",     labelKey: "concerns.colStatus",     icon: CircleDot },
  { key: "level",      labelKey: "concerns.colLevel",      icon: Layers },
  // The STEP and the PERSON standing on it are two different facts — they sort
  // differently (chain order vs. name), they filter separately (Daraja and
  // Mas'ul are two sections in the panel), and a reader who only cares about
  // one of them can now hide the other. Stacking them in one cell also made
  // the holder a 10px footnote under a chip, which is not how the register
  // prints any other name.
  { key: "responsible", labelKey: "concerns.responsible",   icon: UserCheck },
  { key: "deadline",   labelKey: "concerns.colDeadline",   icon: Clock,         align: "center" },
  { key: "resolution", labelKey: "concerns.colResolution", icon: Timer,         align: "center" },
  { key: "comments",   labelKey: "concerns.colComments",   icon: MessageSquare, align: "center" },
];
// Per-profile pref key, and the column that can never be hidden — the concern
// text IS the row's identity, hiding it would leave anonymous rows.
const COL_PREF_KEY = "concerns.list.cols";
// Rows per register page — the table and the phone cards both draw one page.
const PAGE_SIZE = 50;
const LOCKED_COLS = new Set(["concern"]);

// Card chrome (mirrors Kaizen).
const cardStyle = { background: "var(--bg-card)", border: "1px solid var(--border)" };

// Inline, editable status pill. Renders the traffic-light badge as a trigger and
// opens a compact portal dropdown (portal ⇒ never clipped by the table's
// overflow) so the status can be changed straight from the column.
function StatusSelect({ status, label, statusLabel, saving, disabled, onChange, options = STATUSES }) {
  const [open, setOpen] = useState(false);
  const [dropStyle, setDropStyle] = useState({});
  const triggerRef = useRef(null);
  const listRef = useRef(null);
  const setList = useLeaveRef(listRef); // the list eases out when it closes
  const color = STATUS_COLOR[status] || "var(--text-3)";

  function computeDropStyle() {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return {};
    const vh = window.innerHeight;
    const spaceBelow = vh - rect.bottom - 8;
    const spaceAbove = rect.top - 8;
    const openUp = spaceBelow < 150 && spaceAbove > spaceBelow;
    return {
      position: "fixed",
      left: rect.left,
      minWidth: Math.max(rect.width, 140),
      zIndex: 9999,
      ...(openUp ? { bottom: vh - rect.top + 4 } : { top: rect.bottom + 4 }),
    };
  }

  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (!triggerRef.current?.contains(e.target) && !listRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); setOpen(false); } };
    const onScroll = () => setDropStyle(computeDropStyle());
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  function toggle() {
    if (saving || disabled) return;
    if (open) setOpen(false);
    else { setDropStyle(computeDropStyle()); setOpen(true); }
  }

  function pick(s) {
    setOpen(false);
    if (s !== status) onChange(s);
  }

  const dropdown = open
    ? createPortal(
        <div
          ref={setList}
          className="pop"
          data-side={dropStyle.bottom != null ? "top" : undefined}
          style={{
            ...dropStyle,
            background: "var(--bg-card)",
            border: "1px solid var(--border-md)",
            borderRadius: 10,
            boxShadow: "0 8px 32px rgba(0,0,0,0.35)",
            padding: 4,
          }}
        >
          {options.map((s) => {
            const c = STATUS_COLOR[s] || "var(--text-3)";
            const isSel = s === status;
            return (
              <button
                key={s}
                type="button"
                onClick={() => pick(s)}
                className="w-full text-left px-2 py-1.5 max-md:py-3 rounded-md text-xs max-md:text-sm flex items-center gap-2 transition-colors"
                style={{ background: isSel ? `${c}1f` : "transparent", color: "var(--text-1)" }}
                onMouseEnter={(e) => { if (!isSel) e.currentTarget.style.background = "var(--bg-inner)"; }}
                onMouseLeave={(e) => { if (!isSel) e.currentTarget.style.background = "transparent"; }}
              >
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: c, flexShrink: 0 }} />
                <span className="flex-1 whitespace-nowrap">{statusLabel(s)}</span>
                {isSel && <Check size={12} style={{ color: c, flexShrink: 0 }} />}
              </button>
            );
          })}
        </div>,
        document.body,
      )
    : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        className="relative inline-flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full whitespace-nowrap"
        style={{ background: `${color}24`, color, cursor: saving || disabled ? "default" : "pointer" }}
      >
        {/* A phone's finger gets 44px around the 28px pill (2026-11-20). */}
        <span aria-hidden="true" className="hidden max-md:block absolute -inset-y-2 -inset-x-1" />
        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
        {label}
        {saving
          ? <Loader2 size={12} className="animate-spin" />
          : !disabled && <ChevronDown size={12} style={{ opacity: 0.7 }} />}
      </button>
      {dropdown}
    </>
  );
}

// The same pill without its dropdown — for a surface that NAMES a status
// rather than changing it (the from → to line of the take-into-work prompt).
function StatusBadge({ status, label }) {
  const color = STATUS_COLOR[status] || "var(--text-3)";
  return (
    <span className="inline-flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full whitespace-nowrap"
          style={{ background: `${color}24`, color }}>
      <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
      {label}
    </span>
  );
}

// One side of a handover in the history timeline: the level step with the
// PERSON who sat on it underneath. The name is the whole point of the trail —
// a step reading "supervisor → shift-manager" answers "to whom?" for nobody.
// Steps taken before the names were recorded pass none and render the chip
// alone; an invented name is exactly what the trail exists to prevent.
function HandoverSide({ level, label, name }) {
  return (
    <span className="inline-flex flex-col items-start gap-0.5 min-w-0">
      <LevelChip level={level} label={label} />
      <span className="text-[10px] px-1 truncate max-w-[9rem]"
            style={{ color: name ? "var(--text-2)" : "var(--text-4)" }}>
        {name || "—"}
      </span>
    </span>
  );
}

// Category chip — a soft tinted pill with the department's identity hue (icon
// tint chip convention). Renders "—" plainly when a legacy row has no category.
function CategoryChip({ category, label }) {
  if (!category) return <span style={{ color: "var(--text-4)" }}>—</span>;
  const color = CATEGORY_COLOR[category] || "var(--text-3)";
  const Icon  = CATEGORY_ICON[category] || Tag;
  return (
    <span
      className="inline-flex items-center gap-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
      style={{ background: `${color}24`, color }}
    >
      <Icon size={11} strokeWidth={2.5} className="flex-shrink-0" />
      {label}
    </span>
  );
}

// Department icon in a soft tint square (mirrors ProjectIcon in Kaizen.jsx) —
// used next to the label in the category picker and the category filter.
function CategoryIconChip({ category, size = 24 }) {
  const color = CATEGORY_COLOR[category] || "var(--text-3)";
  const Icon  = CATEGORY_ICON[category] || Tag;
  return (
    <span
      className="grid place-items-center flex-shrink-0 rounded-md"
      style={{ width: size, height: size, background: `${color}21`, color }}
    >
      <Icon size={Math.round(size * 0.54)} strokeWidth={2.4} />
    </span>
  );
}

// Labelled fact on a mobile concern card — every value gets a caption so
// nobody has to guess which name is the leader and which is the brigadir.
function MobField({ label, children }) {
  return (
    <div className="min-w-0">
      <div className="text-xs uppercase tracking-wide font-semibold mb-0.5" style={{ color: "var(--text-3)" }}>
        {label}
      </div>
      <div className="text-xs break-words" style={{ color: "var(--text-1)" }}>{children}</div>
    </div>
  );
}

// Revealed-row action button (matches the Staff requests table's ActionBtn).
function ActionBtn({ icon: Icon, label, color, onClick }) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-opacity"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border-md)", color: color || "var(--text-2)" }}
    >
      <Icon size={12} /> {label}
    </button>
  );
}

// ── ranked responsible board ────────────────────────────────────────────────
// Concerns' reading of the shared ranked list (components/ui/AnalysisBoard):
// every holder is badged with the chain step they answer on — the same hue and
// silhouette the register's level column uses, so one name reads the same way
// on both surfaces. The un-named bucket answers on no step and keeps a neutral
// dash. Same component on the card and in the full-list modal, so the two can
// never drift into two different boards.
function ResponsibleList({ rows, max, parts, levelLabel, unit }) {
  const badge = (row) => (row.level ? (
    <LevelChip level={row.level} label={levelLabel(row.level)} />
  ) : (
    <span
      className="text-[10px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
      style={{ background: "var(--bg-inner)", color: "var(--text-4)" }}
    >
      —
    </span>
  ));
  return <RankedList rows={rows} max={max} parts={parts} unit={unit} badge={badge} />;
}

const todayIso = () => new Date().toISOString().slice(0, 10);

// Local calendar helpers for the period filter. String comparison over ISO dates
// avoids the UTC-vs-local midnight drift that Date-based range math is prone to.
const pad2 = (n) => String(n).padStart(2, "0");
const localTodayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const isoMinusDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};
const isoPlusDays = (iso, n) => isoMinusDays(iso, -n);
// Whole days from b to a (positive when a is later) — deadline countdowns.
const isoDiffDays = (a, b) =>
  Math.round((new Date(`${a}T00:00:00`) - new Date(`${b}T00:00:00`)) / 86400000);
// The viewer's own calendar day / clock of an ISO instant — the same clock
// fmtDateTime prints with. Module-level, so the sort memo can read them.
const isoDayOf = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? null : `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
};
const isoClockOf = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};
// A concern's DATE is the day it reached whoever holds it NOW: a concern handed
// to a shift-manager on the 25th is the 25th's to them, whenever a leader first
// filed it (it used to print the filing day on every row, and shift-managers
// read a concern two weeks old as one they had been sitting on for two weeks).
// The server publishes that moment (`received_at`) only once the concern has
// MOVED; until then it IS the filing, and the date stays the filing day
// (`entry_date`, which its creator may have picked). ONE definition — the date
// column, its sort, the peak-date card and the export all read it.
const rowDay = (r) => isoDayOf(r.received_at) || r.entry_date || null;
// …and the clock printed under it: the move, or the minute it was raised.
const rowStamp = (r) => r.received_at || r.created_at || null;
// What the register orders a row by: that date, then that clock.
const dateSortKey = (r) => `${rowDay(r) || ""} ${isoClockOf(rowStamp(r))}`;
// In the period when the concern was FILED inside it or REACHED ITS CURRENT
// HOLDER inside it. The second half is what a shift-manager was missing: keyed
// on the filing day alone, a concern escalated to them this week but filed the
// week before never appeared in their default 7-day view at all. The first half
// keeps every row a period showed before — a concern does not leave the week it
// was filed in for having been handed on since.
const inPeriod = (r, from, to) => {
  if (!from && !to) return true;
  const hit = (d) => !!d && (!from || d >= from) && (!to || d <= to);
  return hit(r.entry_date) || hit(isoDayOf(r.received_at));
};
// Overdue on the register = still open and past its due day (the due day itself
// is not yet overdue). `due_date` is resolved by the SERVER (routers/concerns
// _due) because the count has two anchors: the day the receiver took the
// concern into work, or — for a deadline its creator typed before 2026-09-23 —
// the filing day. ONE predicate for the deadline cell, the charts, the mobile
// card and the Excel export, so no view can mark a row another does not.
const rowOverdue = (r) =>
  r.status !== "done" && !!r.due_date && r.due_date < localTodayIso();
// The receiver's deadline, in days — the same bounds the endpoint enforces
// (concerns.MAX_DEADLINE_DAYS). "" while the box is empty.
const MAX_DEADLINE_DAYS = 365;
const clampDays = (v) => {
  const s = String(v ?? "").trim();
  if (s === "") return "";
  const n = Math.floor(Number(s));
  return Number.isFinite(n) ? String(Math.min(MAX_DEADLINE_DAYS, Math.max(0, n))) : "";
};
const emptyForm = () => ({
  id: null,
  leader_name: "",          // display-only, kept for legacy rows shown on edit
  cell_code: "",            // the production cell the concern is about (required)
  category: "",             // department bucket (required)
  concern_text: "",
  status: "todo",
  // The deadline belongs to the RECEIVER: it is never asked on create, and on
  // edit only the holder (can_set_status) sees it, while the concern is in
  // work. `was_status` is the status the row carried when the modal opened —
  // the flip INTO doing is what demands one. `deadline_from` is the day an
  // existing deadline counts from (see dueFrom below).
  deadline_days: "",
  deadline_from: "",
  orig_deadline: "",        // the row's own value, restored whenever the field hides
  was_status: "todo",
  entry_date: todayIso(),
  completion_date: "",
  // The closing note, composed only when this save CLOSES the concern (it is
  // posted to the thread, never stored on the row). `was_done` is the status
  // the row carried when the modal opened — an already-closed row is not asked
  // again, because editing it changes nothing about how it was closed.
  solution: "",
  was_done: false,
  can_set_status: false,    // edit form: may this viewer change the status?
  // New-concern target (see createLevel): admins pick the level (+ shift), the
  // chosen holder is a shift-manager or top-manager profile id.
  level: "shift-manager",
  shift: "",                     // admin, shift-manager level: 1 | 2
  shift_manager_profile_id: null,
  top_manager_profile_id: null,
});

// A stored multi-select pick, read defensively — localStorage may hold anything.
const asList = (v) => (Array.isArray(v) ? v : []);

// A link that opens this page on one brigadir's unit (utils/scopeLinks.js
// `concernsLink` — the «Smena hisoboti» board's «Ochiq xavotirlar» cell: level
// brigadir, statuses «to do» + «in work», «Barcha vaqt», because the count it
// was pressed on has no period). It clears every filter it does not name, so
// the register holds exactly the rows that count was made of. Read by
// `useUrlScope`.
//
// «Hisobotlar»'s «Xavotirlar» figure opens it over a MONTH (`concernsSpanLink`,
// 2026-11-20): `from` + `to` with no `unit` — the report's own `units` and
// `shift` where it is narrowed — every level and status, on whichever view
// the reader last used.
const readLinkScope = (q) => {
  const unit = Number(q.get("unit"));
  const one = q.has("unit") && Number.isInteger(unit) && unit > 0;
  const span = dayParam(q, "from") && dayParam(q, "to");
  if (!one && !span) return null;
  const units = idsParam(q, "units");
  return {
    concerns_date_from: dayParam(q, "from"),
    concerns_date_to: dayParam(q, "to"),
    concerns_sup_sel: one ? [String(unit)] : units ? units.map(String) : null,
    concerns_level_sel: listParam(q, "level", LEVELS),
    concerns_status_sel: listParam(q, "status", STATUSES),
    concerns_search: null,
    concerns_shift: one ? null : shiftParam(q),
    concerns_cell_sel: null,
    concerns_owner_sel: null,
    concerns_resp_sel: null,
    concerns_category_sel: null,
    concerns_deadline_min: null,
    concerns_deadline_max: null,
    concerns_only_my_level: null,
    ...(one ? { concerns_view: "list" } : {}),
  };
};

export default function Concerns() {
  const { auth } = useAuth();
  const { t, lang } = useLang();
  const { tl, tx } = useTranslit();
  const { chartTheme, labelColor, legendColor, gridColor, tooltipTheme } = useChartTheme();
  const qc = useQueryClient();
  const { factory } = useFactory();
  // Plant switcher as a FilterPanel section (null on single-plant installs,
  // an inert chip for locked viewers).
  const factorySection = useFactorySection();

  // Role-scoped access (the backend enforces the same scopes). Each role raises
  // a concern to the step above it: leader → supervisor, supervisor →
  // shift-manager, shift-manager → top-manager; admins pick the level. Only the
  // responsible holder at a concern's current level may change its status.
  const role = auth?.role;
  const { adminOn } = useCapabilities();
  // An admin's powers here (the weekly deck, every row): an admin or the
  // page's admin grant (backend page_admin "concerns").
  const pageAdmin = role === "admin" || adminOn("concerns");
  // Files a NEW concern the way an admin does (picks the level): an admin, or
  // a grantee whose own role has no step in the chain — the backend's
  // `_files_as_admin`. A brigadir or shift manager holding the grant still
  // files through their own step.
  const isAdmin = role === "admin" || (adminOn("concerns") && !["leader", "supervisor", "shift-manager"].includes(role));
  const isSupervisor = role === "supervisor";
  const isShiftManager = role === "shift-manager";
  const readOnly = role === "top-manager" && !isAdmin;
  // Where a NEW concern this viewer creates lands: each role raises it to the
  // step above them; admins choose between shift-manager and top-manager.
  const createLevel = isAdmin ? null : isSupervisor ? "shift-manager" : isShiftManager ? "top-manager" : "supervisor";

  const statusLabel = (s) => t(`concerns.status.${s}`);
  const levelLabel = (l) => t(`concerns.level.${l}`);
  // Below md (2026-11-20, the leader-phone redesign): the register's cards
  // replace the table, Excel and the deck move into the bar's ⋮, a card opens
  // its concern and offers the rest behind its own ⋮. A leader's phone drops
  // the three insight cards and every fact that only repeats the leader
  // (their own name, «Daraja: Lider» on a concern that is with them). md and
  // up is unchanged.
  const phone = useIsMobile(768);
  const leaderPhone = useLeaderPhone();
  const P = phoneText(lang);
  const fold = (x) => tl(x || "").toLowerCase().replace(/[^\p{L}]/gu, "");
  const myName = fold(auth?.full_name);
  const isMe = (name) => leaderPhone && !!myName && fold(name) === myName;
  const categoryLabel = (c) => (c ? t(`concerns.category.${c}`) : "");
  // Owner-column position (= the creator's role). Chain roles + leader reuse
  // the level labels; admin has its own key.
  const roleLabel = (r) => (r === "admin" ? t("concerns.roleAdmin") : t(`concerns.level.${r}`));

  // Chain roles get the "my level only" toggle; admin is outside the chain and
  // slices by level via the Filtrlar multi-select instead. Leaders are a chain
  // role again — theirs narrows to the concerns handed down to them.
  const myLevel = LEVELS.includes(role) ? role : null;

  // Elapsed time for the "O'tgan vaqt" column — counted from the moment the
  // concern reached the level it sits on NOW (`level_since`), not from the day
  // it was raised: every up/down move restarts the clock, so a level is only
  // ever measured on the time it actually held the row. A concern that never
  // moved has no stamp and falls back to created_at, the same instant. Done
  // concerns show the tracked span the backend computed on the same basis;
  // still-open ones count up to now. Legacy done rows without a done_at stay
  // blank. (entry_date and its deadline are untouched — those carry the
  // concern's whole life.)
  const heldSince = (r) => r.level_since || r.created_at;
  const resolutionMinutes = (r) => {
    if (r.resolution_minutes != null) return r.resolution_minutes;
    const since = heldSince(r);
    if (r.status !== "done" && since) {
      return Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 60000));
    }
    return null;
  };

  // Days / hours / minutes span, dropping any leading zero units. Day and hour
  // units are full words, minutes stay short (e.g. "56 daq", "1 soat 41 daq",
  // "3 kun 22 soat"). Minutes are always shown when nothing larger is present
  // so a value never renders empty.
  const fmtResolution = (mins) => {
    if (mins == null) return "—";
    const days = Math.floor(mins / 1440);
    const hrs = Math.floor((mins % 1440) / 60);
    const rem = mins % 60;
    const parts = [];
    if (days) parts.push(`${days} ${t("general.unitDay")}`);
    if (hrs) parts.push(`${hrs} ${t("general.unitHour")}`);
    if (rem || parts.length === 0) parts.push(`${rem} ${t("general.unitMin")}`);
    return parts.join(" ");
  };

  // Top filter bar (mirrors the Leaders page): period + brigadir + leader.
  // Period is a concrete date range picked with the same control as Leaders
  // (presets + calendar popover); defaults to the last 7 days.
  // Before every persisted filter below: a scope link writes them first.
  useUrlScope(readLinkScope);
  const [startDate, setStartDate] = usePersistentState("concerns_date_from", () => isoMinusDays(localTodayIso(), 6));
  const [endDate, setEndDate] = usePersistentState("concerns_date_to", () => localTodayIso());
  const [search, setSearch] = usePersistentState("concerns_search", "");
  // The org chain on the top bar — shift → brigadir → cell, each level scoping
  // the next (client-side, like the period). Shift and brigadir are hidden for
  // single-unit viewers: a supervisor or leader only ever sees their own rows,
  // (a shift-manager picks a shift like an admin). Brigadir and cell are
  // multi-selects whose stored picks are RAW — every reader goes through the
  // effective `supSel` / `cellSel` below. (The old single brigadir pick lived
  // under `concerns_supervisor` as a string; a new key, so it is never read as
  // an array.)
  const [fShift, setFShift] = usePersistentState("concerns_shift", null);  // null = all | 1 | 2
  const [fSups, setFSups] = usePersistentState("concerns_sup_sel", []);    // [] = all | [String(manager_id)]
  const [fCells, setFCells] = usePersistentState("concerns_cell_sel", []); // [] = all | [cell_code]
  // A shift-manager reaches every shift and plant since 2026-11-04.
  const canFilterShift = pageAdmin || role === "top-manager" || role === "shift-manager";
  const canFilterSup = canFilterShift;

  // Table-level filters, consolidated behind the "Filtrlar" button (mirrors the
  // Production/Staff tables) — status + owner multi-selects, deadline-day range.
  const [statusSel, setStatusSel] = usePersistentState("concerns_status_sel", []);       // [] = all statuses
  const [ownerSel, setOwnerSel] = usePersistentState("concerns_owner_sel", []);          // [] = all owners
  const [levelSel, setLevelSel] = usePersistentState("concerns_level_sel", []);          // [] = all levels
  const [respSel, setRespSel] = usePersistentState("concerns_resp_sel", []);             // [] = all responsible holders
  const [categorySel, setCategorySel] = usePersistentState("concerns_category_sel", []); // [] = all categories
  const [deadlineMin, setDeadlineMin] = usePersistentState("concerns_deadline_min", "");
  const [deadlineMax, setDeadlineMax] = usePersistentState("concerns_deadline_max", "");
  const [onlyMyLevel, setOnlyMyLevel] = usePersistentState("concerns_only_my_level", false); // toolbar toggle (chain roles), default OFF
  const [sort, setSort] = usePersistentState("concerns_sort", { key: null, dir: "asc" });    // table column sort

  const [expandedId, setExpandedId] = useState(null);   // row whose action bar is open
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm());
  const [formError, setFormError] = useState("");
  // Cell-picker brigadir filter (form-local, never sent — it only narrows the
  // cell list to one supervisor's cells). "" = every cell in scope.
  const [cellSupervisor, setCellSupervisor] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(null);

  // Escalation UI: the uplift/send-back modal ({ row, direction }) with its
  // mandatory reason (+ top-manager pick on the last up-step), and the
  // per-concern history modal.
  const [escalate, setEscalate] = useState(null);       // { row, direction: "up"|"down" } | null
  const [escReason, setEscReason] = useState("");
  const [escTop, setEscTop] = useState(null);           // top-manager profile_id (up from shift-manager)
  const [escSM, setEscSM] = useState(null);             // shift-manager profile_id (up from supervisor)
  const [escError, setEscError] = useState("");
  const [historyRow, setHistoryRow] = useState(null);   // row whose escalation trail is open
  const [viewRow, setViewRow] = useState(null);         // row open in the read-only detail modal
  const [commentsRow, setCommentsRow] = useState(null); // row whose comment thread is open
  // Inline "done" needs a resolution note first — this holds the row whose pill
  // was flipped to done until the note is entered.
  const [resolveRow, setResolveRow] = useState(null);
  const [resolveNote, setResolveNote] = useState("");
  const [resolveError, setResolveError] = useState("");
  // …and inline "doing" needs a DEADLINE first: taking a concern into work is
  // the moment its receiver says how many days they need (the creator no
  // longer sets one). Holds the row whose pill was flipped until it is given.
  const [startRow, setStartRow] = useState(null);
  const [startDays, setStartDays] = useState("");
  const [startError, setStartError] = useState("");

  // A new concern is raised to the step above the creator; the holder at that
  // step is named on the form (supervisor/admin → a shift-manager, shift-manager
  // /admin → a top-manager). formLevel is the level being created.
  const formLevel = isAdmin ? form.level : createLevel;
  const formNeedsSM = modalOpen && !form.id && formLevel === "shift-manager";
  const formNeedsTop = modalOpen && !form.id && formLevel === "top-manager";
  // The brigadir step of the cell cascade stays locked until the concern's
  // target holder is named above it (shift → smena menejeri → brigadir → cell).
  // Editing an existing concern has no target step, so it is always unlocked.
  const targetPicked = !!form.id || (
    formLevel === "shift-manager" ? !!form.shift_manager_profile_id
      : formLevel === "top-manager" ? !!form.top_manager_profile_id
      : true
  );
  // The deadline field: the HOLDER's (can_set_status), and only while the
  // concern is in work. Taking it into work — or giving it a first deadline —
  // counts from today; moving one already running keeps its start, exactly as
  // the endpoint stamps `deadline_from`. The hint names the resulting day, so
  // the number is never left to be added up by hand.
  const deadlineEditable = !!form.id && form.status === "doing" && form.can_set_status;
  const formStarting = form.status === "doing" && form.was_status !== "doing";
  const formDueFrom = formStarting || form.orig_deadline === ""
    ? localTodayIso() : (form.deadline_from || form.entry_date);
  const formDueHint = form.deadline_days === ""
    ? t("concerns.deadlineAsk")
    : formDueFrom === localTodayIso()
      ? t("concerns.dueFromToday").replace("{date}", fmtDate(isoPlusDays(formDueFrom, Number(form.deadline_days)), lang))
      : t("concerns.dueFromDay")
          .replace("{from}", fmtDate(formDueFrom, lang))
          .replace("{date}", fmtDate(isoPlusDays(formDueFrom, Number(form.deadline_days)), lang));
  // The inline prompt always starts the count today.
  const startDueHint = startDays === ""
    ? t("concerns.deadlineAsk")
    : t("concerns.dueFromToday").replace("{date}", fmtDate(isoPlusDays(localTodayIso(), Number(startDays)), lang));

  // Escalation up-steps that must name the receiving holder.
  const escLvl = escalate ? (escalate.row.level || "supervisor") : null;
  const needsSMPick = escalate?.direction === "up" && escLvl === "supervisor";       // → shift-manager
  const needsTopPick = escalate?.direction === "up" && escLvl === "shift-manager";   // → top-manager

  // Shift-manager targets: admins narrow by the shift they picked; supervisors
  // are backend-pinned to their own shift. Fetched only when a step needs them.
  const smShiftParam = isAdmin && !form.id && form.shift ? `?shift=${form.shift}` : "";
  const { data: shiftManagers = [] } = useQuery({
    queryKey: ["concern-shift-managers", smShiftParam || "scoped"],
    queryFn: () => api.get(`/api/concerns/shift-managers${smShiftParam}`).then((r) => r.data),
    enabled: needsSMPick || (formNeedsSM && (!isAdmin || !!form.shift)),
  });
  // Top-manager targets — fetched only when that step's modal is open.
  const { data: topManagers = [] } = useQuery({
    queryKey: ["concern-top-managers"],
    queryFn: () => api.get("/api/concerns/top-managers").then((r) => r.data),
    enabled: needsTopPick || formNeedsTop,
  });
  // Cell picker source — every production cell in the caller's scope with the
  // leader(s) assigned to it. Fetched only while the create/edit modal is open.
  const { data: cells = [] } = useQuery({
    queryKey: ["concern-cells"],
    queryFn: () => api.get("/api/concerns/cells").then((r) => r.data),
    enabled: modalOpen && !readOnly,
  });
  // Cells (and therefore brigadirs) belong to a shift: once the form names the
  // shift the concern is raised for, only that shift's units are in play.
  const shiftCells = useMemo(() => (
    form.shift ? cells.filter((c) => c.supervisor_shift === Number(form.shift)) : cells
  ), [cells, form.shift]);

  // When the scope has exactly one cell (e.g. a leader logging for their own
  // cell), pre-select it so they don't have to open the picker at all.
  useEffect(() => {
    if (modalOpen && !form.id && !form.cell_code && shiftCells.length === 1) {
      setForm((f) => ({ ...f, cell_code: shiftCells[0].cell }));
    }
  }, [modalOpen, form.id, form.cell_code, shiftCells]);

  // Brigadir pre-filter for the cell picker: the full cell list is long (100+),
  // so viewers whose scope spans several units first pick the supervisor and
  // the cell picker collapses to that unit's cells. "" = every cell in scope.
  const supervisorOptions = useMemo(() => {
    const seen = new Map();
    shiftCells.forEach((c) => {
      if (c.supervisor_id && !seen.has(c.supervisor_id)) seen.set(c.supervisor_id, c.supervisor || "");
    });
    return [...seen.entries()]
      .map(([id, name]) => ({ value: String(id), label: tl(name) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [shiftCells, tl]);
  const cellSupOptions = [{ value: "", label: t("concerns.allSupervisors") }, ...supervisorOptions];
  const shownCells = cellSupervisor
    ? shiftCells.filter((c) => String(c.supervisor_id) === cellSupervisor)
    : shiftCells;
  const cellOptions = shownCells.map((c) => ({
    value: c.cell,
    label: c.leader ? `${c.cell} · ${tl(c.leader)}` : c.cell,
  }));

  // Concern list ─────────────────────────────────────────────────────────────
  // The backend returns only the caller's scope (admin/top-manager: all,
  // shift-manager: their shift, supervisor: their unit, leader: own rows);
  // every filter below slices those rows locally.
  // …and, on top of that scope, only the plant the factory tab is on. Sent as a
  // query param rather than filtered here: a concern's factory comes from the
  // UNIT it was logged against, which the row does not carry.
  // …and only the rows the period can show (2026-11-16): `from` is the start
  // of the padded trend window, the deepest anything below reads (inPeriod
  // applies the upper bound here). «Barcha vaqt» and an open start ask for
  // everything. The window only WIDENS within a visit, so narrowing the period
  // re-reads nothing. The whole register was ~14 MB on every open.
  const needFrom = !startDate || startDate <= ALL_TIME_FROM ? null : padChartFrom(startDate, endDate);
  const [regFrom, setRegFrom] = useState(needFrom);
  if (needFrom !== regFrom && (needFrom == null || (regFrom != null && needFrom < regFrom))) {
    setRegFrom(needFrom);
  }
  const { data: listResp, isLoading } = useQuery({
    queryKey: ["concerns", role, factory, regFrom],
    queryFn: () => api.get("/api/concerns", {
      params: { ...(factory == null ? {} : { factory }), ...(regFrom ? { from: regFrom } : {}) },
    }).then((r) => r.data),
  });
  const rows = listResp?.data || [];
  // What the filter pickers list: every brigadir and cell of the WHOLE scope
  // (the server's `facets` when it sent a window), as when every row came.
  const optRows = listResp?.facets || rows;

  // Two different people can claim one short label: the same human is on the
  // books twice as two separate units ("Suvonov Elshod" and "Suvonov Elshod
  // OF"), and plain namesakes collide the same way. Both shrink to "E.
  // Suvonov", and a board printing that name twice cannot be read at all — the
  // reader cannot tell which unit is behind. So the short form is used only
  // while it names exactly ONE person: a label claimed by two full names falls
  // back to the FULL name for everybody holding it. Built over every name the
  // page can print, so one person reads the same way on the board, in the
  // table and in the detail modal.
  const nameLabels = useMemo(() => {
    const holders = new Map();                     // short label → full names
    const add = (raw) => {
      const full = tl(raw || "").trim();
      if (!full) return;
      const short = shortPerson(full);
      const set = holders.get(short) || new Set();
      set.add(full);
      holders.set(short, set);
    };
    for (const r of rows) {
      add(r.owner_name); add(r.brigadir_name); add(r.leader_name);
      add(r.cell_leader_name); add(r.cell_supervisor_name); add(r.top_manager_name);
      for (const n of splitResponsible(r.responsible_name)) add(n);
    }
    const out = new Map();
    for (const [short, set] of holders) {
      for (const full of set) out.set(full, set.size > 1 ? full : short);
    }
    return out;
  }, [rows, tl]);

  // Display-only person label — the collision-safe form of `shortPerson`.
  const shortOwner = (name) => {
    const full = tl(name || "").trim();
    if (!full) return "—";
    return nameLabels.get(full) || shortPerson(full);
  };

  // Manager → shift map for the shift filter (rows only carry the brigadir's
  // manager id). Shares the header-drawer cache so it's effectively free.
  const { data: allManagers = [] } = useQuery({
    queryKey: ["brigadirs-list"],
    queryFn: () => api.get("/api/managers/all").then((r) => r.data),
    staleTime: 300_000,
    enabled: canFilterSup,
  });
  const shiftOf = useMemo(
    () => new Map(allManagers.map((m) => [m.manager_id, m.shift])),
    [allManagers]);

  // A control the viewer is not shown must narrow nothing: the picks live in
  // localStorage, which every profile in this browser shares.
  const shiftF = canFilterShift ? fShift : null;

  // Brigadir options come from the fetched rows, so they always match the
  // viewer's scope; the active shift narrows the list further.
  const supOpts = useMemo(() => {
    const seen = new Map();
    for (const r of optRows) {
      if (r.brigadir_manager_id == null || !r.brigadir_name) continue;
      if (shiftF && shiftOf.get(r.brigadir_manager_id) !== shiftF) continue;
      if (!seen.has(r.brigadir_manager_id)) seen.set(r.brigadir_manager_id, r.brigadir_name);
    }
    // The reader's own pick stays offered while it names a unit in scope, even
    // one with no concern at all: «nothing filed» is a real answer, and the
    // «Smena hisoboti» board links a 0 here. Dropping the pick would widen the
    // register to every brigadir under a count that was about one.
    const picked = new Set(asList(fSups));
    for (const m of allManagers) {
      if (!picked.has(String(m.manager_id)) || seen.has(m.manager_id) || !m.name) continue;
      if (!inFactory(factory, m.factory_id)) continue;
      if (shiftF && m.shift !== shiftF) continue;
      seen.set(m.manager_id, m.name);
    }
    return [...seen.entries()]
      .map(([id, name]) => ({ value: String(id), label: tl(name) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [optRows, shiftF, shiftOf, tl, fSups, allManagers, factory]);
  const supLabel = useMemo(() => new Map(supOpts.map((o) => [o.value, o.label])), [supOpts]);
  // The EFFECTIVE picks: one the list no longer offers (another shift, another
  // plant) narrows nothing — the effect below drops it, and until that lands it
  // is simply not read.
  const supSel = useMemo(
    () => (canFilterSup ? asList(fSups).filter((v) => supLabel.has(v)) : []),
    [canFilterSup, fSups, supLabel]);
  const supSet = useMemo(() => new Set(supSel), [supSel]);

  // Cell options: every cell the rows name under the shift + brigadirs picked
  // above — the chain narrows the list below it, never the other way round. A
  // cell is its CODE; the leader beside it is the one the backend resolves live
  // from the cell.
  const cellOpts = useMemo(() => {
    const leaderOf = new Map();
    for (const r of optRows) {
      const code = (r.cell_code || "").trim();
      if (!code) continue;
      if (shiftF && shiftOf.get(r.brigadir_manager_id) !== shiftF) continue;
      if (supSet.size && !supSet.has(String(r.brigadir_manager_id))) continue;
      if (!leaderOf.get(code)) leaderOf.set(code, r.cell_leader_name || "");
    }
    return [...leaderOf.entries()]
      .map(([value, leader]) => ({ value, leader }))
      .sort((a, b) => a.value.localeCompare(b.value, undefined, { numeric: true }));
  }, [optRows, shiftF, shiftOf, supSet]);
  const cellLeader = useMemo(() => new Map(cellOpts.map((o) => [o.value, o.leader])), [cellOpts]);
  // Multi-unit viewers always get the cell filter; anyone else (a leader) only
  // once their rows span more than one cell — a single option is not a choice.
  const cellCount = useMemo(
    () => new Set(optRows.map((r) => (r.cell_code || "").trim()).filter(Boolean)).size,
    [optRows]);
  const canFilterCell = canFilterSup || isSupervisor || cellCount > 1;
  const cellSel = useMemo(
    () => (canFilterCell ? asList(fCells).filter((v) => cellLeader.has(v)) : []),
    [canFilterCell, fCells, cellLeader]);
  const cellSet = useMemo(() => new Set(cellSel), [cellSel]);

  // A level above changed and a pick fell off its list: drop it — a control
  // naming a value the page cannot show is worse than a reset. Never while the
  // list is EMPTY: that reads as "still loading", and would wipe the picks on
  // every refetch.
  useEffect(() => {
    if (!canFilterSup || !supOpts.length) return;
    setFSups((sel) => {
      const keep = asList(sel).filter((v) => supLabel.has(v));
      return Array.isArray(sel) && keep.length === sel.length ? sel : keep;
    });
  }, [canFilterSup, supOpts, supLabel, setFSups]);
  useEffect(() => {
    if (!canFilterCell || !cellOpts.length) return;
    setFCells((sel) => {
      const keep = asList(sel).filter((v) => cellLeader.has(v));
      return Array.isArray(sel) && keep.length === sel.length ? sel : keep;
    });
  }, [canFilterCell, cellOpts, cellLeader, setFCells]);

  // The chain as ONE predicate, so the register and the padded trend window
  // cannot apply two versions of it.
  const chainPred = useCallback((r) => {
    if (shiftF && shiftOf.get(r.brigadir_manager_id) !== shiftF) return false;
    if (supSet.size && !supSet.has(String(r.brigadir_manager_id))) return false;
    if (cellSet.size && !cellSet.has((r.cell_code || "").trim())) return false;
    return true;
  }, [shiftF, shiftOf, supSet, cellSet]);

  // Page view tabs — the register ("list") and the chart board ("analytics").
  // KPIs and the period/shift/brigadir bar stay above both; everything else is
  // split so each tab shows one thing well.
  const [view, setView] = usePersistentState("concerns_view", "list");

  // The responsible board's own level toggle — "" = every level. Deliberately
  // CARD-local: it narrows one chart, never the page, so the register, the KPIs
  // and the other five charts keep answering the question the filter bar was
  // set to. (The page-wide level filter is `levelSel`, inside FilterPanel.)
  const [respLvl, setRespLvl] = usePersistentState("concerns_resp_level", "");
  // …and the whole list, in a scrollable modal: the card itself only ever shows
  // what fits beside the categories chart.
  const [respAllOpen, setRespAllOpen] = useState(false);

  // ApexCharts measures its container width once at mount; inside the
  // responsive grid the cells only get their final width a frame or two after
  // the data render lands. Hold the charts back until layout has settled, then
  // mount them once at the right width — no global resize nudges, no
  // mid-render redraw flashes (same fix as Kaizen). Switching tabs mounts a
  // fresh set of containers, so the settle runs again on every view change.
  const [chartsReady, setChartsReady] = useState(false);
  useEffect(() => {
    if (isLoading) return undefined;
    setChartsReady(false);
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setChartsReady(true));
    });
    return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); };
  }, [isLoading, view]);

  // Period + the org chain (shift → brigadir → cell), client-side over the rows.
  // A row is in the period when it was filed OR reached its holder in it
  // (inPeriod — one rule for the register, the KPIs and the charts).
  const scoped = useMemo(() => {
    return rows.filter((r) => inPeriod(r, startDate, endDate) && chainPred(r));
  }, [rows, startDate, endDate, chainPred]);

  // Trend-chart scope: same filter, but the period start is pulled back so the
  // chart never spans fewer than 7 days. KPIs, donut and table keep the exact
  // selected period.
  const chartStart = padChartFrom(startDate, endDate);
  const chartScoped = useMemo(() => {
    if (chartStart === startDate) return scoped;
    return rows.filter((r) => inPeriod(r, chartStart, endDate) && chainPred(r));
  }, [rows, scoped, chartStart, startDate, endDate, chainPred]);

  // ── analytics (the three headline KPIs) ─────────────────────────────────────
  //  1) longest-running unresolved problem  2) slowest-resolving brigadir
  //  3) the date carrying the most still-open concerns.
  const insights = useMemo(() => {
    // days elapsed between an ISO date and `to` (default: now), floored, never < 0.
    const daysSince = (iso, to = Date.now()) => {
      if (!iso) return null;
      const from = new Date(iso + "T00:00:00").getTime();
      return Math.max(0, Math.floor((to - from) / 86400000));
    };
    const open = scoped.filter((r) => r.status !== "done");

    // 1 ─ the open concern that has been waiting the longest.
    let longest = null;
    for (const r of open) {
      const age = daysSince(r.entry_date);
      if (age == null) continue;
      if (!longest || age > longest.age) longest = { row: r, age };
    }

    // 2 ─ slowest brigadir: average time a concern spends with them, counting the
    //     resolution span for done rows and the current wait for still-open ones.
    const byBrig = new Map();
    for (const r of scoped) {
      const name = r.brigadir_name;
      if (!name) continue;
      const span = r.status === "done"
        ? (r.resolution_days != null ? r.resolution_days : daysSince(r.entry_date, r.completion_date ? new Date(r.completion_date + "T00:00:00").getTime() : Date.now()))
        : daysSince(r.entry_date);
      if (span == null) continue;
      const g = byBrig.get(name) || { sum: 0, n: 0, open: 0 };
      g.sum += span; g.n += 1;
      if (r.status !== "done") g.open += 1;
      byBrig.set(name, g);
    }
    let slowest = null;
    for (const [name, g] of byBrig) {
      const avg = g.sum / g.n;
      if (!slowest || avg > slowest.avg) slowest = { name, avg, n: g.n, open: g.open };
    }
    if (slowest) slowest.avg = Math.round(slowest.avg * 10) / 10;

    // 3 ─ the date that carries the most still-open concerns (ties → oldest) —
    //     the rows' own DATE (rowDay), the one the register prints, so the card
    //     never names a day the table has no row under.
    const byDate = new Map();
    for (const r of open) {
      const day = rowDay(r);
      if (!day) continue;
      byDate.set(day, (byDate.get(day) || 0) + 1);
    }
    let peak = null;
    for (const [date, count] of byDate) {
      if (!peak || count > peak.count || (count === peak.count && date < peak.date)) peak = { date, count };
    }
    return { longest, slowest, peak, openTotal: open.length };
  }, [scoped]);

  // Distinct owners (= creators) in the current (period/brigadir/leader) scope
  // — feeds the owner multi-select in the table filter button.
  const ownerOptions = useMemo(() => {
    const s = new Set();
    for (const r of scoped) if (r.owner_name) s.add(r.owner_name);
    return [...s].sort((a, b) => tl(a).localeCompare(tl(b)));
  }, [scoped, tl]);

  // The level-side constraints — the Daraja multi-select plus the "my level
  // only" toggle — pulled out because they gate BOTH the rows and the
  // responsible option list, and the two must not drift. "My level only" means
  // the concerns sitting on the viewer's step; for a top-manager that's the
  // ones assigned to THEM (can_edit), not every top-level concern in the
  // read-only global view.
  const levelPred = useMemo(() => (r) => {
    const lv = r.level || "supervisor";
    if (levelSel.length && !levelSel.includes(lv)) return false;
    if (onlyMyLevel && myLevel) {
      if (lv !== myLevel) return false;
      if (role === "top-manager" && !r.can_edit) return false;
    }
    return true;
  }, [levelSel, onlyMyLevel, myLevel, role]);

  // Distinct responsible holders in scope, each tagged with the step they
  // answer on — feeds the responsible multi-select, which groups them by level
  // (chain order, alphabetical inside) and tints each name badge with that
  // level's hue. One checkbox per PERSON: the filter matches on the name, so a
  // name somehow seen on two steps keeps the higher one rather than splitting
  // into two rows that would select identically.
  const responsibleOptions = useMemo(() => {
    const lvlOf = new Map();
    for (const r of scoped) {
      if (!levelPred(r)) continue;   // a narrowed Daraja narrows the people too
      const lv = LEVELS.includes(r.level) ? r.level : "supervisor";
      for (const n of splitResponsible(r.responsible_name)) {
        const prev = lvlOf.get(n);
        if (prev == null || LEVELS.indexOf(lv) > LEVELS.indexOf(prev)) lvlOf.set(n, lv);
      }
    }
    const names = [...lvlOf.keys()].sort((a, b) =>
      (LEVELS.indexOf(lvlOf.get(a)) - LEVELS.indexOf(lvlOf.get(b))) || tl(a).localeCompare(tl(b)));
    return { names, lvlOf };
  }, [scoped, levelPred, tl]);

  // Narrowing Daraja can strand ticks for people who just left the list — they
  // would keep filtering invisibly and empty the table. Drop them, but never
  // while the list is empty: that reads as "still loading", not "no such
  // people", and would wipe the selection on every refetch.
  useEffect(() => {
    if (!responsibleOptions.names.length) return;
    setRespSel((sel) => {
      const keep = sel.filter((n) => responsibleOptions.lvlOf.has(n));
      return keep.length === sel.length ? sel : keep;   // same ref = no re-render
    });
  }, [responsibleOptions]);

  // Table-level filters (status/owner/deadline) + free-text search, applied to
  // both the period-scoped rows (table/donut) and the chart-scoped rows.
  const tableFilterPred = useMemo(() => {
    const q = search.trim().toLowerCase();
    const dMin = deadlineMin === "" ? null : Number(deadlineMin);
    const dMax = deadlineMax === "" ? null : Number(deadlineMax);
    return (r) => {
      if (statusSel.length && !statusSel.includes(r.status)) return false;
      if (ownerSel.length && !ownerSel.includes(r.owner_name)) return false;
      if (!levelPred(r)) return false;   // Daraja + "my level only"
      // Responsible = who holds the concern right now. A legacy row naming a
      // pair matches if EITHER of them is ticked.
      if (respSel.length && !splitResponsible(r.responsible_name).some((n) => respSel.includes(n))) return false;
      if (categorySel.length && !categorySel.includes(r.category)) return false;
      if (dMin != null || dMax != null) {
        const d = r.deadline_days;
        if (d == null) return false;
        if (dMin != null && d < dMin) return false;
        if (dMax != null && d > dMax) return false;
      }
      if (q) {
        const hit =
          (r.concern_text || "").toLowerCase().includes(q) ||
          (r.owner_name || "").toLowerCase().includes(q) ||
          (r.cell_code || "").toLowerCase().includes(q) ||
          (r.cell_leader_name || "").toLowerCase().includes(q) ||
          (r.category ? categoryLabel(r.category).toLowerCase().includes(q) : false);
        if (!hit) return false;
      }
      return true;
    };
  }, [search, statusSel, ownerSel, levelPred, respSel, categorySel, deadlineMin, deadlineMax]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => scoped.filter(tableFilterPred), [scoped, tableFilterPred]);
  const chartFiltered = useMemo(
    () => (chartScoped === scoped ? null : chartScoped.filter(tableFilterPred)),
    [chartScoped, scoped, tableFilterPred]);

  // ── chart data — built over the fully filtered rows, so every filter (period /
  // brigadir / leader, status / owner / deadline, search) reshapes both charts.
  const charts = useMemo(() => {
    const today = localTodayIso();
    // overdue = the register's own predicate (still open, past its due day).
    const isOverdue = rowOverdue;

    // Donut buckets stay disjoint: an overdue row leaves its todo/doing bucket.
    // Buckets come from the selected period only — the padding below is chart-axis only.
    let done = 0, doing = 0, todo = 0, overdue = 0;
    for (const r of filtered) {
      if (r.status === "done") done += 1;
      else if (isOverdue(r)) overdue += 1;
      else if (r.status === "doing") doing += 1;
      else todo += 1;
    }

    // Trend rows come from the padded chart window (≥7 days) when the selected
    // period is shorter.
    const trendRows = chartFiltered ?? filtered;
    const opened = new Map(), closed = new Map();
    let trendOpen = 0;
    for (const r of trendRows) {
      if (r.status !== "done") trendOpen += 1;
      if (!r.entry_date) continue;   // undatable rows can't sit on the axis
      opened.set(r.entry_date, (opened.get(r.entry_date) || 0) + 1);
      if (r.status === "done") {
        // A done row leaves the open pool on its completion date; rows finished
        // without one (or dated before entry) fall back to the entry date.
        const closeIso = r.completion_date && r.completion_date >= r.entry_date ? r.completion_date : r.entry_date;
        closed.set(closeIso, (closed.get(closeIso) || 0) + 1);
      }
    }

    // Running end-of-day open count over a continuous day axis, from the chart
    // window's start (the first entry when there is no window) through today
    // while anything is still open — never ending before the selected period
    // does — so quiet days plot as a flat line instead of gaps.
    const dayKeys = [...opened.keys(), ...closed.keys()].sort();
    const trend = [];
    if (dayKeys.length) {
      // The axis opens at the chart window's start. A row the window holds that
      // was FILED before it (it reached its current holder inside the period)
      // is part of the pool the axis opens with — never a bar ahead of the
      // window, which would stretch a week's chart back to its filing day.
      // «Barcha vaqt» opens in 2015, years before the first concern: there the
      // axis starts on the first dated day instead of plotting years of zeros
      // (nothing is dated before it, so the pool it opens with is the same).
      const allTime = startDate && startDate <= ALL_TIME_FROM;
      const firstIso = allTime && chartStart && dayKeys[0] > chartStart ? dayKeys[0] : (chartStart || dayKeys[0]);
      let run = 0;
      for (const [iso, n] of opened) if (iso < firstIso) run += n;
      for (const [iso, n] of closed) if (iso < firstIso) run -= n;
      let lastIso = dayKeys[dayKeys.length - 1];
      if (lastIso < firstIso) lastIso = firstIso;
      if (trendOpen > 0 && lastIso < today) lastIso = today;
      if (endDate && endDate > lastIso) lastIso = endDate;
      const end = new Date(lastIso + "T00:00:00");
      for (const d = new Date(firstIso + "T00:00:00"); d <= end; d.setDate(d.getDate() + 1)) {
        const iso = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
        // Per-day inflow/outflow rides along on the trend rows — the analytics
        // tab's "opened vs closed" columns share this exact day axis.
        const inn = opened.get(iso) || 0;
        const out = closed.get(iso) || 0;
        run += inn - out;
        trend.push({ day: iso, open: Math.max(0, run), opened: inn, closed: out });
      }
    }
    // A long axis is folded into weeks or months (utils/trendBuckets) — a
    // point per day since 2015 froze the page.
    const folded = bucketTrend(trend);
    return {
      done, doing, todo, overdue, total: filtered.length,
      trend: folded.points, grain: folded.grain, maxOpen: folded.maxOpen, maxFlow: folded.maxFlow,
    };
  }, [filtered, chartFiltered, chartStart, startDate, endDate]);

  // ── analytics-tab aggregates ────────────────────────────────────────────────
  // Category / responsible-holder / level splits plus the age-vs-resolution histogram,
  // all built over the SAME fully filtered rows the headline charts use so both
  // tabs always tell one story. Keys and counts only — labels and colours are
  // mapped outside the memo (they depend on t()/tl(), which change identity
  // every render and would bust the memo).
  const analytics = useMemo(() => {
    const today = localTodayIso();
    const isOverdue = rowOverdue;
    // Same four disjoint buckets as the donut — an overdue row leaves its
    // todo/doing bucket, so the stacks always add up to the row count.
    const bucketOf = (r) =>
      r.status === "done" ? "done" : isOverdue(r) ? "overdue" : r.status === "doing" ? "doing" : "todo";

    const byCategory = new Map();
    const byResponsible = new Map();    // the PERSON picked on the row, not their unit
    const respLevel = new Map();        // that person → the step they answer on
    const byLevel = new Map();          // still-open rows only: who holds them now

    // Shared day buckets: 0–1 · 2–3 · 4–7 · 8–14 · 15+. Done rows contribute
    // their resolution span, open ones how long they have been waiting.
    const bucketIdx = (d) => (d <= 1 ? 0 : d <= 3 ? 1 : d <= 7 ? 2 : d <= 14 ? 3 : 4);
    const ageDone = [0, 0, 0, 0, 0];
    const ageOpen = [0, 0, 0, 0, 0];

    const push = (map, key, b) => {
      if (!key) return;
      const g = map.get(key) || { done: 0, doing: 0, todo: 0, overdue: 0, total: 0 };
      g[b] += 1; g.total += 1;
      map.set(key, g);
    };

    for (const r of filtered) {
      const b = bucketOf(r);
      push(byCategory, r.category, b);
      // Split per RESPONSIBLE HOLDER, not per unit: the board is read to find
      // the PERSON who is behind, and that is whoever was picked on the step
      // the concern currently sits on. A row names one holder; only rows
      // written before the picker became mandatory can still carry a
      // comma-joined pair, and every name in one is counted — the same "any of
      // these names" reading the responsible filter uses, so the board and the
      // filter can never disagree about whose row it is.
      const rlv = LEVELS.includes(r.level) ? r.level : "supervisor";
      const holders = splitResponsible(r.responsible_name);
      if (!holders.length) push(byResponsible, NO_RESP, b);
      for (const n of holders) {
        push(byResponsible, n, b);
        // Same tie-break as the responsible filter: a name somehow seen on two
        // steps keeps the higher one, so one person is one row with one badge.
        const prev = respLevel.get(n);
        if (prev == null || LEVELS.indexOf(rlv) > LEVELS.indexOf(prev)) respLevel.set(n, rlv);
      }
      if (r.status !== "done") {
        const lv = r.level || "supervisor";
        byLevel.set(lv, (byLevel.get(lv) || 0) + 1);
      }
      const span = r.status === "done"
        ? (r.resolution_days != null
            ? r.resolution_days
            : r.entry_date && r.completion_date ? Math.max(0, isoDiffDays(r.completion_date, r.entry_date)) : null)
        : (r.entry_date ? Math.max(0, isoDiffDays(today, r.entry_date)) : null);
      if (span != null) (r.status === "done" ? ageDone : ageOpen)[bucketIdx(span)] += 1;
    }

    const rank = (map) => [...map.entries()]
      .map(([key, g]) => ({ key, ...g }))
      .sort((a, b) => b.total - a.total || String(a.key).localeCompare(String(b.key)));

    // The un-named bucket is a data gap, not a person. Sort is stable, so this
    // only moves it past everybody else — it never outranks somebody actually
    // carrying work, and it is never silently dropped either.
    const responsible = rank(byResponsible)
      .sort((a, b) => (a.key === NO_RESP ? 1 : 0) - (b.key === NO_RESP ? 1 : 0));

    return {
      categories: rank(byCategory),
      responsible, respLevel,
      levels: Object.fromEntries(byLevel),
      openTotal: [...byLevel.values()].reduce((s, n) => s + n, 0),
      ageDone, ageOpen,
      ageMax: Math.max(...ageDone, ...ageOpen, 0),
    };
  }, [filtered]);

  // ── column sort (asc → desc → off), applied over the filtered rows ──────────
  const onSort = (k) => setSort((s) =>
    s.key !== k ? { key: k, dir: "asc" }
      : s.dir === "asc" ? { key: k, dir: "desc" }
      : { key: null, dir: "asc" });

  const sorted = useMemo(() => {
    // No column picked: newest DATE first — the date each row prints, so a
    // concern handed on today sits at the top instead of under the day it was
    // filed (the server lists by filing day). Stable, so ties keep its order.
    // Every key is computed ONCE per row, never inside the comparator: a
    // transliterated name or text per comparison was ~200k conversions on an
    // «all time» register.
    if (!sort.key) {
      return filtered.map((r) => [dateSortKey(r), r])
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map((k) => k[1]);
    }
    const val = (r) => {
      switch (sort.key) {
        case "num":      return concernNo(r);
        case "date":     return dateSortKey(r);
        case "cell":     return (r.cell_code || "").toLowerCase();
        case "category": return categoryLabel(r.category || "");
        case "owner":    return tl(r.owner_name || "");
        case "concern":  return tx(r.concern_text || "");
        case "deadline": return r.deadline_days;
        case "resolution": return resolutionMinutes(r);
        case "status":   return STATUSES.indexOf(r.status);
        case "level":    return LEVELS.indexOf(r.level || "supervisor");
        case "responsible": return tl(r.responsible_name || "");
        case "comments": return r.comment_count || 0;
        default:         return "";
      }
    };
    const dir = sort.dir === "asc" ? 1 : -1;
    // One collator, not one per comparison — localeCompare with options
    // builds a fresh one every call. Same order.
    const textOrder = new Intl.Collator(undefined, { numeric: true });
    return filtered.map((r) => [val(r), r]).sort(([va], [vb]) => {
      if (sort.key === "comments" || sort.key === "num") return (va - vb) * dir;
      if (sort.key === "deadline" || sort.key === "resolution") {   // blanks always sink
        const an = va == null, bn = vb == null;
        if (an && bn) return 0;
        if (an) return 1;
        if (bn) return -1;
        return (Number(va) - Number(vb)) * dir;
      }
      if (sort.key === "status" || sort.key === "level") return (va - vb) * dir;
      return textOrder.compare(String(va), String(vb)) * dir;
    }).map((k) => k[1]);
  }, [filtered, sort, tl, tx]);

  // ── the register is PAGED (Pagination template) ─────────────────────────
  // «Barcha vaqt» holds ~9,000 concerns, and a table row plus a phone card for
  // every one of them froze the page. A new question — any filter, the period,
  // the search, the sort, the plant — starts on page 1; a refetch after a save
  // keeps the page the reader is on (an action in a list never moves the list).
  // Keyed on the filter VALUES, never on derived sets: those are rebuilt from
  // the rows on every refetch.
  const pageKey = JSON.stringify([startDate, endDate, shiftF, fSups, fCells, search, sort,
    statusSel, ownerSel, levelSel, onlyMyLevel, respSel, categorySel, deadlineMin, deadlineMax, factory]);
  const [pageAt, setPageAt] = useState({ key: pageKey, page: 1 });
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const page = Math.min(pageAt.key === pageKey ? pageAt.page : 1, pageCount);
  const pageRows = useMemo(
    () => sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [sorted, page]);
  const listTopRef = useRef(null);
  const tableScrollRef = useRef(null);
  const goPage = (p) => {
    setPageAt({ key: pageKey, page: p });
    setExpandedId(null);
    // Back to the top of the new page: the table scrolls inside its card, the
    // phone cards with the page.
    if (tableScrollRef.current) tableScrollRef.current.scrollTop = 0;
    const top = listTopRef.current?.getBoundingClientRect().top;
    if (top != null && top < 0) listTopRef.current.scrollIntoView({ block: "start" });
  };

  // ── register column visibility / order ──────────────────────────────────
  // Notion-style picker, persisted per ACTIVE profile via /api/ui-prefs (so it
  // follows the user across devices). Same wiring as the Production «Позиции»
  // table — see ColumnsPicker.
  const { data: savedCols } = useQuery({
    queryKey: ["ui-pref", COL_PREF_KEY],
    queryFn: () => api.get(`/api/ui-prefs/${COL_PREF_KEY}`).then((r) => r.data?.value),
    staleTime: Infinity,
  });
  const [colsLocal, setColsLocal] = useState(null);   // this session's edits win over the fetch
  const colCfg = useMemo(() => {
    // Reconcile the saved pref against the current catalog: drop keys that no
    // longer exist, slot new columns in at their CATALOG position, never let a
    // locked one hide. Position, not append: a column whose whole job is to be
    // first (the row number) would otherwise land at the far right for everyone
    // who ever touched the picker, which reads as a stray extra column.
    const saved = colsLocal ?? savedCols;
    const keys = COLS.map((c) => c.key);
    const savedOrder = Array.isArray(saved?.order) ? saved.order.filter((k) => keys.includes(k)) : [];
    const order = [...savedOrder];
    keys.forEach((k, i) => {
      if (order.includes(k)) return;
      // the nearest catalog neighbour that IS placed decides which side of it
      // the newcomer sits on
      const before = keys.slice(0, i).filter((p) => order.includes(p)).pop();
      order.splice(before ? order.indexOf(before) + 1 : 0, 0, k);
    });
    const hidden = Array.isArray(saved?.hidden)
      ? saved.hidden.filter((k) => keys.includes(k) && !LOCKED_COLS.has(k))
      : [];
    return { order, hidden };
  }, [colsLocal, savedCols]);
  const saveCols = useMutation({
    mutationFn: (value) => api.put(`/api/ui-prefs/${COL_PREF_KEY}`, { value }),
  });
  const onColsChange = (value) => {
    setColsLocal(value);
    qc.setQueryData(["ui-pref", COL_PREF_KEY], value);
    saveCols.mutate(value);
  };
  const visibleCols = useMemo(() => {
    const hiddenSet = new Set(colCfg.hidden);
    return colCfg.order.map((k) => COLS.find((c) => c.key === k)).filter((c) => c && !hiddenSet.has(c.key));
  }, [colCfg]);

  // ── mutations ───────────────────────────────────────────────────────────
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["concerns"] });
    // The trail is the audit view of exactly these mutations, and the app-wide
    // 60s staleTime would otherwise show a minute-old history to whoever just
    // moved the concern — the one reader guaranteed to know it is wrong.
    qc.invalidateQueries({ queryKey: ["concern-history"] });
    // Closing a concern posts its resolution note into the thread, so an open
    // CommentsModal must re-read: the row's badge re-counts from ["concerns"]
    // above, but the messages on screen would not move.
    qc.invalidateQueries({ queryKey: ["concern-comments"] });
  };

  const buildPayload = () => ({
    cell_code: form.cell_code || null,
    category: form.category || null,
    concern_text: form.concern_text.trim(),
    status: form.status,
    // Never on create — the receiver sets it when they take the concern into
    // work. On edit it round-trips the row's own value unless its holder moved
    // it (the endpoint refuses a change from anybody else).
    ...(form.id ? { deadline_days: form.deadline_days === "" ? null : Number(form.deadline_days) } : {}),
    entry_date: form.entry_date || null,
    completion_date: form.status === "done" ? form.completion_date || null : null,
    solution: form.solution.trim() || null,
    // New concern only: where it lands + who holds it. The backend derives the
    // level from the role (admins send it explicitly) and requires the holder.
    ...(!form.id ? {
      ...(isAdmin ? { level: form.level } : {}),
      ...(formLevel === "shift-manager" ? { shift_manager_profile_id: form.shift_manager_profile_id } : {}),
      ...(formLevel === "top-manager" ? { top_manager_profile_id: form.top_manager_profile_id } : {}),
    } : {}),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      form.id
        ? api.put(`/api/concerns/${form.id}`, buildPayload()).then((r) => r.data)
        : api.post("/api/concerns", buildPayload()).then((r) => r.data),
    onSuccess: () => {
      invalidate();
      closeModal();
    },
    onError: (e) =>
      setFormError(e?.response?.data?.detail || t("concerns.saveError")),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/api/concerns/${id}`),
    onSuccess: () => {
      invalidate();
      setConfirmDelete(null);
    },
  });

  // Inline status change from the table — PUTs the whole row (the endpoint
  // requires the concern fields) with just the status swapped. Completion date is
  // left to the backend, which stamps today when a row flips to "done".
  const statusMutation = useMutation({
    mutationFn: ({ row, status, solution, deadline }) =>
      api
        .put(`/api/concerns/${row.id}`, {
          cell_code: row.cell_code || null,
          category: row.category || null,
          concern_text: row.concern_text,
          status,
          // The receiver's deadline, sent only by the prompted "doing" flow;
          // every other swap round-trips the row's own.
          deadline_days: deadline ?? row.deadline_days ?? null,
          entry_date: row.entry_date || null,
          completion_date: status === "done" ? row.completion_date || null : null,
          // The CLOSING note, sent only by the note-prompted "done" flow — the
          // backend writes it into the concern's comment thread. A plain status
          // swap carries none: there is no note on the row to round-trip any
          // more, and re-sending an old one would post it again as a message.
          solution: solution || null,
        })
        .then((r) => r.data),
    onSuccess: () => {
      invalidate();
      setResolveRow(null);
      setStartRow(null);
    },
    // The failure lands inside whichever prompt made the save — or, for a
    // plain swap that opened none, in a toast, since there is nothing else on
    // screen to carry it.
    onError: (e, vars) => {
      const msg = e?.response?.data?.detail || t("concerns.saveError");
      if (vars?.solution) setResolveError(msg);
      else if (vars?.deadline != null) setStartError(msg);
      else toast.error(msg);
    },
  });

  // Inline pill → "done" opens the note prompt; every other status applies
  // immediately. The box starts EMPTY — the note it composes is a new message
  // in the concern's thread, not an edit of something the row already carries.
  // …and "doing" opens the deadline prompt, EMPTY for the same reason: the
  // number is the receiver's promise, and a creator's old one is not theirs.
  function requestStatusChange(row, status) {
    if (status === "done") {
      setResolveRow(row);
      setResolveNote("");
      setResolveError("");
    } else if (status === "doing" && row.status !== "doing") {
      setStartRow(row);
      setStartDays("");
      setStartError("");
    } else {
      statusMutation.mutate({ row, status });
    }
  }
  function submitResolve() {
    if (!resolveNote.trim()) return setResolveError(t("concerns.noteRequired"));
    statusMutation.mutate({ row: resolveRow, status: "done", solution: resolveNote.trim() });
  }
  function submitStart() {
    if (startDays === "") return setStartError(t("concerns.deadlineRequired"));
    statusMutation.mutate({ row: startRow, status: "doing", deadline: Number(startDays) });
  }
  const savingStatusId = statusMutation.isPending ? statusMutation.variables?.row?.id : null;

  // ── escalation (uplift / send back one step, reason mandatory) ─────────────
  function openEscalate(row, direction) {
    setEscalate({ row, direction });
    setEscReason("");
    setEscTop(null);
    setEscSM(null);
    setEscError("");
  }
  const escTargetLevel = escalate
    ? LEVELS[LEVELS.indexOf(escalate.row.level || "supervisor") + (escalate.direction === "up" ? 1 : -1)]
    : null;
  const escalateMutation = useMutation({
    mutationFn: () =>
      api.post(`/api/concerns/${escalate.row.id}/escalate`, {
        direction: escalate.direction,
        reason: escReason.trim(),
        ...(needsTopPick ? { top_manager_profile_id: escTop } : {}),
        ...(needsSMPick ? { shift_manager_profile_id: escSM } : {}),
      }).then((r) => r.data),
    onSuccess: () => {
      invalidate();
      setEscalate(null);
    },
    onError: (e) => setEscError(e?.response?.data?.detail || t("concerns.saveError")),
  });
  function submitEscalate() {
    if (!escReason.trim()) return setEscError(t("concerns.reasonRequired"));
    if (needsTopPick && !escTop) return setEscError(t("concerns.pickTopManager"));
    if (needsSMPick && !escSM) return setEscError(t("concerns.pickShiftManager"));
    escalateMutation.mutate();
  }

  // Escalation trail for the history modal — fetched when a row's History
  // button opens it.
  const { data: escHistory = [], isLoading: historyLoading } = useQuery({
    queryKey: ["concern-history", historyRow?.id],
    queryFn: () => api.get(`/api/concerns/${historyRow.id}/history`).then((r) => r.data),
    enabled: !!historyRow,
  });
  const fmtDateTime = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    const localIso = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    return `${fmtDate(localIso, lang)}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  };
  // Clock alone — the register shows a row's DATE, and the exact minute behind
  // it (the move, or the raising) belongs under it rather than in a tooltip
  // nobody on a phone can open.
  const fmtTime = (iso) => {
    if (!iso) return "";
    const d = new Date(iso);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  };
  // "Created: 12-sentabr" — the second date on a concern that has moved (its
  // row is dated by the move). No year while it is the year printed above it.
  const createdOnText = (r) => {
    const sameYear = (rowDay(r) || "").slice(0, 4) === (r.entry_date || "").slice(0, 4);
    return t("concerns.createdOn").replace("{date}", fmtDate(r.entry_date, lang, !sameYear));
  };
  // Hover text on a row's date: the moment it reached its current holder (once
  // it has moved — the same moment the elapsed timer counts from) and the
  // moment it was raised.
  const dateTitle = (r) => [
    r.received_at ? `${t("concerns.heldSince")}: ${fmtDateTime(r.received_at)}` : null,
    r.created_at ? `${t("concerns.createdAt")}: ${fmtDateTime(r.created_at)}` : null,
  ].filter(Boolean).join("\n") || undefined;

  // ── history timeline ──────────────────────────────────────────────────────
  // One vocabulary for the trail's event kinds — icon, colour and title
  // together, so a node can never be drawn in a colour that contradicts its
  // label. Moves take the same two colours as the uplift / send-back row
  // actions, so the history reads as the buttons that produced it.
  const eventMeta = (e) => {
    if (e.kind === "created")   return { icon: Plus,      color: "var(--text-3)",   title: t("concerns.evCreated") };
    if (e.kind === "resolved")  return { icon: Check,     color: STATUS_COLOR.done, title: t("concerns.evResolved") };
    if (e.direction === "down") return { icon: ArrowDown, color: "#f59e0b",         title: t("concerns.evSentBack") };
    return { icon: ArrowUp, color: "#3b82f6", title: t("concerns.evUplifted") };
  };
  // "Held at «X» for 3 h 12 min" — ONE whole sentence per language (word order
  // differs), never a concatenation of translated fragments.
  const heldAtText = (level, mins) =>
    t("concerns.heldAt").replace("{level}", levelLabel(level)).replace("{dur}", fmtResolution(mins));

  // ── modal helpers ─────────────────────────────────────────────────────────
  function openCreate() {
    setForm(emptyForm());
    setFormError("");
    setCellSupervisor("");
    setModalOpen(true);
  }
  function openEdit(r) {
    setForm({
      ...emptyForm(),
      id: r.id,
      leader_name: r.leader_name || "",
      cell_code: r.cell_code || "",
      category: r.category || "",
      concern_text: r.concern_text || "",
      status: r.status || "todo",
      deadline_days: r.deadline_days ?? "",
      deadline_from: r.deadline_from || "",
      orig_deadline: r.deadline_days ?? "",
      was_status: r.status || "todo",
      entry_date: r.entry_date || todayIso(),
      completion_date: r.completion_date || "",
      was_done: r.status === "done",
      can_set_status: !!r.can_set_status,
    });
    setFormError("");
    setCellSupervisor("");
    setModalOpen(true);
  }
  function closeModal() {
    setModalOpen(false);
    setForm(emptyForm());
    setFormError("");
    setCellSupervisor("");
  }
  function submit() {
    if (!form.id && formLevel === "shift-manager" && !form.shift_manager_profile_id) return setFormError(t("concerns.pickShiftManager"));
    if (!form.id && formLevel === "top-manager" && !form.top_manager_profile_id) return setFormError(t("concerns.pickTopManager"));
    if (!form.cell_code) return setFormError(t("concerns.cellRequired"));
    if (!form.category) return setFormError(t("concerns.categoryRequired"));
    if (!form.concern_text.trim()) return setFormError(t("concerns.textRequired"));
    // The modal is the third door into "done" (the two status pills prompt for
    // the note themselves) and used to ask for nothing — closing a concern says
    // how it was closed here too, or the DM that goes out names no resolution.
    // Only the FLIP asks: a row that was already done was closed with a note of
    // its own, and it is in the thread.
    if (form.status === "done" && !form.was_done && !form.solution.trim())
      return setFormError(t("concerns.noteRequired"));
    // The same for the flip INTO doing: it is where the deadline is set, at
    // every door that makes it.
    if (form.id && form.status === "doing" && form.deadline_days === ""
        && (form.was_status !== "doing" || form.orig_deadline !== ""))
      return setFormError(t("concerns.deadlineRequired"));
    saveMutation.mutate();
  }

  // Target picker options for the create modal.
  const shiftManagerOptions = shiftManagers.map((m) => ({
    value: String(m.profile_id),
    label: m.registered ? tl(m.name) : `${tl(m.name)} · ${t("concerns.notRegistered")}`,
  }));
  const topManagerOptions = topManagers.map((m) => ({
    value: String(m.profile_id),
    label: m.registered ? tl(m.name) : `${tl(m.name)} · ${t("concerns.notRegistered")}`,
  }));

  // ── consolidated table filter button (shared <FilterPanel>) ─────────────────
  const deadlineActive = deadlineMin !== "" || deadlineMax !== "";
  const filterSections = [
    {
      key: "status", icon: CircleDot, label: t("concerns.colStatus"),
      active: statusSel.length > 0,
      display: `${statusSel.length} ${t("filter.selected2")}`,
      onClear: () => setStatusSel([]),
      render: () => (
        <OptsFilter opts={STATUSES} sel={statusSel} onChange={setStatusSel} render={(s) => statusLabel(s)} />
      ),
    },
    {
      key: "owner", icon: UserRound, label: t("concerns.colOwner"),
      active: ownerSel.length > 0,
      display: `${ownerSel.length} ${t("filter.selected2")}`,
      onClear: () => setOwnerSel([]),
      render: () => (
        <OptsFilter opts={ownerOptions} sel={ownerSel} onChange={setOwnerSel} render={(o) => tl(o) || o} />
      ),
    },
    {
      key: "level", icon: Layers, label: t("concerns.colLevel"),
      active: levelSel.length > 0,
      display: `${levelSel.length} ${t("filter.selected2")}`,
      onClear: () => setLevelSel([]),
      render: () => (
        <OptsFilter opts={LEVELS} sel={levelSel} onChange={setLevelSel} render={(l) => levelLabel(l)} />
      ),
    },
    {
      // Sits under Daraja: same chain, one step finer — the person, not the
      // step. Names render as the level pill so the hue says which step they
      // answer on without reading the group caption.
      key: "responsible", icon: UserCheck, label: t("concerns.responsible"),
      active: respSel.length > 0,
      display: `${respSel.length} ${t("filter.selected2")}`,
      onClear: () => setRespSel([]),
      render: () => (
        <OptsFilter
          opts={responsibleOptions.names}
          sel={respSel}
          onChange={setRespSel}
          searchable={responsibleOptions.names.length > 8}
          groupBy={(n) => levelLabel(responsibleOptions.lvlOf.get(n) || "supervisor")}
          render={(n) => (
            <LevelChip level={responsibleOptions.lvlOf.get(n) || "supervisor"} label={tl(n) || n} />
          )}
        />
      ),
    },
    {
      // Folds into «Filtrlar» with the rest of the record filters: the bar is
      // the org CHAIN (plant → shift → brigadir), and the department is a
      // different axis. Its chip still states an active pick beside the button.
      key: "category", icon: Tag, label: t("concerns.colCategory"),
      active: categorySel.length > 0,
      display: categorySel.length === 1
        ? categoryLabel(categorySel[0])
        : `${categorySel.length} ${t("filter.selected2")}`,
      onClear: () => setCategorySel([]),
      render: () => (
        <OptsFilter
          opts={CATEGORIES}
          sel={categorySel}
          onChange={setCategorySel}
          render={(c) => (
            <span className="inline-flex items-center gap-1.5">
              <CategoryIconChip category={c} size={18} />
              {categoryLabel(c)}
            </span>
          )}
        />
      ),
    },
    {
      key: "deadline", icon: Clock, label: t("concerns.colDeadline"),
      active: deadlineActive,
      display: `${deadlineMin || "0"}–${deadlineMax || "∞"}`,
      onClear: () => { setDeadlineMin(""); setDeadlineMax(""); },
      render: () => (
        <RngFilter minV={deadlineMin} maxV={deadlineMax} onMin={setDeadlineMin} onMax={setDeadlineMax} />
      ),
    },
  ];
  const clearAllFilters = () => {
    setStatusSel([]); setOwnerSel([]); setLevelSel([]); setRespSel([]); setCategorySel([]);
    setDeadlineMin(""); setDeadlineMax("");
  };

  // ── one consolidated filter zone ───────────────────────────────────────────
  // Plant / shift / brigadir / cell join the register filters in ONE panel at
  // the top of the page. The top of the org chain is PINNED — plant → shift →
  // brigadir: from md those three stand on the bar beside the period as their
  // own dropdowns, and everything else, the cell and the category included,
  // folds into «Filtrlar» (below md the sheet keeps them all). Every active
  // narrowing surfaces as a chip.
  //
  // Each level of the chain scopes the one below it and SAYS SO (`note`); a
  // level narrowed down to nothing offers the way back out (`empty`) instead of
  // an empty box — a short list must never read as missing data. The note names
  // only the NEAREST narrowing level: that is the control to touch.
  const shiftLabel = shiftF != null ? `S${shiftF}` : null;
  const supNote = supSel.length === 1 ? supLabel.get(supSel[0])
    : supSel.length ? t("tasks.colSupervisor") : null;
  const chainNote = (parents, n) => {
    const p = parents.filter(Boolean).pop();
    return p ? t("concerns.narrowedBy").replace("{x}", p).replace("{n}", n) : null;
  };
  const widenTo = (label, onClick) => (
    <div className="text-center py-1">
      <p className="text-xs mb-2" style={{ color: "var(--text-3)" }}>{t("concerns.noneInScope")}</p>
      <Button size="sm" variant="secondary" onClick={onClick}>{label}</Button>
    </div>
  );
  const pageSections = [
    // The plant is PINNED and stands first, immediately after the period: it is
    // the broadest narrowing on the page, so the bar reads plant → shift →
    // brigadir, the same broad→narrow direction the filter panel itself is
    // ordered in. Unpinned it folded into «Filtrlar»
    // behind a button naming none of it, while every level it scopes stood on
    // the row — a reader could not see which plant the controls beside it
    // were narrowing. A locked viewer's section is `static`, which ignores the
    // pin and keeps its inert chip.
    ...(factorySection ? [{ ...factorySection, pinned: true }] : []),
    ...(canFilterShift ? [{
      key: "shift", icon: Layers, label: t("filter.shift"), pinned: true,
      active: fShift != null,
      display: fShift != null ? `S${fShift}` : "",
      onClear: () => setFShift(null),
      render: () => (
        <SegmentedToggle fill value={fShift} onChange={setFShift}
          options={[[null, t("filter.all")], [1, "S1"], [2, "S2"]]} />
      ),
    }] : []),
    ...(canFilterSup ? [{
      key: "supervisor", icon: UserRound, label: t("tasks.colSupervisor"), pinned: true,
      active: supSel.length > 0,
      display: supSel.length === 1
        ? (supLabel.get(supSel[0]) || "")
        : `${supSel.length} ${t("filter.selected2")}`,
      onClear: () => setFSups([]),
      render: () => (
        <OptsFilter
          opts={supOpts.map((o) => o.value)}
          sel={supSel}
          onChange={setFSups}
          searchable={supOpts.length > 8}
          labelOf={(v) => supLabel.get(v) || v}
          render={(v) => supLabel.get(v) || v}
          note={chainNote([shiftLabel], supOpts.length)}
          empty={shiftLabel ? widenTo(t("concerns.allShifts"), () => setFShift(null)) : null}
        />
      ),
    }] : []),
    ...(canFilterCell ? [{
      // Deliberately NOT pinned: the cell is the FINEST step of the chain and
      // the one a reader reaches for last, so it folds into «Filtrlar» and
      // leaves the bar to the levels above it. Its chip still states an active
      // pick beside the button, and the note/empty wiring below is unchanged —
      // where the control SITS is all that moved.
      key: "cell", icon: LayoutGrid, label: t("concerns.colCell"),
      active: cellSel.length > 0,
      display: cellSel.length === 1 ? cellSel[0] : `${cellSel.length} ${t("filter.selected2")}`,
      onClear: () => setFCells([]),
      render: () => (
        <OptsFilter
          opts={cellOpts.map((o) => o.value)}
          sel={cellSel}
          onChange={setFCells}
          searchable={cellOpts.length > 8}
          labelOf={(v) => cellLabel(v, tl(cellLeader.get(v) || ""))}
          render={(v) => {
            const leader = cellLeader.get(v);
            return (
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <span className="tabular-nums flex-shrink-0">{v}</span>
                {/* A leader's phone: the name beside each of their cells would be their own. */}
                {leader && !isMe(leader) && <span className="truncate" style={{ color: "var(--text-4)" }}>{shortOwner(leader)}</span>}
              </span>
            );
          }}
          note={chainNote([shiftLabel, supNote], cellOpts.length)}
          empty={supSel.length ? widenTo(t("concerns.allSupervisors"), () => setFSups([]))
            : shiftLabel ? widenTo(t("concerns.allShifts"), () => setFShift(null)) : null}
        />
      ),
    }] : []),
    ...filterSections,
  ];
  const clearPage = () => { clearAllFilters(); setFShift(null); setFSups([]); setFCells([]); };

  // ── charts: still-open trend + status donut (Kaizen styling) ────────────────
  // Category axis over the pre-built bucket list (a day, a week or a month per
  // point — charts.grain) keeps the ticks on whole buckets — a datetime axis
  // would interpolate 12:00 ticks.
  const trendDays = charts.trend.map((p) => p.day);
  const dayTick = (iso) => bucketTick(iso, charts.grain);
  const bucketTip = (_v, { dataPointIndex }) =>
    bucketTitle(charts.trend[dataPointIndex], charts.grain, (iso) => fmtDate(iso, lang), t);
  const grainSuffix = charts.grain === "week" ? "Week" : charts.grain === "month" ? "Month" : "";
  const lineSeries = [
    { name: t("concerns.seriesOpen"), data: charts.trend.map((p) => p.open) },
  ];
  const lineOpts = {
    chart: { type: "area", toolbar: { show: false }, zoom: { enabled: false }, fontFamily: "inherit", background: "transparent", animations: { enabled: false } },
    theme: chartTheme,
    colors: [CHART_BRAND],
    stroke: { curve: "smooth", width: 2.5 },
    fill: { type: "solid", opacity: 0.15 },
    dataLabels: { enabled: false },
    xaxis: {
      type: "category",
      categories: trendDays,
      tickAmount: Math.min(Math.max(trendDays.length - 1, 1), 10),
      labels: { rotate: 0, hideOverlappingLabels: true, formatter: dayTick, style: { colors: labelColor, fontSize: "11px" } },
      axisBorder: { show: false }, axisTicks: { show: false }, tooltip: { enabled: false },
    },
    // Whole-count ticks: capping tickAmount at the data max keeps every step ≥ 1,
    // so the rounded labels never repeat (no more 2/2/2/1/1/1 axes).
    yaxis: {
      min: 0,
      max: Math.max(charts.maxOpen, 1),
      tickAmount: Math.min(Math.max(charts.maxOpen, 1), 5),
      labels: { style: { colors: labelColor, fontSize: "11px" }, formatter: (v) => Math.round(v) },
    },
    grid: { borderColor: gridColor, strokeDashArray: 3, padding: { left: 6, right: 6 } },
    markers: { size: charts.trend.length === 1 ? 4 : 0, hover: { size: 5 } },
    legend: { show: false },
    tooltip: {
      theme: tooltipTheme,
      x: { formatter: bucketTip },
    },
  };

  // End-of-day cards under the trend: the unresolved pool as it stands now —
  // total plus its per-status split (chart palette, donut-consistent buckets).
  const openCards = [
    { label: t("concerns.cardUnresolved"), color: CHART_BRAND,       n: charts.todo + charts.doing + charts.overdue },
    { label: statusLabel("todo"),          color: CHART_TODO,        n: charts.todo },
    { label: statusLabel("doing"),         color: STATUS_COLOR.doing, n: charts.doing },
    { label: t("concerns.chartOverdue"),   color: CHART_OVERDUE,     n: charts.overdue },
  ];

  const donutRows = [
    { label: statusLabel("done"),        color: STATUS_COLOR.done,  n: charts.done },
    { label: statusLabel("doing"),       color: STATUS_COLOR.doing, n: charts.doing },
    { label: statusLabel("todo"),        color: CHART_TODO,         n: charts.todo },
    { label: t("concerns.chartOverdue"), color: CHART_OVERDUE,      n: charts.overdue },
  ];
  const donutSeries = donutRows.map((r) => r.n);
  const donutOpts = {
    chart: { type: "donut", fontFamily: "inherit", background: "transparent", animations: { enabled: false } },
    labels: donutRows.map((r) => r.label),
    colors: donutRows.map((r) => r.color),
    legend: { show: false },
    dataLabels: { enabled: false },
    stroke: { width: 0 },
    tooltip: { theme: tooltipTheme, y: { formatter: (v) => `${v} ${t("concerns.itemsUnit")}` } },
    plotOptions: { pie: { donut: {
      size: "72%",
      labels: {
        show: true,
        name: { offsetY: 20, color: legendColor, fontSize: "11px" },
        value: { offsetY: -16, color: "var(--text-1)", fontSize: "28px", fontWeight: 700 },
        total: { show: true, label: t("concerns.kpiTotal"), color: legendColor, fontSize: "11px", formatter: () => String(charts.total) },
      },
    } } },
  };

  // ── analytics-tab charts ────────────────────────────────────────────────────
  // Shared axis/grid chrome so the six boards read as one system.
  const axisLabel = { style: { colors: labelColor, fontSize: "11px" } };
  const gridStyle = { borderColor: gridColor, strokeDashArray: 3, padding: { left: 6, right: 6 } };
  const topLegend = {
    show: true, position: "top", horizontalAlign: "right", fontSize: "11px",
    labels: { colors: legendColor }, markers: { width: 8, height: 8, radius: 4 },
    itemMargin: { horizontal: 8, vertical: 0 }, offsetY: -4,
  };
  // Whole-count value ticks: capping tickAmount at the data max keeps every step
  // ≥ 1, so rounded labels never repeat (same trick as the trend axis).
  const countAxis = (max) => ({
    min: 0, max: Math.max(max, 1),
    tickAmount: Math.min(Math.max(max, 1), 5),
    labels: { ...axisLabel, formatter: (v) => (typeof v === "number" ? Math.round(v) : v) },
  });

  // 1 ─ opened vs closed per bucket (day / week / month): is the inflow being
  // kept up with? Shares the trend chart's padded (≥ 7-day) axis.
  const flowSeries = [
    { name: t("concerns.seriesOpened"), data: charts.trend.map((p) => p.opened) },
    { name: t("concerns.seriesClosed"), data: charts.trend.map((p) => p.closed) },
  ];
  const flowOpts = {
    chart: { type: "bar", toolbar: { show: false }, fontFamily: "inherit", background: "transparent", animations: { enabled: false } },
    theme: chartTheme,
    colors: [CHART_OPEN, STATUS_COLOR.done],
    plotOptions: { bar: { columnWidth: "60%", borderRadius: 3, borderRadiusApplication: "end" } },
    dataLabels: { enabled: false },
    stroke: { show: false },
    xaxis: {
      type: "category", categories: trendDays,
      tickAmount: Math.min(Math.max(trendDays.length - 1, 1), 10),
      labels: { rotate: 0, hideOverlappingLabels: true, formatter: dayTick, ...axisLabel },
      axisBorder: { show: false }, axisTicks: { show: false }, tooltip: { enabled: false },
    },
    yaxis: countAxis(charts.maxFlow),
    grid: gridStyle,
    legend: topLegend,
    tooltip: {
      theme: tooltipTheme,
      x: { formatter: bucketTip },
    },
  };

  // 2 ─ where the still-open concerns currently sit on the escalation chain.
  // Radial rings = share of the open pool per level; the legend carries counts.
  const levelRows = LEVELS.map((l) => ({
    key: l, label: levelLabel(l), color: LEVEL_COLOR[l], n: analytics.levels[l] || 0,
  }));
  const levelSeries = levelRows.map((r) =>
    analytics.openTotal ? Math.round((r.n / analytics.openTotal) * 100) : 0);
  const levelOpts = {
    chart: { type: "radialBar", fontFamily: "inherit", background: "transparent", animations: { enabled: false } },
    theme: chartTheme,
    labels: levelRows.map((r) => r.label),
    colors: levelRows.map((r) => r.color),
    stroke: { lineCap: "round" },
    plotOptions: { radialBar: {
      hollow: { size: "38%" },
      track: { background: gridColor, strokeWidth: "100%", margin: 5 },
      dataLabels: {
        name: { fontSize: "11px", color: legendColor },
        value: { fontSize: "20px", fontWeight: 700, color: "var(--text-1)", formatter: (v) => `${v}%` },
        total: { show: true, label: t("concerns.openLower"), color: legendColor, fontSize: "11px", formatter: () => String(analytics.openTotal) },
      },
    } },
    legend: { show: false },
  };

  // 3 ─ how long things take: resolution span of the done rows against the
  // current wait of the open ones, over shared day buckets. Red = the
  // unresolved pool (the same reading as the "Hal qilinmagan" card).
  const AGE_BUCKETS = ["0–1", "2–3", "4–7", "8–14", "15+"];
  const ageSeries = [
    { name: statusLabel("done"),        data: analytics.ageDone },
    { name: t("concerns.cardUnresolved"), data: analytics.ageOpen },
  ];
  const ageOpts = {
    chart: { type: "bar", toolbar: { show: false }, fontFamily: "inherit", background: "transparent", animations: { enabled: false } },
    theme: chartTheme,
    colors: [STATUS_COLOR.done, CHART_OPEN],
    // Only five buckets across a full-width card — keep the columns slim.
    plotOptions: { bar: { columnWidth: "34%", borderRadius: 3, borderRadiusApplication: "end" } },
    dataLabels: { enabled: false },
    stroke: { show: false },
    xaxis: {
      categories: AGE_BUCKETS, labels: axisLabel,
      axisBorder: { show: false }, axisTicks: { show: false }, tooltip: { enabled: false },
    },
    yaxis: countAxis(analytics.ageMax),
    grid: gridStyle,
    legend: topLegend,
    tooltip: { theme: tooltipTheme, y: { formatter: (v) => `${v} ${t("concerns.itemsUnit")}` } },
  };

  // 4 + 5 ─ horizontal status stacks by department and by responsible holder.
  // Same four donut buckets on both, so the two boards are directly comparable.
  // ONE definition of the segments: the Apex series, its colour list and the
  // native board's legend all read it, so a colour can never mean two things.
  const STACK_PARTS = [
    { key: "done",    label: statusLabel("done"),        color: STATUS_COLOR.done },
    { key: "doing",   label: statusLabel("doing"),       color: STATUS_COLOR.doing },
    { key: "todo",    label: statusLabel("todo"),        color: CHART_TODO },
    { key: "overdue", label: t("concerns.chartOverdue"), color: CHART_OVERDUE },
  ];
  const STACK_COLORS = STACK_PARTS.map((p) => p.color);
  const stackSeries = (rows) =>
    STACK_PARTS.map((p) => ({ name: p.label, data: rows.map((r) => r[p.key]) }));
  const stackOpts = (labels, max) => ({
    chart: { type: "bar", stacked: true, toolbar: { show: false }, fontFamily: "inherit", background: "transparent", animations: { enabled: false } },
    theme: chartTheme,
    colors: STACK_COLORS,
    plotOptions: { bar: { horizontal: true, barHeight: "62%", borderRadius: 3, borderRadiusApplication: "end" } },
    dataLabels: { enabled: false },
    stroke: { show: false },
    xaxis: {
      categories: labels, ...countAxis(max),
      axisBorder: { show: false }, axisTicks: { show: false },
    },
    yaxis: { labels: { ...axisLabel, maxWidth: 150 } },
    grid: gridStyle,
    legend: topLegend,
    tooltip: { theme: tooltipTheme, y: { formatter: (v) => `${v} ${t("concerns.itemsUnit")}` } },
  });
  // Bars keep a constant thickness — the card grows with the row count instead
  // of squeezing twelve departments into a fixed box.
  const stackHeight = (n) => Math.max(200, n * 34 + 66);

  const catRows = analytics.categories;
  const catSeries = stackSeries(catRows);
  const catOpts = stackOpts(catRows.map((r) => categoryLabel(r.key)), catRows[0]?.total || 0);

  // 5 ─ the same stack per RESPONSIBLE HOLDER, and EVERY holder in scope: this
  // board is read to find the person who is behind, so a top-N cut hides
  // exactly the people it exists to surface. That makes it far too long for an
  // axis-labelled SVG — hence the native rows below, which is also what lets
  // each name carry its chain-step badge, the second thing a reader needs
  // about a name they may not recognise.
  const respAllRows = analytics.responsible.map((r) => ({
    ...r,
    // The un-named bucket keeps a neutral chip: it answers on no step.
    level: r.key === NO_RESP ? null : (analytics.respLevel.get(r.key) || "supervisor"),
    label: r.key === NO_RESP ? t("concerns.noResponsible") : shortOwner(r.key),
    title: r.key === NO_RESP ? t("concerns.noResponsible") : tl(r.key),
  }));
  // The level toggle: «all» first, then the chain in its own order. Every
  // segment carries its own count, so choosing one is never a guess about what
  // is behind it — and a level nobody in scope answers on stays OFFERED but
  // disabled, because segments that appear and vanish as the filters move make
  // the toggle unreadable. «all» is also the only view the un-named bucket has:
  // it answers on no step, so no level segment can hold it.
  const respLvlOpts = [
    { value: "", label: `${t("general.all")} · ${respAllRows.length}`, title: t("general.all") },
    ...LEVELS.map((l) => {
      const n = respAllRows.reduce((c, r) => c + (r.level === l ? 1 : 0), 0);
      return { value: l, label: `${levelLabel(l)} · ${n}`, title: levelLabel(l), disabled: !n };
    }),
  ];
  // A level the current filters emptied is not a level the reader can stand on.
  const respLvlSel = respLvl && respAllRows.some((r) => r.level === respLvl) ? respLvl : "";
  const respRows = respLvlSel ? respAllRows.filter((r) => r.level === respLvlSel) : respAllRows;
  // Re-taken per selection, and over the whole list rather than its first row:
  // the un-named bucket sorts last however big it is, so `[0]` is the top NAME,
  // not the top total, and every bar was being scaled against the wrong number
  // on any board where that bucket led.
  const respMax = respRows.reduce((m, r) => Math.max(m, r.total), 0);

  // One row of the board: the bar itself plus the list's gap-y-3. The floor is
  // what the card shows when nothing stretches it — a phone, where the two
  // cards stack and there is no neighbour to match.
  const RESP_ROW_H = 45;
  const RESP_GAP = 12;
  const RESP_FLOOR = 5;
  const [respFitRef, respFit] = useRowFit(RESP_ROW_H, RESP_GAP, RESP_FLOOR + 1);
  const respShown = respRows.slice(0, respFit);
  const respHidden = respRows.length - respShown.length;

  // ── Excel export ───────────────────────────────────────────────────────────
  // The page as it stands, as one workbook: the register under exactly the
  // filters on screen — through the columns the viewer has visible, in their
  // order and sort — plus every board of the analysis tab, built over the same
  // rows. The page sends its OWN figures, already in the viewer's language; the
  // backend only formats (services/concerns_export.py), so the file cannot
  // disagree with the screen it was pressed from.
  const toast = useToast();
  const [exporting, setExporting] = useState(false);

  // A notification's link — /concerns?open=<id> — opens that concern's detail.
  // It is looked up in the page's own list first; a concern the list does not
  // hold (a plant tab cut it) is fetched on its own, scope-checked server-side.
  const [openId, openDone] = useOpenParam();
  useEffect(() => {
    if (!openId || isLoading) return undefined;
    const hit = rows.find((r) => String(r.id) === String(openId));
    if (hit) { setViewRow(hit); openDone(); return undefined; }
    let alive = true;
    api.get(`/api/concerns/one/${openId}`)
      .then((r) => { if (alive) setViewRow(r.data); })
      .catch(() => { if (alive) toast.error(t("notif.recordGone")); })
      .finally(() => { if (alive) openDone(); });
    return () => { alive = false; };
  }, [openId, isLoading, rows, openDone, toast, t]);

  // «Haftalik hisobot» — the weekly PPTX deck. Admin only, and respects
  // the dates chosen on screen. It is a fixed report about both plants for
  // the period, so the confirm writes its whole scope out before anything is built.
  const [deckAsk, setDeckAsk] = useState(false);
  const [deckBusy, setDeckBusy] = useState(false);
  const [deckErr, setDeckErr] = useState("");
  const { data: deckWin } = useQuery({
    queryKey: ["concerns-deck-window", startDate, endDate],
    queryFn: () => api.get("/api/concerns/deck-window", { params: { date_from: startDate, date_to: endDate } }).then((r) => r.data),
    enabled: pageAdmin,
    staleTime: 30 * 60 * 1000,
  });

  // One register cell per column key — the export's twin of `listCell`. Where
  // the screen stacks two facts (date over time, code over leader, owner over
  // position) both travel and the file gives each its own column. Names go in
  // FULL: the short form exists for a narrow table cell, while a spreadsheet is
  // filtered by name, and there no two people may share a label.
  const exportCell = {
    num:         (r) => ({ num: concernNo(r) }),
    date:        (r) => ({ d: rowDay(r), time: rowStamp(r) ? fmtTime(rowStamp(r)) : null, filed: r.entry_date || null }),
    cell:        (r) => ({ cell: r.cell_code || null, cellLeader: r.cell_leader_name ? tl(r.cell_leader_name) : null }),
    category:    (r) => ({ category: r.category ? categoryLabel(r.category) : null, categoryColor: CATEGORY_COLOR[r.category] || null }),
    owner:       (r) => ({ owner: r.owner_name ? tl(r.owner_name) : null, ownerRole: r.owner_role ? roleLabel(r.owner_role) : null }),
    concern:     (r) => ({ text: [tx(r.concern_text || ""), r.solution ? `✓ ${tx(r.solution)}` : ""].filter(Boolean).join("\n") }),
    status:      (r) => ({ status: statusLabel(r.status), statusColor: STATUS_COLOR[r.status] || null }),
    level:       (r) => { const lv = r.level || "supervisor"; return { level: levelLabel(lv), levelColor: LEVEL_COLOR[lv] || null }; },
    responsible: (r) => ({ responsible: r.responsible_name ? tl(r.responsible_name) : null }),
    deadline:    (r) => ({ deadline: r.deadline_days ?? null, overdue: rowOverdue(r) }),
    resolution:  (r) => ({ minutes: resolutionMinutes(r) }),
    comments:    (r) => ({ comments: r.comment_count || 0 }),
  };

  const buildExportBody = () => {
    const dmy = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : "");
    const period = startDate || endDate
      ? `${fmtDate(startDate, lang) || "…"} – ${fmtDate(endDate, lang) || "…"}`
      : t("concerns.periodAll");
    const title = t("concerns.title");
    const count = `${sorted.length} ${t("concerns.itemsUnit")}`;
    // A multi-pick names what it picked while that still fits a strip cell.
    const picks = (vals, labelOf) => (vals.length <= 3
      ? vals.map(labelOf).join(", ")
      : `${vals.length} ${t("filter.selected2")}`);
    const all = t("filter.all");
    const levelBits = [
      levelSel.length ? picks(levelSel, levelLabel) : null,
      onlyMyLevel && myLevel ? t("concerns.myLevelOnly") : null,
    ].filter(Boolean);
    // The scope the numbers were taken under: period and the org chain always
    // (as far as this viewer has them), every other narrowing only while it is on.
    const meta = [
      { label: t("concerns.period"), value: period },
      ...(factorySection ? [{ label: factorySection.label, value: factorySection.display || t("factory.all") }] : []),
      ...(canFilterShift ? [{ label: t("filter.shift"), value: shiftLabel || all }] : []),
      ...(canFilterSup ? [{ label: t("tasks.colSupervisor"), value: supSel.length ? picks(supSel, (v) => supLabel.get(v) || v) : all }] : []),
      ...(cellSel.length ? [{ label: t("concerns.colCell"), value: picks(cellSel, (v) => v) }] : []),
      ...(statusSel.length ? [{ label: t("concerns.colStatus"), value: picks(statusSel, statusLabel) }] : []),
      ...(categorySel.length ? [{ label: t("concerns.colCategory"), value: picks(categorySel, categoryLabel) }] : []),
      ...(levelBits.length ? [{ label: t("concerns.colLevel"), value: levelBits.join(" · ") }] : []),
      ...(respSel.length ? [{ label: t("concerns.responsible"), value: picks(respSel, (n) => tl(n) || n) }] : []),
      ...(ownerSel.length ? [{ label: t("concerns.colOwner"), value: picks(ownerSel, (o) => tl(o) || o) }] : []),
      ...(deadlineActive ? [{ label: t("concerns.colDeadline"), value: `${deadlineMin || "0"}–${deadlineMax || "∞"}` }] : []),
      ...(search.trim() ? [{ label: t("concerns.xSearch"), value: `«${search.trim()}»` }] : []),
      { label: t("concerns.xGenerated"), value: fmtDateTime(new Date().toISOString()) },
    ];
    const dayWord = (n) => t(n === 1 ? "concerns.day" : "concerns.days");
    const parts = STACK_PARTS.map(({ key, label, color }) => ({ key, label, color }));
    return {
      filename: startDate || endDate ? `${title} ${dmy(startDate)}–${dmy(endDate)}` : title,
      title,
      subtitle: period,
      caption: `📊 ${title} · ${period} · ${count}`,
      sheets: {
        overview: t("concerns.xShOverview"), trend: t("concerns.xShTrend"),
        analysis: t("concerns.viewAnalytics"), register: t("concerns.xShRegister"),
      },
      labels: {
        kpi: t("concerns.xKpis"), insights: t("concerns.xInsights"),
        count: t("concerns.xCount"), share: t("concerns.xShare"),
        total: t("concerns.kpiTotal"), empty: t("concerns.empty"),
      },
      meta,
      // The donut's four disjoint buckets — an overdue row has left its
      // todo/doing bucket — framed by the total and the unresolved pool.
      kpis: [
        { label: t("concerns.kpiTotal"), value: charts.total, color: CHART_BRAND },
        { label: statusLabel("done"), value: charts.done, color: STATUS_COLOR.done,
          hint: charts.total ? `${Math.round((charts.done / charts.total) * 100)}%` : "" },
        { label: statusLabel("doing"), value: charts.doing, color: STATUS_COLOR.doing },
        { label: statusLabel("todo"), value: charts.todo, color: CHART_TODO },
        { label: t("concerns.chartOverdue"), value: charts.overdue, color: CHART_OVERDUE },
        { label: t("concerns.cardUnresolved"), value: charts.todo + charts.doing + charts.overdue, color: CHART_BRAND },
      ],
      // The three headline cards, over the same period + chain they read on screen.
      insights: [
        { label: t("concerns.kpiLongestOpen"), color: "#ef4444", empty: t("concerns.allClear"),
          ...(insights.longest ? {
            // The number rides along: it is how the row is found on the register tab.
            subject: `№${concernNo(insights.longest.row)} · ${tx(insights.longest.row.concern_text)}`,
            value: insights.longest.age, unit: dayWord(insights.longest.age),
          } : {}) },
        { label: t("concerns.kpiSlowestBrigadir"), color: "#f59e0b", empty: t("concerns.noData"),
          ...(insights.slowest ? {
            subject: tl(insights.slowest.name), value: insights.slowest.avg,
            unit: `${dayWord(insights.slowest.avg)} · ${t("concerns.avgSuffix")}`,
          } : {}) },
        { label: t("concerns.kpiPeakDate"), color: "#3b82f6", empty: t("concerns.allClear"),
          ...(insights.peak ? {
            subject: fmtDate(insights.peak.date, lang), value: insights.peak.count, unit: t("concerns.openLower"),
          } : {}) },
      ],
      status: charts.total ? {
        title: t("concerns.chartStatusTitle"), colLabel: t("concerns.colStatus"),
        rows: donutRows.map((r) => ({ label: r.label, n: r.n, color: r.color })),
      } : null,
      levels: analytics.openTotal ? {
        title: t("concerns.chartLevels"), subtitle: t("concerns.chartLevelsSub"), colLabel: t("concerns.colLevel"),
        rows: levelRows.map((r) => ({ label: r.label, n: r.n, color: r.color })),
      } : null,
      trend: charts.trend.length ? {
        title: t("concerns.chartTrend"), subtitle: `${t("concerns.chartTrendSub")} · ${t("concerns.chartFlowSub")}`,
        flowTitle: t("concerns.chartFlow"),
        colDate: t("concerns.colDate"), colOpened: t("concerns.seriesOpened"),
        colClosed: t("concerns.seriesClosed"), colOpen: t("concerns.seriesOpen"),
        rows: charts.trend.map((p) => ({ d: p.day, opened: p.opened, closed: p.closed, open: p.open })),
      } : null,
      age: charts.total ? {
        title: t("concerns.chartAge"), subtitle: t("concerns.chartAgeSub"), colBucket: t("concerns.xDays"),
        buckets: AGE_BUCKETS,
        series: ageSeries.map((s, i) => ({ name: s.name, data: s.data, color: [STATUS_COLOR.done, CHART_OPEN][i] })),
      } : null,
      categories: catRows.length ? {
        title: t("concerns.chartByCategory"), subtitle: t("concerns.chartByCategorySub"),
        colLabel: t("concerns.colCategory"), parts,
        rows: catRows.map((r) => ({
          label: categoryLabel(r.key), color: CATEGORY_COLOR[r.key] || null,
          done: r.done, doing: r.doing, todo: r.todo, overdue: r.overdue, total: r.total,
        })),
      } : null,
      // Every holder the board's level toggle leaves in — the card cuts the list
      // to what fits beside its neighbour, the file does not.
      responsible: respRows.length ? {
        title: t("concerns.chartByResp"),
        subtitle: [t("concerns.chartByRespSub").replace("{n}", String(respRows.length)),
                   respLvlSel ? levelLabel(respLvlSel) : null].filter(Boolean).join(" · "),
        colName: t("concerns.responsible"), colLevel: t("concerns.colLevel"), parts,
        rows: respRows.map((r) => ({
          name: r.title, none: r.key === NO_RESP,
          level: r.level ? levelLabel(r.level) : "", levelColor: r.level ? LEVEL_COLOR[r.level] : null,
          done: r.done, doing: r.doing, todo: r.todo, overdue: r.overdue, total: r.total,
        })),
      } : null,
      register: {
        title: t("concerns.listTitle"),
        countLabel: count,
        columns: visibleCols.map((c) => ({ key: c.key, label: t(c.labelKey) })),
        labels: {
          time: t("concerns.xTime"), created: t("concerns.createdDate"),
          leader: t("concerns.colLeader"), role: t("concerns.xRole"),
          duration: `${t("concerns.colResolution")} (${t("general.unitHour")}:${t("general.unitMin")})`,
        },
        rows: sorted.map((r) => Object.assign({}, ...visibleCols.map((c) => exportCell[c.key]?.(r) || {}))),
      },
      // The two stage sheets — which steps each concern went through and how
      // long it held on each. A row's trail is not on the page, so only the
      // ids (in the register's order) and the words travel; the server reads
      // each trail through the history modal's own function.
      stages: {
        ids: sorted.map((r) => r.id),
        lang,
        sheets: { summary: t("concerns.xShStages"), log: t("concerns.xShStageLog") },
        summary: { title: t("concerns.xStagesTitle"), subtitle: t("concerns.xStagesSub"), count },
        log: { title: t("concerns.xLogTitle"), subtitle: t("concerns.xLogSub") },
        labels: {
          num: t("concerns.colNum"), filed: t("concerns.createdDate"), cell: t("concerns.colCell"),
          text: t("concerns.colConcern"), status: t("concerns.colStatus"), level: t("concerns.colLevel"),
          path: t("concerns.xPath"), moves: t("concerns.xMoves"), total: t("concerns.xTotalTime"),
          step: t("concerns.xStep"), holder: t("concerns.responsible"), since: t("concerns.xArrived"),
          until: t("concerns.xLeft"), held: t("concerns.xHeld"), outcome: t("concerns.xOutcome"),
          note: t("concerns.xNote"), actor: t("concerns.actor"),
          reached: t("concerns.xReached"), average: t("concerns.xAverage"),
          unit: `(${t("general.unitHour")}:${t("general.unitMin")})`,
        },
        levels: Object.fromEntries(LEVELS.map((l) => [l, { label: levelLabel(l), color: LEVEL_COLOR[l] }])),
        statuses: Object.fromEntries(["todo", "doing", "done"].map((s) => [s, { label: statusLabel(s), color: STATUS_COLOR[s] }])),
        roles: Object.fromEntries([...LEVELS, "admin"].map((r) => [r, roleLabel(r)])),
        // The history modal's own words and colours for how a stay ended.
        outcomes: {
          up: { label: t("concerns.evUplifted"), color: "#3b82f6" },
          down: { label: t("concerns.evSentBack"), color: "#f59e0b" },
          resolved: { label: t("concerns.evResolved"), color: STATUS_COLOR.done },
          now: { label: t("concerns.evNow") },
        },
      },
    };
  };

  const exportExcel = async () => {
    setExporting(true);
    try {
      const via = await exportXlsx("/api/concerns/export.xlsx", {
        body: buildExportBody(),
        fallbackName: "concerns.xlsx",
      });
      toast.success(t(via === "download" ? "staff.exportDownloaded" : "staff.exportToast"));
    } catch (e) {
      // An error toast stays until dismissed — Telegram's WebView swallows alert().
      toast.error(`${t("concerns.exportFailed")}: ${e?.response?.data?.detail || e?.message || ""}`);
    } finally {
      setExporting(false);
    }
  };

  // The deck sends nothing but the press: the server owns the period, the
  // plants and the scope. A Gemini failure does not fail it — the file arrives
  // with plain sentences in the commentary slots — so a failure worth wording
  // here is the server's own, and it stays INSIDE the dialog.
  const onDeck = async () => {
    setDeckBusy(true);
    setDeckErr("");
    try {
      const where = await exportXlsx("/api/concerns/export.pptx", {
        body: { date_from: startDate, date_to: endDate },
        fallbackName: "xavotirlar-haftalik-hisobot.pptx",
      });
      setDeckAsk(false);
      toast.success(t(where === "download" ? "concerns.deck.downloaded" : "concerns.deck.sentToChat"));
    } catch (e) {
      const why = e?.response?.data?.detail;
      setDeckErr(typeof why === "string" && why ? why : t("concerns.deck.failed"));
    } finally {
      setDeckBusy(false);
    }
  };

  // Per-row action buttons — one source for the desktop expanded row and the
  // expanded mobile card, so the two layouts always offer the same actions.
  const rowActions = (r) => (
    <>
      {/* Always first: the table clamps long texts, so every viewer needs a
          way to read the whole concern even with no rights over it. */}
      <ActionBtn icon={Eye} label={t("concerns.view")} onClick={() => setViewRow(r)} />
      {r.can_edit && (
        <ActionBtn icon={Pencil} label={t("concerns.edit")} onClick={() => openEdit(r)} />
      )}
      {r.can_escalate && (
        <ActionBtn icon={ArrowUp} label={t("concerns.uplift")} color="#3b82f6" onClick={() => openEscalate(r, "up")} />
      )}
      {r.can_deescalate && (
        <ActionBtn icon={ArrowDown} label={t("concerns.sendBack")} color="#f59e0b" onClick={() => openEscalate(r, "down")} />
      )}
      {/* Always offered: the trail now opens with the moment the concern was
          raised, so "created at 09:14 and never handed on" is an answer too —
          and it is read-only, so every viewer who can see the row gets it. */}
      <ActionBtn icon={History} label={t("concerns.history")} onClick={() => setHistoryRow(r)} />
      {r.can_delete && (
        <ActionBtn icon={Trash2} label={t("concerns.delete")} color="#ef4444" onClick={() => setConfirmDelete(r)} />
      )}
    </>
  );

  // The same actions as ActionMenu items — a phone card's ⋮ (2026-11-20). The
  // card itself opens «Ko'rish», so the menu starts with what changes the row.
  const rowMenu = (r) => [
    { key: "view", icon: Eye, label: t("concerns.view"), onSelect: () => setViewRow(r) },
    r.can_edit && { key: "edit", icon: Pencil, label: t("concerns.edit"), onSelect: () => openEdit(r) },
    r.can_escalate && { key: "up", icon: ArrowUp, label: t("concerns.uplift"), onSelect: () => openEscalate(r, "up") },
    r.can_deescalate && { key: "down", icon: ArrowDown, label: t("concerns.sendBack"), onSelect: () => openEscalate(r, "down") },
    { key: "history", icon: History, label: t("concerns.history"), onSelect: () => setHistoryRow(r) },
    r.can_delete && { key: "delete", icon: Trash2, label: t("concerns.delete"), tone: "danger", onSelect: () => setConfirmDelete(r) },
  ];

  // ONE cell per column key — the register's <td>s live here so the
  // ColumnsPicker's hide/reorder needs no markup change of its own.
  const listCell = (key, r) => {
    switch (key) {
      // The concern's own number — quiet, but readable enough to be quoted:
      // this is how one row is named to somebody looking at another screen.
      case "num":
        return (
          <td key={key} className="px-3 py-2.5 text-center font-mono text-[11px] tabular-nums"
              style={{ color: "var(--text-3)" }}>
            {concernNo(r)}
          </td>
        );
      // The day the concern reached whoever holds it now (rowDay) over the clock
      // of that moment — for a concern that never moved, its filing day and
      // the minute it was raised. A concern that HAS moved names the day it was
      // created under both: "when was this created?" is asked of every row
      // that has been handed around, and a tooltip is unreachable on the phone
      // this runs on.
      case "date":
        return (
          <td key={key} className="px-3 py-2.5 whitespace-nowrap text-xs" style={{ color: "var(--text-2)" }}
              title={dateTitle(r)}>
            {fmtDate(rowDay(r), lang)}
            {rowStamp(r) && (
              <div className="text-[10px] tabular-nums mt-0.5" style={{ color: "var(--text-4)" }}>
                {fmtTime(rowStamp(r))}
              </div>
            )}
            {r.received_at && r.entry_date && (
              <div className="text-[10px] mt-0.5" style={{ color: "var(--text-4)" }}>
                {createdOnText(r)}
              </div>
            )}
          </td>
        );
      // Cell (the "Ячейка номер") + the leader currently assigned to it — the
      // concern's subject at a glance.
      case "cell":
        return (
          <td key={key} className="px-3 py-2.5 whitespace-nowrap">
            {r.cell_code ? (
              <>
                {/* Registry-matched codes link to the cell page; the row's own
                    expand click is stopped. */}
                <div className="font-semibold" style={{ color: "var(--text-1)" }}>
                  <CellLink id={r.cell_id}>{r.cell_code}</CellLink>
                </div>
                {r.cell_leader_name && (
                  <div className="text-[10px] mt-0.5" style={{ color: "var(--text-3)" }} title={tl(r.cell_leader_name)}>
                    {shortOwner(r.cell_leader_name)}
                  </div>
                )}
              </>
            ) : <span style={{ color: "var(--text-4)" }}>—</span>}
          </td>
        );
      // Department category
      case "category":
        return (
          <td key={key} className="px-3 py-2.5 whitespace-nowrap">
            <CategoryChip category={r.category} label={categoryLabel(r.category)} />
          </td>
        );
      // Owner = whoever created the concern; the line under the name is their
      // position.
      case "owner":
        return (
          <td key={key} className="px-3 py-2.5 whitespace-nowrap">
            <div style={{ color: "var(--text-1)" }} title={tl(r.owner_name)}>{shortOwner(r.owner_name)}</div>
            {r.owner_role && (
              <div className="text-[10px] mt-0.5" style={{ color: "var(--text-3)" }}>
                {roleLabel(r.owner_role)}
              </div>
            )}
          </td>
        );
      case "concern":
        return (
          <td key={key} className="px-3 py-2.5 min-w-[240px] max-w-sm" style={{ color: "var(--text-1)" }}>
            <div className="line-clamp-2" title={r.concern_text}>{tx(r.concern_text)}</div>
            {/* Legacy resolution note. Every note is a message in the concern's
                thread now — the ones written before that were moved there by a
                one-shot at boot — so this renders nothing at all in practice.
                It is kept as the fallback for a row that migration could not
                reach: a note nobody can read is worse than a footnote. */}
            {r.solution && (
              <div className="text-[11px] mt-1 line-clamp-1" style={{ color: "var(--text-3)" }} title={r.solution}>
                ✓ {tx(r.solution)}
              </div>
            )}
          </td>
        );
      // Status stays inline-editable → swallow the click so it doesn't toggle the row
      case "status":
        return (
          <td key={key} className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
            <StatusSelect
              status={r.status}
              label={statusLabel(r.status)}
              statusLabel={statusLabel}
              saving={savingStatusId === r.id}
              disabled={!r.can_set_status}
              options={STATUSES}
              onChange={(s) => requestStatusChange(r, s)}
            />
          </td>
        );
      // The escalation STEP the concern sits on. The holder is its own column
      // beside this one; the tooltip still carries the assigned top-manager on
      // top-level rows.
      case "level":
        return (
          <td key={key} className="px-3 py-2.5 whitespace-nowrap">
            <LevelChip
              level={r.level || "supervisor"}
              label={levelLabel(r.level || "supervisor")}
              title={r.top_manager_name ? tl(r.top_manager_name) : undefined}
            />
          </td>
        );
      // Who concretely holds it. Printed in the collision-safe short form like
      // every other person on the page (`shortOwner` answers "—" for the legacy
      // rows that name nobody); the full name stays on the tooltip, and search,
      // sort and the filter list all still run on it.
      case "responsible":
        return (
          <td key={key} className="px-3 py-2.5 whitespace-nowrap text-xs"
              style={{ color: "var(--text-2)" }}
              title={r.responsible_name ? tl(r.responsible_name) : undefined}>
            {shortOwner(r.responsible_name)}
          </td>
        );
      // Overdue = still open and past its due day (rowOverdue — the same
      // predicate as the mobile card and the charts). The cell keeps the
      // number of days the receiver gave; the day it runs out is on hover.
      case "deadline": {
        const overdue = rowOverdue(r);
        return (
          <td key={key} className="px-3 py-2.5 text-center font-mono text-[11px]"
              style={{ color: overdue ? "#ef4444" : "var(--text-2)", fontWeight: overdue ? 600 : undefined }}
              title={r.due_date ? t("concerns.dueOn").replace("{date}", fmtDate(r.due_date, lang)) : undefined}>
            {r.deadline_days ?? "—"}
          </td>
        );
      }
      // Time at the CURRENT level: done rows show the tracked span, open rows
      // count up to now, both from the last up/down move (see resolutionMinutes).
      // The tooltip names that moment so a reset timer is never a mystery.
      // Legacy done rows with no done_at timestamp show "—".
      case "resolution":
        return (
          <td key={key} className="px-3 py-2.5 text-center font-mono text-[11px]" style={{ color: "var(--text-2)" }}
              title={heldSince(r) ? `${t("concerns.heldSince")}: ${fmtDateTime(heldSince(r))}` : undefined}>
            {fmtResolution(resolutionMinutes(r))}
          </td>
        );
      // Thread — its own column so the badge is readable at a glance; the click
      // must not toggle the row open.
      case "comments":
        return (
          <td key={key} className="px-3 py-2.5 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
            <CommentsButton
              count={r.comment_count}
              label={t("concerns.commentsTitle")}
              onClick={() => setCommentsRow(r)}
            />
          </td>
        );
      default:
        return <td key={key} className="px-3 py-2.5" />;
    }
  };

  // Phone layout for the concern list — each concern is its own standalone
  // card (TableCard's `mobileCards` mode); the table (columns picked via the
  // toolbar's ColumnsPicker) keeps rendering from `sm:` up. Same data, same
  // tap-to-reveal actions, same status pill.
  const mobileList = (
    <>
      {isLoading && Array.from({ length: 4 }).map((_, i) => (
        <div key={`sk-${i}`} className="rounded-xl p-3 space-y-2" style={cardStyle}>
          <SkeletonBlock className="h-4 w-1/2" />
          <SkeletonBlock className="h-3 w-full" />
          <SkeletonBlock className="h-3 w-2/3" />
        </div>
      ))}
      {!isLoading && sorted.length === 0 && (
        <div className="rounded-xl px-3 py-8 text-center text-xs" style={{ ...cardStyle, color: "var(--text-4)" }}>
          {t("concerns.empty")}
        </div>
      )}
      {!isLoading && pageRows.map((r) => {
        const expanded = expandedId === r.id;
        // Deadline as a state, not arithmetic: days remaining until the due
        // day the server resolved, negative = overdue (rowOverdue's rule — the
        // due day itself is not yet overdue).
        const dueIso = r.status !== "done" ? r.due_date || null : null;
        const daysLeft = dueIso ? isoDiffDays(dueIso, localTodayIso()) : null;
        const overdue = daysLeft != null && daysLeft < 0;
        // Traffic-light edge strip — status at arm's length; overdue trumps.
        const strip = overdue ? "#ef4444" : STATUS_COLOR[r.status] || "var(--border)";
        return (
          <div
            key={r.id}
            // The card opens its concern (2026-11-20) — its actions are
            // behind the ⋮ below, never a second tap on «Amallar».
            onClick={() => setViewRow(r)}
            className="rounded-xl p-3 flex flex-col gap-2.5 cursor-pointer"
            style={{
              border: "1px solid var(--border)",
              borderLeft: `3px solid ${strip}`,
              background: expanded ? "var(--bg-inner)" : "var(--bg-card)",
            }}
          >
            {/* the concern's number + date + inline-editable status (tap must
                not toggle the card) — the same number the table shows, so a
                concern read on a phone can be named to somebody looking at the
                desktop register. */}
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-baseline gap-1.5 min-w-0">
                <span className="font-mono text-xs tabular-nums flex-shrink-0" style={{ color: "var(--text-3)" }}>
                  {concernNo(r)}.
                </span>
                <span className="text-xs truncate" style={{ color: "var(--text-3)" }}>
                  {/* The phone's one date form (no year inside this one). */}
                  {phoneDay(rowDay(r), lang)}
                  {/* …and its clock, same as the table's date column: the move,
                      or the minute it was raised. */}
                  {rowStamp(r) && <span className="tabular-nums">, {fmtTime(rowStamp(r))}</span>}
                </span>
              </span>
              <span className="flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                <StatusSelect
                  status={r.status}
                  label={statusLabel(r.status)}
                  statusLabel={statusLabel}
                  saving={savingStatusId === r.id}
                  disabled={!r.can_set_status}
                  options={STATUSES}
                  onChange={(s) => requestStatusChange(r, s)}
                />
              </span>
            </div>

            {/* the concern itself is the headline */}
            <div className="text-sm font-semibold leading-snug" style={{ color: "var(--text-1)" }}>
              {tx(r.concern_text)}
            </div>
            {r.solution && (
              <div className="flex items-start gap-1.5 rounded-lg px-2.5 py-2 text-xs leading-snug"
                   style={{ background: `${STATUS_COLOR.done}14` }}>
                <Check size={12} className="flex-shrink-0 mt-px" style={{ color: STATUS_COLOR.done }} />
                <span>
                  <span className="font-semibold" style={{ color: STATUS_COLOR.done }}>{t("concerns.fieldSolution")}: </span>
                  <span style={{ color: "var(--text-2)" }}>{tx(r.solution)}</span>
                </span>
              </div>
            )}

            {/* labelled facts — fixed positions, no guessing which name is which */}
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <MobField label={t("concerns.colCell")}>
                {r.cell_code ? <CellLink id={r.cell_id}>{r.cell_code}</CellLink> : "—"}
                {/* On a leader's phone the cell's leader is the reader. */}
                {r.cell_leader_name && !isMe(r.cell_leader_name) && (
                  <div className="text-xs" style={{ color: "var(--text-3)" }}>{shortOwner(r.cell_leader_name)}</div>
                )}
              </MobField>
              <div className="min-w-0">
                <div className="text-xs uppercase tracking-wide font-semibold mb-0.5" style={{ color: "var(--text-3)" }}>
                  {t("concerns.colCategory")}
                </div>
                <CategoryChip category={r.category} label={categoryLabel(r.category)} />
              </div>
              {!isMe(r.owner_name) && (
                <MobField label={t("concerns.colOwner")}>
                  {shortOwner(r.owner_name)}
                  {r.owner_role && (
                    <div className="text-xs" style={{ color: "var(--text-3)" }}>{roleLabel(r.owner_role)}</div>
                  )}
                </MobField>
              )}
              {/* Who holds it and on which step — left out on a leader's
                  phone while it is with the leader («Daraja: Lider», their own
                  name), the case of nearly every card there. */}
              {!(leaderPhone && (r.level === "leader" || isMe(r.responsible_name))) && (
                <>
                  <MobField label={t("concerns.responsible")}>
                    {r.responsible_name ? shortOwner(r.responsible_name) : levelLabel(r.level || "supervisor")}
                  </MobField>
                  <div className="min-w-0">
                    <div className="text-xs uppercase tracking-wide font-semibold mb-0.5" style={{ color: "var(--text-3)" }}>
                      {t("concerns.colLevel")}
                    </div>
                    <LevelChip
                      level={r.level || "supervisor"}
                      label={levelLabel(r.level || "supervisor")}
                      title={r.top_manager_name ? tl(r.top_manager_name) : undefined}
                    />
                  </div>
                </>
              )}
              {daysLeft != null && (
                <div className="min-w-0">
                  <div className="text-xs uppercase tracking-wide font-semibold mb-0.5" style={{ color: "var(--text-3)" }}>
                    {t("concerns.deadline")}
                  </div>
                  {overdue ? (
                    <div className="text-xs font-semibold flex items-center gap-1" style={{ color: "#ef4444" }}>
                      <AlertTriangle size={12} className="flex-shrink-0" />
                      {t("concerns.chartOverdue")} — {-daysLeft} {t(-daysLeft === 1 ? "concerns.day" : "concerns.days")}
                    </div>
                  ) : (
                    <div className="text-xs flex items-center gap-1" style={{ color: "var(--text-1)" }}>
                      <Clock size={12} className="flex-shrink-0" style={{ color: "var(--text-3)" }} />
                      {daysLeft} {t("concerns.daysLeft")}
                    </div>
                  )}
                </div>
              )}
              {resolutionMinutes(r) != null && (
                <MobField label={t("concerns.colResolution")}>
                  <span className="inline-flex items-center gap-1 tabular-nums"
                        title={heldSince(r) ? `${t("concerns.heldSince")}: ${fmtDateTime(heldSince(r))}` : undefined}>
                    <Timer size={12} className="flex-shrink-0" style={{ color: "var(--text-3)" }} />
                    {fmtResolution(resolutionMinutes(r))}
                  </span>
                </MobField>
              )}
              {/* A concern that has moved is dated by the move (the line at the
                  top); the day it was raised is a fact of its own here, as it
                  is under the table's date. */}
              {r.received_at && r.entry_date && (
                <MobField label={t("concerns.createdAt")}>
                  <span className="tabular-nums">
                    {phoneDay(r.entry_date, lang)}{r.created_at ? `, ${fmtTime(r.created_at)}` : ""}
                  </span>
                </MobField>
              )}
            </div>

            {/* The thread and the row's ⋮ on one row: the phone has no
                Comments column to carry the one, and the ⋮ holds what the
                desktop's expanded row offers. */}
            <div className="flex items-center justify-between gap-2 pt-2" style={{ borderTop: "1px solid var(--border)" }}
                 onClick={(e) => e.stopPropagation()}>
              <CommentsButton
                count={r.comment_count}
                label={t("concerns.commentsTitle")}
                onClick={() => setCommentsRow(r)}
              />
              <ActionMenu label={`${t("concerns.actions")}: №${concernNo(r)}`} items={rowMenu(r)} />
            </div>
          </div>
        );
      })}
    </>
  );

  return (
    <Layout title={t("concerns.title")}>
      {/* ONE-ROW filter bar for the whole page — the period, then the pinned
          shift / brigadir / cell / category dropdowns, then «Filtrlar» with the
          rest (plant / status / owner / level / …). Every active narrowing
          surfaces as a chip; below md all of them live in the sheet. */}
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <DateRangePicker
          dateFrom={startDate}
          dateTo={endDate}
          setDateFrom={setStartDate}
          setDateTo={setEndDate}
          compactLabel
          triggerClassName="px-3 py-2 text-sm"
        />
        <FilterPanel sections={pageSections} onClearAll={clearPage} />
        {/* The page as a report, under exactly the filters on screen — last on
            the row so it sits at the toolbar's right edge. A DIRECT child of
            the row on purpose: FilterPanel's fit check measures the row's
            children, and this button is one of them. Icon only on a phone,
            where the row has no room for a word. */}
        <Button
          size="lg"
          variant="secondary"
          className="ml-auto max-md:hidden"
          loading={exporting}
          disabled={isLoading || sorted.length === 0}
          icon={!exporting ? <FileSpreadsheet size={14} /> : null}
          onClick={exportExcel}
          title={t("concerns.export")}
          aria-label={t("concerns.export")}
        >
          <span className="hidden sm:inline">{t("concerns.export")}</span>
        </Button>
        {/* The weekly deck. Admin only — it covers every unit on both plants.
            It is NOT filtered by the toolbar beside it, so it never fires
            without its confirm: «Excel» and this button produce reports about
            different periods and scopes, and only the dialog says so. */}
        {pageAdmin && (
          <Button
            size="lg"
            variant="secondary"
            className="max-md:hidden"
            loading={deckBusy}
            icon={!deckBusy ? <Presentation size={14} /> : null}
            onClick={() => { setDeckErr(""); setDeckAsk(true); }}
            title={t("concerns.deck.btn")}
            aria-label={t("concerns.deck.btn")}
          >
            <span className="hidden lg:inline">{t("concerns.deck.btn")}</span>
          </Button>
        )}
      </div>

      {/* KPIs — three headline insights (rich, colour-coded cards). Units are
          pluralised ("1 day" / "3 days"; invariant in uz, abbreviated in ru)
          and accent colours come from theme-aware --kpi-* variables. */}
      {!leaderPhone && (
      <>
      <p className="md:hidden text-xs mb-1.5" style={{ color: "var(--text-3)" }}>{P.insightScope}</p>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
        {/* 1 ─ longest-running unresolved problem */}
        <InsightCard icon={Hourglass} tint="#ef4444" label={t("concerns.kpiLongestOpen")}>
          {insights.longest ? (
            <>
              <Subject text={tx(insights.longest.row.concern_text)} title={insights.longest.row.concern_text} />
              <Metric value={insights.longest.age} unit={t(insights.longest.age === 1 ? "concerns.day" : "concerns.days")} color="var(--kpi-red)" />
            </>
          ) : (
            <Empty icon={ShieldCheck} color="#22c55e" text={t("concerns.allClear")} />
          )}
        </InsightCard>

        {/* 2 ─ slowest-resolving brigadir */}
        <InsightCard icon={Gauge} tint="#f59e0b" label={t("concerns.kpiSlowestBrigadir")}>
          {insights.slowest ? (
            <>
              <Subject text={tl(insights.slowest.name)} />
              <Metric value={insights.slowest.avg} unit={t(insights.slowest.avg === 1 ? "concerns.day" : "concerns.days")} suffix={t("concerns.avgSuffix")} color="var(--kpi-amber)" />
            </>
          ) : (
            <Empty icon={Gauge} color="var(--text-4)" text={t("concerns.noData")} />
          )}
        </InsightCard>

        {/* 3 ─ date carrying the most still-open concerns */}
        <InsightCard icon={CalendarClock} tint="#3b82f6" label={t("concerns.kpiPeakDate")}>
          {insights.peak ? (
            <>
              <Subject text={fmtDate(insights.peak.date, lang)} />
              <Metric value={insights.peak.count} unit={t("concerns.openLower")} color="var(--kpi-blue)" />
            </>
          ) : (
            <Empty icon={ShieldCheck} color="#22c55e" text={t("concerns.allClear")} />
          )}
        </InsightCard>
      </div>
      </>
      )}

      {/* Page view tabs — register vs chart board. Filtering lives in the ONE
          page-level bar above; only the text search follows the view (on the
          register it sits in the TableCard toolbar). */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <SegmentedToggle
          value={view}
          onChange={setView}
          size={phone ? "lg" : "md"}
          options={[["list", t("concerns.viewList")], ["analytics", t("concerns.viewAnalytics")]]}
        />
        {/* A phone keeps the filter row for the period, the filters and their
            chips; the reports (Excel, the deck) sit behind this ⋮ on the view
            row, where a 320px screen has room for it (audit F3b). */}
        {phone && (
          <div className="ml-auto">
            <ActionMenu
              label={t("concerns.actions")}
              items={[
                {
                  key: "excel", icon: FileSpreadsheet, label: t("concerns.export"),
                  disabled: exporting || isLoading || sorted.length === 0,
                  onSelect: exportExcel,
                },
                pageAdmin && {
                  key: "deck", icon: Presentation, label: t("concerns.deck.btn"),
                  disabled: deckBusy,
                  onSelect: () => { setDeckErr(""); setDeckAsk(true); },
                },
              ]}
            />
          </div>
        )}
        {view === "analytics" && (
          <>
            <div className="flex-1" />
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={t("concerns.search")}
              className="w-full sm:w-44"
            />
          </>
        )}
      </div>

      {/* ── Analytics tab — every board is computed from the fully filtered rows,
          so period / shift / brigadir / status / search reshape them live. */}
      {view === "analytics" && (
        <div className="pb-8 space-y-3">
          {/* Trend line + end-of-day status strip · status donut */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <ChartCard className="lg:col-span-2" icon={TrendingUp} title={t("concerns.chartTrend")} subtitle={t(`concerns.chartTrendSub${grainSuffix}`)}>
              {isLoading ? (
                <div className="p-4"><SkeletonChart className="h-52" /></div>
              ) : charts.trend.length ? (
                <>
                  <div className="px-1 pt-1">
                    <Chart ready={chartsReady} height={232} options={lineOpts} series={lineSeries} type="area" />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 mt-auto">
                    {openCards.map((c) => (
                      <div key={c.label} className="px-4 py-3 flex flex-col gap-1.5" style={{ borderTop: "1px solid var(--border)", borderRight: "1px solid var(--border)" }}>
                        <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider font-semibold" style={{ color: "var(--text-3)" }}>
                          <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: c.color }} />
                          <span className="truncate">{c.label}</span>
                        </div>
                        <div className="text-xl font-bold font-mono leading-none" style={{ color: c.color }}>{c.n}</div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <NoChart height={232} text={t("concerns.noData")} />
              )}
            </ChartCard>

            <ChartCard icon={PieChart} title={t("concerns.chartStatusTitle")}>
              {isLoading ? (
                <div className="p-4"><SkeletonChart className="h-52" /></div>
              ) : charts.total ? (
                <div className="p-4 flex flex-col items-center gap-3">
                  <Chart ready={chartsReady} height={180} options={donutOpts} series={donutSeries} type="donut" />
                  <div className="w-full space-y-2">
                    {donutRows.map((r) => (
                      <div key={r.label} className="flex items-center gap-2 text-xs">
                        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: r.color }} />
                        <span className="flex-1 truncate" style={{ color: "var(--text-2)" }}>{r.label}</span>
                        <span className="font-bold tabular-nums" style={{ color: "var(--text-1)" }}>{r.n}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <NoChart height={180} text={t("concerns.noData")} />
              )}
            </ChartCard>
          </div>

          {/* Inflow vs outflow per day · where the open pool sits on the chain */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <ChartCard className="lg:col-span-2" icon={ArrowLeftRight} title={t("concerns.chartFlow")} subtitle={t(`concerns.chartFlowSub${grainSuffix}`)}>
              {isLoading ? (
                <div className="p-4"><SkeletonChart className="h-52" /></div>
              ) : charts.trend.length ? (
                <div className="px-1 pt-1 pb-1">
                  <Chart ready={chartsReady} height={244} options={flowOpts} series={flowSeries} type="bar" />
                </div>
              ) : (
                <NoChart height={244} text={t("concerns.noData")} />
              )}
            </ChartCard>

            <ChartCard icon={Layers} title={t("concerns.chartLevels")} subtitle={t("concerns.chartLevelsSub")}>
              {isLoading ? (
                <div className="p-4"><SkeletonChart className="h-52" /></div>
              ) : analytics.openTotal ? (
                <div className="p-4 flex flex-col items-center gap-3">
                  <Chart ready={chartsReady} height={210} options={levelOpts} series={levelSeries} type="radialBar" />
                  <div className="w-full space-y-2">
                    {levelRows.map((r) => (
                      <div key={r.key} className="flex items-center gap-2 text-xs">
                        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: r.color }} />
                        <span className="flex-1 truncate" style={{ color: "var(--text-2)" }}>{r.label}</span>
                        <span className="font-bold tabular-nums" style={{ color: "var(--text-1)" }}>{r.n}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <NoChart height={210} text={t("concerns.allClear")} />
              )}
            </ChartCard>
          </div>

          {/* The same four buckets read two ways — by department, and by the
              person answering for them — side by side, because the pair is the
              question: a department that is behind is behind on somebody's
              desk. The responsible board is ONE column here, cut to the rows
              that fit beside its neighbour, with the rest a tap away. */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <ChartCard icon={Tag} title={t("concerns.chartByCategory")} subtitle={t("concerns.chartByCategorySub")}>
              {isLoading ? (
                <div className="p-4"><SkeletonChart className="h-52" /></div>
              ) : catRows.length ? (
                <div className="px-1 pt-1 pb-1">
                  <Chart ready={chartsReady} height={stackHeight(catRows.length)} options={catOpts} series={catSeries} type="bar" />
                </div>
              ) : (
                <NoChart height={220} text={t("concerns.noData")} />
              )}
            </ChartCard>

            {/* Status stack per responsible holder, each name badged with the
                step they answer on. The level toggle is the card's own control
                (header, the platform's place for one) and narrows nothing but
                this board. */}
            <ChartCard
              icon={UserCheck}
              title={t("concerns.chartByResp")}
              subtitle={t("concerns.chartByRespSub").replace("{n}", String(respRows.length))}
              right={
                <SegmentedToggle
                  size="sm"
                  value={respLvlSel}
                  onChange={setRespLvl}
                  options={respLvlOpts}
                  ariaLabel={t("concerns.colLevel")}
                />
              }
            >
              {isLoading ? (
                <div className="p-4"><SkeletonChart className="h-52" /></div>
              ) : respRows.length ? (
                // flex-1 + min-h-0: the card stretches to the grid row (its
                // neighbour's height) and the list area takes what is left, so
                // the two cards end level. The floor is what a phone shows,
                // where nothing stretches this card at all.
                <div className="p-4 flex-1 flex flex-col min-h-0">
                  <StackLegend parts={STACK_PARTS} />
                  <div
                    ref={respFitRef}
                    className="flex-1 min-h-0 overflow-hidden"
                    style={{ minHeight: Math.min(respRows.length, RESP_FLOOR) * RESP_ROW_H - RESP_GAP }}
                  >
                    <ResponsibleList
                      rows={respShown}
                      max={respMax}
                      parts={STACK_PARTS}
                      levelLabel={levelLabel}
                      unit={t("concerns.itemsUnit")}
                    />
                  </div>
                  {/* What was cut says so, and how many — a list that simply
                      stops is a list the reader believes they have read. */}
                  {respHidden > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="w-full mt-3 flex-shrink-0"
                      onClick={() => setRespAllOpen(true)}
                    >
                      {t("concerns.respMore").replace("{n}", String(respHidden))}
                      <ChevronDown size={13} />
                    </Button>
                  )}
                </div>
              ) : (
                <NoChart height={220} text={t("concerns.noData")} />
              )}
            </ChartCard>
          </div>

          {/* How long things take: resolved spans vs the wait of what is open */}
          <ChartCard icon={Hourglass} title={t("concerns.chartAge")} subtitle={t("concerns.chartAgeSub")}>
            {isLoading ? (
              <div className="p-4"><SkeletonChart className="h-52" /></div>
            ) : charts.total ? (
              <div className="px-1 pt-1 pb-1">
                <Chart ready={chartsReady} height={252} options={ageOpts} series={ageSeries} type="bar" />
              </div>
            ) : (
              <NoChart height={252} text={t("concerns.noData")} />
            )}
          </ChartCard>
        </div>
      )}

      {/* ── Concerns tab — the register: canonical POSITIONS-style TableCard
          with per-column sort. */}
      {view === "list" && (
      <div ref={listTopRef} className="mb-8 scroll-mt-4">
      <TableCard
        icon={ClipboardList}
        scrollRef={tableScrollRef}
        title={t("concerns.listTitle")}
        wrap
        mobile={mobileList}
        mobileCards
        mobileUntil="md"
        right={
          <div className="flex items-center gap-2">
            {/* "My level only" — chain roles narrow the table to the concerns
                currently sitting on their step; admins slice by level via the
                Filtrlar multi-select instead. Off (= all) by default. */}
            {myLevel && (
              <SegmentedToggle
                value={onlyMyLevel}
                onChange={setOnlyMyLevel}
                options={[[false, t("general.all")], [true, t("concerns.myLevelOnly")]]}
              />
            )}
            <span className="text-[11px] max-md:text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-4)" }}>
              {filtered.length}
            </span>
          </div>
        }
        toolbar={
          <>
            {/* Mobile: search takes its own full row (w-full wraps) while the
                add button stretches over the rest of the second row (label
                always on one line). Desktop: inline row. Filtering lives in the
                ONE page-level bar at the top — this toolbar only searches. */}
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={t("concerns.search")}
              className="w-full sm:w-44"
            />
            {!readOnly && (
              <Button
                size="lg"
                className="flex-1 sm:flex-none whitespace-nowrap max-md:min-h-[44px]"
                icon={<Plus size={14} />}
                onClick={openCreate}
              >
                {t("concerns.add")}
              </Button>
            )}
            {/* Hidden below `sm:` — that is where TableCard swaps the table for
                the stacked cards, and a picker over a table nobody can see is a
                control with no effect. */}
            <ColumnsPicker
              className="ml-auto hidden md:block"
              columns={COLS.map((c) => ({ key: c.key, label: t(c.labelKey), locked: LOCKED_COLS.has(c.key) }))}
              order={colCfg.order}
              hidden={colCfg.hidden}
              onChange={onColsChange}
            />
          </>
        }
      >
              <thead>
                <tr>
                  {visibleCols.map((c) => (
                    <Th key={c.key} icon={c.icon} label={t(c.labelKey)} k={c.key}
                        sort={sort} onSort={c.sortable === false ? undefined : onSort}
                        hint={c.hintKey ? t(c.hintKey) : undefined}
                        align={c.align} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {isLoading && Array.from({ length: 6 }).map((_, i) => (
                  <tr key={`sk-${i}`}>
                    {visibleCols.map((c) => (
                      <td key={c.key} className="px-3 py-2.5"><SkeletonBlock className="h-4 w-full" /></td>
                    ))}
                  </tr>
                ))}
                {!isLoading && sorted.length === 0 && (
                  <tr><td colSpan={visibleCols.length} className="px-3 py-8 text-center" style={{ color: "var(--text-4)" }}>
                    {t("concerns.empty")}
                  </td></tr>
                )}
                {!isLoading && pageRows.map((r) => {
                  const expanded = expandedId === r.id;
                  return (
                    <Fragment key={r.id}>
                      {/* Click a row to reveal its action bar (Staff-style). */}
                      <tr
                        onClick={() => setExpandedId(expanded ? null : r.id)}
                        className="align-top cursor-pointer"
                        style={{ background: expanded ? "var(--bg-inner)" : "transparent" }}
                      >
                        {visibleCols.map((c) => listCell(c.key, r))}
                      </tr>
                      {/* Every row is expandable — the action bar always carries
                          at least «Ko'rish», even for a viewer with no rights. */}
                      {expanded && (
                        <tr style={{ background: "var(--bg-inner)" }}>
                          <td colSpan={visibleCols.length} className="px-3 py-2" style={{ borderBottom: "1px solid var(--border)" }}>
                            <div className="flex flex-wrap items-center gap-2">
                              {rowActions(r)}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
      </TableCard>
      <Pagination page={page} pageCount={pageCount} total={sorted.length} pageSize={PAGE_SIZE} onPage={goPage} />
      </div>
      )}

      {/* Create / edit modal */}
      {modalOpen && (
        <Modal
          onClose={closeModal}
          title={form.id ? t("concerns.editTitle") : t("concerns.addTitle")}
          footer={
            <>
              <Button variant="secondary" onClick={closeModal}>{t("concerns.cancel")}</Button>
              <Button loading={saveMutation.isPending} onClick={submit}>{t("concerns.save")}</Button>
            </>
          }
        >
              {/* Target — where the concern is raised to (create only; the level
                  and its holder are fixed once created). Each role raises it to
                  the step above them; admins choose the level and the person. */}
              {!form.id && isAdmin && (
                <Field label={t("concerns.colLevel")}>
                  <StyledSelect
                    value={form.level}
                    onChange={(v) => {
                      setCellSupervisor("");   // re-locks the brigadir step below
                      setForm((f) => ({
                        ...f, level: v, shift: "", shift_manager_profile_id: null, top_manager_profile_id: null, cell_code: "",
                      }));
                    }}
                    options={["shift-manager", "top-manager"].map((l) => ({ value: l, label: levelLabel(l) }))}
                  />
                </Field>
              )}
              {!form.id && isAdmin && form.level === "shift-manager" && (
                <Field label={t("concerns.fieldShift")} required>
                  <StyledSelect
                    value={form.shift ? String(form.shift) : ""}
                    onChange={(v) => {
                      // A new shift means new units: the holder, the brigadir and
                      // the cell all belonged to the old one.
                      setCellSupervisor("");
                      setForm((f) => ({
                        ...f, shift: v ? Number(v) : "", shift_manager_profile_id: null, cell_code: "",
                      }));
                    }}
                    options={[{ value: "1", label: t("concerns.shift1") }, { value: "2", label: t("concerns.shift2") }]}
                    placeholder={t("concerns.pickShift")}
                  />
                </Field>
              )}
              {!form.id && formLevel === "shift-manager" && (
                <Field label={t("concerns.fieldShiftManager")} required>
                  <StyledSelect
                    value={form.shift_manager_profile_id ? String(form.shift_manager_profile_id) : ""}
                    onChange={(v) => setForm((f) => ({ ...f, shift_manager_profile_id: v ? Number(v) : null }))}
                    options={shiftManagerOptions}
                    placeholder={t(isAdmin && !form.shift ? "concerns.pickShiftFirst" : "concerns.pickShiftManager")}
                  />
                </Field>
              )}
              {!form.id && formLevel === "top-manager" && (
                <Field label={t("concerns.fieldTopManager")} required>
                  <StyledSelect
                    value={form.top_manager_profile_id ? String(form.top_manager_profile_id) : ""}
                    onChange={(v) => setForm((f) => ({ ...f, top_manager_profile_id: v ? Number(v) : null }))}
                    options={topManagerOptions}
                    placeholder={t("concerns.pickTopManager")}
                  />
                </Field>
              )}

              {/* Brigadir — narrows the cell picker below to one unit's cells.
                  Only shown when the viewer's scope spans several supervisors
                  (a supervisor/leader already sees just their own cells), and
                  only unlocked once the target holder above has been named —
                  the form is a cascade: shift → smena menejeri → brigadir. */}
              {supervisorOptions.length > 1 && (
                <Field label={t("concerns.fieldSupervisor")}>
                  <StyledSelect
                    disabled={!targetPicked}
                    value={cellSupervisor}
                    onChange={(v) => {
                      setCellSupervisor(v);
                      // Drop a cell that no longer belongs to the picked unit.
                      setForm((f) => {
                        const keep = !v || cells.some(
                          (c) => c.cell === f.cell_code && String(c.supervisor_id) === v,
                        );
                        return keep ? f : { ...f, cell_code: "" };
                      });
                    }}
                    options={cellSupOptions}
                    placeholder={targetPicked
                      ? t("concerns.allSupervisors")
                      : t(formLevel === "top-manager" ? "concerns.pickTopManagerFirst" : "concerns.pickShiftManagerFirst")}
                    searchable
                    searchPlaceholder={t("concerns.searchSupervisor")}
                  />
                </Field>
              )}

              {/* Cell — the "Ячейка номер"; a searchable picker over the cells
                  in scope (each labelled with the leader assigned to it),
                  narrowed to the brigadir picked above. */}
              <Field label={t("concerns.fieldCell")} required>
                <StyledSelect
                  value={form.cell_code}
                  onChange={(v) => setForm((f) => ({ ...f, cell_code: v }))}
                  options={cellOptions}
                  placeholder={t("concerns.pickCell")}
                  searchable
                  searchPlaceholder={t("concerns.searchCell")}
                />
              </Field>

              {/* Category — the department bucket ("по отделам"). */}
              <Field label={t("concerns.fieldCategory")} required>
                <StyledSelect
                  value={form.category}
                  onChange={(v) => setForm((f) => ({ ...f, category: v }))}
                  options={CATEGORIES.map((c) => ({
                    value: c,
                    label: (
                      <span className="inline-flex items-center gap-2.5">
                        <CategoryIconChip category={c} />
                        {categoryLabel(c)}
                      </span>
                    ),
                  }))}
                  placeholder={t("concerns.pickCategory")}
                />
              </Field>

              {/* Date */}
              <Field label={t("concerns.fieldDate")}>
                <DateRangePicker
                  single
                  dateFrom={form.entry_date} dateTo={form.entry_date}
                  setDateFrom={(iso) => setForm((f) => ({ ...f, entry_date: iso }))}
                  setDateTo={() => {}}
                  triggerClassName="px-3 py-2 text-sm w-full"
                />
              </Field>

              {/* Concern text (the owner is stamped server-side: the creator) */}
              <Field label={t("concerns.fieldConcern")} required>
                <textarea
                  value={form.concern_text}
                  onChange={(e) => setForm((f) => ({ ...f, concern_text: e.target.value }))}
                  rows={3}
                  className="w-full rounded-lg px-3 py-2 text-sm outline-none resize-none"
                  style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-1)" }}
                />
              </Field>

              {/* Status (edit only — a new concern always opens at "To do", and
                  only its responsible holder may change the status) + the
                  deadline, which is the holder's too: asked when the concern is
                  taken into work, movable while it is there, never on create —
                  where the form says who will set it instead. */}
              {form.id ? (
                <div className={`grid gap-3 ${deadlineEditable ? "grid-cols-2" : "grid-cols-1"}`}>
                  <Field label={t("concerns.fieldStatus")}>
                    <StyledSelect
                      value={form.status}
                      disabled={!form.can_set_status}
                      onChange={(v) => setForm((f) => ({
                        ...f,
                        status: v,
                        // Taken (back) into work: an empty box — the number is a
                        // new promise. Anywhere else the field hides, so the
                        // row's own value goes back into the payload untouched.
                        deadline_days: v === "doing" && f.was_status !== "doing" ? "" : f.orig_deadline,
                      }))}
                      options={STATUSES.map((s) => ({ value: s, label: statusLabel(s) }))}
                    />
                  </Field>
                  {deadlineEditable && (
                    <Field label={t("concerns.fieldDeadline")} required={formStarting} hint={formDueHint}>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        max={MAX_DEADLINE_DAYS}
                        value={form.deadline_days}
                        onChange={(e) => setForm((f) => ({ ...f, deadline_days: clampDays(e.target.value) }))}
                        className="w-full rounded-lg px-3 py-2 text-sm outline-none"
                        style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-1)" }}
                      />
                    </Field>
                  )}
                </div>
              ) : (
                <div className="flex items-start gap-1.5 text-[11px]" style={{ color: "var(--text-3)" }}>
                  <CalendarClock size={13} className="flex-shrink-0 mt-px" />
                  <span>{t("concerns.deadlineByReceiver")}</span>
                </div>
              )}

              {/* Completion + the closing note — only relevant when done, and
                  the note only when this save is what closes it (an already
                  closed row keeps the note it was closed with, in the thread). */}
              {form.status === "done" && (
                <div className="grid grid-cols-1 gap-3 rounded-lg p-3" style={{ background: "var(--bg-inner)" }}>
                  <Field label={t("concerns.fieldCompletion")}>
                    <DateRangePicker
                      single
                      dateFrom={form.completion_date} dateTo={form.completion_date}
                      setDateFrom={(iso) => setForm((f) => ({ ...f, completion_date: iso }))}
                      setDateTo={() => {}}
                      triggerClassName="px-3 py-2 text-sm w-full"
                    />
                  </Field>
                  {!form.was_done && (
                    <Field label={t("concerns.fieldSolution")} required hint={t("concerns.noteToThread")}>
                      <textarea
                        value={form.solution}
                        onChange={(e) => setForm((f) => ({ ...f, solution: e.target.value }))}
                        rows={2}
                        placeholder={t("concerns.noteHint")}
                        className="w-full rounded-lg px-3 py-2 text-sm outline-none resize-none"
                        style={{ background: "var(--bg-card)", border: "1px solid var(--border-md)", color: "var(--text-1)" }}
                      />
                    </Field>
                  )}
                </div>
              )}

              {formError && (
                <div className="flex items-center gap-1.5 text-xs text-red-400">
                  <AlertTriangle size={13} /> {formError}
                </div>
              )}
        </Modal>
      )}

      {/* Uplift / send-back modal — one step along the chain, reason mandatory;
          the shift-manager → top step additionally picks the exact top-manager. */}
      {escalate && (
        <Modal
          onClose={() => setEscalate(null)}
          title={escalate.direction === "up" ? t("concerns.upliftTitle") : t("concerns.sendBackTitle")}
          subtitle={tx(escalate.row.concern_text || "").slice(0, 90)}
          icon={escalate.direction === "up" ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
          footer={
            <>
              <Button variant="secondary" onClick={() => setEscalate(null)}>{t("concerns.cancel")}</Button>
              <Button loading={escalateMutation.isPending} onClick={submitEscalate}>
                {escalate.direction === "up" ? t("concerns.uplift") : t("concerns.sendBack")}
              </Button>
            </>
          }
        >
          {/* current → new level */}
          <Field label={t("concerns.newLevel")}>
            <div className="flex items-center gap-2 py-1">
              <LevelChip
                level={escalate.row.level || "supervisor"}
                label={levelLabel(escalate.row.level || "supervisor")}
              />
              <ArrowRight size={14} style={{ color: "var(--text-4)" }} />
              {escTargetLevel && <LevelChip level={escTargetLevel} label={levelLabel(escTargetLevel)} />}
            </div>
          </Field>

          {needsSMPick && (
            <Field label={t("concerns.fieldShiftManager")} required>
              <StyledSelect
                value={escSM ? String(escSM) : ""}
                onChange={(v) => setEscSM(v ? Number(v) : null)}
                options={shiftManagers.map((m) => ({
                  value: String(m.profile_id),
                  label: m.registered ? tl(m.name) : `${tl(m.name)} · ${t("concerns.notRegistered")}`,
                }))}
                placeholder={t("concerns.pickShiftManager")}
              />
            </Field>
          )}

          {needsTopPick && (
            <Field label={t("concerns.fieldTopManager")} required>
              <StyledSelect
                value={escTop ? String(escTop) : ""}
                onChange={(v) => setEscTop(v ? Number(v) : null)}
                options={topManagers.map((m) => ({
                  value: String(m.profile_id),
                  label: m.registered ? tl(m.name) : `${tl(m.name)} · ${t("concerns.notRegistered")}`,
                }))}
                placeholder={t("concerns.pickTopManager")}
              />
            </Field>
          )}

          <Field label={t("concerns.fieldReason")} required>
            <textarea
              value={escReason}
              onChange={(e) => setEscReason(e.target.value)}
              rows={3}
              placeholder={t("concerns.reasonHint")}
              className="w-full rounded-lg px-3 py-2 text-sm outline-none resize-none"
              style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-1)" }}
            />
          </Field>

          {escError && (
            <div className="flex items-center gap-1.5 text-xs text-red-400">
              <AlertTriangle size={13} /> {escError}
            </div>
          )}
        </Modal>
      )}

      {/* Resolution-note prompt — flipping a concern to "done" from the inline
          pill first asks how it was resolved, and that answer is posted into the
          concern's comment thread (the discussion around a concern and the note
          that closes it are one conversation, in one place). */}
      {resolveRow && (
        <Modal
          onClose={() => setResolveRow(null)}
          title={t("concerns.resolveTitle")}
          subtitle={tx(resolveRow.concern_text || "").slice(0, 90)}
          icon={<Check size={16} />}
          footer={
            <>
              <Button variant="secondary" onClick={() => setResolveRow(null)}>{t("concerns.cancel")}</Button>
              <Button loading={statusMutation.isPending} onClick={submitResolve}>
                {t("concerns.status.done")}
              </Button>
            </>
          }
        >
          <Field label={t("concerns.fieldSolution")} required hint={t("concerns.noteToThread")}>
            <textarea
              value={resolveNote}
              onChange={(e) => setResolveNote(e.target.value)}
              rows={3}
              placeholder={t("concerns.noteHint")}
              className="w-full rounded-lg px-3 py-2 text-sm outline-none resize-none"
              style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-1)" }}
            />
          </Field>

          {resolveError && (
            <div className="flex items-center gap-1.5 text-xs text-red-400">
              <AlertTriangle size={13} /> {resolveError}
            </div>
          )}
        </Modal>
      )}

      {/* Take-into-work prompt — flipping a concern to "doing" from the inline
          pill first asks its holder how many days they need. That is where a
          concern's deadline is set: the creator no longer names one, because a
          deadline is a promise and only the person making it can make it.
          It is titled and drawn as the STATUS change it is — the from → to
          line in the table's own pills — so the deadline reads as what the
          move needs, not as a separate act. */}
      {startRow && (
        <Modal
          onClose={() => setStartRow(null)}
          title={t("concerns.startTitle")}
          subtitle={tx(startRow.concern_text || "").slice(0, 90)}
          icon={<CircleDot size={16} />}
          footer={
            <>
              <Button variant="secondary" onClick={() => setStartRow(null)}>{t("concerns.cancel")}</Button>
              <Button loading={statusMutation.isPending} onClick={submitStart}>
                {t("concerns.status.doing")}
              </Button>
            </>
          }
        >
          <Field label={t("concerns.colStatus")}>
            <div className="flex items-center gap-2 flex-wrap">
              <StatusBadge status={startRow.status} label={statusLabel(startRow.status)} />
              <ArrowRight size={14} className="flex-shrink-0" style={{ color: "var(--text-3)" }} />
              <StatusBadge status="doing" label={statusLabel("doing")} />
            </div>
          </Field>

          <Field label={t("concerns.fieldDeadline")} required hint={startDueHint}>
            <input
              type="number"
              inputMode="numeric"
              min="0"
              max={MAX_DEADLINE_DAYS}
              autoFocus
              value={startDays}
              onChange={(e) => { setStartDays(clampDays(e.target.value)); setStartError(""); }}
              onKeyDown={(e) => { if (e.key === "Enter") submitStart(); }}
              className="w-full rounded-lg px-3 py-2 text-sm outline-none"
              style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-1)" }}
            />
          </Field>

          {startError && (
            <div className="flex items-center gap-1.5 text-xs text-red-400">
              <AlertTriangle size={13} /> {startError}
            </div>
          )}
        </Modal>
      )}

      {/* Read-only detail view — the table clamps the concern text and the
          solution to two lines, so this is where a row is read in full. Every
          viewer gets it, including those with no rights over the row. */}
      {viewRow && (
        <Modal
          onClose={() => setViewRow(null)}
          title={t("concerns.viewTitle")}
          subtitle={`${t("concerns.colNum")}${concernNo(viewRow)} · ${fmtDate(rowDay(viewRow), lang)}${viewRow.cell_code ? ` · ${viewRow.cell_code}` : ""}`}
          icon={<Eye size={16} />}
          footer={
            <>
              <Button variant="secondary" onClick={() => setViewRow(null)}>{t("concerns.cancel")}</Button>
              {/* The note a concern was CLOSED with is a message in its thread,
                  so the one surface that reads a row in full must be able to
                  open it — this modal is exactly where somebody asks "and how
                  was it resolved?". The thread stacks ON this one (z 60). */}
              <Button
                variant="secondary"
                icon={<MessageSquare size={14} />}
                onClick={() => setCommentsRow(viewRow)}
              >
                {t("concerns.commentsTitle")}
                {!!viewRow.comment_count && ` · ${viewRow.comment_count}`}
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            {/* the concern itself, unclamped */}
            <div>
              <div className="text-[10px] uppercase tracking-wider font-semibold mb-1" style={{ color: "var(--text-4)" }}>
                {t("concerns.colConcern")}
              </div>
              <div className="text-sm leading-snug whitespace-pre-wrap break-words" style={{ color: "var(--text-1)" }}>
                {tx(viewRow.concern_text)}
              </div>
            </div>

            {viewRow.solution && (
              <div className="flex items-start gap-1.5 rounded-lg px-2.5 py-2 text-xs leading-snug"
                   style={{ background: `${STATUS_COLOR.done}14` }}>
                <Check size={13} className="flex-shrink-0 mt-px" style={{ color: STATUS_COLOR.done }} />
                <span className="min-w-0">
                  <span className="font-semibold" style={{ color: STATUS_COLOR.done }}>{t("concerns.fieldSolution")}: </span>
                  <span className="whitespace-pre-wrap break-words" style={{ color: "var(--text-2)" }}>{tx(viewRow.solution)}</span>
                </span>
              </div>
            )}

            {/* labelled facts — same order as the table columns */}
            <div className="grid grid-cols-2 gap-x-3 gap-y-3 rounded-lg p-3"
                 style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
              <MobField label={t("concerns.colDate")}>
                {fmtDate(rowDay(viewRow), lang)}
                {/* Raised at — the whole-life stamp, under the row's date: the
                    filing day, or the day a concern that moved reached its
                    current holder (the elapsed field names that moment). */}
                {viewRow.created_at && (
                  <div className="text-[10px] mt-0.5" style={{ color: "var(--text-4)" }}>
                    {t("concerns.createdAt")}: {fmtDateTime(viewRow.created_at)}
                  </div>
                )}
              </MobField>
              <MobField label={t("concerns.colCell")}>
                {viewRow.cell_code ? <CellLink id={viewRow.cell_id}>{viewRow.cell_code}</CellLink> : "—"}
                {viewRow.cell_leader_name && (
                  <div className="text-[10px]" style={{ color: "var(--text-3)" }}>{shortOwner(viewRow.cell_leader_name)}</div>
                )}
              </MobField>
              {/* The cell's leader's supervisor (unit brigadir), resolved live. */}
              <MobField label={t("concerns.level.supervisor")}>
                {viewRow.cell_supervisor_name ? shortOwner(viewRow.cell_supervisor_name) : "—"}
              </MobField>
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider font-semibold mb-0.5" style={{ color: "var(--text-4)" }}>
                  {t("concerns.colCategory")}
                </div>
                <CategoryChip category={viewRow.category} label={categoryLabel(viewRow.category)} />
              </div>
              <MobField label={t("concerns.colOwner")}>
                {shortOwner(viewRow.owner_name)}
                {viewRow.owner_role && (
                  <div className="text-[10px]" style={{ color: "var(--text-3)" }}>{roleLabel(viewRow.owner_role)}</div>
                )}
              </MobField>
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider font-semibold mb-0.5" style={{ color: "var(--text-4)" }}>
                  {t("concerns.colStatus")}
                </div>
                <span className="inline-flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full whitespace-nowrap"
                      style={{
                        background: `${STATUS_COLOR[viewRow.status] || "var(--text-3)"}1f`,
                        color: STATUS_COLOR[viewRow.status] || "var(--text-3)",
                      }}>
                  <span style={{ width: 8, height: 8, borderRadius: "50%", background: STATUS_COLOR[viewRow.status] || "var(--text-3)" }} />
                  {statusLabel(viewRow.status)}
                </span>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-wider font-semibold mb-0.5" style={{ color: "var(--text-4)" }}>
                  {t("concerns.colLevel")}
                </div>
                <LevelChip
                  level={viewRow.level || "supervisor"}
                  label={levelLabel(viewRow.level || "supervisor")}
                  title={viewRow.top_manager_name ? tl(viewRow.top_manager_name) : undefined}
                />
              </div>
              <MobField label={t("concerns.responsible")}>
                {viewRow.responsible_name ? shortOwner(viewRow.responsible_name) : levelLabel(viewRow.level || "supervisor")}
              </MobField>
              <MobField label={t("concerns.colDeadline")}>
                {viewRow.deadline_days ?? "—"}
                {viewRow.due_date && (
                  <div className="text-[10px]" style={{ color: rowOverdue(viewRow) ? "#ef4444" : "var(--text-3)" }}>
                    {t("concerns.dueOn").replace("{date}", fmtDate(viewRow.due_date, lang))}
                  </div>
                )}
              </MobField>
              <MobField label={t("concerns.colResolution")}>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Timer size={12} className="flex-shrink-0" style={{ color: "var(--text-3)" }} />
                  {fmtResolution(resolutionMinutes(viewRow))}
                </span>
                {/* The clock restarts on every up/down move, so the detail view
                    names the moment it started rather than leaving the reader
                    to wonder why an old concern shows a young timer. */}
                {heldSince(viewRow) && (
                  <div className="text-[10px] mt-0.5" style={{ color: "var(--text-4)" }}>
                    {t("concerns.heldSince")}: {fmtDateTime(heldSince(viewRow))}
                  </div>
                )}
              </MobField>
            </div>
          </div>
        </Modal>
      )}

      {/* The concern's whole life, oldest first: raised → every handover, with
          the person on BOTH sides of it and how long the level it left held it
          → resolved → where it sits now. It lives in its own modal (not inline
          in the table) so row heights stay uniform, and it is read-only, so it
          opens for every viewer who can see the row. */}
      {historyRow && (
        <Modal
          onClose={() => setHistoryRow(null)}
          title={t("concerns.historyTitle")}
          subtitle={tx(historyRow.concern_text || "").slice(0, 90)}
          icon={<History size={16} />}
          footer={
            <Button variant="secondary" onClick={() => setHistoryRow(null)}>{t("concerns.cancel")}</Button>
          }
        >
          {historyLoading ? (
            <div className="space-y-2">
              <SkeletonBlock className="h-16 w-full" />
              <SkeletonBlock className="h-16 w-full" />
            </div>
          ) : (
            <div>
              {escHistory.map((e, i) => {
                const meta = eventMeta(e);
                const Icon = meta.icon;
                // The rail stops at the last thing that actually happened —
                // an open concern's "where it is now" node closes it instead.
                const last = i === escHistory.length - 1 && historyRow.status === "done";
                // A move is charged to the level it LEFT; a resolution to the
                // level that solved it.
                const spanLevel = e.kind === "move" ? e.from_level : e.to_level;
                return (
                  <div key={e.key} className="flex gap-2.5">
                    <div className="flex flex-col items-center flex-shrink-0">
                      <span className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0"
                            style={{ background: `${meta.color}24`, color: meta.color }}>
                        <Icon size={12} />
                      </span>
                      {!last && <span className="w-px flex-1 my-1" style={{ background: "var(--border)" }} />}
                    </div>
                    <div className="min-w-0 flex-1 pb-4">
                      {/* WHEN — on every event, not just the moves: the moment
                          a concern was raised is half of what a reader came
                          here to find. */}
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs font-semibold" style={{ color: meta.color }}>{meta.title}</span>
                        <span className="ml-auto text-[10px] tabular-nums whitespace-nowrap" style={{ color: "var(--text-4)" }}>
                          {fmtDateTime(e.created_at) || "—"}
                        </span>
                      </div>

                      {/* TO WHOM — a move has both sides, a creation and a
                          resolution only the one that held it. */}
                      <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                        {e.kind === "move" && (
                          <>
                            <HandoverSide level={e.from_level} label={levelLabel(e.from_level)}
                                          name={e.from_name ? shortOwner(e.from_name) : ""} />
                            <ArrowRight size={12} className="flex-shrink-0" style={{ color: "var(--text-4)" }} />
                          </>
                        )}
                        <HandoverSide level={e.to_level} label={levelLabel(e.to_level)}
                                      name={e.target_name ? shortOwner(e.target_name) : ""} />
                      </div>

                      {/* Why the holder could not solve it — mandatory on every move. */}
                      {e.reason && (
                        <div className="text-xs mt-1.5 whitespace-pre-wrap break-words" style={{ color: "var(--text-1)" }}>
                          {tx(e.reason)}
                        </div>
                      )}
                      {e.solution && (
                        <div className="text-xs mt-1.5 whitespace-pre-wrap break-words" style={{ color: "var(--text-2)" }}>
                          <span className="font-semibold" style={{ color: STATUS_COLOR.done }}>
                            {t("concerns.fieldSolution")}:{" "}
                          </span>
                          {tx(e.solution)}
                        </div>
                      )}

                      {/* Who pressed the button, and how long the level it left
                          actually held it. */}
                      <div className="flex items-center gap-x-3 gap-y-0.5 flex-wrap mt-1.5 text-[10px]"
                           style={{ color: "var(--text-3)" }}>
                        {e.actor_name && (
                          <span>
                            {t("concerns.actor")}: {shortOwner(e.actor_name)}
                            {e.actor_role ? ` · ${roleLabel(e.actor_role)}` : ""}
                          </span>
                        )}
                        {e.held_seconds != null && spanLevel && (
                          <span className="tabular-nums">
                            {heldAtText(spanLevel, Math.floor(e.held_seconds / 60))}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Where the concern sits right now — a STATE, not an event, so
                  it is drawn from the row rather than stored as history. */}
              {historyRow.status !== "done" && (() => {
                const lvl = historyRow.level || "supervisor";
                const color = LEVEL_COLOR[lvl] || "var(--text-3)";
                return (
                  <div className="flex gap-2.5">
                    <div className="flex flex-col items-center flex-shrink-0">
                      <span className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0"
                            style={{ background: `${color}24`, color }}>
                        <Hourglass size={12} />
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className="text-xs font-semibold" style={{ color }}>{t("concerns.evNow")}</span>
                        <span className="ml-auto text-[10px] tabular-nums whitespace-nowrap" style={{ color: "var(--text-4)" }}>
                          {fmtDateTime(heldSince(historyRow)) || "—"}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                        <HandoverSide level={lvl} label={levelLabel(lvl)}
                                      name={historyRow.responsible_name ? shortOwner(historyRow.responsible_name) : ""} />
                      </div>
                      <div className="mt-1.5 text-[10px] tabular-nums" style={{ color: "var(--text-3)" }}>
                        {heldAtText(lvl, resolutionMinutes(historyRow))}
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}
        </Modal>
      )}

      {/* The weekly deck's confirm. It exists because the button ignores the
          toolbar it sits on: an admin who narrowed the page to one brigadir
          and one day would otherwise get a two-plant file about a different
          week with nothing having said so. */}
      {deckAsk && (
        <ConfirmDialog
          open
          tone="warning"
          icon={<Presentation size={18} />}
          title={t("concerns.deck.title")}
          message={
            <div className="space-y-2 text-sm">
              <p style={{ color: "var(--text-2)" }}>{t("concerns.deck.intro")}</p>
              <div
                className="rounded-xl p-3 space-y-1.5"
                style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}
              >
                {[
                  [t("concerns.deck.rowPeriod"), deckWin?.label || "…"],
                  [t("concerns.deck.rowFactory"), deckWin?.plants || "…"],
                  [t("concerns.deck.rowShift"), t("concerns.deck.bothShifts")],
                  [t("concerns.deck.rowRows"), t("concerns.deck.rowsValue")],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-baseline justify-between gap-3">
                    <span className="text-[11px] uppercase tracking-wide" style={{ color: "var(--text-4)" }}>{k}</span>
                    <span className="text-xs font-medium text-right" style={{ color: "var(--text-1)" }}>{v}</span>
                  </div>
                ))}
              </div>
              <p className="text-xs" style={{ color: "var(--text-4)" }}>{t("concerns.deck.aiNote")}</p>
            </div>
          }
          confirmLabel={t("concerns.deck.confirm")}
          cancelLabel={t("concerns.cancel")}
          loading={deckBusy}
          error={deckErr || null}
          onCancel={() => { if (!deckBusy) { setDeckAsk(false); setDeckErr(""); } }}
          onConfirm={onDeck}
        />
      )}

      {/* Delete confirm */}
      <ConfirmDialog
        open={!!confirmDelete}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => deleteMutation.mutate(confirmDelete.id)}
        title={t("concerns.deleteTitle")}
        message={t("concerns.deleteConfirm")}
        confirmLabel={t("concerns.delete")}
        cancelLabel={t("concerns.cancel")}
        tone="danger"
        loading={deleteMutation.isPending}
      />

      {/* Every holder, unclipped — the card beside the categories chart can
          only show what fits in that chart's height. Same toggle, same rows,
          same order: this is the card at full length, not a second board. */}
      {respAllOpen && (
        <Modal
          onClose={() => setRespAllOpen(false)}
          title={t("concerns.chartByResp")}
          subtitle={t("concerns.chartByRespSub").replace("{n}", String(respRows.length))}
          icon={<UserCheck size={16} style={{ color: "var(--brand-text)" }} />}
          maxWidth="max-w-2xl"
          bodyClassName="px-5 pb-4"
          footer={
            <Button variant="secondary" onClick={() => setRespAllOpen(false)}>{t("concerns.close")}</Button>
          }
        >
          {/* The toggle and the legend stay put while the names scroll past:
              both are how the list is read, and a control you have to scroll
              back up to reach is a control the reader stops using.

              The TOP PADDING belongs to this block, never to the modal body —
              which is why the body is `px-5 pb-4` and not the usual py-4. A
              sticky box is constrained by its MARGIN box, so the `-mt-4` that
              used to pull this one up into the body's own py-4 pushed it 16px
              back DOWN at every scroll offset — including 0 — and its opaque
              background then sat on the FIRST holder's name row: chip, name and
              count all hidden under it, with nothing to scroll, because a
              sticky shift is painting and not layout. With no vertical margin
              the block's static position IS its pinned position, so it never
              moves and never covers a row. */}
          <div
            className="sticky top-0 z-10 -mx-5 px-5 pt-4 pb-1"
            style={{ background: "var(--bg-card)" }}
          >
            <SegmentedToggle
              fill
              size="sm"
              value={respLvlSel}
              onChange={setRespLvl}
              options={respLvlOpts}
              ariaLabel={t("concerns.colLevel")}
              className="mb-3"
            />
            <StackLegend parts={STACK_PARTS} />
          </div>
          <ResponsibleList
            rows={respRows}
            max={respMax}
            parts={STACK_PARTS}
            levelLabel={levelLabel}
            unit={t("concerns.itemsUnit")}
          />
        </Modal>
      )}

      {/* Chat-style comments — everyone who can SEE a concern may write in its
          thread (the backend gates it the same way): the discussion is how the
          cell's leader, the brigadir and the current holder talk about a row
          without any of them having to own it. */}
      {commentsRow && (
        <CommentsModal
          endpoint={`/api/concerns/${commentsRow.id}/comments`}
          queryKey={["concern-comments", commentsRow.id]}
          refreshKeys={[["concerns"]]}   // comment_count on the row
          title={t("concerns.commentsTitle")}
          subtitle={tx(commentsRow.concern_text)}
          // Opened from the detail view it sits on top of that modal.
          zIndex={viewRow ? 60 : undefined}
          onClose={() => setCommentsRow(null)}
        />
      )}

      {/* Export outcome — «downloaded» / «sent to your chat», or why it failed. */}
      {toast.node}
    </Layout>
  );
}
