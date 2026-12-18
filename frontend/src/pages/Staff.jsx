import { useState, useMemo, useRef, useEffect, useLayoutEffect, useDeferredValue, Fragment } from "react";
import { createPortal } from "react-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle, Pencil, Trash2, X, AlertTriangle,
  ChevronDown, ChevronUp, ChevronLeft, ChevronRight, ChevronsUpDown,
  Users, Download, Plus, Check, Ban, Eye, History, Clock, Lock,
  Calendar, SlidersHorizontal, FileText, UserCheck, Loader2,
  LayoutGrid, FlaskConical, Filter, XCircle, User, FolderOpen, RefreshCw,
  Briefcase, CalendarClock, Hourglass, Sunrise, Gauge, ArrowDownWideNarrow, ArrowUpNarrowWide,
} from "lucide-react";
import Layout from "../components/layout/Layout";
import KPICard from "../components/ui/KPICard";
import { SkeletonTable, SkeletonBlock } from "../components/ui/Skeleton";
import CellLink from "../components/ui/CellLink";
import StyledSelect from "../components/ui/StyledSelect";
import SearchInput from "../components/ui/SearchInput";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import TimeWheelPicker from "../components/ui/TimeWheelPicker";
import Modal from "../components/ui/Modal";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import { useToast } from "../components/ui/Toast";
import CloseDayIdleNote from "../components/idle/CloseDayIdleNote";
import CellPlacementPanel from "../components/staff/CellPlacementPanel";
import LiveCloseCheck, { useLiveCloseCheck } from "../components/staff/LiveCloseCheck";
import Button from "../components/ui/Button";
import { useAuth } from "../context/AuthContext";
import { useFactory } from "../context/FactoryContext";
import { useLang } from "../context/LangContext";
import { useTranslit, transliterate } from "../utils/transliterate";
import { useCapabilities, CAP } from "../hooks/useCapabilities";
import { usePersistentState } from "../hooks/usePersistentState";
import { setActingUnit } from "../utils/actingUnit";
import { useUrlScope } from "../hooks/useUrlScope";
import { dayParam } from "../utils/scopeLinks";
import { useLocation, useNavigate } from "react-router-dom";
import { useDragSelect } from "../hooks/useDragSelect";
import api from "../utils/api";
import { fmtPct, fmtNum } from "../utils/formatters";
import { cellLabel } from "../utils/cellName";
import { cellKey, LOAD_ROLE_RE, CellStatusChip } from "../utils/cellAttendance";
import { exportXlsx } from "../utils/exportXlsx";
import { isWebSession } from "../utils/session";
import { ColFilter, TxtFilter, OptsFilter, RngFilter, PickFilter, FilterPanel } from "../components/ui/ColumnFilter";
import { useStaffApi, StaffApiProvider, STAFF_API, TODAY_STAFF_API } from "../context/StaffApiContext";
import { LiveRowNotes, LiveStatusChip, LiveDayState, n2 as liveN2 } from "../components/staff/LiveBits";
import DayStepper from "../components/ui/DayStepper";
import { leaveRef } from "../utils/leave";
import { PersonLink } from "../components/people/peopleUtil";
import StaffPhoneList, { Dotted } from "../components/staff/StaffPhoneList";
import useIsMobile from "../hooks/useIsMobile";

// ── helpers ───────────────────────────────────────────────────────────────────

export function fmtDateLabel(isoDate) {
  if (!isoDate) return "—";
  const [y, m, d] = isoDate.split("-");
  return `${d}.${m}.${y}`;
}

// "1st June, 2026" (en) / "1-iyun, 2026" (uz) / "1 июня, 2026" (ru)
export function fmtLongDate(d, t, lang) {
  const day   = d.getDate();
  const month = t(`cal.mg${d.getMonth()}`);
  const year  = d.getFullYear();
  if (lang === "en") {
    const v = day % 100;
    const sfx = v >= 11 && v <= 13 ? "th"
      : day % 10 === 1 ? "st" : day % 10 === 2 ? "nd" : day % 10 === 3 ? "rd" : "th";
    return `${day}${sfx} ${month}, ${year}`;
  }
  if (lang === "uz" || lang === "uz_cyrl") return `${day}-${month}, ${year}`;
  return `${day} ${month}, ${year}`;
}

// "1st June, 2026 · 14:32" — fmtLongDate plus the clock time.
export function fmtCreatedAt(iso, t, lang) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  const time = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return `${fmtLongDate(d, t, lang)} · ${time}`;
}


const ZAGRUZKA_ROLE_PREFIX = "Кондитер";
const ZAGRUZKA_ROLE_EXACT = new Set(["Фасовщик", "Заготовитель продуктов и сырья"]);

function isBlankText(val) {
  const txt = String(val ?? "").trim();
  return !txt || txt === "nan" || txt === "NaN";
}

function isValidClockInOut(val) {
  const clock = String(val ?? "").trim();
  if (!clock) return false;
  if (clock.toLowerCase() === "x" || clock.toLowerCase() === "o") return false;
  return /\d/.test(clock);
}

function hasWorked(worker) {
  const hours = Number(worker.hours_worked);
  const hasHours = Number.isFinite(hours) && hours > 0;
  const hasClock = isValidClockInOut(worker.clock_in_out);
  return hasHours && hasClock;
}

function sumHours(rows) {
  return rows.reduce((sum, row) => {
    const hours = Number(row.hours_worked);
    return Number.isFinite(hours) ? sum + hours : sum;
  }, 0);
}

// ── Transfer-time helpers (people-exchange split) ──────────────────────────────
export function parseHHMM(s) {
  if (!s) return null;
  // Tolerate the verifix clock format's trailing worked-hours suffix, e.g.
  // " 00:38 (7.08)" → "00:38", before splitting into H:M.
  const parts = String(s).split("(")[0].trim().replace(/\./g, ":").replace(/-/g, ":").split(":");
  const h = parseInt(parts[0], 10);
  const m = parts.length > 1 && parts[1] !== "" ? parseInt(parts[1], 10) : 0;
  return Number.isNaN(h) || Number.isNaN(m) ? null : h * 60 + m;
}
export function scheduleStartMin(schedule) {
  return schedule ? parseHHMM(String(schedule).split("до")[0]) : null;
}
export function clockInMin(clock) {
  if (!clock || !String(clock).includes("-")) return null;
  return parseHHMM(String(clock).trim().split("-")[0]);
}
export function clockOutMin(clock) {
  if (!clock || !String(clock).includes("-")) return null;
  const parts = String(clock).trim().split("-");
  return parseHHMM(parts[parts.length - 1]);
}

// "HH:MM" from minutes (an overnight minute past 1440 wraps to the clock).
export function minToHHMM(m) {
  const v = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
}

// The live page's move-time window: from the earliest arrival among the picked
// workers to NOW — or to the latest exit when everybody picked is already out
// (a past day, or a worker who left). Overnight clocks are carried past 1440
// like the file page's window.
function liveNowMin(live) {
  return live?.is_today ? parseHHMM((live.now || "").slice(11, 16)) : null;
}

function liveWindow(sels, live) {
  if (!sels.length) return null;
  const nowM = liveNowMin(live);
  // Every clock is seated on the shift-day: on a night shift a time more than
  // 12 h before the shift's start (00:30 for a 20:00 shift) is the small hours
  // after it — read on raw minutes it sorted before the 20:00 arrivals.
  const begins = sels.map(w => parseHHMM(w.begin)).filter(x => x != null);
  const raws = sels.map(w => parseHHMM(w.clock_in) ?? parseHHMM(w.begin)).filter(x => x != null);
  const ref = begins.length ? Math.max(...begins) : (raws.length ? Math.max(...raws) : null);
  const seat = m => (m != null && ref != null && ref - m > 720 ? m + 1440 : m);
  const starts = [], ends = [], ins = [];
  sels.forEach(w => {
    // Came → from the clock-in; not yet → from the schedule's start (a move
    // may name a worker before they arrive, the operator 2026-10-09).
    const cin = seat(parseHHMM(w.clock_in));
    const s = cin ?? seat(parseHHMM(w.begin));
    if (s == null) return;
    const after = m => (m == null ? null : (m < s ? m + 1440 : m));
    // Gone → up to the check-out. Otherwise up to the schedule's END or now,
    // whichever is later: a move or a return may be PLANNED ahead of now
    // (2026-10-09), and a worker out on a break is expected back.
    const gone = w.status === "left" || w.status === "no_out";
    let e = gone && w.clock_out ? after(parseHHMM(w.clock_out)) : null;
    if (e == null) {
      const cands = [nowM, parseHHMM(w.end)].map(after).filter(x => x != null);
      e = cands.length ? Math.max(...cands) : null;
    }
    if (e == null) return;
    starts.push(s);
    ends.push(e);
    if (cin != null) ins.push(cin);
  });
  if (!starts.length) return null;
  const lo = Math.min(...starts), hi = Math.max(...ends);
  if (hi < lo) return null;
  // The latest arrival among the workers who came: a return filed WITHOUT a
  // transfer time must fall after every one of them.
  const maxIn = ins.length ? Math.max(...ins) : null;
  return { lo, hi, maxIn };
}

// The ROLE half of the load rule — mirrors CALC_ROWS_FILTER in backend
// /api/workers. Kept separate from the attendance half so the «counted in
// zagruzka» card can divide by the people the load counts, not by everyone on
// the day: a denominator of all rows compares 48 confectioners against 80
// bodies of every trade and reads as a shortfall that isn't one.
function isZagruzkaCalcRole(worker) {
  // The unit's own brigadir is on the roster but runs it rather than working
  // it. Checked first: their «Должность» is whatever the HR export spells, and
  // a blank one would fall through to the hours rule below and be counted.
  if (worker.is_supervisor) return false;
  // A live day's worker from a cell not counted in the загрузка, put to no
  // counted work today (no role change, move or placement): listed only.
  if (worker.off_load) return false;
  const title = String(worker.job_title ?? "").trim();
  if (title.startsWith(ZAGRUZKA_ROLE_PREFIX) || ZAGRUZKA_ROLE_EXACT.has(title)) return true;
  // A blank title only joins the load when the row carries hours — there is
  // nothing else to attribute it to.
  const hours = Number(worker.hours_worked);
  return isBlankText(title) && Number.isFinite(hours) && hours > 0;
}

function isZagruzkaCalcWorker(worker) {
  // Must have actually come to work (valid clock + hours > 0)
  return hasWorked(worker) && isZagruzkaCalcRole(worker);
}


// ── Column-filter primitives ──────────────────────────────────────────────────

const INIT_FILTERS = {
  worker: "", job_titles: [], schedules: [], clock: [], cells: [],
  hours_min: "", hours_max: "",
  early_min: "", early_max: "",
  eff_min:   "", eff_max:   "",
};

// Canonical form for matching ONE person across the two Verifix exports (the
// per-manager file and the by-cell file): same script (Cyrillic → English
// Latin), spacing and case — so «АБДАКИМОВ …» and "ABDAKIMOV …" collide.
const normName = (s) =>
  s ? transliterate(String(s), "en").replace(/\s+/g, " ").trim().toUpperCase() : "";

// What the Yacheyka column shows for one cell: the CODE, and — where the
// payload names one — the cell's leader beside it. The workshop name is never
// printed (utils/cellName.js). `full` is the label; the FILTER keys on `code`,
// so a value the reader ticked survives a leader being reassigned.
const cellDisplay = (c, tl) => {
  const code = c.verifix_code || "—";
  return {
    id: c.cell_id ?? null,   // registry id → the code links to /cells/:id
    code,
    full: cellLabel(code, tl(c.leader_name || c.leader || "")),
  };
};

// ONE row predicate for every filtered view of the day — the table, the KPI
// cards and the role chips. `skipRoles` drops the job_titles clause: the chips
// ARE that filter, so they must count against everything EXCEPT themselves.
// `shown` (live only) is the name as printed: a name stored in Cyrillic is
// shown in Latin, and the search must find what the reader sees.
function matchesFilters(w, f, skipRoles = false, shown = null) {
  if (f.worker) {
    const q = f.worker.toLowerCase();
    if (!w.worker_name?.toLowerCase().includes(q)
      && !(shown && (shown(w.worker_name) || "").toLowerCase().includes(q))) return false;
  }
  if (!skipRoles && f.job_titles.length && !f.job_titles.includes(w.job_title || "")) return false;
  if (f.cells.length      && !f.cells.includes(w._cell?.code   || ""))               return false;
  if (f.schedules.length  && !f.schedules.includes(w.schedule   || ""))              return false;
  if (f.clock.length && !f.clock.includes(w.clock_in_out || "")) return false;
  if (f.hours_min !== "" && (w.hours_worked      == null || w.hours_worked      < parseFloat(f.hours_min))) return false;
  if (f.hours_max !== "" && (w.hours_worked      == null || w.hours_worked      > parseFloat(f.hours_max))) return false;
  if (f.early_min !== "" && (w.early_arrival_min == null || w.early_arrival_min < parseFloat(f.early_min))) return false;
  if (f.early_max !== "" && (w.early_arrival_min == null || w.early_arrival_min > parseFloat(f.early_max))) return false;
  if (f.eff_min   !== "" && (w.effective_hours   == null || w.effective_hours   < parseFloat(f.eff_min)))   return false;
  if (f.eff_max   !== "" && (w.effective_hours   == null || w.effective_hours   > parseFloat(f.eff_max)))   return false;
  return true;
}

function isFilterActive(f) {
  return !!(f.worker || f.job_titles.length || f.schedules.length || f.clock.length ||
    f.cells.length ||
    f.hours_min || f.hours_max || f.early_min || f.early_max || f.eff_min || f.eff_max);
}

// ── Export Confirmation Modal ──────────────────────────────────────────────────

function ExportModal({ filteredCount, totalCount, hasFilter, onExport, onClose, exporting }) {
  const { t } = useLang();
  // A browser downloads the file, Telegram DMs it (`exportXlsx`) — the dialog
  // promises what will actually happen.
  const web = isWebSession();
  return (
    <Modal
      onClose={onClose}
      title={t("staff.exportTitle")}
      icon={<Download size={15} className="flex-shrink-0 text-[var(--brand-text)]" />}
      maxWidth="max-w-sm"
      // A phone: 38px buttons. Three of them never fit one row there, so they
      // stack full-width — cancel on top, the filtered export under the thumb.
      footer={hasFilter ? (
        <div className="flex flex-wrap justify-end gap-2 w-full">
          <Button variant="secondary" size="sm" className="max-sm:w-full max-sm:min-h-[38px]" onClick={onClose}>{t("common.cancel")}</Button>
          <Button variant="secondary" size="sm" className="max-sm:w-full max-sm:min-h-[38px]" onClick={() => onExport(false)} disabled={exporting}>
            {fillT(t("staff.exportAllN"), { n: totalCount })}
          </Button>
          <Button size="sm" className="max-sm:w-full max-sm:min-h-[38px]" loading={exporting} onClick={() => onExport(true)}>
            {fillT(t("staff.exportFilteredN"), { n: filteredCount })}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap justify-end gap-2 w-full">
          <Button variant="secondary" size="sm" className="max-sm:min-h-[38px] max-[359px]:w-full" onClick={onClose}>{t("common.cancel")}</Button>
          <Button size="sm" className="max-sm:min-h-[38px] max-[359px]:w-full" loading={exporting} onClick={() => onExport(false)}>
            {t(web ? "staff.exportGoDownload" : "staff.exportGoSend")}
          </Button>
        </div>
      )}
    >
      <p className="text-sm" style={{ color: "var(--text-2)" }}>
        {hasFilter
          ? t("staff.exportAsk")
          : fillT(t(web ? "staff.exportOneDownload" : "staff.exportOneSend"), { n: totalCount })}
      </p>
    </Modal>
  );
}

const fillT = (s, p = {}) => String(s).replace(/\{(\w+)\}/g, (_, k) => (p[k] ?? ""));

// An admin, or a holder of a page admin grant on Xodimlar or Kunlik — the
// browser twin of `staff._staff_admin` (either page: both call one set of
// endpoints). The doors with a grant of their own (approving documents and
// requests, re-opening a day, deleting rows) keep asking that grant instead.
function useStaffAdmin(role) {
  const { adminOn } = useCapabilities();
  return role === "admin" || adminOn("staff");
}

// ── Delete Confirmation Modal ─────────────────────────────────────────────────

export function DeleteWorkersModal({ managerId, managerName, date, isAdmin, preSelected, replaceBatchId, onClose, onDeleted }) {
  const S = useStaffApi();
  const isPhone = useIsMobile();
  const K = S.rowKey;
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const qc = useQueryClient();
  const [query, setQuery]       = useState("");
  const [selected, setSelected] = useState(() => preSelected ? new Set(preSelected) : new Set());
  const [saving, setSaving]     = useState(false);
  const [saveError, setSaveError] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: S.qk("staff-attendance", managerId, date),
    queryFn: () => api.get(`${S.base}/attendance`, {
      params: { attend_date: date, ...(isAdmin ? { manager_id: managerId } : {}) },
    }).then(r => r.data),
    enabled: !!date && !!managerId,
  });

  const allWorkers = useMemo(() => {
    // Live: one line per worker — the second half of a split names them again.
    const raw = (data?.workers ?? []).filter(w => !S.live || !w.split_of);
    return [...raw].sort((a, b) => (a.worker_name || "").localeCompare(b.worker_name || ""));
  }, [data]);

  const filtered = useMemo(() =>
    !query ? allWorkers : allWorkers.filter(w =>
      w.worker_name?.toLowerCase().includes(query.toLowerCase())
    ),
  [allWorkers, query]);

  const allFilteredSelected =
    filtered.length > 0 && filtered.every(w => selected.has(K(w)));

  function toggleAll() {
    setSelected(prev => {
      const next = new Set(prev);
      if (allFilteredSelected) filtered.forEach(w => next.delete(K(w)));
      else                      filtered.forEach(w => next.add(K(w)));
      return next;
    });
  }

  function toggleOne(name) {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(name) ? next.delete(name) : next.add(name);
      return next;
    });
  }
  const dragRow = useDragSelect(
    name => selected.has(name),
    (name, value) => setSelected(prev => {
      if (prev.has(name) === value) return prev;
      const next = new Set(prev);
      value ? next.add(name) : next.delete(name);
      return next;
    }),
  );

  async function handleSave() {
    if (!selected.size || saving) return;
    setSaving(true);
    setSaveError("");
    try {
      await api.post(`${S.base}/attendance/bulk-delete`, {
        manager_id: managerId,
        attend_date: date,
        worker_names: [...selected],
        ...(replaceBatchId ? { replace_batch_id: replaceBatchId } : {}),
      });
      qc.invalidateQueries({ queryKey: S.qk("staff-attendance") });
      qc.invalidateQueries({ queryKey: S.qk("staff-deleted") });
      qc.invalidateQueries({ queryKey: S.qk("staff-documents") });
      onDeleted(isAdmin ? "success" : "request");
      onClose();
    } catch (e) {
      console.error("Delete failed:", e);
      setSaveError(e?.response?.data?.detail || e?.message || t("common.requestFailed"));
    } finally {
      setSaving(false);
    }
  }

  const subtitle = isAdmin ? t("staff.deleteModalSubAdmin") : t("staff.deleteModalSubSup");
  const footerAction = isAdmin ? t("staff.delete") : t("staff.sendDeleteRequest");
  const footerEffect = selected.size > 0
    ? `${selected.size} ${t("staff.workerUnit")} → ${isAdmin ? t("staff.willBeDeleted") : t("staff.willBeRequested")}`
    : `0 ${t("staff.workerUnit")} → …`;

  // Whose day this is: the unit the attendance read names (what the role-change
  // and exchange dialogs print), the page's name until it lands — never a date
  // trailed by an empty «·».
  const unitName = tl(data?.manager_name || managerName || "");

  return (
    <Modal
      onClose={onClose}
      title={`${t("staff.deleteWorkers")} — ${subtitle}`}
      subtitle={[fmtDateLabel(date), unitName].filter(Boolean).join(" · ")}
      maxWidth="max-w-2xl"
      bodyClassName="p-0 flex flex-col"
      footer={
        // One wrapping row: on a phone the outcome line takes a line of its
        // own and the two buttons keep their labels on one line under it;
        // below 360px, where they cannot share a row, they stack full-width.
        <div className="flex flex-wrap items-center justify-end gap-2 w-full">
          <div className="flex-1 min-w-0 self-center text-sm max-sm:basis-full"
            style={{ color: saveError ? "#ef4444" : selected.size > 0 ? "#ef4444" : isPhone ? "var(--text-3)" : "var(--text-4)" }}>
            {saveError || footerEffect}
          </div>
          <Button variant="secondary" className="whitespace-nowrap max-sm:min-h-[38px] max-[359px]:w-full" onClick={onClose} disabled={saving}>{t("staff.cancel")}</Button>
          <Button variant="danger" className="whitespace-nowrap max-sm:min-h-[38px] max-[359px]:w-full" icon={<Trash2 size={13} />} loading={saving}
            disabled={!selected.size} onClick={handleSave}>
            {footerAction}
          </Button>
        </div>
      }
    >
        {/* Search bar */}
        <div className="px-5 pt-3 pb-2 flex-shrink-0">
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={t("staff.searchByName")}
            inputClassName="text-sm pl-8 pr-7 py-2"
          />
        </div>

        {/* Column header row */}
        <div className="flex items-center px-5 py-2 flex-shrink-0"
          style={{ borderBottom: "1px solid var(--border)", background: "var(--bg-inner)" }}>
          <div className="w-8 flex-shrink-0 flex items-center">
            <input
              type="checkbox"
              className="cb-danger"
              checked={allFilteredSelected}
              onChange={toggleAll}
              style={{ cursor: "pointer" }}
            />
          </div>
          <div className="flex-1 text-[11px] font-bold uppercase tracking-wider"
            style={{ color: "var(--text-4)" }}>
            {t("staff.colWorker")}
          </div>
          {/* A phone prints the role under each name instead of in a 208px
              column that left the names 80px and ran the two into each other. */}
          <div className="w-52 text-[11px] font-bold uppercase tracking-wider flex-shrink-0 max-sm:hidden"
            style={{ color: "var(--text-4)" }}>
            {t("staff.colRole")}
          </div>
        </div>

        {/* Worker list */}
        <div className="overflow-y-auto flex-1 min-h-0">
          {isLoading ? (
            <div className="p-3 space-y-2">
              {Array.from({ length: 8 }).map((_, i) => <SkeletonBlock key={i} className="h-9 w-full" />)}
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-sm" style={{ color: "var(--text-4)" }}>
              {t("staff.noWorkersFound")}
            </div>
          ) : filtered.map(w => {
            const checked = selected.has(K(w));
            return (
              <div
                key={K(w)}
                {...dragRow(K(w))}
                onClick={() => toggleOne(K(w))}
                className="flex items-center px-5 py-2.5 cursor-pointer transition-colors"
                style={{
                  borderBottom: "1px solid var(--border)",
                  background: checked ? "rgba(239,68,68,0.08)" : "transparent",
                }}
                onMouseEnter={e => { if (!checked) e.currentTarget.style.background = "var(--bg-inner)"; }}
                onMouseLeave={e => { e.currentTarget.style.background = checked ? "rgba(239,68,68,0.08)" : "transparent"; }}
              >
                <div className="w-8 flex-shrink-0 flex items-center">
                  <input
                    type="checkbox"
                    className="cb-danger"
                    checked={checked}
                    onChange={() => toggleOne(K(w))}
                    onClick={e => e.stopPropagation()}
                    style={{ cursor: "pointer" }}
                  />
                </div>
                <div className="flex-1 min-w-0 text-sm font-medium" style={{ color: "var(--text-1)" }}>
                  {tl(w.worker_name)}
                  <div className="sm:hidden mt-0.5 text-xs font-normal" style={{ color: "var(--text-3)" }}>
                    {tx(w.job_title) || "—"}
                  </div>
                </div>
                <div className="w-52 text-xs flex-shrink-0 max-sm:hidden" style={{ color: "var(--text-3)" }}>
                  {tx(w.job_title) || "—"}
                </div>
              </div>
            );
          })}
        </div>

    </Modal>
  );
}




// ── Attendance Table ───────────────────────────────────────────────────────────

export function AttendanceTable({ managerId, selectedDate, pickSupervisor,
  dayPending = false, dayError = null, onDayRetry }) {
  const S = useStaffApi();
  const { t } = useLang();
  // `lang` is read only as a memo KEY: `tl` is a new function on every render,
  // so the language is what those memos actually depend on.
  const { tl, tx, lang } = useTranslit();
  const [rawFilters, setFilters]        = usePersistentState(S.pk("staff_workers_filters"), INIT_FILTERS);
  const [showExport, setShowExport]     = useState(false);
  const [exporting, setExporting]       = useState(false);
  // The export's «sent» notice — the shared Toast, never a pasted fixed box.
  const exportToast                     = useToast();
  const [nameAsc, setNameAsc]           = usePersistentState(S.pk("staff_workers_name_sort"), true);
  const [isCollapsed, setIsCollapsed]   = usePersistentState(S.pk("staff_workers_table_collapsed"), false);
  const qc = useQueryClient();
  const { auth: tableAuth } = useAuth();
  const staffAdmin = useStaffAdmin(tableAuth?.role);
  // Below `sm` the day reads as a list (StaffPhoneList) and the column filters
  // move into the «Filtrlar» sheet; from `sm` up the table is exactly as it was.
  const isPhone = useIsMobile();

  // Restored values are old data: merge over the CURRENT shape so a filter
  // added since the visit that saved them can't crash the predicates.
  const filters = useMemo(
    () => ({ ...INIT_FILTERS, ...(rawFilters && typeof rawFilters === "object" ? rawFilters : null) }),
    [rawFilters],
  );

  // Reset filters whenever the date or supervisor changes (skip the first run —
  // it would clobber the value restored from the previous visit)
  // A change from NOTHING to a day or unit is the page finding its scope (the
  // live page learns its day from the server), not the reader moving it — the
  // filters restored from the last visit stay.
  const filtersScope = useRef([selectedDate, managerId]);
  useEffect(() => {
    const [d0, m0] = filtersScope.current;
    filtersScope.current = [selectedDate, managerId];
    if ((d0 && d0 !== selectedDate) || (m0 != null && m0 !== managerId)) setFilters(INIT_FILTERS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDate, managerId]);

  const attKey = S.qk("staff-attendance", managerId, selectedDate);
  const fetchAtt = (force) => api.get(`${S.base}/attendance`, {
    params: { attend_date: selectedDate, ...(pickSupervisor ? { manager_id: managerId } : {}),
      ...(force ? { force: true } : {}) },
  }).then(r => r.data);
  const { data, isLoading, error: attError } = useQuery({
    queryKey: attKey,
    queryFn: () => fetchAtt(false),
    enabled: !!selectedDate && !!managerId && !dayPending,
    // Live: the server reads Verifix every minute and stores it, so this poll
    // is a database read — it follows the stored read, it does not cause one.
    // A day that is over does not change: it is read on focus, not polled.
    ...(S.live ? {
      refetchInterval: (q) => (q.state.data?.live && !q.state.data.live.is_today ? false : 60_000),
      refetchIntervalInBackground: false, staleTime: 30_000,
    } : {}),
  });
  // «Verifix'dan yangilash» (any live day — the job stops reading a day once
  // the next shift opens) and «Qayta urinish» on a day that could not be read:
  // the unit — and who stands in which cell — read from Verifix NOW, not the
  // stored read. Its answer is stored under the unit-day it was ASKED for — the
  // reader may have stepped to another day meanwhile. A poll in flight is
  // cancelled first, or its older answer would land on top of this one.
  const refresh = useMutation({
    mutationFn: () => fetchAtt(true),
    onSuccess: async (res, key) => {
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData(key, res);
      qc.invalidateQueries({ queryKey: ["live:staff-close-check"] });
      qc.invalidateQueries({ queryKey: TODAY_STAFF_API.qk("staff-approvals-calendar") });
      // Verifix did not answer: the stored read stays on screen — say so.
      if (res?.live?.read_error) exportToast.warning(
        `${t("staffLive.readFailed")}: ${res.live.read_error.message || ""}`);
    },
    onError: () => exportToast.error(t("staffClose.refreshFailed")),
  });
  const refreshNow = () => refresh.mutate(attKey);
  // When the stored read was taken — «DD.MM HH:MM» once it is not the day's
  // own date (a past day read the next morning).
  const pulledAt = data?.live?.pulled_at || "";
  const pulledStamp = pulledAt
    ? (pulledAt.slice(0, 10) !== data?.live?.day
        ? `${pulledAt.slice(8, 10)}.${pulledAt.slice(5, 7)} ${pulledAt.slice(11, 16)}`
        : pulledAt.slice(11, 16))
    : "";

  // ── Yacheyka column ────────────────────────────────────────────────────────
  // On a date that has a by-cell attendance upload, every worker also shows the
  // cell that import put them in. Query keys are shared with the cell view
  // below, so opening one costs the other nothing; a day with no by-cell upload
  // yields no dates → the column simply never renders.
  const { data: cellDates = [] } = useQuery({
    queryKey: ["cell-attendance-dates"],
    queryFn: () => api.get("/api/cell-attendance/dates").then(r => r.data),
    enabled: !S.live && !!selectedDate,
    staleTime: 120_000,
    retry: false,
  });
  const hasCellData = !!selectedDate && cellDates.some(d => d.date === selectedDate);

  const { data: cellDay } = useQuery({
    queryKey: ["cell-attendance", selectedDate],
    queryFn: () => api.get("/api/cell-attendance", { params: { date: selectedDate } }).then(r => r.data),
    enabled: hasCellData,
  });

  // Normalized worker name → cell. When one name sits in several cells, a cell
  // of THIS unit wins over someone else's — the by-cell payload is factory-wide
  // for admins, and namesakes across units must not steal the label.
  const cellOfWorker = useMemo(() => {
    if (!hasCellData || !cellDay) return null;
    const byId = new Map();
    for (const c of cellDay.cells || []) byId.set(cellKey(c), c);
    const m = new Map();
    for (const r of cellDay.rows || []) {
      const c = byId.get(cellKey(r));
      if (!c) continue;
      const k = normName(r.worker_name);
      if (!k) continue;
      const own = c.manager_id === managerId;
      const prev = m.get(k);
      if (!prev || (own && !prev.own)) m.set(k, { c, own });
    }
    return m;
  }, [cellDay, hasCellData, managerId]);

  const allWorkersRaw = data?.workers ?? [];
  const dayCellNames  = data?.cells;
  const allWorkers = useMemo(() => {
    // Primary source: the row's OWN cell code, stamped onto `attendance` by the
    // single-file «Davomat» upload, labelled through the day's cell catalog the
    // same endpoint ships. This is what the admin Attendance tab groups by.
    if (allWorkersRaw.some(w => w.verifix_code)) {
      const byCode = new Map((dayCellNames || []).map(c => [c.verifix_code, c]));
      return allWorkersRaw.map(w => w.verifix_code
        ? { ...w, _cell: cellDisplay(byCode.get(w.verifix_code) || { verifix_code: w.verifix_code }, tl) }
        : w);
    }
    // Fallback for days ingested through the older per-supervisor files: match
    // by name against the by-cell TEST import, when that day carries one.
    if (!cellOfWorker || cellOfWorker.size === 0) return allWorkersRaw;
    return allWorkersRaw.map(w => {
      const hit = cellOfWorker.get(normName(w.worker_name));
      return hit ? { ...w, _cell: cellDisplay(hit.c, tl) } : w;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allWorkersRaw, dayCellNames, cellOfWorker, lang]);
  // Only claim the column when at least one row actually matched — a day whose
  // two uploads don't overlap would otherwise render a full column of dashes.
  const showCellCol = useMemo(() => allWorkers.some(w => w._cell), [allWorkers]);
  // ── What the numbers count ────────────────────────────────────────────────
  // Every summary here describes the rows ON SCREEN, not the whole day: cards
  // reading the unfiltered day sat directly above a table obeying the filters,
  // and the two disagreed with nothing on screen saying why.
  const shownName = S.live ? tl : null;
  // Live: typing in the search stays instant on a unit of a thousand people —
  // the rows follow the typed text a beat later.
  const deferredWorker = useDeferredValue(filters.worker);
  // Keyed on every filter BUT the typed text, so a keystroke changes nothing
  // here until the deferred text catches up.
  const { worker: _typed, ...otherFilters } = filters;
  const otherKey = JSON.stringify(otherFilters);
  const rowFilters = useMemo(
    () => (S.live ? { ...otherFilters, worker: deferredWorker } : filters),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [S.live ? otherKey : filters, deferredWorker]);
  // A live day's day-off rows (Verifix's «—») are on no list: neither the
  // table, nor a count, nor the export.
  const workers = useMemo(
    () => allWorkers.filter(w => matchesFilters(w, rowFilters, false, shownName) && (!S.live || w.status !== "off")),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allWorkers, rowFilters, lang]
  );
  // Live: the day's people — a day-off row is in no count either.
  const dayRows = useMemo(() => (S.live ? allWorkers.filter(w => w.status !== "off") : allWorkers),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allWorkers]);
  // The chips ARE the job_titles filter, so they count against every OTHER
  // filter only. Counted off `workers`, picking one role would erase every
  // other chip and leave no way back to a second one.
  const chipBase = useMemo(
    () => allWorkers.filter(w => matchesFilters(w, rowFilters, true, shownName) && (!S.live || w.status !== "off")),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allWorkers, rowFilters, lang]
  );

  // PEOPLE, not rows. A worker split across two of the unit's cells is TWO
  // attendance rows carrying the same name and a `hc_weight` share each (the
  // halves summing to 1.0), so counting rows would report them as two people on
  // the very page the split is made from — and every ratio built on these
  // counts would be wrong by one. `?? 1` is the whole of the old behaviour for
  // every unsplit row, which is all of them until somebody splits one.
  const headcount = (rows) => rows.reduce((n, w) => n + (w.hc_weight ?? 1), 0);
  const roundHc   = (n) => Math.round(n * 100) / 100;

  const totalWorkers = roundHc(headcount(workers));
  // Live: a worker CAME once they clocked in — the operator's rule, so somebody
  // with no check-out (no hours yet, or none ever) is still somebody who came.
  const cameWorkers = useMemo(() => workers.filter(S.live ? (w => !!w.clock_in) : hasWorked),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workers]);
  const cameToWorkCount = roundHc(headcount(cameWorkers));
  // Count of workers who came to work, broken down by exact job_title,
  // sorted by count desc then title. Blank titles are skipped so each entry
  // maps cleanly onto the job_titles column filter.
  const roleCounts = useMemo(() => {
    const map = new Map();
    for (const w of chipBase) {
      if (!hasWorked(w)) continue;
      const title = w.job_title || "";
      if (!title) continue;
      map.set(title, (map.get(title) || 0) + (w.hc_weight ?? 1));
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [chipBase]);
  const cameRatio = totalWorkers > 0 ? cameToWorkCount / totalWorkers : null;
  const zagruzkaWorkers = useMemo(
    () => workers.filter(isZagruzkaCalcWorker),
    [workers]
  );
  const zagruzkaCount    = roundHc(headcount(zagruzkaWorkers));
  // Denominator for the load card: everyone in a load role among the rows on
  // screen, present or not — the same population the numerator is drawn from.
  const zagruzkaRoleTotal = useMemo(
    () => roundHc(headcount(workers.filter(isZagruzkaCalcRole))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workers]
  );
  const totalWorkedHours = useMemo(() => sumHours(zagruzkaWorkers), [zagruzkaWorkers]);
  const avgWorkedHours   = zagruzkaCount ? totalWorkedHours / zagruzkaCount : null;

  // Distinct option lists from ALL rows (ignore current filters)
  const distinctJobTitles = useMemo(() =>
    [...new Set(allWorkers.map(w => w.job_title || "").filter(Boolean))].sort(),
    [allWorkers]);
  const distinctSchedules = useMemo(() =>
    [...new Set(allWorkers.map(w => w.schedule || "").filter(Boolean))].sort(),
    [allWorkers]);
  const distinctClockInOut = useMemo(() =>
    [...new Set(allWorkers.map(w => w.clock_in_out || ""))].sort(),
    [allWorkers]);
  // Ticked by CODE, labelled «code · leader» — the option's value is the code
  // so a relabelled cell never strands a pick.
  const distinctCells = useMemo(() => {
    const seen = new Map();
    for (const w of allWorkers) {
      if (w._cell?.code && !seen.has(w._cell.code)) seen.set(w._cell.code, w._cell.full);
    }
    return [...seen.entries()]
      .sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
      .map(([value, label]) => ({ value, label }));
  }, [allWorkers]);

  // OptsFilter's option is an opaque VALUE — it renders it, keys on it, ticks
  // it with `sel.includes` and reports it back through `onChange` — so it gets
  // the CODES, with the «code · leader» label supplied by `render`. Handing it
  // the {value,label} pairs printed the object itself (React #31: the /daily
  // crash the moment the Yacheyka filter was opened) and ticked by object
  // identity, so no saved pick could ever match.
  const cellCodes  = useMemo(() => distinctCells.map((o) => o.value), [distinctCells]);
  const cellLabels = useMemo(
    () => new Map(distinctCells.map((o) => [o.value, o.label])),
    [distinctCells]);

  // A pick the day no longer offers — including one saved under the old
  // «code · workshop» spelling — is dropped rather than left narrowing the
  // table to nothing while its chip still reads like a real cell.
  useEffect(() => {
    if (!filters.cells.length || !distinctCells.length) return;
    const have = new Set(distinctCells.map((o) => o.value));
    const kept = filters.cells.filter((v) => have.has(v));
    if (kept.length !== filters.cells.length) setFilters(f => ({ ...f, cells: kept }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [distinctCells, filters.cells]);

  const activeFilter = isFilterActive(filters);
  function setF(key, val) { setFilters(f => ({ ...f, [key]: val })); }

  // The phone's filter sheet: the SAME filters the table's column headers hold
  // (a phone list has no headers to carry them), over the same state, so a
  // filter set on one width is the filter on the other. The name stays the
  // search box above the list.
  const many = (sel, one) => (sel.length === 1 ? one(sel[0]) : `${sel.length} ${t("filter.selected2")}`);
  const rngDisp = (min, max) => (min && max ? `${min}–${max}` : min ? `≥ ${min}` : max ? `≤ ${max}` : "");
  const phoneSections = isPhone ? [
    { key: "role", icon: Briefcase, label: t("staff.colRole"),
      active: filters.job_titles.length > 0,
      display: many(filters.job_titles, (v) => tx(v) || v),
      onClear: () => setF("job_titles", []),
      render: () => <OptsFilter opts={distinctJobTitles} sel={filters.job_titles} onChange={v => setF("job_titles", v)} render={o => tx(o) || o} /> },
    ...(showCellCol ? [{ key: "cells", icon: LayoutGrid, label: t("staff.colCell"),
      active: filters.cells.length > 0,
      display: many(filters.cells, (v) => cellLabels.get(v) || v),
      onClear: () => setF("cells", []),
      render: () => <OptsFilter searchable opts={cellCodes} sel={filters.cells} onChange={v => setF("cells", v)} render={c => cellLabels.get(c) || c} /> }] : []),
    { key: "schedules", icon: CalendarClock, label: t("staff.colSchedule"),
      active: filters.schedules.length > 0,
      display: many(filters.schedules, (v) => tx(v) || v),
      onClear: () => setF("schedules", []),
      render: () => <OptsFilter opts={distinctSchedules} sel={filters.schedules} onChange={v => setF("schedules", v)} render={o => tx(o) || o} /> },
    { key: "clock", icon: Clock, label: t("staff.colClock"),
      active: filters.clock.length > 0,
      display: many(filters.clock, (v) => tx(v) || v || "—"),
      onClear: () => setF("clock", []),
      render: () => <OptsFilter opts={distinctClockInOut} sel={filters.clock} onChange={v => setF("clock", v)} render={o => tx(o) || o || "—"} /> },
    { key: "hours", icon: Hourglass, label: t("staff.colHours"),
      active: !!(filters.hours_min || filters.hours_max),
      display: rngDisp(filters.hours_min, filters.hours_max),
      onClear: () => setFilters(f => ({ ...f, hours_min: "", hours_max: "" })),
      render: () => <RngFilter minV={filters.hours_min} maxV={filters.hours_max} onMin={v => setF("hours_min", v)} onMax={v => setF("hours_max", v)} /> },
    { key: "early", icon: Sunrise, label: t("staff.colEarly"),
      active: !!(filters.early_min || filters.early_max),
      display: rngDisp(filters.early_min, filters.early_max),
      onClear: () => setFilters(f => ({ ...f, early_min: "", early_max: "" })),
      render: () => <RngFilter minV={filters.early_min} maxV={filters.early_max} onMin={v => setF("early_min", v)} onMax={v => setF("early_max", v)} /> },
    { key: "eff", icon: Gauge, label: t("staff.colEffHours"),
      active: !!(filters.eff_min || filters.eff_max),
      display: rngDisp(filters.eff_min, filters.eff_max),
      onClear: () => setFilters(f => ({ ...f, eff_min: "", eff_max: "" })),
      render: () => <RngFilter minV={filters.eff_min} maxV={filters.eff_max} onMin={v => setF("eff_min", v)} onMax={v => setF("eff_max", v)} /> },
  ] : null;
  function toggleRole(title) {
    setFilters(f => {
      const has = f.job_titles.includes(title);
      return { ...f, job_titles: has ? f.job_titles.filter(x => x !== title) : [...f.job_titles, title] };
    });
  }

  const sortedWorkers = useMemo(() => (nameAsc !== null
    ? [...workers].sort((a, b) => nameAsc
        ? (tl(a.worker_name) || "").localeCompare(tl(b.worker_name) || "")
        : (tl(b.worker_name) || "").localeCompare(tl(a.worker_name) || ""))
    : workers),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workers, nameAsc, lang]);

  // The rows as the phone list prints them: every cell of the table's row,
  // formatted exactly as the table's cell formats it.
  const phoneItems = useMemo(() => (isPhone ? sortedWorkers.map(w => ({
    key: w.id ?? w.worker_name,
    name: <PersonLink employeeId={w.employee_id} name={w.worker_name} code={w._cell?.code || w.verifix_code}>{tl(w.worker_name)}</PersonLink>,
    task: w.on_task || null,
    status: S.live ? <LiveStatusChip status={w.status} /> : null,
    note: S.live && (w.moved || w.planned) ? <LiveRowNotes w={w} /> : null,
    role: tx(w.job_title),
    cell: w._cell ? { id: w._cell.id, code: w._cell.code } : null,
    schedule: tx(w.schedule),
    clock: tx(w.clock_in_out),
    hours: w.hours_worked != null ? (S.live ? liveN2(w.hours_worked) : w.hours_worked) : null,
    soFar: !!(S.live && w.so_far),
    early: w.early_arrival_min,
    eff: w.effective_hours != null ? (S.live ? liveN2(w.effective_hours) : w.effective_hours) : null,
  })) : null),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [isPhone, sortedWorkers, lang]);

  const exportMutation = useMutation({
    mutationFn: (rows) => exportXlsx(`${S.base}/attendance/export`, {
      body: {
        manager_id:  managerId,
        attend_date: selectedDate,
        rows: rows.map(w => ({ ...w, cell: w._cell?.code || "" })),
      },
      fallbackName: `attendance_${selectedDate}.xlsx`,
    }),
  });

  async function handleExport(useFiltered) {
    const rows = useFiltered ? workers : dayRows;
    setShowExport(false);
    setExporting(true);
    try {
      const via = await exportMutation.mutateAsync(rows);
      exportToast.success(t(via === "download" ? "staff.exportDownloaded" : "staff.exportToast"));
    } finally {
      setExporting(false);
    }
  }

  if ((!selectedDate || !managerId) && !(managerId && (dayPending || (S.live && dayError)))) {
    return (
      <div className="flex items-center justify-center py-16 text-sm" style={{ color: "var(--text-4)" }}>
        {pickSupervisor ? t("staff.selectSupDateToView") : t("staff.selectDateToView")}
      </div>
    );
  }

  // /staff on a LIVE day: the day could not be named, or Verifix could not be
  // read — say which, with the way to ask again, never a skeleton that never ends.
  if (S.live && dayError) return (
    <LiveDayState data={{ error: "day", message: dayError }} onRetry={onDayRetry} isAdmin={staffAdmin} />
  );
  if (S.live && (data?.error || attError)) return (
    <LiveDayState data={data?.error ? data : { error: "unreachable", message: attError?.message }}
      onRetry={refreshNow} retrying={refresh.isPending} isAdmin={staffAdmin} />
  );

  // Guard covers: (a) query fetching, (b) the one render where enabled just
  // became true but React Query hasn't set isLoading yet (data still undefined)
  if (isLoading || !data || dayPending) return (
    <div className="rounded-xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SkeletonTable rows={8} cols={6} />
    </div>
  );

  const thCls = "text-left px-3 py-2.5 border-b";

  return (
    <div>
      {/* KPI header — always visible, hosts the collapse toggle */}
      <div className="px-3 pt-3 pb-3">
        <div className="flex items-center justify-between gap-2 mb-3 max-sm:flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: isPhone ? "var(--text-3)" : "var(--text-4)" }}>
              {t("staff.tabWorkers")}
            </span>
            {/* The cards count the FILTERED rows, so they say so — a narrowed
                total under an unlabelled header reads as the whole day's. */}
            {activeFilter && (
              <span
                className="flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium whitespace-nowrap flex-shrink-0"
                style={{ background: "var(--brand-bg)", color: "var(--brand-text)", border: "1px solid var(--border-md)" }}
              >
                <Filter size={10} />
                {t("staff.kpiFiltered")
                  .replace("{n}", workers.length)
                  .replace("{m}", allWorkers.length)}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 flex-shrink-0 max-sm:ml-auto">
          {/* A live day: when its read was taken, and the way to read it from
              Verifix again — past days too, which no job reads any more. The
              time is printed on a phone too: a list read with no idea how old
              it is reads as «now». */}
          {S.live && data?.live && (<>
            <span className="text-[11px] tabular-nums whitespace-nowrap"
              style={{ color: data.live.read_error ? "var(--status-warn)" : "var(--text-3)" }}
              title={data.live.read_error ? `${t("staffLive.readFailed")}: ${data.live.read_error.message || ""}` : undefined}>
              {data.live.read_error && <AlertTriangle size={11} className="inline-block mr-1 align-[-1px]" />}
              {t("staffLive.readStamp").replace("{t}", pulledStamp || "—")}
            </span>
            {/* A closed past day's copy is frozen (ruling 13) — the server
                ignores a forced read there, so the button is not offered;
                reopening the day is the way to read it again. */}
            {(data.live.close?.state !== "closed" || data.live.is_today) && <button
              type="button"
              onClick={refreshNow}
              disabled={refresh.isPending}
              className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] transition-colors whitespace-nowrap max-sm:w-[38px] max-sm:h-[38px] max-sm:px-0 max-sm:justify-center"
              style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-2)",
                       opacity: refresh.isPending ? 0.7 : 1, cursor: refresh.isPending ? "wait" : "pointer" }}
              title={`${t("staffLive.refreshHint")}${pulledStamp ? ` · ${t("staffLive.readStamp").replace("{t}", pulledStamp)}` : ""}`}
            >
              <RefreshCw size={12} className={`max-sm:w-4 max-sm:h-4 ${refresh.isPending ? "animate-spin" : ""}`} aria-hidden="true" />
              <span className="max-sm:sr-only">{t("staffClose.refresh")}</span>
            </button>}
          </>)}
          <button
            onClick={() => setIsCollapsed(v => !v)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] transition-colors max-sm:w-[38px] max-sm:h-[38px] max-sm:px-0 max-sm:justify-center"
            style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-3)" }}
            title={isCollapsed ? t("staff.expand") : t("staff.collapse")}
            aria-label={isCollapsed ? t("staff.expand") : t("staff.collapse")}
            aria-expanded={!isCollapsed}
          >
            <ChevronUp
              size={13}
              style={{
                transform: isCollapsed ? "rotate(180deg)" : "rotate(0deg)",
                transition: "transform 300ms cubic-bezier(0.4,0,0.2,1)",
              }}
            />
          </button>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <KPICard
            label={t("staff.kpiCame")}
            value={cameToWorkCount}
            sub={`${t("staff.ofTotal").replace("{n}", totalWorkers)} · ${fmtPct(cameRatio)}`}
          />
          <KPICard
            label={t("staff.kpiCountedZagruzka")}
            value={zagruzkaCount}
            sub={`${t("staff.ofTotal").replace("{n}", zagruzkaRoleTotal)}`}
          />
          <KPICard
            label={t("staff.kpiTotalHours")}
            value={zagruzkaCount ? `${fmtNum(totalWorkedHours, 1)} ${t("daily.hrs")}` : "—"}
            sub={t("staff.kpiCountedZagruzka")}
          />
          <KPICard
            label={t("staff.kpiAvgTime")}
            value={avgWorkedHours !== null ? `${fmtNum(avgWorkedHours, 2)} ${t("daily.hrs")}` : "—"}
            sub={t("staff.kpiCountedZagruzka")}
          />
        </div>

        {/* Came-to-work breakdown by role — clickable chips toggle the job_titles filter */}
        {roleCounts.length > 0 && (
          <div className="mt-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: isPhone ? "var(--text-3)" : "var(--text-4)" }}>
              {t("staff.byRole")}
            </span>
            {/* On a phone the chips are 34px with an invisible pad reaching
                into the 10px gap — a 44px target without a taller block. */}
            <div className="flex flex-wrap gap-2 mt-2 max-sm:gap-y-[10px]">
              {roleCounts.map(([title, count]) => {
                const active = filters.job_titles.includes(title);
                return (
                  <button
                    key={title}
                    onClick={() => toggleRole(title)}
                    title={tx(title) || title}
                    aria-pressed={active}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs transition-colors max-sm:min-h-[34px] max-sm:text-[13px] max-sm:relative max-sm:before:absolute max-sm:before:inset-x-0 max-sm:before:-inset-y-[5px] max-sm:before:content-['']"
                    style={{
                      background: active ? "var(--brand-bg)" : "var(--bg-inner)",
                      border: `1px solid ${active ? "var(--brand-bg)" : "var(--border-md)"}`,
                      color: active ? "var(--brand-text)" : "var(--text-2)",
                    }}
                  >
                    {/* A phone has no hover for the title: a long job title
                        wraps inside the chip rather than being cut. */}
                    <span className="truncate max-w-[160px] max-sm:max-w-none max-sm:whitespace-normal max-sm:overflow-visible max-sm:text-left">{tx(title) || title}</span>
                    <span
                      className="font-semibold tabular-nums px-1.5 rounded-md text-[11px]"
                      style={{
                        background: active ? "var(--brand-text)" : "var(--border-md)",
                        color: active ? "var(--bg-card)" : "var(--text-1)",
                      }}
                    >
                      {Math.round(count * 100) / 100}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

      </div>

      {/* Collapsible body — toolbar + table + footer */}
      <div
        style={{
          display: "grid",
          gridTemplateRows: isCollapsed ? "0fr" : "1fr",
          transition: "grid-template-rows 300ms cubic-bezier(0.4,0,0.2,1)",
        }}
      >
        <div style={{ overflow: "hidden", minHeight: 0, opacity: isCollapsed ? 0 : 1, transition: "opacity 200ms ease" }}>
      {/* Toolbar. A phone: the search on a line of its own at 16px (iOS
          zooms into anything smaller; beside two buttons its placeholder was
          cut), then the column filters in the «Filtrlar» sheet with their
          chips, and the export as a 38px icon at the line's end. */}
      <div className="px-3 py-2 border-b flex items-center gap-2 max-sm:flex-wrap" style={{ borderColor: "var(--border)" }}>
        <div className="flex-1 min-w-0 max-sm:basis-full">
          <SearchInput
            value={filters.worker}
            onChange={(v) => setF("worker", v)}
            placeholder={t("staff.searchByName")}
            inputClassName="text-xs pl-8 pr-7 py-1.5 max-sm:text-base max-sm:py-[6px]"
          />
        </div>
        {activeFilter && !isPhone && (
          <button onClick={() => setFilters(INIT_FILTERS)}
            className="text-xs px-2.5 py-1.5 rounded-lg flex-shrink-0"
            style={{ color: "var(--text-4)", border: "1px solid var(--border-md)" }}>
            {t("staff.clearFilters")}
          </button>
        )}
        <button
          onClick={() => setShowExport(true)} disabled={exporting || allWorkers.length === 0}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium flex-shrink-0 max-sm:w-[38px] max-sm:h-[38px] max-sm:px-0 max-sm:justify-center max-sm:order-last max-sm:ml-auto"
          style={{ background: "var(--brand-bg)", color: "var(--brand-text)", border: "1px solid var(--brand-bg)", opacity: allWorkers.length === 0 ? 0.5 : 1 }}
        >
          {exporting && isPhone
            ? <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            : <Download size={12} className="max-sm:w-4 max-sm:h-4" aria-hidden="true" />}
          <span className="max-sm:sr-only">{exporting ? t("staff.sending") : t("staff.export")}</span>
        </button>
        {isPhone && <FilterPanel sections={phoneSections} chipsWrap />}
      </div>

      {exportToast.node}

      {workers.length === 0 ? (
        <div className="py-8 text-center text-sm" style={{ color: "var(--text-4)" }}>
          {activeFilter ? t("staff.noMatch") : t("staff.noData")}
        </div>
      ) : isPhone ? (
        <>
          {/* The list's own head: the name sort the table keeps on its «Xodim»
              header, and how many rows are listed — on a phone the count sits
              here instead of floating over the last rows. */}
          <div className="px-4 py-1 flex items-center justify-between gap-2 border-b"
            style={{ borderColor: "var(--border)", background: "var(--bg-inner)" }}>
            <button type="button"
              onClick={() => setNameAsc(p => p === null ? true : p ? false : null)}
              className="flex items-center gap-1 min-h-[38px] -ml-1 px-1 rounded-md text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-3)" }}
              aria-label={`${t("staff.colWorker")} — ${t("common.sortAZ")}`}
              title={t("common.sortAZ")}>
              {t("staff.colWorker")}
              {nameAsc === null ? <ChevronsUpDown size={12} aria-hidden="true" />
                : nameAsc ? <ChevronUp size={12} aria-hidden="true" /> : <ChevronDown size={12} aria-hidden="true" />}
            </button>
            <span className="text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>
              {t("staff.showingRows").replace("{n}", workers.length)}
            </span>
          </div>
          <StaffPhoneList items={phoneItems} label={t("staff.tabWorkers")} />
        </>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr style={{ background: "var(--bg-inner)", borderColor: "var(--border)" }}>
                <th className={thCls} style={{ borderColor: "var(--border)" }}>
                  <div className="flex items-center gap-1">
                    <ColFilter label={t("staff.colWorker")} active={!!filters.worker}>
                      <TxtFilter value={filters.worker} onChange={v => setF("worker", v)} />
                    </ColFilter>
                    <button
                      onClick={() => setNameAsc(p => p === null ? true : p ? false : null)}
                      style={{ opacity: nameAsc === null ? 0.4 : 1, lineHeight: 0, flexShrink: 0 }}
                      title={t("common.sortAZ")}
                    >
                      {nameAsc === null ? <ChevronsUpDown size={9}/> : nameAsc ? <ChevronUp size={9}/> : <ChevronDown size={9}/>}
                    </button>
                  </div>
                </th>
                {/* A live day's one addition (ruling 3, 2026-10-06): where the
                    worker stands — inside · on a break · left · no check-out ·
                    moved — and, for a move, which list the name ends on. */}
                {S.live && (
                  <th className={thCls} style={{ borderColor: "var(--border)", color: "var(--text-3)" }}>
                    <span className="text-[11px] font-semibold uppercase tracking-wider">{t("staffLive.c.status")}</span>
                  </th>
                )}
                <th className={thCls} style={{ borderColor: "var(--border)" }}>
                  <ColFilter label={t("staff.colRole")} active={filters.job_titles.length > 0}>
                    <OptsFilter opts={distinctJobTitles} sel={filters.job_titles} onChange={v => setF("job_titles", v)} render={o => tx(o) || o} />
                  </ColFilter>
                </th>
                {showCellCol && (
                  <th className={thCls} style={{ borderColor: "var(--border)" }}>
                    <ColFilter label={t("staff.colCell")} active={filters.cells.length > 0}>
                      <OptsFilter searchable opts={cellCodes} sel={filters.cells} onChange={v => setF("cells", v)}
                        render={c => cellLabels.get(c) || c} />
                    </ColFilter>
                  </th>
                )}
                <th className={thCls} style={{ borderColor: "var(--border)" }}>
                  <ColFilter label={t("staff.colSchedule")} active={filters.schedules.length > 0}>
                    <OptsFilter opts={distinctSchedules} sel={filters.schedules} onChange={v => setF("schedules", v)} />
                  </ColFilter>
                </th>
                <th className={thCls} style={{ borderColor: "var(--border)" }}>
                  <ColFilter label={t("staff.colClock")} active={filters.clock.length > 0}>
                    <OptsFilter opts={distinctClockInOut} sel={filters.clock} onChange={v => setF("clock", v)} />
                  </ColFilter>
                </th>
                <th className={thCls} style={{ borderColor: "var(--border)" }}>
                  <ColFilter label={t("staff.colHours")} active={!!(filters.hours_min || filters.hours_max)}>
                    <RngFilter minV={filters.hours_min} maxV={filters.hours_max}
                      onMin={v => setF("hours_min", v)} onMax={v => setF("hours_max", v)} />
                  </ColFilter>
                </th>
                <th className={thCls} style={{ borderColor: "var(--border)" }}>
                  <ColFilter label={t("staff.colEarly")} active={!!(filters.early_min || filters.early_max)}>
                    <RngFilter minV={filters.early_min} maxV={filters.early_max}
                      onMin={v => setF("early_min", v)} onMax={v => setF("early_max", v)} />
                  </ColFilter>
                </th>
                <th className={thCls} style={{ borderColor: "var(--border)" }}>
                  <ColFilter label={t("staff.colEffHours")} active={!!(filters.eff_min || filters.eff_max)}>
                    <RngFilter minV={filters.eff_min} maxV={filters.eff_max}
                      onMin={v => setF("eff_min", v)} onMax={v => setF("eff_max", v)} />
                  </ColFilter>
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedWorkers.map(w => (
                <Fragment key={w.id ?? w.worker_name}>
                <tr className="border-b hover:bg-white/5"
                  style={{ borderColor: "var(--border)" }}>
                  {/* Every row is ONE line high (the operator, repeatedly): no
                      cell may stack a second line or wrap — the table scrolls
                      sideways instead. */}
                  <td className="px-3 py-2 whitespace-nowrap" style={{ color: "var(--text-2)" }}>
                    <div className="flex items-center gap-2">
                      <PersonLink employeeId={w.employee_id} name={w.worker_name} code={w._cell?.code || w.verifix_code}>{tl(w.worker_name)}</PersonLink>
                      {w.on_task && (
                        <span className="text-[10px] leading-4 font-medium px-2 rounded-full whitespace-nowrap"
                          title={t("staff.onTask")}
                          style={{ background: "var(--brand-bg)", color: "var(--brand-text)", border: "1px solid var(--border-md)" }}>
                          <FolderOpen size={11} className="inline-block align-[-1px] mr-1" aria-hidden="true" />{w.on_task}
                        </span>
                      )}
                    </div>
                  </td>
                  {S.live && (
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <LiveStatusChip status={w.status} />
                        <LiveRowNotes w={w} />
                      </div>
                    </td>
                  )}
                  <td className="px-3 py-2" style={{ color: "var(--text-2)" }} title={tx(w.job_title) || undefined}>
                    <div className="max-w-[12rem] truncate">{tx(w.job_title) || "—"}</div>
                  </td>
                  {/* Code only — the workshop name is four words of Russian per
                      row and pushed every column after it off a phone. It stays
                      in the tooltip and in the Yacheyka filter, where there is
                      room to tell two codes apart. */}
                  {showCellCol && (
                    <td className="px-3 py-2" title={w._cell?.full || ""}>
                      {w._cell ? (
                        <CellLink id={w._cell.id} className="font-mono" style={{ color: "var(--text-2)" }}>{w._cell.code}</CellLink>
                      ) : (
                        <span style={{ color: "var(--text-4)" }}>—</span>
                      )}
                    </td>
                  )}
                  <td className="px-3 py-2 whitespace-nowrap" style={{ color: "var(--text-2)" }}>{tx(w.schedule) || "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap" style={{ color: "var(--text-2)" }}>{tx(w.clock_in_out) || "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap" style={{ color: "var(--text-2)" }}>
                    {w.hours_worked != null ? (S.live ? liveN2(w.hours_worked) : w.hours_worked) : "—"}
                    {/* Still inside: the clock span so far (ruling 5). */}
                    {S.live && w.so_far && (
                      <span className="ml-1 text-[10px]" style={{ color: "var(--text-3)" }}>{t("staffLive.sum.soFar")}</span>
                    )}
                  </td>
                  <td className="px-3 py-2" style={{ color: "var(--text-2)" }}>
                    {w.early_arrival_min != null ? w.early_arrival_min : "—"}
                  </td>
                  <td className="px-3 py-2" style={{ color: "var(--text-2)" }}>
                    {w.effective_hours != null ? (S.live ? liveN2(w.effective_hours) : w.effective_hours) : "—"}
                  </td>
                </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Row-count badge — portaled to <body>: the .page-enter wrapper's
          animation (fill-mode both) keeps a transform, which would make it the
          containing block for position:fixed and pin the badge to the page. */}
      {!isCollapsed && !isPhone && createPortal(
        <div
          className="fixed bottom-4 right-4 z-40 px-3 py-2 rounded-xl text-xs font-semibold shadow-lg"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-md)",
            color: "var(--text-2)",
          }}
        >
          {t("staff.showingRows").replace("{n}", workers.length)}
        </div>,
        document.body,
      )}

      {/* Extra hours note */}
      {(data?.extra_hours ?? 0) > 0 && (
        <div className="px-4 py-2.5 flex justify-end border-t" style={{ borderColor: "var(--border)" }}>
          <span className="text-[11px]" style={{ color: "var(--text-4)" }}>
            {t("staff.extraHoursNote").replace("{n}", data.extra_hours)}
          </span>
        </div>
      )}
        </div>{/* end overflow:hidden inner */}
      </div>{/* end grid collapsible wrapper */}

      {showExport && (
        <ExportModal
          filteredCount={workers.length}
          totalCount={allWorkers.length}
          hasFilter={activeFilter}
          onExport={handleExport}
          onClose={() => setShowExport(false)}
          exporting={exporting}
        />
      )}

    </div>
  );
}


// ── Cell day view (Workers tab) ───────────────────────────────────────────────
// Read-only roster of ONE cell out of the by-cell attendance import — shown when
// the unit picker's «Yacheykalar» section is used on a day that has such an
// upload. Mirrors the AttendanceTable header (KPI cards → search → table) but
// edits nothing: the data lives in the isolated cell_attendance table, not the
// verifix flow, so there are no documents, requests or exports here.

export function CellDayView({ date, cellSel, hasCellData }) {
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const [search, setSearch] = useState("");
  const isPhone = useIsMobile();

  // Same query key + params as the Yacheyka column and the parent's picker
  // feed — one fetch serves all three.
  const { data, isLoading } = useQuery({
    queryKey: ["cell-attendance", date],
    queryFn: () => api.get("/api/cell-attendance", { params: { date } }).then(r => r.data),
    enabled: !!date && hasCellData,
  });

  if (!date) {
    return (
      <div className="flex items-center justify-center py-16 text-sm" style={{ color: "var(--text-4)" }}>
        {t("staff.selectDateToView")}
      </div>
    );
  }
  if (!hasCellData) {
    return (
      <div className="py-12 text-center text-sm" style={{ color: "var(--text-4)" }}>
        {t("staff.cellNoData")}
      </div>
    );
  }
  if (isLoading || !data) {
    return <SkeletonTable rows={8} cols={6} />;
  }

  const cellInfo = (data.cells || []).find(c => cellKey(c) === cellSel.key);
  const allRows  = (data.rows  || []).filter(r => cellKey(r) === cellSel.key);

  const worked    = allRows.filter(r => r.status === "worked");
  const cameRatio = allRows.length ? worked.length / allRows.length : null;
  // The load slice by the by-cell rule: the cell must be «Zagruzkada
  // hisoblanadi» on the cells register AND the row must hold a load role.
  const zagAll  = cellInfo?.in_load === true
    ? allRows.filter(r => LOAD_ROLE_RE.test(r.job_title || ""))
    : [];
  // Counted = a load role that also showed up; `zagAll` is the population it is
  // measured against, so the card never divides load roles by every trade.
  const zagRows = zagAll.filter(r => r.status === "worked");
  const totalH = zagRows.reduce((s, r) => s + (r.hours_worked || 0), 0);
  const avgH   = zagRows.length ? totalH / zagRows.length : null;

  const q = search.trim().toLowerCase();
  const rows = allRows
    .filter(r => !q ||
      `${r.worker_name || ""} ${tl(r.worker_name) || ""} ${r.job_title || ""} ${tx(r.job_title) || ""}`
        .toLowerCase().includes(q))
    .sort((a, b) => (tl(a.worker_name) || "").localeCompare(tl(b.worker_name) || ""));

  const thCls = "text-left px-3 py-2.5 border-b text-[11px] font-semibold uppercase tracking-wider";

  return (
    <div>
      {/* KPI header — same cards as the verifix table, computed by the cell rules */}
      <div className="px-3 pt-3 pb-3">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider truncate"
            style={{ color: "var(--text-4)" }}>
            {(cellSel.code || "—") + (cellSel.name ? " · " + cellSel.name : "")}
          </span>
          <span className="flex items-center gap-1.5 text-[11px] flex-shrink-0" style={{ color: "var(--text-4)" }}>
            <FlaskConical size={12} /> {t("staff.cellViewNote")}
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <KPICard
            label={t("staff.kpiCame")}
            value={worked.length}
            sub={`${t("staff.ofTotal").replace("{n}", allRows.length)} · ${fmtPct(cameRatio)}`}
          />
          <KPICard
            label={t("staff.kpiCountedZagruzka")}
            value={zagRows.length}
            sub={`${t("staff.ofTotal").replace("{n}", zagAll.length)}`}
          />
          <KPICard
            label={t("staff.kpiTotalHours")}
            value={zagRows.length ? `${fmtNum(totalH, 1)} ${t("daily.hrs")}` : "—"}
            sub={t("staff.kpiCountedZagruzka")}
          />
          <KPICard
            label={t("staff.kpiAvgTime")}
            value={avgH !== null ? `${fmtNum(avgH, 2)} ${t("daily.hrs")}` : "—"}
            sub={t("staff.kpiCountedZagruzka")}
          />
        </div>
      </div>

      {/* Toolbar */}
      <div className="px-3 py-2 border-b flex items-center gap-2" style={{ borderColor: "var(--border)" }}>
        <div className="flex-1">
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder={t("staff.searchByName")}
            inputClassName="text-xs pl-8 pr-7 py-1.5"
          />
        </div>
        <span className="text-[11px] tabular-nums flex-shrink-0" style={{ color: "var(--text-3)" }}>
          {rows.length} / {allRows.length}
        </span>
      </div>

      {rows.length === 0 ? (
        <div className="py-8 text-center text-sm" style={{ color: "var(--text-4)" }}>
          {allRows.length === 0 ? t("staff.cellNoData") : t("staff.noMatch")}
        </div>
      ) : isPhone ? (
        <StaffPhoneList label={t("staff.tabWorkers")} items={rows.map(r => ({
          key: r.id,
          name: tl(r.worker_name),
          status: <CellStatusChip status={r.status} />,
          role: tx(r.job_title),
          schedule: tx(r.schedule),
          clock: r.clock_in && r.clock_out ? `${r.clock_in} - ${r.clock_out}` : (r.day_raw || ""),
          hours: r.hours_worked != null ? fmtNum(r.hours_worked, 2) : null,
          early: r.early_arrival_min != null ? fmtNum(r.early_arrival_min, 0) : null,
          eff: r.effective_hours != null ? fmtNum(r.effective_hours, 2) : null,
        }))} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr style={{ background: "var(--bg-inner)", borderColor: "var(--border)" }}>
                <th className={thCls} style={{ borderColor: "var(--border)", color: "var(--text-3)" }}>{t("staff.colWorker")}</th>
                <th className={thCls} style={{ borderColor: "var(--border)", color: "var(--text-3)" }}>{t("staff.colRole")}</th>
                <th className={thCls} style={{ borderColor: "var(--border)", color: "var(--text-3)" }}>{t("staff.colSchedule")}</th>
                <th className={thCls} style={{ borderColor: "var(--border)", color: "var(--text-3)" }}>{t("staff.colClock")}</th>
                <th className={thCls} style={{ borderColor: "var(--border)", color: "var(--text-3)" }}>{t("staff.colHours")}</th>
                <th className={thCls} style={{ borderColor: "var(--border)", color: "var(--text-3)" }}>{t("staff.colEarly")}</th>
                <th className={thCls} style={{ borderColor: "var(--border)", color: "var(--text-3)" }}>{t("staff.colEffHours")}</th>
                <th className={thCls} style={{ borderColor: "var(--border)", color: "var(--text-3)" }}>{t("staff.colStatus")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id} className="border-b hover:bg-white/5" style={{ borderColor: "var(--border)" }}>
                  <td className="px-3 py-2" style={{ color: "var(--text-2)" }}>{tl(r.worker_name)}</td>
                  <td className="px-3 py-2" style={{ color: "var(--text-2)" }}>{tx(r.job_title) || "—"}</td>
                  <td className="px-3 py-2" style={{ color: "var(--text-2)" }}>{tx(r.schedule) || "—"}</td>
                  <td className="px-3 py-2" style={{ color: "var(--text-2)" }}>
                    {r.clock_in && r.clock_out ? `${r.clock_in} - ${r.clock_out}` : (r.day_raw || "—")}
                  </td>
                  <td className="px-3 py-2 tabular-nums" style={{ color: "var(--text-2)" }}>
                    {r.hours_worked != null ? fmtNum(r.hours_worked, 2) : "—"}
                  </td>
                  <td className="px-3 py-2 tabular-nums" style={{ color: "var(--text-2)" }}>
                    {r.early_arrival_min != null ? fmtNum(r.early_arrival_min, 0) : "—"}
                  </td>
                  <td className="px-3 py-2 tabular-nums" style={{ color: "var(--text-2)" }}>
                    {r.effective_hours != null ? fmtNum(r.effective_hours, 2) : "—"}
                  </td>
                  <td className="px-3 py-2"><CellStatusChip status={r.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}


// ════════════════════════════════════════════════════════════════════════════
// HR Documents — document-driven change workflow
// ════════════════════════════════════════════════════════════════════════════

/** One action in the Requests bulk bar.
 *
 *  It states its own REACH: `count` is how many of the picked rows it will
 *  actually touch, and at zero the button is disabled. A bar button must never
 *  be a press that reports success and changes nothing — which is exactly what
 *  «Bekor qilish» did over a selection of pending rows, since un-posting only
 *  ever applied to an approved one.
 *
 *  `solid` is the destructive form (filled, white label). Erasing a record and
 *  refusing a request are two different acts, so they never share an icon and
 *  never share a weight: the tinted button is a decision, the solid one is
 *  destruction. */
function BulkBtn({ icon: Icon, label, count, fg, bg, bd, solid = false, onClick, title,
                   busy = false, loading = false }) {
  // `busy`: another bulk press is still in flight — the bar takes no second one.
  const off = count === 0 || busy;
  return (
    <button onClick={onClick} disabled={off} title={title} aria-busy={loading || undefined}
      className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-opacity max-sm:min-h-[38px] max-sm:text-xs"
      style={{
        background: solid ? fg : bg,
        color:      solid ? "#fff" : fg,
        border:     `1px solid ${solid ? fg : bd}`,
        opacity: off && !loading ? 0.4 : 1, cursor: off ? "not-allowed" : "pointer",
      }}>
      {loading ? <Loader2 size={12} className="animate-spin" /> : <Icon size={12} />} {label}
      {count > 0 && <span className="tabular-nums opacity-80">· {count}</span>}
    </button>
  );
}

export const DOC_TYPE_TKEY = {
  role_change: "staff.roleChange",
  people_exchange: "staff.peopleExchange",
  graphic_change: "staff.graphicChange",
  deletion: "staff.docTypeDeletion",
};
const DOC_TYPES = [
  { id: "role_change",     label: "Role Change",     ru: "Изменение должности", enabled: true  },
  { id: "people_exchange", label: "People Exchange", ru: "Перевод сотрудников", enabled: true  },
  { id: "graphic_change",  label: "Graphic Change",  ru: "Изменение графика",   enabled: false },
];

// ── "Создать" dropdown (Workers toolbar) ──────────────────────────────────────

export function CreateMenu({ onSelect, disabled, disabledHint, onDeleteSelected, role, className = "" }) {
  const S = useStaffApi();
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const trigger = useRef(null);
  const menu = useRef(null);
  useEffect(() => {
    function h(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  // A type that does not exist yet is not offered on the live page.
  const types = S.live ? DOC_TYPES.filter(dt => dt.enabled) : DOC_TYPES;
  const items = () => [...(menu.current?.querySelectorAll('[role="menuitem"]:not([aria-disabled="true"])') || [])];
  useEffect(() => { if (open) items()[0]?.focus(); }, [open]);
  // The menu hangs off the button's RIGHT edge. On a phone the button starts
  // its own row, so a 230px menu ran off the screen's left side with every
  // label cut. Measured as it opens (before paint) and nudged back inside the
  // viewport; wherever it already fits — every desktop row — nothing moves.
  // Written straight onto the node: a measurement must not cost a re-render.
  useLayoutEffect(() => {
    const el = menu.current;
    if (!open || !el) return;
    const r = el.getBoundingClientRect();
    const pad = 8, vw = document.documentElement.clientWidth;
    const dx = r.left < pad ? pad - r.left : r.right > vw - pad ? vw - pad - r.right : 0;
    el.style.transform = dx ? `translateX(${dx}px)` : "";
  }, [open]);
  function onKey(e) {
    const list = items();
    const i = list.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); setOpen(false); trigger.current?.focus(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); list[(i + 1) % list.length]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); list[(i - 1 + list.length) % list.length]?.focus(); }
    else if (e.key === "Home") { e.preventDefault(); list[0]?.focus(); }
    else if (e.key === "End") { e.preventDefault(); list[list.length - 1]?.focus(); }
    else if (e.key === "Tab") setOpen(false);
  }
  const item = "w-full text-left px-3 py-2.5 text-sm flex items-center gap-2 transition-colors outline-none hover:bg-[var(--bg-inner)] focus-visible:bg-[var(--bg-inner)] aria-disabled:hover:bg-transparent aria-disabled:cursor-not-allowed";

  return (
    <div ref={ref} className={`relative flex-shrink-0 ${className}`}>
      <Button ref={trigger} size="lg" onClick={() => setOpen(o => !o)} aria-haspopup="menu" aria-expanded={open}
        icon={<Plus size={15} />}
        onKeyDown={(e) => { if (e.key === "ArrowDown" && !open) { e.preventDefault(); setOpen(true); } }}>
        <span>{t("staff.create")}</span>
        <ChevronDown size={14} aria-hidden="true"
          style={{ transform: open ? "rotate(180deg)" : "none", transition: "transform .15s" }} />
      </Button>
      {open && (
        <div ref={menu} role="menu" aria-label={t("staff.create")} onKeyDown={onKey}
          className="absolute top-full right-0 mt-1.5 z-50 rounded-xl overflow-hidden py-1"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border-md)",
                   boxShadow: "0 8px 24px rgba(0,0,0,0.18)", minWidth: 230, maxWidth: "calc(100vw - 24px)" }}>
          {types.map(dt => {
            const blocked = !dt.enabled || disabled;
            return (
              <button
                key={dt.id}
                type="button"
                role="menuitem"
                tabIndex={-1}
                aria-disabled={blocked || undefined}
                onClick={() => { if (!blocked) { onSelect(dt.id); setOpen(false); } }}
                className={`${item} justify-between`}
                style={{ color: blocked ? "var(--text-4)" : "var(--text-1)" }}
                title={!dt.enabled ? t("staff.comingSoon") : (disabled ? disabledHint : "")}
              >
                <span>{t(DOC_TYPE_TKEY[dt.id])}</span>
                {!dt.enabled && (
                  <span className="text-[9px] uppercase px-1.5 py-0.5 rounded-full"
                    style={{ background: "var(--bg-inner)", color: "var(--text-4)" }}>{t("staff.soon")}</span>
                )}
              </button>
            );
          })}

          {/* Delete workers — only for someone whose delete goes somewhere */}
          {onDeleteSelected && (
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            aria-disabled={disabled || undefined}
            onClick={() => { if (!disabled) { onDeleteSelected(); setOpen(false); } }}
            className={item}
            style={{ color: disabled ? "var(--text-4)" : "var(--status-bad)" }}
            title={disabled ? disabledHint : ""}
          >
            <Trash2 size={13} aria-hidden="true" />
            {t("staff.deleteWorkers")}
          </button>
          )}
          {disabled && disabledHint && (
            <p className="px-3 pt-1 pb-2 text-xs border-t" style={{ color: "var(--text-3)", borderColor: "var(--border)" }}>{disabledHint}</p>
          )}
        </div>
      )}
    </div>
  );
}

// ── Да / Нет binary status pill ───────────────────────────────────────────────

// A people-exchange recipient in the «Ko'chirish» picker: an icon saying what
// KIND of recipient it is (a supervisor, a task, a new task) beside its name.
// The name truncates; the icon never shrinks.
function TargetLabel({ Icon, text }) {
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0 max-w-full align-middle">
      <Icon size={13} className="flex-shrink-0" style={{ color: "var(--text-3)" }} aria-hidden="true" />
      <span className="truncate min-w-0">{text}</span>
    </span>
  );
}

function YesNoBadge({ approved }) {
  const { t } = useLang();
  return (
    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full inline-block"
      style={approved
        ? { background: "#22c55e22", color: "#16a34a", border: "1px solid #22c55e44" }
        : { background: "var(--bg-inner)", color: "var(--text-4)", border: "1px solid var(--border-md)" }}>
      {approved ? t("staff.yes") : t("staff.no")}
    </span>
  );
}

// ── 3-state badge for deletion request batches ────────────────────────────────

// `long`: a phone list has no «O'tkazilgan» column header above the badge, so
// an approved request reads «O'tkazilgan» rather than a bare «Ha».
export function DeletionStatusBadge({ status, long = false }) {
  const { t } = useLang();
  if (status === "approved") {
    return (
      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full inline-block"
        style={{ background: "#22c55e22", color: "#16a34a", border: "1px solid #22c55e44" }}>
        {long ? t("staff.posted") : t("staff.yes")}
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full inline-block"
        style={{ background: "#ef444422", color: "#ef4444", border: "1px solid #ef444444" }}>
        {t("staff.rejected")}
      </span>
    );
  }
  // pending
  return (
    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full inline-block"
      style={{ background: "#f59e0b22", color: "#d97706", border: "1px solid #f59e0b44" }}>
      {t("staff.pending")}
    </span>
  );
}

// ── Role Change create / edit screen (full-screen overlay) ────────────────────

export function RoleChangeCreate({ role, managerId, selectedDate, editDoc, onClose, onSaved }) {
  const S = useStaffApi();
  const isPhone = useIsMobile();
  const K = S.rowKey;
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const qc = useQueryClient();
  const isEdit  = !!editDoc;
  const date    = isEdit ? editDoc.date       : selectedDate;
  const mgrId   = isEdit ? editDoc.manager_id : managerId;
  const isAdmin = useStaffAdmin(role);

  const [query, setQuery]       = useState("");
  const [newRole, setNewRole]   = useState(isEdit ? (editDoc.new_role || "") : "");
  const [selected, setSelected] = useState(new Set());
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState("");
  const initialised             = useRef(false);
  const rangeAnchor             = useRef(null);   // last plain-clicked row, for shift-range select

  // Click toggles a row; shift-click selects every row between the last
  // plain-clicked anchor and the target (inclusive), in the shown order.
  function handleRowClick(e, name) {
    if (e.shiftKey && rangeAnchor.current && rangeAnchor.current !== name) {
      const names = filtered.map(K);
      const a = names.indexOf(rangeAnchor.current);
      const b = names.indexOf(name);
      if (a !== -1 && b !== -1) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        setSelected(s => {
          const n = new Set(s);
          for (let i = lo; i <= hi; i++) n.add(names[i]);
          return n;
        });
        window.getSelection?.()?.removeAllRanges();   // drop the shift-click text highlight
        return;
      }
    }
    toggle(name);
    rangeAnchor.current = name;
  }

  const { data: roleOpts = { job_titles: [] } } = useQuery({
    queryKey: S.qk("field-options"),
    queryFn: () => api.get(`${S.base}/field-options`).then(r => r.data),
    staleTime: 300_000,
  });

  // Edit mode: pull the full document (the list row carries no employees array)
  const { data: detail } = useQuery({
    queryKey: S.qk("staff-document", editDoc?.id),
    queryFn: () => api.get(`${S.base}/documents/${editDoc.id}`).then(r => r.data),
    enabled: isEdit,
  });
  useEffect(() => {
    if (isEdit && detail && !initialised.current) {
      setNewRole(detail.new_role || "");
      setSelected(new Set((detail.employees || []).map(K)));
      initialised.current = true;
    }
  }, [isEdit, detail]);

  const { data: attData, isLoading } = useQuery({
    queryKey: S.qk("staff-attendance", mgrId, date),
    queryFn: () => api.get(`${S.base}/attendance`, {
      params: { attend_date: date, ...(isAdmin ? { manager_id: mgrId } : {}) },
    }).then(r => r.data),
    enabled: !!date && !!mgrId,
  });

  // Live: only a worker who CAME can be re-titled (the operator, 2026-10-04),
  // one line each.
  const employees = useMemo(
    () => (attData?.workers ?? []).filter(w => !S.live || (w.clock_in && !w.split_of)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [attData]
  );
  const filtered = useMemo(
    () => employees.filter(w => !query || w.worker_name?.toLowerCase().includes(query.toLowerCase())),
    [employees, query]
  );

  const allShownSelected = filtered.length > 0 && filtered.every(w => selected.has(K(w)));

  function toggle(name) {
    setSelected(s => {
      const n = new Set(s);
      n.has(name) ? n.delete(name) : n.add(name);
      return n;
    });
  }
  const dragRow = useDragSelect(
    name => selected.has(name),
    (name, value) => setSelected(s => {
      if (s.has(name) === value) return s;
      const n = new Set(s);
      value ? n.add(name) : n.delete(name);
      return n;
    }),
  );
  function toggleAllShown() {
    setSelected(s => {
      const n = new Set(s);
      if (allShownSelected) filtered.forEach(w => n.delete(K(w)));
      else                  filtered.forEach(w => n.add(K(w)));
      return n;
    });
  }

  // The four titles a role change may name (the server's ROLE_CHANGE_TARGETS).
  // A draft filed before 2026-11-05 may name another; it reads as unpicked, so
  // the editor asks for one of the four instead of saving into a refusal.
  const roleChoices = roleOpts.assignable_job_titles ?? roleOpts.job_titles;
  const pickedRole = roleChoices.includes(newRole) ? newRole : "";

  async function handleSave() {
    setError("");
    if (!pickedRole)     { setError(t("staff.chooseRole")); return; }
    if (selected.size === 0) { setError(t("staff.selectAtLeastOne")); return; }
    setSaving(true);
    try {
      if (isEdit) {
        await api.put(`${S.base}/documents/${editDoc.id}`, {
          new_role: pickedRole, employees: [...selected],
        });
      } else {
        await api.post(`${S.base}/documents`, {
          doc_type: "role_change", attend_date: date,
          ...(isAdmin ? { manager_id: mgrId } : {}),
          new_role: pickedRole, employees: [...selected],
        });
      }
      qc.invalidateQueries({ queryKey: S.qk("staff-documents") });
      qc.invalidateQueries({ queryKey: S.qk("staff-documents-pending-count") });
      qc.invalidateQueries({ queryKey: S.qk("staff-attendance") });
      onSaved();
    } catch (e) {
      setError(e?.response?.data?.detail || t("staff.failedSave"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      onClose={onClose}
      zIndex={100}
      maxWidth="max-w-3xl"
      title={isEdit ? t("staff.editRoleChange") : `${t("staff.roleChange")} — ${t("staff.newDocument")}`}
      subtitle={`${fmtDateLabel(date)} · ${tl(editDoc?.supervisor_name || attData?.manager_name || "")}`}
      bodyClassName="p-0 flex flex-col"
      footer={
        // One wrapping row: on a phone the summary takes a line of its own
        // and the buttons keep their labels on one line under it; below 360px,
        // where two labels cannot share a row, they stack full-width. The
        // summary (or a refusal) shrinks and wraps beside the buttons — a long
        // server reason used to push «Saqlash» onto a line of its own.
        <div className="flex flex-wrap items-center justify-end gap-2 w-full">
          <span className="flex-1 min-w-0 self-center text-[11px] max-sm:basis-full max-sm:text-xs"
            style={{ color: error ? "#ef4444" : isPhone ? "var(--text-3)" : "var(--text-4)" }}>
            {error || `${selected.size} ${t("staff.employeesWord")} → ${tx(pickedRole) || "…"}`}
          </span>
          <Button variant="secondary" size="sm" className="whitespace-nowrap max-sm:min-h-[38px] max-[359px]:w-full" onClick={onClose}>{t("staff.cancel")}</Button>
          <Button size="sm" className="whitespace-nowrap max-sm:min-h-[38px] max-[359px]:w-full" icon={<Check size={13} />} loading={saving} onClick={handleSave}>
            {isEdit ? t("staff.saveChanges") : t("staff.saveDocument")}
          </Button>
        </div>
      }
    >
        {/* role picker */}
        <div className="px-5 py-3 border-b flex flex-wrap items-center gap-3 flex-shrink-0" style={{ borderColor: "var(--border)" }}>
          <span className="text-xs font-medium" style={{ color: "var(--text-3)" }}>{t("staff.newRoleFor")}</span>
          <StyledSelect
            value={pickedRole}
            onChange={setNewRole}
            options={roleChoices.map(j => ({ value: j, label: tx(j) }))}
            placeholder={t("staff.selectRoleOpt")}
            className="flex-1 min-w-[200px] text-xs"
          />
          <span className="text-[11px] px-2 py-1 rounded-full" style={{ background: "var(--bg-inner)", color: "var(--text-3)" }}>
            {selected.size} {t("staff.selected")}
          </span>
        </div>

        {/* employee search */}
        <div className="px-5 py-2.5 border-b flex-shrink-0" style={{ borderColor: "var(--border)" }}>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={t("staff.searchEmployees")}
            inputClassName="text-xs pl-8 pr-7 py-2"
          />
        </div>

        {/* employee list */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {!date || !mgrId ? (
            <div className="py-10 text-center text-sm" style={{ color: "var(--text-4)" }}>
              {isAdmin ? t("staff.selectDateSupFirstDot") : t("staff.selectDateFirstDot")}
            </div>
          ) : isLoading ? (
            <SkeletonTable rows={8} cols={5} />
          ) : employees.length === 0 ? (
            <div className="py-10 text-center text-sm" style={{ color: "var(--text-4)" }}>{t("staff.noEmployees")}</div>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr style={{ background: "var(--bg-inner)", borderBottom: "1px solid var(--border)" }}>
                  <th className="w-10 px-3 py-2 text-center">
                    <input type="checkbox" checked={allShownSelected} onChange={toggleAllShown} />
                  </th>
                  <th className="text-left px-3 py-2 font-semibold uppercase tracking-wide text-[10px]" style={{ color: "var(--text-3)" }}>{t("staff.colEmployee")}</th>
                  <th className="text-left px-3 py-2 font-semibold uppercase tracking-wide text-[10px]" style={{ color: "var(--text-3)" }}>{t("staff.colCurrentRole")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(w => {
                  const on = selected.has(K(w));
                  return (
                    <tr key={K(w)}
                      {...dragRow(K(w))}
                      onClick={(e) => handleRowClick(e, K(w))}
                      className="border-b cursor-pointer hover:bg-white/5"
                      style={{ borderColor: "var(--border)", background: on ? "var(--brand-bg)" : "transparent" }}>
                      <td className="px-3 py-2 text-center">
                        <input type="checkbox" checked={on} readOnly />
                      </td>
                      <td className="px-3 py-2" style={{ color: "var(--text-1)" }}>{tl(w.worker_name)}</td>
                      <td className="px-3 py-2" style={{ color: "var(--text-3)" }}>{tx(w.job_title) || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

    </Modal>
  );
}

// ── People Exchange create / edit screen (full-screen overlay) ────────────────

export function PeopleExchangeCreate({ role, managerId, selectedDate, editDoc, onClose, onSaved }) {
  const S = useStaffApi();
  const isPhone = useIsMobile();
  const K = S.rowKey;
  const { t } = useLang();
  // `lang` is read only as a memo KEY — see AttendanceTable.
  const { tl, tx, lang } = useTranslit();
  const qc = useQueryClient();
  const isEdit  = !!editDoc;
  const date    = isEdit ? editDoc.date       : selectedDate;
  const mgrId   = isEdit ? editDoc.manager_id : managerId;
  const isAdmin = useStaffAdmin(role);

  const [query, setQuery]       = useState("");
  const [target, setTarget]     = useState("");     // "sup:<id>" | "task:<name>" | "__new__"
  const [newTask, setNewTask]   = useState("");
  const [selected, setSelected] = useState(new Set());
  const [useTime, setUseTime]   = useState(false);  // transfer-time split (admin + supervisor)
  const [transferTime, setTransferTime] = useState("");  // "HH:MM"
  const [pickerOpen, setPickerOpen]     = useState(false);  // wheel time-picker popup
  const [useReturn, setUseReturn]       = useState(false);  // optional carve-out: worker returns at R
  const [returnTime, setReturnTime]     = useState("");     // "HH:MM" (must be > transferTime)
  const [returnPickerOpen, setReturnPickerOpen] = useState(false);
  const [saving, setSaving]     = useState(false);
  // A save's refusal belongs to the inputs it judged: it is kept beside a
  // signature of them and shown only while they still match, so picking the
  // receiver it asked for (or changing the workers or the time) clears it.
  const inputsSig = [target, newTask, [...selected].join("\u0001"), useTime, transferTime, useReturn, returnTime].join("\u0002");
  const [errorState, setErrorState] = useState(null);   // { msg, sig }
  const error = errorState && errorState.sig === inputsSig ? errorState.msg : "";
  const setError = (msg) => setErrorState(msg ? { msg, sig: inputsSig } : null);
  const [taskToRemove, setTaskToRemove] = useState(null);  // admin-only task removal
  const [removingTask, setRemovingTask]  = useState(false);
  const [removeError, setRemoveError]    = useState("");
  const initialised             = useRef(false);
  const rangeAnchor             = useRef(null);   // last plain-clicked row, for shift-range select

  // Move-to options: other open-day supervisors + tasks already created today
  const { data: supTargets = [] } = useQuery({
    queryKey: S.qk("exchange-targets", mgrId, date),
    queryFn: () => api.get(`${S.base}/exchange-targets`, {
      params: { attend_date: date, ...(isAdmin ? { manager_id: mgrId } : {}) },
    }).then(r => r.data),
    enabled: !!date,
  });
  const { data: taskData = { tasks: [] } } = useQuery({
    queryKey: S.qk("exchange-tasks", date),
    queryFn: () => api.get(`${S.base}/tasks`, { params: { attend_date: date } }).then(r => r.data),
    enabled: !!date,
  });

  // Edit mode: hydrate target + selection from the document
  const { data: detail } = useQuery({
    queryKey: S.qk("staff-document", editDoc?.id),
    queryFn: () => api.get(`${S.base}/documents/${editDoc.id}`).then(r => r.data),
    enabled: isEdit,
  });
  useEffect(() => {
    if (isEdit && detail && !initialised.current) {
      if (detail.target_type === "supervisor" && detail.target_manager_id) {
        setTarget(`sup:${detail.target_manager_id}`);
      } else if (detail.target_type === "task" && detail.task_name)
        setTarget(`task:${detail.task_name}`);
      setSelected(new Set((detail.employees || []).map(K)));
      if (detail.transfer_time) { setUseTime(true); setTransferTime(detail.transfer_time); }
      if (detail.return_time)   { setUseReturn(true); setReturnTime(detail.return_time); }
      initialised.current = true;
    }
  }, [isEdit, detail]);

  const { data: attData, isLoading } = useQuery({
    queryKey: S.qk("staff-attendance", mgrId, date),
    queryFn: () => api.get(`${S.base}/attendance`, {
      params: { attend_date: date, ...(isAdmin ? { manager_id: mgrId } : {}) },
    }).then(r => r.data),
    enabled: !!date && !!mgrId,
  });

  // Live: who THIS unit may move — a worker who came and stands here now
  // (named here, or carried here as additional hours while the name sits on the
  // sender's day): the unit where the worker IS files the next move (the
  // operator, 2026-10-04). The server re-checks it at the move's own time.
  // A worker who has NOT clocked in yet is offered too (the operator,
  // 2026-10-09): the document names them and the engine counts them from
  // whenever they come.
  const employees = useMemo(() => {
    const rows = attData?.workers ?? [];
    if (!S.live) return rows;
    const named = rows.filter(w => w.here && !w.split_of);
    const carried = (attData?.extras ?? []).filter(x => x.here && x.clock_in)
      .map(x => ({ ...x, _carried: true }));
    return [...named, ...carried];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attData]);
  const filtered = useMemo(
    () => employees.filter(w => !query || w.worker_name?.toLowerCase().includes(query.toLowerCase())),
    [employees, query]
  );
  const allShownSelected = filtered.length > 0 && filtered.every(w => selected.has(K(w)));

  const targetOptions = useMemo(() => {
    const opts = [];
    supTargets.forEach(s => opts.push({
      value: `sup:${s.manager_id}`, title: tl(s.full_name),
      label: <TargetLabel Icon={User} text={tl(s.full_name)} />,
    }));
    (taskData.tasks || []).forEach(name => opts.push({
      value: `task:${name}`, title: name,
      label: <TargetLabel Icon={FolderOpen} text={name} />,
      removable: isAdmin, taskName: name,
    }));
    // Creating a brand-new task is admin-only; supervisors may only pick existing ones.
    if (isAdmin) opts.push({
      value: "__new__", title: t("staff.newTask"),
      label: <TargetLabel Icon={Plus} text={t("staff.newTask")} />,
    });
    return opts;
  }, [supTargets, taskData, tl, t, isAdmin]);

  // Transfer-time split: available to admins and supervisors, for a → supervisor
  // or → task move. Selectable times run from the earliest start (schedule-start,
  // falling back to clock-in) to the latest clock-out across the selected workers,
  // in 5-minute steps. The clock-in fallback ensures a worker with worked hours but
  // no schedule still produces options.
  const targetIsSup  = target.startsWith("sup:");
  const targetIsTask = target.startsWith("task:") || target === "__new__";
  const canUseTime   = targetIsSup || targetIsTask;

  // A move names the receiving SUPERVISOR and nothing more. It used to make the
  // sender pick one of that unit's cells — a guess about somebody else's
  // shopfloor, made before the shift had run. The worker now arrives cell-less
  // and the receiving supervisor places them on the «Yacheykalar» tab, where
  // their own day-close refuses until they have.
  // Valid transfer-time window (minutes from midnight) = earliest start →
  // latest clock-out across the selected workers. Overnight shifts whose clock-out
  // lands past midnight (out < start) are carried into the next day (+1440) so the
  // window stays a real span; the picker renders these as wall-clock (mod 24h). The
  // wheel picker is bounded to this; null when no worker has a clock-out yet.
  const timeWindow = useMemo(() => {
    const sels = employees.filter(w => selected.has(K(w)));
    if (S.live) return liveWindow(sels, attData?.live);
    const starts = [], outs = [], ins = [];
    sels.forEach(w => {
      const s = scheduleStartMin(w.schedule) ?? clockInMin(w.clock_in_out);
      let o = clockOutMin(w.clock_in_out);
      if (s != null && o != null && o < s) o += 1440;   // clock-out crossed midnight
      if (s != null) starts.push(s);
      if (o != null) outs.push(o);
      const cin = clockInMin(w.clock_in_out);
      if (cin != null) ins.push(cin);
    });
    if (!starts.length || !outs.length) return null;
    const lo = Math.min(...starts);
    const hi = Math.max(...outs);
    if (hi < lo) return null;
    // An arrival is carried past midnight only when it really is one: a
    // clock-in a few minutes before the schedule's start is an early arrival.
    const seated = ins.map(m => (lo - m > 720 ? m + 1440 : m));
    const maxIn = seated.length ? Math.max(...seated) : null;
    return { lo, hi, maxIn };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [employees, selected, attData]);

  // A move is a WHOLE-DAY move by default, on a live day as on a file day
  // (the operator, 2026-10-08). From 2026-10-04 to then a live day opened the
  // switch ON at NOW clamped into the window, i.e. at the check-out once the
  // workers had gone home — so a brigadir who pressed Save as before filed a
  // move at the exit minute, and the sender kept the head and the hours. A
  // timed move is the switch; the wheel then opens at the earliest arrival.

  // Keep the picked time valid as the selection changes. Wait for the roster to
  // load first, so a hydrated edit-mode time isn't cleared during the fetch.
  useEffect(() => {
    if (!transferTime || !employees.length) return;
    let m = parseHHMM(transferTime);
    // A post-midnight pick (e.g. "00:38") sits below the window's start → carry it
    // into the next day so it's matched against the overnight upper bound.
    if (m != null && timeWindow && m < timeWindow.lo) m += 1440;
    if (!timeWindow || m == null || m < timeWindow.lo || m > timeWindow.hi) setTransferTime("");
  }, [timeWindow, transferTime, employees.length]);

  // The return time R ends the away stint, so it must fall between the transfer
  // time T and the latest clock-out. Window = [T, timeWindow.hi]; null when there
  // is no T yet or no room after it. Overnight T is carried like the transfer one.
  // WITHOUT a transfer time (the toggle off, 2026-10-09) each worker is away
  // from their OWN clock-in, so R must fall after the latest arrival among them.
  const returnWindow = useMemo(() => {
    if (!timeWindow) return null;
    let lo;
    if (useTime) {
      if (!transferTime) return null;
      lo = parseHHMM(transferTime);
      if (lo == null) return null;
      if (lo < timeWindow.lo) lo += 1440;            // post-midnight transfer
    } else {
      // Strictly after the latest arrival — a return AT it is refused.
      lo = timeWindow.maxIn != null ? timeWindow.maxIn + 1 : timeWindow.lo;
    }
    return timeWindow.hi > lo ? { lo, hi: timeWindow.hi } : null;
  }, [transferTime, timeWindow, useTime]);

  // Drop the return time if it falls outside [T, latest clock-out] as T/selection
  // change (e.g. the transfer time was pushed past the old return).
  useEffect(() => {
    // No transfer time picked yet (the switch just turned on) is no window to
    // judge by — the return stays until there is one.
    if (!returnTime || !employees.length || (useTime && !transferTime)) return;
    let m = parseHHMM(returnTime);
    if (m != null && returnWindow && m < returnWindow.lo) m += 1440;
    if (!returnWindow || m == null || m < returnWindow.lo || m > returnWindow.hi) setReturnTime("");
  }, [returnWindow, returnTime, employees.length, useTime, transferTime]);

  function toggle(name) {
    setSelected(s => {
      const n = new Set(s);
      n.has(name) ? n.delete(name) : n.add(name);
      return n;
    });
  }
  // Click a row to toggle it; shift-click a second row to select every row
  // between the last plain-clicked anchor and it (inclusive), in the order
  // currently shown. The anchor stays put so the range can be re-extended.
  function handleRowClick(e, name) {
    if (e.shiftKey && rangeAnchor.current && rangeAnchor.current !== name) {
      const names = filtered.map(K);
      const a = names.indexOf(rangeAnchor.current);
      const b = names.indexOf(name);
      if (a !== -1 && b !== -1) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        setSelected(s => {
          const n = new Set(s);
          for (let i = lo; i <= hi; i++) n.add(names[i]);
          return n;
        });
        window.getSelection?.()?.removeAllRanges();   // drop the shift-click text highlight
        return;
      }
    }
    toggle(name);
    rangeAnchor.current = name;
  }
  const dragRow = useDragSelect(
    name => selected.has(name),
    (name, value) => setSelected(s => {
      if (s.has(name) === value) return s;
      const n = new Set(s);
      value ? n.add(name) : n.delete(name);
      return n;
    }),
  );
  function toggleAllShown() {
    setSelected(s => {
      const n = new Set(s);
      if (allShownSelected) filtered.forEach(w => n.delete(K(w)));
      else                  filtered.forEach(w => n.add(K(w)));
      return n;
    });
  }

  function targetLabel() {
    if (target === "__new__")        return newTask.trim() || "…";
    if (target.startsWith("sup:")) {
      const s = supTargets.find(x => `sup:${x.manager_id}` === target);
      return s ? tl(s.full_name) : "…";
    }
    if (target.startsWith("task:"))  return target.slice(5);
    return "…";
  }
  function resolveTarget() {
    if (target === "__new__") {
      const name = newTask.trim();
      return name ? { target_type: "task", task_name: name } : null;
    }
    if (target.startsWith("sup:"))  return { target_type: "supervisor", target_manager_id: parseInt(target.slice(4), 10) };
    if (target.startsWith("task:")) return { target_type: "task", task_name: target.slice(5) };
    return null;
  }

  // Admin-only: remove a task from the shared list (confirmation modal first)
  async function confirmRemoveTask() {
    if (!taskToRemove) return;
    setRemoveError("");
    setRemovingTask(true);
    try {
      await api.post(`${S.base}/tasks/delete`, { name: taskToRemove });
      // Clear the picker if it pointed at the task we just removed
      if (target === `task:${taskToRemove}`) setTarget("");
      qc.invalidateQueries({ queryKey: S.qk("exchange-tasks") });
      setTaskToRemove(null);
    } catch (e) {
      setRemoveError(e?.response?.data?.detail || t("staff.failedRemove"));
    } finally {
      setRemovingTask(false);
    }
  }

  async function handleSave() {
    setError("");
    const tgt = resolveTarget();
    if (!tgt)                { setError(t("staff.chooseTarget")); return; }
    if (selected.size === 0) { setError(t("staff.selectAtLeastOne")); return; }
    // Transfer-time is only meaningful for a → supervisor/task move with the
    // toggle on and a time chosen. Always send the field (empty clears it). The
    // return time rides with a transfer time (the away stint's end) or ALONE
    // (the toggle off: away from each worker's own clock-in, 2026-10-09), and
    // only when its own toggle is on with a valid pick.
    const tt = (canUseTime && useTime && transferTime) ? transferTime : "";
    const rt = (canUseTime && (tt || !useTime) && useReturn && returnTime) ? returnTime : "";
    setSaving(true);
    try {
      if (isEdit) {
        await api.put(`${S.base}/documents/${editDoc.id}`, { ...tgt, employees: [...selected], transfer_time: tt, return_time: rt });
      } else {
        await api.post(`${S.base}/documents`, {
          doc_type: "people_exchange", attend_date: date,
          ...(isAdmin ? { manager_id: mgrId } : {}),
          ...tgt, employees: [...selected], transfer_time: tt, return_time: rt,
        });
      }
      qc.invalidateQueries({ queryKey: S.qk("staff-documents") });
      qc.invalidateQueries({ queryKey: S.qk("staff-documents-pending-count") });
      qc.invalidateQueries({ queryKey: S.qk("staff-attendance") });
      onSaved();
    } catch (e) {
      setError(e?.response?.data?.detail || t("staff.failedSave"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
    <Modal
      onClose={onClose}
      zIndex={100}
      maxWidth="max-w-3xl"
      title={isEdit ? t("staff.editPeopleExchange") : `${t("staff.peopleExchange")} — ${t("staff.newDocument")}`}
      subtitle={`${fmtDateLabel(date)} · ${tl(editDoc?.supervisor_name || attData?.manager_name || "")}`}
      bodyClassName="p-0 flex flex-col"
      footer={
        // One wrapping row: on a phone the summary takes a line of its own
        // and the buttons keep their labels on one line under it; below 360px,
        // where two labels cannot share a row, they stack full-width. The
        // summary (or a refusal) shrinks and wraps beside the buttons — a long
        // server reason used to push «Saqlash» onto a line of its own.
        <div className="flex flex-wrap items-center justify-end gap-2 w-full">
          <span className="flex-1 min-w-0 self-center text-[11px] max-sm:basis-full max-sm:text-xs"
            style={{ color: error ? "#ef4444" : isPhone ? "var(--text-3)" : "var(--text-4)" }}>
            {error || `${selected.size} ${t("staff.employeesWord")} → ${targetLabel()}`}
          </span>
          <Button variant="secondary" size="sm" className="whitespace-nowrap max-sm:min-h-[38px] max-[359px]:w-full" onClick={onClose}>{t("staff.cancel")}</Button>
          <Button size="sm" className="whitespace-nowrap max-sm:min-h-[38px] max-[359px]:w-full" icon={<Check size={13} />} loading={saving} onClick={handleSave}>
            {isEdit ? t("staff.saveChanges") : t("staff.saveDocument")}
          </Button>
        </div>
      }
    >
        {/* target picker */}
        {/* A phone: «Ko'chirish:» and the count share the first line, the
            picker takes the full width under them — beside the label its
            placeholder was cut. */}
        <div className="px-5 py-3 border-b flex flex-wrap items-center gap-3 flex-shrink-0" style={{ borderColor: "var(--border)" }}>
          <span className="text-xs font-medium max-sm:order-1" style={{ color: "var(--text-3)" }}>{t("staff.moveTo")}</span>
          <StyledSelect
            value={target}
            onChange={setTarget}
            options={targetOptions}
            placeholder={t("staff.selectTargetOpt")}
            className="flex-1 min-w-[220px] text-xs max-sm:order-3 max-sm:basis-full max-sm:min-w-0"
            onRemove={isAdmin ? (opt) => { setRemoveError(""); setTaskToRemove(opt.taskName); } : undefined}
            removeTitle={t("staff.removeTaskTooltip")}
          />
          {target === "__new__" && (
            <input
              value={newTask}
              onChange={e => setNewTask(e.target.value)}
              placeholder={t("staff.taskNamePlaceholder")}
              autoFocus
              className="flex-1 min-w-[180px] text-xs px-3 py-2 rounded-lg outline-none max-sm:order-4 max-sm:basis-full max-sm:text-base"
              style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-1)" }}
            />
          )}
          <span className="text-[11px] px-2 py-1 rounded-full max-sm:order-2 max-sm:ml-auto" style={{ background: "var(--bg-inner)", color: "var(--text-3)" }}>
            {selected.size} {t("staff.selected")}
          </span>
        </div>

        {/* transfer-time split (admin + supervisor, → supervisor or task) */}
        {canUseTime && (
          <div className="px-5 py-3 border-b flex flex-wrap items-center gap-3 flex-shrink-0" style={{ borderColor: "var(--border)" }}>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <button
                type="button"
                role="switch"
                aria-checked={useTime}
                onClick={() => setUseTime(v => !v)}
                className="relative inline-flex items-center rounded-full transition-colors flex-shrink-0"
                style={{
                  width: 36, height: 20,
                  background: useTime ? "var(--brand)" : "var(--border-md)",
                }}>
                <span
                  className="inline-block rounded-full transition-transform"
                  style={{
                    width: 16, height: 16, background: "#fff",
                    transform: useTime ? "translateX(18px)" : "translateX(2px)",
                    boxShadow: "0 1px 2px rgba(0,0,0,0.3)",
                  }} />
              </button>
              <span className="text-xs font-medium" style={{ color: "var(--text-3)" }}>{t("staff.transferTimeToggle")}</span>
            </label>
            {useTime && (timeWindow ? (
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="w-28 text-xs px-3 py-2 rounded-lg outline-none flex items-center justify-between gap-2"
                style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)",
                         color: transferTime ? "var(--text-1)" : "var(--text-4)" }}>
                <span>{transferTime || t("staff.transferTimePlaceholder")}</span>
                <Clock size={13} style={{ color: "var(--text-4)" }} />
              </button>
            ) : (
              <span className="text-[11px]" style={{ color: "var(--text-4)" }}>{t("staff.transferTimeNoOptions")}</span>
            ))}
            {useTime && transferTime && (
              <span className="text-[11px] flex-1 min-w-[180px]" style={{ color: "var(--text-4)" }}>
                {t(targetIsTask ? "staff.transferTimeHintTask" : "staff.transferTimeHint")}
              </span>
            )}
            <TimeWheelPicker
              open={pickerOpen && !!timeWindow}
              lo={timeWindow?.lo}
              hi={timeWindow?.hi}
              value={transferTime}
              onConfirm={(v) => { setTransferTime(v); setPickerOpen(false); }}
              onClose={() => setPickerOpen(false)}
            />
          </div>
        )}

        {/* return-time carve-out — once a transfer time exists (the away stint
            is [transfer, return]), or with the transfer toggle OFF (the away
            stint runs from each worker's own clock-in, 2026-10-09); either way
            the worker comes back to the home unit at the return. */}
        {canUseTime && (useTime ? !!transferTime : true) && (
          <div className="px-5 py-3 border-b flex flex-wrap items-center gap-3 flex-shrink-0" style={{ borderColor: "var(--border)" }}>
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <button
                type="button"
                role="switch"
                aria-checked={useReturn}
                onClick={() => setUseReturn(v => !v)}
                className="relative inline-flex items-center rounded-full transition-colors flex-shrink-0"
                style={{ width: 36, height: 20, background: useReturn ? "var(--brand)" : "var(--border-md)" }}>
                <span
                  className="inline-block rounded-full transition-transform"
                  style={{ width: 16, height: 16, background: "#fff",
                    transform: useReturn ? "translateX(18px)" : "translateX(2px)",
                    boxShadow: "0 1px 2px rgba(0,0,0,0.3)" }} />
              </button>
              <span className="text-xs font-medium" style={{ color: "var(--text-3)" }}>{t("staff.returnTimeToggle")}</span>
            </label>
            {useReturn && (returnWindow ? (
              <button
                type="button"
                onClick={() => setReturnPickerOpen(true)}
                className="w-28 text-xs px-3 py-2 rounded-lg outline-none flex items-center justify-between gap-2"
                style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)",
                         color: returnTime ? "var(--text-1)" : "var(--text-4)" }}>
                <span>{returnTime || t("staff.returnTimePlaceholder")}</span>
                <Clock size={13} style={{ color: "var(--text-4)" }} />
              </button>
            ) : (
              <span className="text-[11px]" style={{ color: "var(--text-3)" }}>
                {t(useTime ? "staff.returnTimeNoOptions"
                  : (selected.size ? "staff.returnTimeNoOptionsArrival" : "staff.returnTimeSelectFirst"))}
              </span>
            ))}
            {useReturn && returnTime && (
              <span className="text-[11px] flex-1 min-w-[180px]" style={{ color: "var(--text-4)" }}>
                {t(useTime
                  ? (targetIsTask ? "staff.returnTimeHintTask" : "staff.returnTimeHint")
                  : (targetIsTask ? "staff.returnTimeHintWholeTask" : "staff.returnTimeHintWhole"))}
              </span>
            )}
            <TimeWheelPicker
              open={returnPickerOpen && !!returnWindow}
              lo={returnWindow?.lo}
              hi={returnWindow?.hi}
              value={returnTime}
              onConfirm={(v) => { setReturnTime(v); setReturnPickerOpen(false); }}
              onClose={() => setReturnPickerOpen(false)}
            />
          </div>
        )}

        {/* employee search */}
        <div className="px-5 py-2.5 border-b flex-shrink-0" style={{ borderColor: "var(--border)" }}>
          <SearchInput
            value={query}
            onChange={setQuery}
            placeholder={t("staff.searchEmployees")}
            inputClassName="text-xs pl-8 pr-7 py-2"
          />
        </div>

        {/* employee list */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          {!date || !mgrId ? (
            <div className="py-10 text-center text-sm" style={{ color: "var(--text-4)" }}>
              {isAdmin ? t("staff.selectDateSupFirstDot") : t("staff.selectDateFirstDot")}
            </div>
          ) : isLoading ? (
            <SkeletonTable rows={8} cols={5} />
          ) : employees.length === 0 ? (
            <div className="py-10 text-center text-sm" style={{ color: "var(--text-4)" }}>{t("staff.noEmployees")}</div>
          ) : (
            <table className="w-full text-xs">
              <thead>
                <tr style={{ background: "var(--bg-inner)", borderBottom: "1px solid var(--border)" }}>
                  <th className="w-10 px-3 py-2 text-center">
                    <input type="checkbox" checked={allShownSelected} onChange={toggleAllShown} />
                  </th>
                  <th className="text-left px-3 py-2 font-semibold uppercase tracking-wide text-[10px]" style={{ color: "var(--text-3)" }}>{t("staff.colEmployee")}</th>
                  <th className="text-left px-3 py-2 font-semibold uppercase tracking-wide text-[10px]" style={{ color: "var(--text-3)" }}>{t("staff.colCurrentRole")}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(w => {
                  const on = selected.has(K(w));
                  return (
                    <tr key={K(w)}
                      {...dragRow(K(w))}
                      onClick={(e) => handleRowClick(e, K(w))}
                      className="border-b cursor-pointer hover:bg-white/5"
                      style={{ borderColor: "var(--border)", background: on ? "var(--brand-bg)" : "transparent" }}>
                      <td className="px-3 py-2 text-center">
                        <input type="checkbox" checked={on} readOnly />
                      </td>
                      <td className="px-3 py-2" style={{ color: "var(--text-1)" }}>
                        {tl(w.worker_name)}
                        {w._carried && (
                          <span className="ml-2 text-[11px]" style={{ color: "var(--text-3)" }}>
                            {t("staffLive.pick.carried").replace("{unit}", w.named_at ? tl(w.named_at) : "—")}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2" style={{ color: "var(--text-3)" }}>{tx(w.job_title) || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

    </Modal>

    {/* Admin-only task removal confirmation */}
    <ConfirmDialog
      open={!!taskToRemove}
      zIndex={110}
      tone="danger"
      icon={<AlertTriangle size={20} />}
      title={t("staff.removeTaskTitle")}
      message={
        <>
          {t("staff.removeTaskBody")}
          <span className="flex items-center gap-1.5 text-sm font-semibold mt-2" style={{ color: "var(--text-1)" }}>
            <FolderOpen size={14} className="flex-shrink-0" style={{ color: "var(--text-3)" }} aria-hidden="true" />
            <span className="min-w-0 break-words">{taskToRemove}</span>
          </span>
          {removeError && (
            <span className="block mt-3" style={{ color: "#ef4444" }}>{removeError}</span>
          )}
        </>
      }
      cancelLabel={t("staff.cancel")}
      confirmLabel={t("staff.removeTaskConfirm")}
      loading={removingTask}
      onCancel={() => setTaskToRemove(null)}
      onConfirm={confirmRemoveTask}
    />
    </>
  );
}

// ── View modal ────────────────────────────────────────────────────────────────

export function DocumentViewModal({ docId, onClose }) {
  const S = useStaffApi();
  const { t } = useLang();
  const { tl, tx } = useTranslit();
  const { data: doc, isLoading } = useQuery({
    queryKey: S.qk("staff-document", docId),
    queryFn: () => api.get(`${S.base}/documents/${docId}`).then(r => r.data),
    enabled: !!docId,
  });

  return (
    <Modal onClose={onClose} zIndex={100} title={t("staff.documentDetails")} bodyClassName="p-0">
        {isLoading || !doc ? (
          <div className="p-5 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => <SkeletonBlock key={i} className="h-5 w-full" />)}
          </div>
        ) : (
          <div className="p-5 space-y-3">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <Field label={t("staff.fType")}        value={DOC_TYPE_TKEY[doc.doc_type] ? t(DOC_TYPE_TKEY[doc.doc_type]) : doc.doc_type_label} />
              <Field label={t("staff.fDate")}        value={fmtDateLabel(doc.date)} />
              <Field label={t("staff.fUnit")}        value={tl(doc.supervisor_name) || "—"} />
              <Field label={t("staff.fStatus")}      value={doc.approved ? t("staff.posted") : doc.status === "rejected" ? t("staff.rejected") : t("staff.draft")} />
              <Field label={t("staff.fCreatedBy")}   value={tl(doc.created_by_name) || "—"} />
              <Field label={t("staff.fApprovedBy")}  value={tl(doc.approved_by_name) || "—"} />
            </div>
            {doc.doc_type === "people_exchange" ? (
              <div className="text-xs">
                <div className="font-semibold mb-1.5" style={{ color: "var(--text-2)" }}>
                  {t("staff.moveTo")}{" "}
                  <span className="inline-flex items-center gap-1 align-bottom" style={{ color: "var(--brand-text)" }}>
                    {doc.target_type === "supervisor"
                      ? <><User size={12} className="flex-shrink-0" aria-hidden="true" />{tl(doc.target_manager_name) || "—"}</>
                      : <><FolderOpen size={12} className="flex-shrink-0" aria-hidden="true" />{doc.task_name || "—"}</>}
                  </span>
                </div>
                {(doc.transfer_time || doc.return_time) && (
                  <div className="mb-1.5 flex items-center gap-1.5 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
                      style={{ background: "var(--bg-inner)", color: "var(--text-1)" }}>
                      <Clock size={11} style={{ color: "var(--text-4)" }} />
                      {doc.transfer_time
                        ? <>{t("staff.transferTimeLabel")}: {doc.transfer_time}</>
                        : t("staff.fromArrival")}
                    </span>
                    {doc.return_time && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
                        style={{ background: "var(--bg-inner)", color: "var(--text-1)" }}>
                        <Clock size={11} style={{ color: "var(--text-4)" }} />
                        {t("staff.returnTimeLabel")}: {doc.return_time}
                      </span>
                    )}
                    <span className="text-[11px]" style={{ color: "var(--text-4)" }}>
                      {doc.return_time
                        ? (doc.transfer_time
                            ? t(doc.target_type === "task" ? "staff.returnTimeHintTask" : "staff.returnTimeHint")
                            : t(doc.target_type === "task" ? "staff.returnTimeHintWholeTask" : "staff.returnTimeHintWhole"))
                        : t(doc.target_type === "task" ? "staff.transferTimeHintTask" : "staff.transferTimeHint")}
                    </span>
                  </div>
                )}
                <div className="rounded-lg overflow-hidden" style={{ border: "1px solid var(--border)" }}>
                  <table className="w-full">
                    <thead>
                      <tr style={{ background: "var(--bg-inner)" }}>
                        <th className="text-left px-3 py-1.5 text-[10px] uppercase" style={{ color: "var(--text-3)" }}>{t("staff.colEmployee")}</th>
                        <th className="text-left px-3 py-1.5 text-[10px] uppercase" style={{ color: "var(--text-3)" }}>{t("staff.colCurrentRole")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(doc.employees || []).map(e => (
                        <tr key={e.worker_name} className="border-t" style={{ borderColor: "var(--border)" }}>
                          <td className="px-3 py-1.5" style={{ color: "var(--text-1)" }}>{tl(e.worker_name)}</td>
                          <td className="px-3 py-1.5" style={{ color: "var(--text-3)" }}>{tx(e.old_role) || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
            <div className="text-xs">
              <div className="font-semibold mb-1.5" style={{ color: "var(--text-2)" }}>
                {t("staff.targetRole")} <span style={{ color: "var(--brand-text)" }}>{tx(doc.new_role)}</span>
              </div>
              <div className="rounded-lg overflow-hidden" style={{ border: "1px solid var(--border)" }}>
                <table className="w-full">
                  <thead>
                    <tr style={{ background: "var(--bg-inner)" }}>
                      <th className="text-left px-3 py-1.5 text-[10px] uppercase" style={{ color: "var(--text-3)" }}>{t("staff.colEmployee")}</th>
                      <th className="text-left px-3 py-1.5 text-[10px] uppercase" style={{ color: "var(--text-3)" }}>{t("staff.oldNew")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(doc.employees || []).map(e => (
                      <tr key={e.worker_name} className="border-t" style={{ borderColor: "var(--border)" }}>
                        <td className="px-3 py-1.5" style={{ color: "var(--text-1)" }}>{tl(e.worker_name)}</td>
                        <td className="px-3 py-1.5" style={{ color: "var(--text-3)" }}>
                          <span style={{ textDecoration: "line-through", color: "var(--text-4)" }}>{e.old_role || "—"}</span>
                          {" → "}
                          <span style={{ color: "var(--text-1)", fontWeight: 500 }}>{tx(doc.new_role)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            )}
          </div>
        )}
    </Modal>
  );
}

function Field({ label, value }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wide" style={{ color: "var(--text-4)" }}>{label}</div>
      <div style={{ color: "var(--text-1)" }}>{value}</div>
    </div>
  );
}

// ── History modal ─────────────────────────────────────────────────────────────

const HISTORY_TKEY = {
  created: "staff.actionCreated", edited: "staff.actionEdited",
  approved: "staff.histPosted", cancelled: "staff.histUnposted",
  rejected: "staff.rejected",
};

function DocumentHistoryModal({ docId, onClose }) {
  const S = useStaffApi();
  const { t } = useLang();
  const { data: rows = [], isLoading } = useQuery({
    queryKey: S.qk("staff-document-history", docId),
    queryFn: () => api.get(`${S.base}/documents/${docId}/history`).then(r => r.data),
    enabled: !!docId,
  });

  return (
    <Modal onClose={onClose} zIndex={100} maxWidth="max-w-md" title={t("staff.history")} bodyClassName="p-0">
        {isLoading ? (
          <div className="p-4 space-y-2">
            {Array.from({ length: 5 }).map((_, i) => <SkeletonBlock key={i} className="h-10 w-full" />)}
          </div>
        ) : rows.length === 0 ? (
          <div className="py-10 text-center text-sm" style={{ color: "var(--text-4)" }}>{t("staff.noHistory")}</div>
        ) : (
          <div className="p-4 space-y-2">
            {rows.map(h => (
              <div key={h.id} className="flex items-start gap-3 px-3 py-2 rounded-lg" style={{ background: "var(--bg-inner)" }}>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full flex-shrink-0"
                  style={{ background: "var(--brand-bg)", color: "var(--brand-text)" }}>
                  {HISTORY_TKEY[h.action] ? t(HISTORY_TKEY[h.action]) : h.action}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="text-xs" style={{ color: "var(--text-2)" }}>{h.actor_name || "—"}</div>
                  <div className="text-[10px]" style={{ color: "var(--text-4)" }}>
                    {h.created_at ? new Date(h.created_at).toLocaleString() : ""}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
    </Modal>
  );
}

// ── Documents Panel (Requests tab) ────────────────────────────────────────────

// Expanded panel for a grouped deletion request batch
function DeletionBatchPanel({ doc, isManager, isCreatorRole, delReqMutation, batchMutation, onEdit }) {
  const { t } = useLang();
  const { tl } = useTranslit();
  const workers      = doc.workers || [];
  const pendingW     = workers.filter(w => w.status === "pending");
  const approvedW    = workers.filter(w => w.status === "approved");
  const hasPending   = pendingW.length > 0;
  const hasApproved  = approvedW.length > 0;

  // Admin: which pending workers are checked (pre-check all)
  const [checkedIds, setCheckedIds] = useState(() => new Set(pendingW.map(w => w.id)));
  function toggleCheck(id) {
    setCheckedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }
  const dragRow = useDragSelect(
    id => checkedIds.has(Number(id)),
    (id, value) => setCheckedIds(prev => {
      const n = Number(id);
      if (prev.has(n) === value) return prev;
      const next = new Set(prev);
      value ? next.add(n) : next.delete(n);
      return next;
    }),
  );

  return (
    <div className="flex flex-col gap-2 py-1">
      {/* Worker list */}
      <div className="flex flex-col gap-1">
        {workers.map(w => (
          <div key={w.id} {...(isManager && w.status === "pending" ? dragRow(w.id) : {})}
            className="flex items-center gap-2 py-0.5 px-1 rounded"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            {/* Admin pending checkbox */}
            {isManager && w.status === "pending" && (
              <input
                type="checkbox"
                checked={checkedIds.has(w.id)}
                onChange={() => toggleCheck(w.id)}
                className="flex-shrink-0"
              />
            )}
            {/* Status dot */}
            <span className="w-1.5 h-1.5 rounded-full flex-shrink-0"
              style={{ background:
                w.status === "approved" ? "#22c55e"
                : w.status === "rejected" ? "#ef4444"
                : w.status === "undone"   ? "#6b7280"
                : "#f59e0b" }} />
            <span className="text-xs flex-1" style={{ color: "var(--text-1)" }}>{tl(w.worker_name)}</span>
            {/* Admin: restore approved worker */}
            {isManager && w.status === "approved" && (
              <button
                onClick={() => delReqMutation.mutate({ id: w.id, action: "undo" })}
                className="text-[10px] px-2 py-0.5 rounded"
                style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "#22c55e" }}>
                {t("staff.restore")}
              </button>
            )}
            {/* Supervisor: remove individual worker */}
            {isCreatorRole && w.status === "pending" && (
              <button
                onClick={() => delReqMutation.mutate({ id: w.id, action: "withdraw" })}
                className="text-[10px] px-2 py-0.5 rounded"
                style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "#ef4444" }}>
                ×
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Action buttons row */}
      <div className="flex flex-wrap gap-2 pt-1">
        {/* Admin batch approve/reject */}
        {isManager && hasPending && (
          <>
            <ActionBtn
              icon={Check}
              label={checkedIds.size === pendingW.length ? t("staff.post") : `${t("staff.post")} (${checkedIds.size})`}
              color="#16a34a"
              onClick={() => batchMutation.mutate({
                batchId: (doc.batch_id || `solo-${doc.id}`),
                action:  "approve",
                ids:     checkedIds.size < pendingW.length ? [...checkedIds] : undefined,
              })}
            />
            <ActionBtn
              icon={Ban}
              label={t("staff.unpost")}
              color="#d97706"
              onClick={() => batchMutation.mutate({ batchId: (doc.batch_id || `solo-${doc.id}`), action: "reject" })}
            />
          </>
        )}
        {/* Supervisor: edit + cancel all */}
        {isCreatorRole && hasPending && (
          <>
            <ActionBtn icon={Pencil} label={t("staff.edit")} onClick={onEdit} />
            <ActionBtn
              icon={Trash2}
              label={t("staff.cancel")}
              color="#ef4444"
              onClick={() => batchMutation.mutate({ batchId: (doc.batch_id || `solo-${doc.id}`), action: "withdraw" })}
            />
          </>
        )}
      </div>
    </div>
  );
}

// ── Filter Bottom Sheet (mobile / tablet < lg) ────────────────────────────────
// ── Mobile single-date picker (full-screen overlay) ──────────────────────────

// `bare`: inside FilterPanel's sheet, which pads its sections and carries its
// own per-section «Tozalash» — no second padding, no second clear link.
function MobileSheetDatePicker({ value, onChange, t, bare = false }) {
  const [open, setOpen] = useState(false);
  const [temp, setTemp] = useState("");
  const [view, setView] = useState(() => {
    const base = value || todayStr();
    const d = new Date(base + "T00:00:00");
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  }
  function isoOf(d) {
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  }
  function shiftDay(iso, n) {
    const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return isoOf(d);
  }

  function openPicker() {
    setTemp(value || "");
    const base = value || todayStr();
    const d = new Date(base + "T00:00:00");
    setView({ year: d.getFullYear(), month: d.getMonth() });
    setOpen(true);
  }

  const { year, month } = view;
  const today = todayStr();

  const presets = [
    { label: t("filter.today"),     iso: today },
    { label: t("filter.yesterday"), iso: shiftDay(today, -1) },
  ];

  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth  = new Date(year, month + 1, 0).getDate();
  const daysInPrev   = new Date(year, month, 0).getDate();
  const cells = [];
  for (let i = firstWeekday - 1; i >= 0; i--)
    cells.push({ day: daysInPrev - i, cur: false, iso: isoOf(new Date(year, month - 1, daysInPrev - i)) });
  for (let d = 1; d <= daysInMonth; d++)
    cells.push({ day: d, cur: true, iso: isoOf(new Date(year, month, d)) });
  for (let d = 1; cells.length < 42; d++)
    cells.push({ day: d, cur: false, iso: isoOf(new Date(year, month + 1, d)) });

  function prevMonth() {
    setView(v => v.month === 0 ? { year: v.year - 1, month: 11 } : { year: v.year, month: v.month - 1 });
  }
  function nextMonth() {
    setView(v => v.month === 11 ? { year: v.year + 1, month: 0 } : { year: v.year, month: v.month + 1 });
  }

  return (
    <>
      <div className={bare ? "" : "px-4 pb-1"}>
        <button
          onClick={openPicker}
          className="w-full rounded-xl px-3 py-2.5 text-sm flex items-center gap-2"
          style={{
            background: "var(--bg-inner)",
            border: `1px solid ${value ? "var(--brand)" : "var(--border-md)"}`,
            color: value ? "var(--text-1)" : "var(--text-3)",
          }}
        >
          <Calendar size={14} style={{ color: "var(--text-4)", flexShrink: 0 }} />
          <span className="flex-1 text-left">{value ? fmtDateLabel(value) : t("staff.selectDate")}</span>
        </button>
        {value && !bare && (
          <button
            onClick={() => onChange("")}
            className="mt-1.5 text-xs flex items-center gap-1"
            style={{ color: "var(--text-4)" }}
          >
            <X size={11} /> {t("filter.clear")}
          </button>
        )}
      </div>

      {/* The shared sheet motion (index.css, docs/motion.md): the dimmer
          fades, the sheet rides up from the edge and back down on close. */}
      {open && createPortal(
        <div ref={leaveRef} className="sheet-root" style={{ position: "fixed", inset: 0, zIndex: 10001, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
          <div onClick={() => setOpen(false)} className="fade-in" style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(3px)" }} />
          <div className="sheet" style={{
            position: "relative",
            background: "var(--bg-card)",
            borderRadius: "20px 20px 0 0",
            maxHeight: "90dvh",
            display: "flex",
            flexDirection: "column",
            paddingBottom: "calc(12px + var(--tg-safe-bottom, 0px))",
          }}>
            {/* Handle */}
            <div className="flex justify-center pt-3 pb-1">
              <div style={{ width: 36, height: 4, borderRadius: 2, background: "var(--border-md)" }} />
            </div>

            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3" style={{ borderBottom: "1px solid var(--border)" }}>
              <span className="text-base font-semibold" style={{ color: "var(--text-1)" }}>
                {t("filter.selectDates")}
              </span>
              <button onClick={() => setOpen(false)} aria-label={t("ui.modal.close")}
                className="w-8 h-8 flex items-center justify-center rounded-full"
                style={{ background: "var(--bg-inner)", color: "var(--text-3)" }}>
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            {/* Scrollable body */}
            <div className="overflow-y-auto flex-1 px-4 py-3">
              {/* Presets */}
              <div className="flex gap-2 mb-5">
                {presets.map(p => (
                  <button key={p.label}
                    onClick={() => {
                      setTemp(p.iso);
                      setView({ year: parseInt(p.iso.split("-")[0]), month: parseInt(p.iso.split("-")[1]) - 1 });
                    }}
                    className="px-4 py-2 rounded-full text-sm"
                    style={{
                      background: temp === p.iso ? "var(--brand)" : "var(--bg-inner)",
                      color: temp === p.iso ? "#fff" : "var(--text-2)",
                      border: `1px solid ${temp === p.iso ? "transparent" : "var(--border-md)"}`,
                    }}>
                    {p.label}
                  </button>
                ))}
              </div>

              {/* Month nav */}
              <div className="flex items-center justify-between mb-3">
                <button onClick={prevMonth} aria-label={t("staff.m.prevMonth")} className="p-2.5 rounded-xl" style={{ background: "var(--bg-inner)", color: "var(--text-3)" }}>
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <span className="text-base font-semibold" style={{ color: "var(--text-1)" }}>
                  {t(`cal.m${month}`)} {year}
                </span>
                <button onClick={nextMonth} aria-label={t("staff.m.nextMonth")} className="p-2.5 rounded-xl" style={{ background: "var(--bg-inner)", color: "var(--text-3)" }}>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </div>

              {/* Day-of-week headers */}
              <div className="grid grid-cols-7 mb-1">
                {[0,1,2,3,4,5,6].map(i => (
                  <div key={i} className="text-center text-[11px] font-medium py-1.5" style={{ color: "var(--text-4)" }}>
                    {t(`cal.d${i}`)}
                  </div>
                ))}
              </div>

              {/* Day grid */}
              <div className="grid grid-cols-7 gap-y-0.5">
                {cells.map((cell, i) => {
                  const isSel    = temp === cell.iso;
                  const isToday  = today === cell.iso;
                  return (
                    <button
                      key={i}
                      onClick={() => { if (cell.cur) setTemp(cell.iso); }}
                      className="aspect-square flex items-center justify-center rounded-xl text-sm font-medium transition-colors"
                      style={{
                        background: isSel ? "var(--brand)" : "transparent",
                        color: isSel ? "#fff" : isToday ? "var(--brand-text)" : cell.cur ? "var(--text-2)" : "var(--text-4)",
                        outline: isToday && !isSel ? "1.5px solid var(--brand)" : "none",
                        outlineOffset: -2,
                        opacity: cell.cur ? 1 : 0.3,
                      }}
                    >
                      {cell.day}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div className="px-4 py-3 flex gap-2" style={{ borderTop: "1px solid var(--border)" }}>
              <button
                onClick={() => { onChange(""); setOpen(false); }}
                className="py-2.5 px-4 rounded-xl text-sm font-semibold"
                style={{ background: "var(--bg-inner)", color: "var(--text-2)", border: "1px solid var(--border-md)" }}>
                {t("filter.clear")}
              </button>
              <button
                onClick={() => setOpen(false)}
                className="py-2.5 px-4 rounded-xl text-sm font-semibold"
                style={{ background: "var(--bg-inner)", color: "var(--text-2)" }}>
                {t("filter.cancel")}
              </button>
              <button
                disabled={!temp}
                onClick={() => { onChange(temp); setOpen(false); }}
                className="flex-1 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-40"
                style={{ background: "var(--brand)", color: "#fff" }}>
                {t("filter.apply")}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function FilterBottomSheet({
  open, onClose,
  isManager, tl, t,
  createdFilter, setCreatedFilter,
  supervisorFilter, setSupervisorFilter, distinctSupervisors,
  typeFilter, setTypeFilter, distinctTypes,
  statusFilter, setStatusFilter,
  approverFilter, setApproverFilter, distinctApprovers,
  dateFilter, setDateFilter,
  clearAllFilters, anyFilterActive,
}) {
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e) { if (e.key === "Escape") onClose(); }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Prevent body scroll while sheet is open
  useEffect(() => {
    if (open) document.body.style.overflow = "hidden";
    else document.body.style.overflow = "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  if (!open) return null;

  function SheetSection({ label, children }) {
    return (
      <div className="py-3" style={{ borderBottom: "1px solid var(--border)" }}>
        <p className="text-[10px] font-semibold uppercase tracking-wider mb-2 px-4"
          style={{ color: "var(--text-4)" }}>{label}</p>
        {children}
      </div>
    );
  }

  function SheetOpts({ opts, sel, onChange, render }) {
    return (
      <div className="flex flex-col">
        {opts.length === 0 && (
          <p className="text-sm px-4 py-1" style={{ color: "var(--text-4)" }}>{t("filter.noData")}</p>
        )}
        {opts.map(o => {
          const active = sel.includes(o);
          return (
            <button key={o}
              onClick={() => onChange(active ? sel.filter(v => v !== o) : [...sel, o])}
              className="w-full text-left px-4 py-2.5 text-sm flex items-center justify-between gap-3"
              style={{
                background: active ? "var(--brand-bg)" : "transparent",
                color: active ? "var(--brand-text)" : "var(--text-2)",
              }}>
              <span className="truncate">{render ? render(o) : (o || "—")}</span>
              {active && <Check size={14} style={{ flexShrink: 0 }} />}
            </button>
          );
        })}
      </div>
    );
  }

  function SheetStatus() {
    const opts = [
      ["all", t("staff.all")],
      ["pending", t("staff.pending")],
      ["yes", t("staff.yes")],
      ["no", t("staff.rejected")],
    ];
    return (
      <div className="flex flex-col">
        {opts.map(([v, lbl]) => {
          const active = statusFilter === v;
          return (
            <button key={v}
              onClick={() => setStatusFilter(v)}
              className="w-full text-left px-4 py-2.5 text-sm flex items-center justify-between gap-3"
              style={{
                background: active ? "var(--brand-bg)" : "transparent",
                color: active ? "var(--brand-text)" : "var(--text-2)",
              }}>
              <span className="truncate">{lbl}</span>
              {active && <Check size={14} style={{ flexShrink: 0 }} />}
            </button>
          );
        })}
      </div>
    );
  }


  return createPortal(
    <div
      ref={leaveRef}
      className="sheet-root"
      style={{
        position: "fixed", inset: 0, zIndex: 9999,
        display: "flex", flexDirection: "column", justifyContent: "flex-end",
      }}
    >
      {/* Backdrop */}
      <div
        onClick={onClose}
        className="fade-in"
        style={{
          position: "absolute", inset: 0,
          background: "rgba(0,0,0,0.6)",
          backdropFilter: "blur(3px)",
        }}
      />

      {/* Sheet */}
      <div
        ref={ref}
        className="sheet"
        style={{
          position: "relative",
          background: "var(--bg-card)",
          borderRadius: "20px 20px 0 0",
          maxHeight: "82vh",
          display: "flex",
          flexDirection: "column",
          paddingBottom: "calc(12px + var(--tg-safe-bottom, 0px))",
        }}
      >
        {/* Handle */}
        <div className="flex justify-center pt-3 pb-1">
          <div style={{ width: 36, height: 4, borderRadius: 2, background: "var(--border-md)" }} />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between px-4 pb-3 pt-1"
          style={{ borderBottom: "1px solid var(--border)" }}>
          <span className="text-base font-semibold" style={{ color: "var(--text-1)" }}>
            {t("filter.filters")}
          </span>
          <div className="flex items-center gap-2">
            {anyFilterActive && (
              <button
                onClick={clearAllFilters}
                className="text-xs px-3 py-1.5 rounded-lg"
                style={{
                  background: "var(--bg-inner)",
                  border: "1px solid var(--border-md)",
                  color: "var(--text-3)",
                }}>
                {t("staff.clearAll")}
              </button>
            )}
            <button onClick={onClose} aria-label={t("ui.modal.close")}
              className="w-8 h-8 flex items-center justify-center rounded-full"
              style={{ background: "var(--bg-inner)", color: "var(--text-3)" }}>
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div style={{ overflowY: "auto", flex: 1 }}>
          <SheetSection label={t("staff.fDate")}>
            <MobileSheetDatePicker value={dateFilter} onChange={setDateFilter} t={t} />
          </SheetSection>

          {isManager && (
            <SheetSection label={t("staff.colSupervisor")}>
              <SheetOpts opts={distinctSupervisors} sel={supervisorFilter} onChange={setSupervisorFilter} render={v => tl(v)} />
            </SheetSection>
          )}

          <SheetSection label={t("staff.colDocType")}>
            <SheetOpts
              opts={distinctTypes}
              sel={typeFilter}
              onChange={setTypeFilter}
              render={id => DOC_TYPE_TKEY[id] ? t(DOC_TYPE_TKEY[id]) : id}
            />
          </SheetSection>

          <SheetSection label={t("staff.colPosted")}>
            <SheetStatus />
          </SheetSection>

          <SheetSection label={t("staff.colApprovedBy")}>
            <SheetOpts opts={distinctApprovers} sel={approverFilter} onChange={setApproverFilter} render={v => tl(v)} />
          </SheetSection>

          <SheetSection label={t("staff.colCreatedAt")}>
            <MobileSheetDatePicker value={createdFilter} onChange={setCreatedFilter} t={t} />
          </SheetSection>
        </div>
      </div>

    </div>,
    document.body
  );
}

// Desktop: collapses all filter pills into a single dropdown button
function FilterButton({ activeCount, anyFilterActive, clearAllFilters, children }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    function onOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm transition-colors"
        style={{
          background: "var(--bg-card)",
          border: `1px solid ${open || anyFilterActive ? "var(--brand)" : "var(--border-md)"}`,
          color: anyFilterActive ? "var(--text-1)" : "var(--text-3)",
        }}
      >
        <SlidersHorizontal size={14} style={{ color: anyFilterActive ? "var(--brand)" : "var(--text-4)", flexShrink: 0 }} />
        <span className="whitespace-nowrap">{t("filter.filters")}</span>
        {activeCount > 0 && (
          <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-full"
            style={{ background: "var(--brand)", color: "#fff", lineHeight: 1.2 }}>
            {activeCount}
          </span>
        )}
        <ChevronDown size={13}
          style={{ color: "var(--text-4)", flexShrink: 0, marginLeft: 2,
            transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
      </button>

      {open && (
        <div
          className="absolute top-full right-0 mt-1.5 z-50 rounded-xl p-3"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-md)",
            boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
            width: 300,
          }}
        >
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-4)" }}>
              {t("filter.filters")}
            </span>
            {anyFilterActive && (
              <button onClick={clearAllFilters}
                className="text-[11px] flex items-center gap-1 px-2 py-1 rounded-lg"
                style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-3)" }}>
                <X size={11} /> {t("staff.clearAll")}
              </button>
            )}
          </div>
          <div className="flex flex-col gap-2">
            {children}
          </div>
        </div>
      )}
    </div>
  );
}

function DocumentsPanel({ role, myManagerId, myTelegramId, documents = [], isLoading, onEdit }) {
  const S = useStaffApi();
  const { t, lang } = useLang();
  const { tl, tx } = useTranslit();
  const qc = useQueryClient();
  const { can, canAll } = useCapabilities();
  const isManager = role === "admin" || role === "shift-manager";
  // A page admin grant: every unit's register, and the draft powers an admin
  // has (edit, reject, erase a refused one) — never the approving itself.
  const staffAdmin = useStaffAdmin(role);
  // Personal grants sit ALONGSIDE the role rules, never instead of them. The
  // two queues are granted separately: deletion rows are edit_requests,
  // everything else is an hr_document. Rows a grantee may not touch are already
  // filtered out server-side, so "holds the grant" is the right question here.
  const grantDocs = can(CAP.DOCUMENTS_APPROVE);
  const grantReqs = can(CAP.REQUESTS_APPROVE);
  const canManageDocs = isManager || grantDocs;   // hr_documents
  const canManageReqs = isManager || grantReqs;   // edit_requests (deletion rows)
  const canBulk = canManageDocs || canManageReqs;
  // The supervisor column and its filter only earn their space for someone who
  // sees more than one unit — managers, and grantees scoped to "all". An
  // "own"-scoped grantee sees a single unit, so the column would be one value
  // repeated down the page. A top-manager reads every unit's requests (and
  // decides none of them), so the column is theirs too.
  const crossUnit = isManager || role === "top-manager" || staffAdmin
    || canAll(CAP.DOCUMENTS_APPROVE) || canAll(CAP.REQUESTS_APPROVE);

  const [selected, setSelected]     = useState(() => new Set());
  const [expandedId, setExpandedId] = useState(null);
  const [viewId, setViewId]         = useState(null);
  const [historyId, setHistoryId]   = useState(null);
  const [typeFilter, setTypeFilter]             = usePersistentState(S.pk("staff_requests_type_filter"), []);
  const [statusFilter, setStatusFilter]         = usePersistentState(S.pk("staff_requests_status_filter"), "all"); // all | pending | yes | no
  const [supervisorFilter, setSupervisorFilter] = usePersistentState(S.pk("staff_requests_supervisor_filter"), []);
  const [approverFilter, setApproverFilter]     = usePersistentState(S.pk("staff_requests_approver_filter"), []);
  const [dateFilter, setDateFilter]             = usePersistentState(S.pk("staff_requests_date_filter"), ""); // single ISO date, "" = all
  const [createdFilter, setCreatedFilter]       = usePersistentState(S.pk("staff_requests_created_filter"), ""); // single ISO date (creation day), "" = all
  const [sheetOpen, setSheetOpen]               = useState(false);
  const [sortCol, setSortCol]                   = usePersistentState(S.pk("staff_requests_sort_col"), null);  // "created"|"date"|"supervisor"|"type"|"status"|"approver"
  const [sortDir, setSortDir]                   = usePersistentState(S.pk("staff_requests_sort_dir"), "asc"); // "asc"|"desc"

  function handleSort(col) {
    if (sortCol !== col) { setSortCol(col); setSortDir("asc"); }
    else if (sortDir === "asc") { setSortDir("desc"); }
    else { setSortCol(null); setSortDir("asc"); }
  }
  // A phone lists the requests (no header row to sort from), so the same sort
  // state is driven by a column pick and a direction button. No column picked
  // is the table's own default: newest filed first.
  const isPhone = useIsMobile();
  const effSortCol = sortCol ?? "created";
  const effSortDir = sortCol ? sortDir : "desc";
  function pickSortCol(col) { setSortCol(col); setSortDir(col === "created" ? "desc" : "asc"); }
  function flipSortDir() {
    if (!sortCol) { setSortCol("created"); setSortDir("asc"); }
    else setSortDir(d => (d === "asc" ? "desc" : "asc"));
  }
  // The table's sortable columns, in its own order of importance; «Brigadir»
  // only where the table carries that column.
  const phoneSortOpts = [
    { value: "created",  label: t("staff.colCreatedAt") },
    { value: "date",     label: t("staff.fDate") },
    ...(crossUnit ? [{ value: "supervisor", label: t("staff.colSupervisor") }] : []),
    { value: "type",     label: t("staff.colDocType") },
    { value: "status",   label: t("staff.colPosted") },
    { value: "approver", label: t("staff.colApprovedBy") },
  ];
  const phoneSortValue = phoneSortOpts.some(o => o.value === effSortCol) ? effSortCol : "created";
  const [editingBatch, setEditingBatch] = useState(null);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: S.qk("staff-documents") });
    qc.invalidateQueries({ queryKey: S.qk("staff-documents-pending-count") });
    qc.invalidateQueries({ queryKey: S.qk("staff-attendance") });
  };
  const single = (id, action) => api.post(`${S.base}/documents/${id}/${action}`).then(invalidate);

  const batchMutation = useMutation({
    mutationFn: ({ batchId, action, ids }) =>
      api.post(`${S.base}/requests/batch/${batchId}/${action}`, ids ? { ids } : {}),
    onSuccess: invalidate,
  });

  // A refusal must be SAID. Every approval guard on a live day answers 409 with
  // its own sentence (`not_here` — another document has already moved this
  // worker; `breaks`; `late_arrival`; `doc_too_old`), and the interceptor has
  // already flattened it to text on `detail`. Swallowed, the spinner stops, the
  // row stays «Kutilmoqda» and a refused press looks exactly like a successful
  // one — which is how an operator comes to press Post again and again on a
  // document the server will never accept (reported 28.10.2026).
  const toast = useToast({ position: "bottom" });
  const failText = (e) =>
    e?.response?.data?.detail || e?.message || t("staff.bulkFailed");

  // Per-button in-flight tracking so an action button shows a spinner while its
  // request runs (and blocks the row's other actions until it settles).
  const [busyKey, setBusyKey] = useState(null);
  const runAction = (key, fn) => {
    if (busyKey) return;
    setBusyKey(key);
    Promise.resolve(fn())
      .catch(e => toast.error(failText(e)))
      .finally(() => setBusyKey(null));
  };

  function rowKey(d) {
    return d._source === "deletion"
      ? (d.batch_id ? `del-batch-${d.batch_id}` : `del-${d.id}`)
      : `doc-${d.id}`;
  }

  // approve | reject | cancel | delete — only the picked rows the action really
  // applies to are sent. The bar's counts and this partition read the SAME
  // rights function, so a button can never post ids the endpoint would skip
  // without saying so.
  // One press is one request, and the bar takes no other until it settles: on
  // 20.10 «Tasdiqlash» for ONE document went out seven times in 3 s, and each
  // call re-copied the day. The ref answers a second tap that lands before
  // React has re-rendered the disabled bar.
  const bulkBusyRef = useRef(null);
  const [bulkBusy, setBulkBusy] = useState(null);
  async function handleBulk(action) {
    if (bulkBusyRef.current) return;
    const take = selRows.filter(({ r }) =>
      action === "approve" ? r.canApprove :
      action === "cancel"  ? r.canCancel  :
      action === "reject"  ? r.canReject  : r.canDelete);
    if (!take.length) return;
    bulkBusyRef.current = action;
    setBulkBusy(action);
    try {
      await sendBulk(action, take);
    } finally {
      bulkBusyRef.current = null;
      setBulkBusy(null);
    }
  }

  async function sendBulk(action, take) {
    const calls  = [];
    const docIds = take.filter(x => !x.r.isDeletion).map(x => x.doc.id);
    if (docIds.length) calls.push(api.post(`${S.base}/documents/bulk`, { ids: docIds, action }));
    // Deletion requests live in the other queue and have no hard delete: they
    // are approved, withdrawn by the unit that filed them, or rejected.
    // Solo/legacy rows carry no batch_id — addressed as solo-{id}.
    take.filter(x => x.r.isDeletion).forEach(({ doc, r }) => {
      const bid = doc.batch_id || `solo-${doc.id}`;
      const batchAction = action === "approve" ? "approve"
        : r.isCreatorRole ? "withdraw" : "reject";
      calls.push(api.post(`${S.base}/requests/batch/${bid}/${batchAction}`));
    });
    await Promise.all(calls);
    invalidate();
    setSelected(new Set());
  }

  const distinctTypes = useMemo(
    () => [...new Set(documents.map(d => d.doc_type))],
    [documents]
  );
  const distinctSupervisors = useMemo(
    () => [...new Set(documents.map(d => d.supervisor_name).filter(Boolean))],
    [documents]
  );
  const distinctApprovers = useMemo(
    () => [...new Set(documents.map(d => d.approved_by_name).filter(Boolean))],
    [documents]
  );
  const availableDates = useMemo(
    () => new Set(documents.map(d => d.date).filter(Boolean)),
    [documents]
  );
  const createdDay = d => (d.created_at || "").slice(0, 10);
  const availableCreatedDates = useMemo(
    () => new Set(documents.map(createdDay).filter(Boolean)),
    [documents]
  );

  const STATUS_ORDER = { pending: 0, approved: 1, rejected: 2 };
  const docStatus = d => d.approved ? "approved" : (d.status === "rejected" ? "rejected" : "pending");

  const rows = useMemo(() => {
    let r = documents.filter(d => {
      if (dateFilter             && d.date !== dateFilter)                         return false;
      if (createdFilter          && createdDay(d) !== createdFilter)               return false;
      if (typeFilter.length       && !typeFilter.includes(d.doc_type))              return false;
      if (supervisorFilter.length && !supervisorFilter.includes(d.supervisor_name)) return false;
      if (approverFilter.length   && !approverFilter.includes(d.approved_by_name))  return false;
      if (statusFilter === "pending") return docStatus(d) === "pending";
      if (statusFilter === "yes"    ) return docStatus(d) === "approved";
      if (statusFilter === "no"     ) return docStatus(d) === "rejected";
      return true;
    });
    r = [...r].sort((a, b) => {
      // Default (no sort col): newest created_at first
      if (!sortCol) return (b.created_at || "").localeCompare(a.created_at || "");
      let cmp = 0;
      if      (sortCol === "created")    cmp = (a.created_at        || "").localeCompare(b.created_at        || "");
      else if (sortCol === "date")       cmp = (a.date              || "").localeCompare(b.date              || "");
      else if (sortCol === "supervisor") cmp = (tl(a.supervisor_name)   || "").localeCompare(tl(b.supervisor_name)   || "");
      else if (sortCol === "type")       cmp = (a.doc_type          || "").localeCompare(b.doc_type          || "");
      else if (sortCol === "status")     cmp = STATUS_ORDER[docStatus(a)] - STATUS_ORDER[docStatus(b)];
      else if (sortCol === "approver")   cmp = (tl(a.approved_by_name)  || "").localeCompare(tl(b.approved_by_name)  || "");
      return sortDir === "asc" ? cmp : -cmp;
    });
    return r;
  }, [documents, dateFilter, createdFilter, typeFilter, supervisorFilter, approverFilter, statusFilter, sortCol, sortDir, lang]);

  // ── What a row can actually take ───────────────────────────────────────────
  // ONE definition, read by the row's own buttons AND by the bulk bar, so the
  // toolbar can never offer an action over rows the endpoint would skip in
  // silence.
  //
  // Reject and delete are two different acts and never both apply to one row:
  // a PENDING request is REFUSED — the record stays, marked rejected, the rule
  // since 2026-07-11 — while only an approved (reverted first) or an already
  // rejected record is ERASED. A deletion request has no erase at all: its
  // batch endpoints only approve / reject / withdraw, so `canDelete` is false
  // for one and its refusal is `canReject` like everything else. That is the
  // inversion this removes — the same red button used to mean "withdraw" on a
  // deletion row and "reject" on the row above it.
  function rowRights(doc) {
    const isDeletion    = doc._source === "deletion";
    const isExchange    = doc.doc_type === "people_exchange";
    const isCreatorRole = role === "supervisor";
    const isCreator     = myTelegramId != null && doc.created_by_telegram_id === myTelegramId;
    const isExchangeReceiver = isExchange && doc.target_type === "supervisor"
      && role === "supervisor"
      // the receiving unit's brigadir — or the one its transfers are handed to
      && (doc.approver_manager_id ?? doc.target_manager_id) === myManagerId;
    const hasPending = isDeletion && (doc.workers || []).some(w => w.status === "pending");
    // Who may post / un-post THIS document (one approval is enough):
    //  • exchange → supervisor: admin or the receiving supervisor
    //  • exchange → task:       admin or a shift-manager
    //  • role change / deletion: admin or shift-manager (isManager)
    //  …plus, additively, whoever holds the matching capability
    const canApproveDoc = isExchange
      ? (doc.target_type === "supervisor"
          ? (role === "admin" || isExchangeReceiver || grantDocs)
          : (role === "admin" || role === "shift-manager" || grantDocs))
      : canManageDocs;
    const st = docStatus(doc);   // pending | approved | rejected (both sources)
    return {
      isDeletion, isExchange, isCreatorRole, st,
      canApprove: isDeletion ? (canManageReqs && hasPending) : (canApproveDoc && st === "pending"),
      // Un-posting reverses an approval, so a deletion batch has none: the rows
      // it approved are off the day and no batch endpoint puts them back.
      canCancel:  !isDeletion && canApproveDoc && st === "approved",
      // Editing a deletion batch re-files it for the editor's OWN unit, so a
      // supervisor who sees every unit (a page admin grant) edits only theirs.
      canEdit:    isDeletion
        ? (isCreatorRole && hasPending && doc.manager_id === myManagerId)
        : isExchange
          ? (st === "pending" && (canApproveDoc || isCreator || staffAdmin))
          : (st === "pending" && (canManageDocs || isCreatorRole || staffAdmin)),
      canReject:  isDeletion
        ? ((isCreatorRole || canManageReqs) && hasPending)
        : st === "pending" && (staffAdmin
          || (isExchange ? (canApproveDoc || canManageDocs || isCreator) : (canManageDocs || isCreatorRole))),
      canDelete:  isDeletion
        ? false
        : st === "approved"
          ? (isExchange ? canApproveDoc : canManageDocs)
          : st === "rejected" && (canManageDocs || isCreator || staffAdmin),
    };
  }

  // The selection resolved to rows, each with its rights. Counting here is what
  // lets every button in the bar state its reach instead of pressing into a
  // silent skip.
  const selRows = documents
    .filter(d => selected.has(rowKey(d)))
    .map(doc => ({ doc, r: rowRights(doc) }));
  const bulkCount = {
    approve: selRows.filter(x => x.r.canApprove).length,
    cancel:  selRows.filter(x => x.r.canCancel).length,
    reject:  selRows.filter(x => x.r.canReject).length,
    delete:  selRows.filter(x => x.r.canDelete).length,
  };

  // Erasing records is the one bulk act with no way back, so it confirms first
  // and the failure lands INSIDE the dialog — a mutation that fails must leave
  // the dialog standing with the reason on it.
  // A bulk press that fails must say so. Errors persist until dismissed —
  // Telegram's WebView swallows window.alert, so a silent catch would make a
  // failed refusal look exactly like a successful one.
  const runBulk = (action) => handleBulk(action).catch(e => toast.error(failText(e)));

  const [confirmDel, setConfirmDel] = useState(false);
  const [delBusy,    setDelBusy]    = useState(false);
  const [delErr,     setDelErr]     = useState("");
  async function runBulkDelete() {
    setDelBusy(true); setDelErr("");
    try {
      await handleBulk("delete");
      setConfirmDel(false);
    } catch (e) {
      setDelErr(e?.response?.data?.detail || e?.message || t("staff.bulkDeleteFailed"));
    } finally {
      setDelBusy(false);
    }
  }

  function toggleSel(key) {
    setSelected(s => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });
  }
  const dragRow = useDragSelect(
    key => selected.has(key),
    (key, value) => setSelected(s => {
      if (s.has(key) === value) return s;
      const n = new Set(s);
      value ? n.add(key) : n.delete(key);
      return n;
    }),
  );
  const allSelected = rows.length > 0 && rows.every(d => selected.has(rowKey(d)));
  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(rows.map(rowKey)));
  }

  if (isLoading) return <div className="rounded-xl" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}><SkeletonTable rows={6} cols={6} /></div>;
  if (documents.length === 0) return <div className="py-12 text-center text-sm" style={{ color: "var(--text-4)" }}>{t("staff.noDocuments")}</div>;

  // The actions under an opened request — ONE block for the table's expanded
  // row and the phone list's, read off the same rights as the bulk bar. On a
  // phone its buttons are 38px: a thumb, not a pointer.
  function renderActions(doc) {
    const { isDeletion, isCreatorRole,
            canApprove, canCancel, canEdit, canReject, canDelete } = rowRights(doc);
    return (
      <div className="flex flex-col gap-2 w-full max-sm:[&_button]:min-h-[38px] max-sm:[&_button]:text-xs">
        {/* Compact worker list for deletion rows */}
        {isDeletion && (
          <div className="flex flex-wrap gap-1">
            {(doc.workers || []).map(w => (
              <span key={w.id} className="text-[11px] px-2 py-0.5 rounded-full"
                style={{
                  background: w.status === "approved" ? "#22c55e22" : w.status === "rejected" ? "#ef444422" : "var(--bg-card)",
                  color:      w.status === "approved" ? "#16a34a"   : w.status === "rejected" ? "#ef4444"   : "var(--text-2)",
                  border: "1px solid var(--border-md)",
                }}>
                {tl(w.worker_name)}
              </span>
            ))}
          </div>
        )}
        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {!isDeletion && <ActionBtn icon={Eye} label={t("staff.view")} onClick={() => setViewId(doc.id)} />}
          {canEdit && <ActionBtn icon={Pencil} label={t("staff.edit")} onClick={() => isDeletion
            ? setEditingBatch({ managerId: doc.manager_id, managerName: doc.manager_name || doc.supervisor_name, date: doc.date, preSelected: (doc.workers || []).filter(w => w.status === "pending").map(S.rowKey), batchId: doc.batch_id })
            : onEdit(doc)} />}
          {canApprove && <ActionBtn icon={Check}  label={t("staff.post")}   color="#16a34a"
            loading={busyKey === `${rowKey(doc)}:post`} disabled={!!busyKey}
            onClick={() => runAction(`${rowKey(doc)}:post`, () => isDeletion ? batchMutation.mutateAsync({ batchId: (doc.batch_id || `solo-${doc.id}`), action: "approve" }) : single(doc.id, "approve"))} />}
          {canCancel  && <ActionBtn icon={Ban}    label={t("staff.unpost")} color="#d97706"
            loading={busyKey === `${rowKey(doc)}:unpost`} disabled={!!busyKey}
            onClick={() => runAction(`${rowKey(doc)}:unpost`, () => isDeletion ? batchMutation.mutateAsync({ batchId: (doc.batch_id || `solo-${doc.id}`), action: "reject"  }) : single(doc.id, "cancel"))} />}
          {/* Refusing and erasing never share an icon: ✕ is a
              decision that keeps the record, 🗑 destroys it. */}
          {/* A unit pulling its OWN request back is withdrawing it,
              not refusing somebody else's — same call, honest label. */}
          {canReject  && <ActionBtn icon={XCircle} color="#ef4444"
            label={isDeletion && isCreatorRole ? t("staff.withdraw") : t("staff.reject")}
            loading={busyKey === `${rowKey(doc)}:reject`} disabled={!!busyKey}
            onClick={() => runAction(`${rowKey(doc)}:reject`, () => isDeletion
              ? batchMutation.mutateAsync({ batchId: (doc.batch_id || `solo-${doc.id}`), action: isCreatorRole ? "withdraw" : "reject" })
              : single(doc.id, "reject"))} />}
          {canDelete  && <ActionBtn icon={Trash2} label={t("staff.delete")} color="#ef4444"
            loading={busyKey === `${rowKey(doc)}:delete`} disabled={!!busyKey}
            onClick={() => runAction(`${rowKey(doc)}:delete`, () => single(doc.id, "delete"))} />}
          {!isDeletion && <ActionBtn icon={History} label={t("staff.history")} onClick={() => setHistoryId(doc.id)} />}
        </div>
      </div>
    );
  }

  const thCls = "px-3 py-2.5 font-semibold uppercase tracking-wide text-[10px]";

  const anyFilterActive = !!dateFilter || !!createdFilter || supervisorFilter.length > 0 ||
    typeFilter.length > 0 || approverFilter.length > 0 || statusFilter !== "all";

  function clearAllFilters() {
    setDateFilter(""); setCreatedFilter(""); setSupervisorFilter([]); setTypeFilter([]);
    setApproverFilter([]); setStatusFilter("all");
  }

  // A phone files the same six filters under FilterPanel — the sheet the
  // Workers tab opens, and a chip per active filter beside the trigger, so
  // what narrows the list is on screen instead of a bare count.
  const docTypeName = id => (DOC_TYPE_TKEY[id] ? t(DOC_TYPE_TKEY[id]) : id);
  const manyOf = (arr, render) => (arr.length === 1 ? render(arr[0]) : `${arr.length} ${t("filter.selected2")}`);
  const STATUS_OPTS = [
    { value: "all",     label: t("staff.all") },
    { value: "pending", label: t("staff.pending") },
    { value: "yes",     label: t("staff.yes") },
    { value: "no",      label: t("staff.rejected") },
  ];
  const reqSections = isPhone ? [
    { key: "date", icon: Calendar, label: t("staff.fDate"),
      active: !!dateFilter, display: fmtDateLabel(dateFilter), onClear: () => setDateFilter(""),
      render: () => <MobileSheetDatePicker bare value={dateFilter} onChange={setDateFilter} t={t} /> },
    ...(crossUnit ? [{ key: "sup", icon: Users, label: t("staff.colSupervisor"),
      active: supervisorFilter.length > 0, display: manyOf(supervisorFilter, v => tl(v)), onClear: () => setSupervisorFilter([]),
      render: () => <OptsFilter opts={distinctSupervisors} sel={supervisorFilter} onChange={setSupervisorFilter} render={v => tl(v)} /> }] : []),
    { key: "type", icon: FileText, label: t("staff.colDocType"),
      active: typeFilter.length > 0, display: manyOf(typeFilter, docTypeName), onClear: () => setTypeFilter([]),
      render: () => <OptsFilter opts={distinctTypes} sel={typeFilter} onChange={setTypeFilter} render={docTypeName} /> },
    { key: "status", icon: CheckCircle, label: t("staff.colPosted"),
      active: statusFilter !== "all", display: STATUS_OPTS.find(o => o.value === statusFilter)?.label ?? "",
      onClear: () => setStatusFilter("all"),
      render: ({ close }) => <PickFilter opts={STATUS_OPTS} value={statusFilter} onChange={setStatusFilter} close={close} /> },
    { key: "appr", icon: UserCheck, label: t("staff.colApprovedBy"),
      active: approverFilter.length > 0, display: manyOf(approverFilter, v => tl(v)), onClear: () => setApproverFilter([]),
      render: () => <OptsFilter opts={distinctApprovers} sel={approverFilter} onChange={setApproverFilter} render={v => tl(v)} /> },
    { key: "created", icon: CalendarClock, label: t("staff.colCreatedAt"),
      active: !!createdFilter, display: fmtDateLabel(createdFilter), onClear: () => setCreatedFilter(""),
      render: () => <MobileSheetDatePicker bare value={createdFilter} onChange={setCreatedFilter} t={t} /> },
  ] : null;

  return (
    <div className="space-y-3">
      {toast.node}
      {confirmDel && (
        <ConfirmDialog
          tone="danger"
          title={t("staff.bulkDeleteTitle")}
          message={t("staff.bulkDeleteMsg").replace("{n}", bulkCount.delete)}
          confirmLabel={t("staff.delete")}
          loading={delBusy}
          error={delErr}
          onCancel={() => { if (!delBusy) { setConfirmDel(false); setDelErr(""); } }}
          onConfirm={runBulkDelete}
        />
      )}
      {/* ── Unified toolbar: bulk actions (always shown, disabled until a row is
            selected) on the left, a single Filters button on the right. Always
            rendered so selecting rows never shifts the table. ───────────────── */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* Bulk actions — always visible; enabled only when rows are selected */}
        {canBulk && (
          <>
            <BulkBtn icon={Check} label={t("staff.post")} count={bulkCount.approve}
              fg="#16a34a" bg="#22c55e22" bd="#22c55e44"
              title={bulkCount.approve === 0 ? t("staff.bulkNoneApprove") : undefined}
              busy={!!bulkBusy} loading={bulkBusy === "approve"}
              onClick={() => runBulk("approve")} />
            {/* Un-post reverses an APPROVAL — it has nothing to do with refusing
                a pending request, which is «Rad etish» next to it. */}
            <BulkBtn icon={Ban} label={t("staff.unpost")} count={bulkCount.cancel}
              fg="#d97706" bg="#f59e0b22" bd="#f59e0b44"
              title={bulkCount.cancel === 0 ? t("staff.bulkNoneCancel") : undefined}
              busy={!!bulkBusy} loading={bulkBusy === "cancel"}
              onClick={() => runBulk("cancel")} />
            <BulkBtn icon={XCircle} label={t("staff.reject")} count={bulkCount.reject}
              fg="#ef4444" bg="#ef444422" bd="#ef444444"
              title={bulkCount.reject === 0 ? t("staff.bulkNoneReject") : undefined}
              busy={!!bulkBusy} loading={bulkBusy === "reject"}
              onClick={() => runBulk("reject")} />
          </>
        )}
        {/* The only button that ERASES. Solid, a different icon, and behind a
            confirm — the tinted ✕ beside it refuses a request and keeps it. */}
        <BulkBtn icon={Trash2} label={t("staff.delete")} count={bulkCount.delete} solid
          fg="#ef4444" bg="#ef444422" bd="#ef444444"
          title={bulkCount.delete === 0 ? t("staff.bulkNoneDelete") : undefined}
          busy={!!bulkBusy}
          onClick={() => { setDelErr(""); setConfirmDel(true); }} />

        {/* Selected-count chip — appears inside the bar once rows are selected */}
        {selected.size > 0 && (
          <div className="flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg max-sm:min-h-[38px] max-sm:py-0 max-sm:pr-0.5"
            style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)" }}>
            <span className="text-[11px] font-semibold max-sm:text-xs" style={{ color: "var(--text-2)" }}>
              {selected.size} {t("staff.selected")}
            </span>
            <button onClick={() => setSelected(new Set())} aria-label={t("staff.clearSelection")}
              className="flex items-center justify-center w-4 h-4 rounded max-sm:w-8 max-sm:h-8"
              style={{ color: isPhone ? "var(--text-3)" : "var(--text-4)" }}>
              <X size={13} aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="flex-1" />

        {/* Filters — phone (<sm): FilterPanel · tablet (sm–lg): the bottom
            sheet · desktop (lg+): the dropdown */}
        {isPhone && <FilterPanel sections={reqSections} chipsWrap />}
        <button
          onClick={() => setSheetOpen(true)}
          className="flex max-sm:hidden lg:hidden items-center gap-2 rounded-xl px-3 py-2.5 text-sm transition-colors"
          style={{
            background: "var(--bg-card)",
            border: `1px solid ${anyFilterActive ? "var(--brand)" : "var(--border-md)"}`,
            color: anyFilterActive ? "var(--text-1)" : "var(--text-3)",
          }}
        >
          <SlidersHorizontal size={14} style={{ color: anyFilterActive ? "var(--brand)" : "var(--text-4)", flexShrink: 0 }} />
          <span>{t("filter.filters")}</span>
          {anyFilterActive && (
            <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-full"
              style={{ background: "var(--brand)", color: "#fff", lineHeight: 1.2 }}>
              {[createdFilter, supervisorFilter.length > 0, typeFilter.length > 0, statusFilter !== "all", approverFilter.length > 0, dateFilter].filter(Boolean).length}
            </span>
          )}
        </button>

        <div className="hidden lg:block">
          <FilterButton
            anyFilterActive={anyFilterActive}
            clearAllFilters={clearAllFilters}
            activeCount={[createdFilter, supervisorFilter.length > 0, typeFilter.length > 0, statusFilter !== "all", approverFilter.length > 0, dateFilter].filter(Boolean).length}
          >
            <DatePicker value={dateFilter} onChange={setDateFilter} availableDates={availableDates} />
            {crossUnit && (
              <FilterDropdown icon={Users} label={t("staff.colSupervisor")}
                active={supervisorFilter.length > 0}
                display={supervisorFilter.length === 1 ? tl(supervisorFilter[0]) : `${supervisorFilter.length} ${t("filter.selected2")}`}>
                <DropdownOpts opts={distinctSupervisors} sel={supervisorFilter} onChange={setSupervisorFilter} render={v => tl(v)} />
              </FilterDropdown>
            )}
            <FilterDropdown icon={FileText} label={t("staff.colDocType")}
              active={typeFilter.length > 0}
              display={typeFilter.length === 1
                ? (DOC_TYPE_TKEY[typeFilter[0]] ? t(DOC_TYPE_TKEY[typeFilter[0]]) : typeFilter[0])
                : `${typeFilter.length} ${t("filter.selected2")}`}>
              <DropdownOpts opts={distinctTypes} sel={typeFilter} onChange={setTypeFilter} render={id => DOC_TYPE_TKEY[id] ? t(DOC_TYPE_TKEY[id]) : id} />
            </FilterDropdown>
            <FilterDropdown icon={CheckCircle} label={t("staff.colPosted")}
              active={statusFilter !== "all"}
              display={statusFilter === "pending" ? t("staff.pending") : statusFilter === "yes" ? t("staff.yes") : t("staff.rejected")}>
              {({ close }) => (
                <DropdownStatus value={statusFilter} onChange={v => { setStatusFilter(v); close(); }} />
              )}
            </FilterDropdown>
            <FilterDropdown icon={UserCheck} label={t("staff.colApprovedBy")}
              active={approverFilter.length > 0}
              display={approverFilter.length === 1 ? tl(approverFilter[0]) : `${approverFilter.length} ${t("filter.selected2")}`}>
              <DropdownOpts opts={distinctApprovers} sel={approverFilter} onChange={setApproverFilter} render={v => tl(v)} />
            </FilterDropdown>
            <DatePicker value={createdFilter} onChange={setCreatedFilter}
              availableDates={availableCreatedDates} placeholder={t("staff.selectCreatedDate")} />
          </FilterButton>
        </div>

        <FilterBottomSheet
          open={sheetOpen} onClose={() => setSheetOpen(false)}
          isManager={crossUnit} tl={tl} t={t}
          createdFilter={createdFilter} setCreatedFilter={setCreatedFilter}
          supervisorFilter={supervisorFilter} setSupervisorFilter={setSupervisorFilter} distinctSupervisors={distinctSupervisors}
          typeFilter={typeFilter} setTypeFilter={setTypeFilter} distinctTypes={distinctTypes}
          statusFilter={statusFilter} setStatusFilter={setStatusFilter}
          approverFilter={approverFilter} setApproverFilter={setApproverFilter} distinctApprovers={distinctApprovers}
          dateFilter={dateFilter} setDateFilter={setDateFilter}
          clearAllFilters={clearAllFilters} anyFilterActive={anyFilterActive}
        />
      </div>

      {isPhone ? (
        // A phone lists the requests: six columns scrolled sideways put «who
        // approved» and «created» behind a swipe nobody makes. Each request
        // reads top to bottom — what it is and where it stands, then its day,
        // unit, people and target, then who approved it and when it was filed —
        // and a tap opens the same actions as the table's expanded row.
        <div className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border-md)", background: "var(--bg-card)" }}>
          {/* The table's header row on a phone: select-all, and the sort its
              column headers carry — a column, then the direction. */}
          <div className="flex items-center border-b" style={{ borderColor: "var(--border)", background: "var(--bg-inner)" }}>
            <label className="w-11 shrink-0 self-stretch flex items-center justify-center cursor-pointer">
              <input type="checkbox" checked={allSelected} onChange={toggleAll}
                aria-label={t("staff.m.selectAll")}
                className="w-[18px] h-[18px] cursor-pointer" style={{ accentColor: "var(--brand)" }} />
            </label>
            <div className="flex-1 min-w-0 flex items-center justify-end gap-2 py-1.5 pr-3">
              <span aria-hidden="true" className="text-[11px] font-semibold uppercase tracking-wider whitespace-nowrap max-[359px]:hidden"
                style={{ color: "var(--text-3)" }}>
                {t("staff.m.sortBy")}
              </span>
              <StyledSelect
                value={phoneSortValue}
                onChange={pickSortCol}
                options={phoneSortOpts}
                className="min-w-0"
                triggerClassName="px-2.5 py-1.5 text-[13px] min-h-[38px]"
                ariaLabel={`${t("staff.m.sortBy")}: ${phoneSortOpts.find(o => o.value === phoneSortValue)?.label ?? ""}`}
              />
              <button type="button" onClick={flipSortDir}
                className="w-[38px] h-[38px] shrink-0 rounded-lg flex items-center justify-center"
                style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-2)" }}
                aria-label={effSortDir === "asc" ? t("staff.m.sortAsc") : t("staff.m.sortDesc")}
                title={effSortDir === "asc" ? t("staff.m.sortAsc") : t("staff.m.sortDesc")}>
                {effSortDir === "asc" ? <ArrowUpNarrowWide size={17} aria-hidden="true" /> : <ArrowDownWideNarrow size={17} aria-hidden="true" />}
              </button>
            </div>
          </div>
          <ul aria-label={t("staff.tabRequests")}>
            {rows.map(doc => {
              const { isDeletion, isExchange, st } = rowRights(doc);
              const rKey = rowKey(doc);
              const expanded = expandedId === rKey;
              const typeLabel = DOC_TYPE_TKEY[doc.doc_type] ? t(DOC_TYPE_TKEY[doc.doc_type]) : (doc.doc_type_label || doc.doc_type);
              const target = isDeletion ? null
                : isExchange ? `→\u00A0${doc.target_type === "supervisor" ? tl(doc.target_manager_name) : doc.task_name}`
                : tx(doc.new_role);
              return (
                <li key={rKey} className="border-b last:border-b-0"
                  style={{ borderColor: "var(--border)", background: expanded ? "var(--bg-inner)" : "transparent" }}>
                  <div className="flex">
                    {/* The checkbox's tap area is the whole left strip of the
                        request, not the 18px box. */}
                    <label className="w-11 shrink-0 flex justify-center pt-[15px] cursor-pointer">
                      <input type="checkbox" checked={selected.has(rKey)} onChange={() => toggleSel(rKey)}
                        aria-label={`${typeLabel} · ${fmtDateLabel(doc.date)}`}
                        className="w-[18px] h-[18px] cursor-pointer" style={{ accentColor: "var(--brand)" }} />
                    </label>
                    <button type="button" onClick={() => setExpandedId(expanded ? null : rKey)} aria-expanded={expanded}
                      className="flex-1 min-w-0 text-left py-3 pr-3">
                      {/* What it is, where it stands, and the way in. */}
                      <span className="flex items-start gap-2">
                        <span className="flex-1 min-w-0 text-[15px] leading-snug font-medium break-words" style={{ color: "var(--text-1)" }}>
                          {typeLabel}
                        </span>
                        <span className="shrink-0 leading-none pt-px">
                          <DeletionStatusBadge status={st} long />
                        </span>
                        <ChevronDown size={18} aria-hidden="true" className="shrink-0 transition-transform"
                          style={{ color: "var(--text-3)", transform: expanded ? "rotate(180deg)" : "none" }} />
                      </span>
                      {/* The table's «Sana · Brigadir · Hujjat turi» detail. */}
                      <Dotted as="span"
                        className="block mt-1 text-[13px] leading-5 break-words"
                        style={{ color: "var(--text-2)" }}
                        parts={[
                          <span className="tabular-nums">{fmtDateLabel(doc.date)}</span>,
                          crossUnit && doc.supervisor_name && <span>{tl(doc.supervisor_name)}</span>,
                          <span className="tabular-nums whitespace-nowrap">{doc.employee_count} {t("daily.emp")}</span>,
                          target && <span>{target}</span>,
                        ]} />
                      {/* «Tasdiqlagan» and «Yaratilgan», each named — on a phone
                          there is no column header above them. A refused
                          request names who refused it: the column holds that
                          person too. */}
                      <span className="block mt-1 text-[13px] leading-5 break-words" style={{ color: "var(--text-3)" }}>
                        {doc.approved_by_name && (
                          <span className="block">
                            {t(st === "rejected" ? "staff.m.rejectedBy" : "staff.colApprovedBy")}: {tl(doc.approved_by_name)}
                          </span>
                        )}
                        <span className="block">{t("staff.colCreatedAt")}: {fmtCreatedAt(doc.created_at, t, lang)}</span>
                      </span>
                    </button>
                  </div>
                  {expanded && <div className="pl-11 pr-4 pb-3">{renderActions(doc)}</div>}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
      <div className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border-md)", background: "var(--bg-card)" }}>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr style={{ background: "var(--bg-inner)", borderBottom: "1px solid var(--border)" }}>
                <th className="w-10 px-3 py-2.5 text-center">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} className="w-4 h-4 cursor-pointer" style={{ accentColor: "var(--brand)" }} />
                </th>
                {/* SANA */}
                <th className={`text-left ${thCls}`} style={{ color: "var(--text-3)" }}>
                  <div className="flex items-center gap-1">
                    <span style={{ color: "var(--text-3)" }}>{t("staff.fDate")}</span>
                    <SortBtn col="date" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                  </div>
                </th>
                {/* RAHBAR */}
                {crossUnit && (
                  <th className={`text-left ${thCls}`} style={{ color: "var(--text-3)" }}>
                    <div className="flex items-center gap-1">
                      <span style={{ color: "var(--text-3)" }}>{t("staff.colSupervisor")}</span>
                      <SortBtn col="supervisor" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                    </div>
                  </th>
                )}
                {/* HUJJAT TURI */}
                <th className={`text-left ${thCls}`} style={{ color: "var(--text-3)" }}>
                  <div className="flex items-center gap-1">
                    <span style={{ color: "var(--text-3)" }}>{t("staff.colDocType")}</span>
                    <SortBtn col="type" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                  </div>
                </th>
                {/* O'TKAZILGAN */}
                <th className={`text-center ${thCls}`} style={{ color: "var(--text-3)" }}>
                  <div className="flex items-center justify-center gap-1">
                    <span style={{ color: "var(--text-3)" }}>{t("staff.colPosted")}</span>
                    <SortBtn col="status" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                  </div>
                </th>
                {/* TASDIQLAGAN */}
                <th className={`text-left ${thCls}`} style={{ color: "var(--text-3)" }}>
                  <div className="flex items-center gap-1">
                    <span style={{ color: "var(--text-3)" }}>{t("staff.colApprovedBy")}</span>
                    <SortBtn col="approver" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                  </div>
                </th>
                {/* YARATILGAN */}
                <th className={`text-left ${thCls}`} style={{ color: "var(--text-3)" }}>
                  <div className="flex items-center gap-1">
                    <span style={{ color: "var(--text-3)" }}>{t("staff.colCreatedAt")}</span>
                    <SortBtn col="created" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(doc => {
                // The row's buttons and the bulk bar read ONE rights function.
                const { isDeletion, isExchange } = rowRights(doc);
                const rKey    = rowKey(doc);
                const expanded   = expandedId === rKey;
                const colSpan = crossUnit ? 7 : 6;
                return (
                  <Fragment key={rKey}>
                    <tr
                      onClick={() => setExpandedId(expanded ? null : rKey)}
                      className="border-b cursor-pointer hover:bg-white/5"
                      style={{ borderColor: "var(--border)", background: expanded ? "var(--bg-inner)" : "transparent" }}>
                      <td className="px-3 py-3 text-center" {...dragRow(rKey)} onClick={e => e.stopPropagation()}>
                        <input type="checkbox" checked={selected.has(rKey)} onChange={() => toggleSel(rKey)} className="w-4 h-4 cursor-pointer" style={{ accentColor: "var(--brand)" }} />
                      </td>
                      <td className="px-3 py-3 font-mono whitespace-nowrap" style={{ color: "var(--text-3)" }}>{fmtDateLabel(doc.date)}</td>
                      {crossUnit && <td className="px-3 py-3 whitespace-nowrap" style={{ color: "var(--text-2)" }}>{tl(doc.supervisor_name) || "—"}</td>}
                      <td className="px-3 py-3" style={{ color: "var(--text-1)" }}>
                        <span className="font-medium">
                          {DOC_TYPE_TKEY[doc.doc_type] ? t(DOC_TYPE_TKEY[doc.doc_type]) : (doc.doc_type_label || doc.doc_type)}
                        </span>
                        {isDeletion
                          ? <span className="ml-1.5 text-[10px]" style={{ color: "var(--text-4)" }}>· {doc.employee_count} {t("daily.emp")}</span>
                          : isExchange
                          ? <span className="ml-1.5 text-[10px]" style={{ color: "var(--text-4)" }}>· {doc.employee_count} {t("daily.emp")} · → {doc.target_type === "supervisor" ? `${tl(doc.target_manager_name)}` : doc.task_name}</span>
                          : <span className="ml-1.5 text-[10px]" style={{ color: "var(--text-4)" }}>· {doc.employee_count} {t("daily.emp")} · {tx(doc.new_role)}</span>}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <DeletionStatusBadge status={doc.approved ? "approved" : (doc.status === "rejected" ? "rejected" : "pending")} />
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap" style={{ color: "var(--text-3)" }}>{tl(doc.approved_by_name) || "—"}</td>
                      <td className="px-3 py-3 whitespace-nowrap" style={{ color: "var(--text-3)" }}>{fmtCreatedAt(doc.created_at, t, lang)}</td>
                    </tr>
                    {expanded && (
                      <tr style={{ background: "var(--bg-inner)" }}>
                        <td colSpan={colSpan} className="px-3 py-2">
                          {renderActions(doc)}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {viewId    && <DocumentViewModal    docId={viewId}    onClose={() => setViewId(null)} />}
      {historyId && <DocumentHistoryModal docId={historyId} onClose={() => setHistoryId(null)} />}
      {editingBatch && (
        <DeleteWorkersModal
          managerId={editingBatch.managerId}
          managerName={editingBatch.managerName}
          date={editingBatch.date}
          isAdmin={false}
          preSelected={editingBatch.preSelected}
          replaceBatchId={editingBatch.batchId}
          onClose={() => setEditingBatch(null)}
          onDeleted={() => { invalidate(); setEditingBatch(null); }}
        />
      )}
    </div>
  );
}

function SortBtn({ col, sortCol, sortDir, onSort }) {
  const active = sortCol === col;
  const Icon = !active ? ChevronsUpDown : sortDir === "asc" ? ChevronUp : ChevronDown;
  return (
    <button
      onClick={e => { e.stopPropagation(); onSort(col); }}
      className="p-0.5 rounded transition-colors"
      style={{
        color: active ? "var(--brand-text)" : "var(--text-4)",
        background: active ? "var(--brand-bg)" : "transparent",
        border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center",
      }}
    >
      <Icon size={10} />
    </button>
  );
}

export function ActionBtn({ icon: Icon, label, color, onClick, loading, disabled }) {
  return (
    <button onClick={onClick} disabled={loading || disabled}
      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border-md)", color: color || "var(--text-2)" }}>
      {loading ? <Loader2 size={12} className="animate-spin" /> : <Icon size={12} />} {label}
    </button>
  );
}

// ── Toolbar Filter Dropdown (popup button like the date selector) ─────────────

function FilterDropdown({ icon: Icon, label, active, display, children }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    function onOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm transition-colors"
        style={{
          background: "var(--bg-card)",
          border: `1px solid ${open || active ? "var(--brand)" : "var(--border-md)"}`,
          color: active ? "var(--text-1)" : "var(--text-3)",
        }}
      >
        <Icon size={13} style={{ color: "var(--text-4)", flexShrink: 0 }} />
        <span className="text-sm whitespace-nowrap">{active && display ? display : label}</span>
        <ChevronDown
          size={13}
          style={{
            color: "var(--text-4)", flexShrink: 0, marginLeft: 2,
            transform: open ? "rotate(180deg)" : "none",
            transition: "transform 0.15s",
          }}
        />
      </button>

      {open && (
        <div
          className="absolute top-full left-0 mt-1.5 z-50 rounded-xl overflow-hidden"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-md)",
            boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
            minWidth: "max(100%, 230px)",
            maxHeight: 280,
            overflowY: "auto",
          }}
        >
          {typeof children === "function" ? children({ close: () => setOpen(false) }) : children}
        </div>
      )}
    </div>
  );
}

// Multi-select option list for FilterDropdown — full-width rows like SupervisorSelect
function DropdownOpts({ opts, sel, onChange, render }) {
  const { t } = useLang();
  return (
    <>
      {sel.length > 0 && (
        <button
          onClick={() => onChange([])}
          className="w-full text-left px-3 py-2.5 text-xs flex items-center gap-2 border-b"
          style={{ color: "var(--text-4)", borderColor: "var(--border)" }}
        >
          <X size={11} /> {t("staff.clearAll")}
        </button>
      )}
      {opts.length === 0 && (
        <p className="text-sm text-center py-3 px-3" style={{ color: "var(--text-4)" }}>{t("staff.noOptionsShort")}</p>
      )}
      {opts.map(o => {
        const active = sel.includes(o);
        return (
          <button
            key={o}
            onClick={() => onChange(active ? sel.filter(v => v !== o) : [...sel, o])}
            className="w-full text-left px-3 py-2.5 text-sm flex items-center justify-between gap-3 transition-colors"
            style={{
              background: active ? "var(--brand-bg)" : "transparent",
              color: active ? "var(--brand-text)" : "var(--text-2)",
            }}
            onMouseEnter={e => { if (!active) e.currentTarget.style.background = "var(--bg-inner)"; }}
            onMouseLeave={e => { if (!active) e.currentTarget.style.background = "transparent"; }}
          >
            <span className="truncate">{render ? render(o) : (o || "—")}</span>
            {active && <Check size={13} style={{ flexShrink: 0 }} />}
          </button>
        );
      })}
    </>
  );
}

// Single-select status list for FilterDropdown — same row style
function DropdownStatus({ value, onChange }) {
  const { t } = useLang();
  const opts = [["all", t("staff.all")], ["pending", t("staff.pending")], ["yes", t("staff.yes")], ["no", t("staff.rejected")]];
  return (
    <>
      {opts.map(([v, lbl]) => {
        const active = value === v;
        return (
          <button
            key={v}
            onClick={() => onChange(v)}
            className="w-full text-left px-3 py-2.5 text-sm flex items-center justify-between gap-3 transition-colors"
            style={{
              background: active ? "var(--brand-bg)" : "transparent",
              color: active ? "var(--brand-text)" : "var(--text-2)",
            }}
            onMouseEnter={e => { if (!active) e.currentTarget.style.background = "var(--bg-inner)"; }}
            onMouseLeave={e => { if (!active) e.currentTarget.style.background = "transparent"; }}
          >
            <span className="truncate">{lbl}</span>
            {active && <Check size={13} style={{ flexShrink: 0 }} />}
          </button>
        );
      })}
    </>
  );
}

// ── Custom Supervisor Select ──────────────────────────────────────────────────

// `cells` (optional) appends a «Yacheykalar» section under the supervisors —
// the cells that carry rows in the by-cell attendance import on the open date.
// Picking one calls onCellChange with the option; cellValue marks the current
// pick and takes over the trigger label (a cell and a unit are never both
// selected — the parent clears one when the other is chosen).
export function SupervisorSelect({ value, onChange, supervisors, cells = [], cellValue = null, onCellChange }) {
  const { t } = useLang();
  const { tl } = useTranslit();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    function onOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const selected = cellValue ? null : supervisors.find(s => s.manager_id === value);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(o => !o)}
        className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm transition-colors"
        style={{
          background: "var(--bg-card)",
          border: `1px solid ${open ? "var(--brand)" : "var(--border-md)"}`,
          color: selected || cellValue ? "var(--text-1)" : "var(--text-3)",
          minWidth: 210,
        }}
      >
        {cellValue
          ? <LayoutGrid size={13} style={{ color: "var(--text-4)", flexShrink: 0 }} />
          : <Users size={13} style={{ color: "var(--text-4)", flexShrink: 0 }} />}
        <span className="flex-1 text-left truncate text-sm">
          {cellValue
            ? (cellValue.code || "—") + (cellValue.name ? ` · ${cellValue.name}` : "")
            : selected ? `${tl(selected.full_name)} (S${selected.shift})` : t("staff.selectSupervisor")}
        </span>
        <ChevronDown
          size={13}
          style={{
            color: "var(--text-4)", flexShrink: 0,
            transform: open ? "rotate(180deg)" : "none",
            transition: "transform 0.15s",
          }}
        />
      </button>

      {open && (
        <div
          className="absolute top-full left-0 mt-1.5 z-50 rounded-xl overflow-hidden"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-md)",
            boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
            minWidth: "100%",
            maxHeight: 280,
            overflowY: "auto",
          }}
        >
          <button
            onClick={() => { onChange(null); onCellChange?.(null); setOpen(false); }}
            className="w-full text-left px-3 py-2.5 text-xs flex items-center gap-2 border-b"
            style={{ color: "var(--text-4)", borderColor: "var(--border)" }}
          >
            <X size={11} /> {t("staff.clearSelection")}
          </button>
          {supervisors.map(s => {
            const active = !cellValue && s.manager_id === value;
            return (
              <button
                key={s.manager_id}
                onClick={() => { onChange(s.manager_id); setOpen(false); }}
                className="w-full text-left px-3 py-2.5 text-sm flex items-center justify-between gap-3 transition-colors"
                style={{
                  background: active ? "var(--brand-bg)" : "transparent",
                  color: active ? "var(--brand-text)" : "var(--text-2)",
                }}
                onMouseEnter={e => { if (!active) e.currentTarget.style.background = "var(--bg-inner)"; }}
                onMouseLeave={e => { if (!active) e.currentTarget.style.background = "transparent"; }}
              >
                <span className="truncate">{tl(s.full_name)}</span>
                <span
                  className="text-[10px] px-1.5 py-0.5 rounded-full font-medium flex-shrink-0"
                  style={{
                    background: active ? "rgba(255,255,255,0.2)" : "var(--bg-inner)",
                    color: active ? "var(--brand-text)" : "var(--text-4)",
                  }}
                >
                  S{s.shift}
                </span>
              </button>
            );
          })}

          {/* Cells with rows in the by-cell import on the open date */}
          {cells.length > 0 && onCellChange && (
            <>
              <div
                className="px-3 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider border-t"
                style={{ color: "var(--text-4)", borderColor: "var(--border)" }}
              >
                {t("staff.cellsSection")}
              </div>
              {cells.map(c => {
                const active = cellValue?.key === c.key;
                return (
                  <button
                    key={c.key}
                    onClick={() => { onCellChange(c); setOpen(false); }}
                    className="w-full text-left px-3 py-2.5 text-sm flex items-center justify-between gap-3 transition-colors"
                    style={{
                      background: active ? "var(--brand-bg)" : "transparent",
                      color: active ? "var(--brand-text)" : "var(--text-2)",
                    }}
                    onMouseEnter={e => { if (!active) e.currentTarget.style.background = "var(--bg-inner)"; }}
                    onMouseLeave={e => { if (!active) e.currentTarget.style.background = "transparent"; }}
                  >
                    <span className="truncate">
                      <span className="font-mono">{c.code || "—"}</span>
                      {c.name && (
                        <span className="ml-1.5" style={{ color: active ? "var(--brand-text)" : "var(--text-4)" }}>
                          {c.name}
                        </span>
                      )}
                      {c.unmatched ? " ⚠" : ""}
                    </span>
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded-full font-medium tabular-nums flex-shrink-0"
                      style={{
                        background: active ? "rgba(255,255,255,0.2)" : "var(--bg-inner)",
                        color: active ? "var(--brand-text)" : "var(--text-4)",
                      }}
                    >
                      {c.count}
                    </span>
                  </button>
                );
              })}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ── Custom Date Picker ────────────────────────────────────────────────────────
// Month names + weekday labels are localized via the i18n keys cal.m0..cal.m11
// and cal.d0..cal.d6 (Monday-first); see frontend/src/i18n/translations.js.

const WEEKDAY_INDEXES = [0, 1, 2, 3, 4, 5, 6];   // Mon..Sun → cal.d0..cal.d6

function DatePicker({ value, onChange, availableDates, placeholder }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  // When restricted to available dates, default the view to the latest one
  const latestAvailable = availableDates && availableDates.size
    ? [...availableDates].sort().pop()
    : null;
  const [view, setView]   = useState(() => {
    const base = value || latestAvailable;
    const d = base ? new Date(base + "T00:00:00") : new Date();
    return { year: d.getFullYear(), month: d.getMonth() };
  });
  const ref = useRef(null);

  useEffect(() => {
    function onOutside(e) {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  useEffect(() => {
    if (value) {
      const d = new Date(value + "T00:00:00");
      setView({ year: d.getFullYear(), month: d.getMonth() });
    }
  }, [value]);

  const selected = value ? new Date(value + "T00:00:00") : null;
  const todayRaw  = new Date(); todayRaw.setHours(0,0,0,0);

  const { year, month } = view;

  function prevMonth() { setView(month === 0 ? { year: year - 1, month: 11 } : { year, month: month - 1 }); }
  function nextMonth() { setView(month === 11 ? { year: year + 1, month: 0  } : { year, month: month + 1 }); }

  function sameDay(a, b) {
    return a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }

  function toISO(d) {
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  }

  // Build 6-row grid (Mon-start)
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth  = new Date(year, month + 1, 0).getDate();
  const daysInPrev   = new Date(year, month, 0).getDate();

  const cells = [];
  for (let i = firstWeekday - 1; i >= 0; i--)
    cells.push({ day: daysInPrev - i, cur: false, date: new Date(year, month - 1, daysInPrev - i) });
  for (let d = 1; d <= daysInMonth; d++)
    cells.push({ day: d, cur: true, date: new Date(year, month, d) });
  for (let d = 1; cells.length < 42; d++)
    cells.push({ day: d, cur: false, date: new Date(year, month + 1, d) });

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => {
          if (!open) {
            const base = value || latestAvailable;
            if (base) {
              const d = new Date(base + "T00:00:00");
              setView({ year: d.getFullYear(), month: d.getMonth() });
            }
          }
          setOpen(o => !o);
        }}
        className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm transition-colors"
        style={{
          background: "var(--bg-card)",
          border: `1px solid ${open ? "var(--brand)" : "var(--border-md)"}`,
          color: value ? "var(--text-1)" : "var(--text-3)",
        }}
      >
        <Calendar size={13} style={{ color: "var(--text-4)", flexShrink: 0 }} />
        <span className="font-mono text-sm tracking-wide">
          {value ? fmtDateLabel(value) : (placeholder || t("staff.selectDate"))}
        </span>
        <ChevronDown
          size={13}
          style={{
            color: "var(--text-4)", flexShrink: 0, marginLeft: 2,
            transform: open ? "rotate(180deg)" : "none",
            transition: "transform 0.15s",
          }}
        />
      </button>

      {open && (
        <div
          className="absolute top-full left-0 mt-1.5 z-50 rounded-xl p-3"
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-md)",
            boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
            width: 272,
          }}
        >
          {/* Month nav */}
          <div className="flex items-center justify-between mb-3">
            <button onClick={prevMonth} className="p-1.5 rounded-lg transition-colors"
              style={{ color: "var(--text-3)" }}
              onMouseEnter={e => e.currentTarget.style.background = "var(--bg-inner)"}
              onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
              <ChevronLeft size={14} />
            </button>
            <span className="text-sm font-semibold" style={{ color: "var(--text-1)" }}>
              {t(`cal.m${month}`)} {year}
            </span>
            <button onClick={nextMonth} className="p-1.5 rounded-lg transition-colors"
              style={{ color: "var(--text-3)" }}
              onMouseEnter={e => e.currentTarget.style.background = "var(--bg-inner)"}
              onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
              <ChevronRight size={14} />
            </button>
          </div>

          {/* Day labels */}
          <div className="grid grid-cols-7 mb-1">
            {WEEKDAY_INDEXES.map((i) => (
              <div key={i} className="text-center text-[10px] font-medium py-1" style={{ color: "var(--text-4)" }}>
                {t(`cal.d${i}`)}
              </div>
            ))}
          </div>

          {/* Day grid */}
          <div className="grid grid-cols-7 gap-y-0.5">
            {cells.map((cell, i) => {
              const isSel      = sameDay(cell.date, selected);
              const isToday    = sameDay(cell.date, todayRaw);
              const selectable = !availableDates || availableDates.has(toISO(cell.date));
              return (
                <button
                  key={i}
                  disabled={!selectable}
                  onClick={() => { onChange(toISO(cell.date)); setOpen(false); }}
                  className="aspect-square flex items-center justify-center rounded-lg text-xs font-medium transition-colors"
                  style={{
                    background: isSel ? "var(--brand)" : "transparent",
                    color: isSel ? "#fff"
                      : isToday ? "var(--brand-text)"
                      : cell.cur ? "var(--text-2)"
                      : "var(--text-4)",
                    outline: isToday && !isSel ? "1.5px solid var(--brand)" : "none",
                    outlineOffset: -2,
                    opacity: !selectable ? 0.22 : cell.cur ? 1 : 0.45,
                    cursor: selectable ? "pointer" : "default",
                  }}
                  onMouseEnter={e => { if (!isSel && selectable) e.currentTarget.style.background = "var(--bg-inner)"; }}
                  onMouseLeave={e => { if (!isSel) e.currentTarget.style.background = "transparent"; }}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {/* Clear */}
          {value && (
            <button
              onClick={() => { onChange(""); setOpen(false); }}
              className="mt-2.5 w-full py-1.5 rounded-lg text-xs transition-colors"
              style={{ color: "var(--text-4)", border: "1px solid var(--border)" }}
              onMouseEnter={e => e.currentTarget.style.background = "var(--bg-inner)"}
              onMouseLeave={e => e.currentTarget.style.background = "transparent"}
            >
              {t("staff.clearDate")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ── Approvals Calendar (Staff tab) ────────────────────────────────────────────

function pad2(n) { return String(n).padStart(2, "0"); }
function monthIso(year, month, day) { return `${year}-${pad2(month + 1)}-${pad2(day)}`; }

function buildMonthCells(year, month) {
  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7; // Mon=0
  const dim = new Date(year, month + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= dim; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function ApprovalsCalendar({ role, supervisors, liveFrom = null, ownUnit = null }) {
  const isPhone = useIsMobile();
  const S = useStaffApi();
  const qc = useQueryClient();
  const { auth } = useAuth();
  const { t } = useLang();
  const isAdmin = role === "admin";
  // Closing any unit's day: an admin or a page admin grant.
  const staffAdmin = useStaffAdmin(role);
  // Re-opening a closed day is grantable; picking somebody else's unit needs
  // the wider "all" scope, since an own-scoped grantee only has their own.
  const { can, canAll } = useCapabilities();
  const canReopen = isAdmin || can(CAP.DAY_REOPEN);
  const crossUnit = staffAdmin || canAll(CAP.DAY_REOPEN);

  const [selManagerId, setSelManagerId] = usePersistentState(S.pk("staff_approvals_manager_id"), null);
  // `ownUnit`: a brigadir's own unit — the one «Smena 1 / Smena 2» picked
  // when she has a unit on each shift.
  const effManagerId = crossUnit ? selManagerId : (ownUnit ?? auth?.role_id);
  // A remembered pick the picker no longer offers (an off-загрузка unit) is dropped.
  useEffect(() => {
    if (supervisors.length && selManagerId != null
        && !supervisors.some(s => s.manager_id === selManagerId)) setSelManagerId(null);
  }, [supervisors, selManagerId]); // eslint-disable-line react-hooks/exhaustive-deps

  const now = new Date();
  const [view, setView] = usePersistentState(S.pk("staff_approvals_month"), { year: now.getFullYear(), month: now.getMonth() });
  const todayIso = monthIso(now.getFullYear(), now.getMonth(), now.getDate());

  const { data, isLoading } = useQuery({
    queryKey: S.qk("staff-approvals-calendar", effManagerId, view.year, view.month),
    queryFn: () => api.get(`${S.base}/approvals/calendar`, {
      params: { manager_id: effManagerId, year: view.year, month: view.month + 1 },
    }).then(r => r.data),
    enabled: !!effManagerId,
  });
  // /staff: a day from `liveFrom` on is a LIVE day — open from its first read,
  // closed by the live close (which also writes the file ladder's closure) —
  // so those days are read off the live calendar.
  const isLiveDay = (iso) => S.live || (!!liveFrom && !!iso && iso >= liveFrom);
  const monthLast = monthIso(view.year, view.month, new Date(view.year, view.month + 1, 0).getDate());
  const wantLive = !S.live && !!liveFrom && monthLast >= liveFrom;
  const { data: liveCal } = useQuery({
    queryKey: TODAY_STAFF_API.qk("staff-approvals-calendar", effManagerId, view.year, view.month),
    queryFn: () => api.get(`${TODAY_STAFF_API.base}/approvals/calendar`, {
      params: { manager_id: effManagerId, year: view.year, month: view.month + 1 },
    }).then(r => r.data),
    enabled: !!effManagerId && wantLive,
  });
  const days = useMemo(() => {
    if (!wantLive) return data?.days || {};
    const out = {};
    for (const [iso, v] of Object.entries(data?.days || {})) if (iso < liveFrom) out[iso] = v;
    for (const [iso, v] of Object.entries(liveCal?.days || {})) if (iso >= liveFrom) out[iso] = v;
    return out;
  }, [data, liveCal, wantLive, liveFrom]);
  // The live close is armed only once its own check says it may go ahead
  // (the dialog's own query — `LiveCloseCheck` draws the same cache entry).

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: S.qk("staff-approvals-calendar") });
    // A close rejects the day's drafts (`_reject_drafts_at_close`).
    qc.invalidateQueries({ queryKey: S.qk("staff-documents") });
    qc.invalidateQueries({ queryKey: S.qk("staff-documents-pending-count") });
    qc.invalidateQueries({ queryKey: S.qk("approved-cells") });
    qc.invalidateQueries({ queryKey: S.qk("daily-approval") });
    qc.invalidateQueries({ queryKey: TODAY_STAFF_API.qk("staff-approvals-calendar") });
    qc.invalidateQueries({ queryKey: TODAY_STAFF_API.qk("daily-approval") });
    qc.invalidateQueries({ queryKey: TODAY_STAFF_API.qk("staff-attendance") });
  };
  // Telegram's iOS WebView silently suppresses window.confirm, so a
  // confirm-gated calendar day did nothing at all on the primary device. Both
  // decisions go through ConfirmDialog, which also keeps a refusal on screen.
  // A close is never refused over a leader's ojidaniya any more (they count on
  // save since 2026-08-22) — the dialog ASKS about them instead, below.
  const [ask, setAsk] = useState(null);   // {kind: "close"|"reopen", iso} | null
  const liveCheck = useLiveCloseCheck(effManagerId, ask?.iso,
    ask?.kind === "close" && (S.live || (!!liveFrom && !!ask?.iso && ask.iso >= liveFrom)));
  const [askErr, setAskErr] = useState("");
  const closeMut = useMutation({
    mutationFn: (date) => api.post(`${S.base}/daily/close`, { manager_id: effManagerId, date }),
    onSuccess: () => { setAsk(null); setAskErr(""); invalidate(); },
    // Never "" — an empty error renders nothing and the dialog just sits there.
    onError: (e) => {
      const d = e?.response?.data?.detail;
      setAskErr((typeof d === "string" && d) || t("staff.saveFailed"));
    },
  });
  const reopenMut = useMutation({
    mutationFn: (date) => api.post(`${S.base}/approvals/reopen`, { manager_id: effManagerId, date }),
    onSuccess: () => { setAsk(null); setAskErr(""); invalidate(); },
    // Never "" — an empty error renders nothing and the dialog just sits there.
    onError: (e) => setAskErr(String(e?.response?.data?.detail || t("staff.saveFailed"))),
  });

  const cells = buildMonthCells(view.year, view.month);
  const prevMonth = () => setView(v => v.month === 0 ? { year: v.year - 1, month: 11 } : { year: v.year, month: v.month - 1 });
  const nextMonth = () => setView(v => v.month === 11 ? { year: v.year + 1, month: 0 } : { year: v.year, month: v.month + 1 });

  function onDayClick(iso, status) {
    if (!effManagerId || iso > todayIso) return;
    if (status === "open" && (role === "supervisor" || staffAdmin)) {
      // Closing is final for the supervisor — confirm first
      setAskErr(""); setAsk({ kind: "close", iso });
    } else if ((status === "closed" || status === "confirmed") && canReopen) {
      setAskErr(""); setAsk({ kind: "reopen", iso });
    }
  }

  // "closed" and "confirmed" look identical (green) — admin tells them apart by
  // the unprocessed requests still sitting in the Requests tab.
  const GREEN = { background: "#22c55e22", color: "#16a34a", border: "1px solid #22c55e55" };
  const STATUS_STYLE = {
    confirmed: GREEN,
    closed:    GREEN,
    open:      { background: "#f59e0b22", color: "#d97706", border: "1px solid #f59e0b55" },
    empty:     { background: "var(--bg-inner)", color: "var(--text-4)", border: "1px solid var(--border)" },
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {crossUnit && (
          <SupervisorSelect value={selManagerId} onChange={setSelManagerId} supervisors={supervisors} />
        )}
        <div className="flex items-center gap-1 ml-auto">
          <button onClick={prevMonth} aria-label={t("staff.m.prevMonth")}
            className="p-1.5 rounded-lg max-sm:p-0 max-sm:w-[38px] max-sm:h-[38px] max-sm:flex max-sm:items-center max-sm:justify-center"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border-md)", color: "var(--text-3)" }}>
            <ChevronLeft size={15} aria-hidden="true" />
          </button>
          <div className="text-sm font-semibold px-2 min-w-[140px] text-center" style={{ color: "var(--text-1)" }}>
            {t(`cal.m${view.month}`)} {view.year}
          </div>
          <button onClick={nextMonth} aria-label={t("staff.m.nextMonth")}
            className="p-1.5 rounded-lg max-sm:p-0 max-sm:w-[38px] max-sm:h-[38px] max-sm:flex max-sm:items-center max-sm:justify-center"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border-md)", color: "var(--text-3)" }}>
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-[11px]" style={{ color: "var(--text-3)" }}>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm" style={{ background: "#22c55e" }} /> {t("staff.apprConfirmed")}</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm" style={{ background: "#f59e0b" }} /> {t("staff.apprOpen")}</span>
        <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm" style={{ background: "var(--text-4)" }} /> {t("staff.apprNoData")}</span>
      </div>

      {!effManagerId ? (
        <div className="py-16 text-center text-sm" style={{ color: "var(--text-4)" }}>
          {t("staff.apprSelectSup")}
        </div>
      ) : (
        <div className="rounded-xl p-4" style={{ background: "var(--bg-card)", border: "1px solid var(--border-md)" }}>
          <div className="grid grid-cols-7 gap-1.5 mb-1.5">
            {WEEKDAY_INDEXES.map((i) => (
              <div key={i} className="text-center text-[10px] font-semibold uppercase max-sm:text-[11px]" style={{ color: isPhone ? "var(--text-3)" : "var(--text-4)" }}>{t(`cal.d${i}`)}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1.5">
            {cells.map((d, i) => {
              if (d === null) return <div key={`e-${i}`} />;
              const iso = monthIso(view.year, view.month, d);
              const info = days[iso];
              const status = info?.status || "empty";
              const future = iso > todayIso;
              const clickable = !future && (
                (status === "open" && (role === "supervisor" || staffAdmin)) ||
                ((status === "closed" || status === "confirmed") && canReopen)
              );
              const title = (status === "confirmed" || status === "closed")
                ? `${t("staff.apprClosedByPrefix")}${info?.closed_by ? ` ${info.closed_by}` : ""}${canReopen ? ` · ${t("staff.apprClickReopen")}` : ""}`
                : status === "open"   ? (clickable ? `${t("staff.apprOpen")} · ${t("staff.apprClickClose")}` : t("staff.apprOpen"))
                : t("staff.apprNoData");
              return (
                <button
                  key={iso}
                  data-day-iso={iso}
                  disabled={!clickable}
                  onClick={() => onDayClick(iso, status)}
                  title={title}
                  className="aspect-square rounded-lg flex flex-col items-center justify-center text-sm font-medium transition-transform"
                  style={{
                    ...STATUS_STYLE[status],
                    opacity: future ? 0.4 : 1,
                    cursor: clickable ? "pointer" : "default",
                  }}
                  onMouseEnter={e => { if (clickable) e.currentTarget.style.transform = "scale(1.05)"; }}
                  onMouseLeave={e => { e.currentTarget.style.transform = "none"; }}
                >
                  <span>{d}</span>
                  {(status === "confirmed" || status === "closed") && <Check size={11} />}
                  {status === "open" && <span style={{ fontSize: 8 }}>●</span>}
                </button>
              );
            })}
          </div>
          {(isLoading || closeMut.isPending || reopenMut.isPending) && (
            <div className="flex justify-center mt-3"><Loader2 size={16} className="animate-spin" style={{ color: "var(--text-4)" }} /></div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={!!ask}
        onCancel={() => { setAskErr(""); setAsk(null); }}
        onConfirm={() => (ask?.kind === "close" ? closeMut : reopenMut).mutate(ask.iso)}
        title={t(ask?.kind === "close" ? "daily.closeDay" : "daily.reopenDay")
          + (isLiveDay(ask?.iso) && ask?.iso ? ` · ${ask.iso.split("-").reverse().join(".")}` : "")}
        // The close carries the «leaders entered N ojidaniya today» line — a
        // question, never a gate. Mounted with the dialog, so the day-summary
        // is fetched for the one day being closed, not for the whole month.
        message={ask?.kind === "close" ? (<>
          {t(isLiveDay(ask.iso) ? "staffClose.confirm" : "staff.apprCloseConfirm")}
          <CloseDayIdleNote managerId={effManagerId} date={ask.iso} />
          {isLiveDay(ask.iso) && (
            <LiveCloseCheck managerId={effManagerId} date={ask.iso}
              canFix={staffAdmin || role === "supervisor"} />
          )}
        </>) : t(isLiveDay(ask?.iso) ? "staffClose.reopenConfirm" : "staff.apprReopenConfirm")}
        confirmDisabled={ask?.kind === "close" && isLiveDay(ask?.iso) && liveCheck.data?.closable !== true}
        confirmLabel={t(ask?.kind === "close" ? "daily.closeDay" : "daily.reopenDay")}
        cancelLabel={t("daily.cancel")}
        loading={closeMut.isPending || reopenMut.isPending}
        error={askErr || null}
      />

      <div className="pb-16" />
    </div>
  );
}

// /staff: the requests the OTHER register still has waiting, named over the
// register on screen, with the way to a day that shows them. On a live day it
// is the FILE register (the days before the switch): the button opens the
// newest of their days that is a FILE day — a file request dated on a live day
// (filed before the floor reached it) is shown by any file day, the file list
// not being day-scoped, so the day before the floor stands in for it. On a
// file day it is the LIVE register: the newest live day among them.
function OlderRequestsLine({ docs, onOpen, liveFrom, live = false }) {
  const { t } = useLang();
  const dates = docs.map((d) => d.date).filter(Boolean).sort();
  let target = dates.pop() || null;
  if (!live && liveFrom && (!target || target >= liveFrom)) {
    const before = dates.concat(target ? [target] : []).filter((d) => d < liveFrom).pop();
    target = before || dayBefore(liveFrom);
  }
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 px-3 py-2 rounded-xl text-xs"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-2)" }}>
      <span>{fillT(t(live ? "staffClose.livePending" : "staffClose.olderPending"), { n: docs.length })}</span>
      {target && (
        <Button size="sm" variant="secondary" onClick={() => onOpen(target)} className="max-sm:min-h-[38px]">
          {fillT(t("staffClose.olderOpen"), { date: target.split("-").reverse().join(".") })}
        </Button>
      )}
    </div>
  );
}

function dayBefore(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// ── Main Page ─────────────────────────────────────────────────────────────────

// A notification's link onto this page — ?tab= (workers · requests · cells ·
// approvals), plus ?unit= and ?date= for a day it is about. Written into the
// page's own persisted keys, so the page opens ON that view rather than on the
// one it remembered.
const STAFF_TABS = ["workers", "requests", "cells", "approvals"];
function readStaffLink(q) {
  const out = {};
  const tab = q.get("tab");
  if (STAFF_TABS.includes(tab)) out.staff_tab = tab;
  const date = dayParam(q, "date");
  if (date) out.staff_selected_date = date;
  const unit = q.get("unit");
  if (/^\d+$/.test(unit || "")) out.staff_selected_manager_id = Number(unit);
  return Object.keys(out).length ? out : null;
}
// THE «Verifix to'g'irlash» page. A day from `live_day.LIVE_FROM` on is read
// live (`TODAY_STAFF_API`, the operator's rulings of 2026-10-06), every earlier
// day keeps the file flow it was filed under — so the data source `S` is
// chosen per selected day below, while every remembered key, the unit list
// and the page itself stay /staff's (`B`). The lab page that read every day
// live, /staff-live, was retired on 2026-10-06; its route redirects here.
export default function Staff() {
  const B = STAFF_API;
  const isPhone = useIsMobile();
  const { auth } = useAuth();
  const { t, lang } = useLang();
  const { tl } = useTranslit();
  const qc = useQueryClient();
  const role = auth?.role;
  // Deleting rows outright rather than filing a delete request: admins always,
  // plus anyone granted staff.attendance.delete. The backend re-checks both the
  // grant and its scope, so this only decides which modal wording appears.
  const { can, seesAllOn } = useCapabilities();
  const canDeleteRowsDirectly = role === "admin" || can(CAP.ATTENDANCE_DELETE);
  // A personal page grant at "all" on Xodimlar / Kunlik (both read the same
  // endpoints, so either counts) turns a supervisor into a manager-style
  // viewer: the supervisor picker appears and their unit stops being a pin.
  // It widens READING only — creating documents stays their own unit's job.
  const seesAllUnits = seesAllOn("staff") || seesAllOn("daily");
  // A page admin grant does what an admin does here: files and places for the
  // unit on screen, closes its day, withdraws or edits anybody's drafts.
  const staffAdmin = useStaffAdmin(role);

  // Before the persisted state below: a link writes it first.
  useUrlScope(readStaffLink);
  const [rawTab, setTab] = usePersistentState(B.pk("staff_tab"), role === "shift-manager" ? "requests" : "workers");
  // Persisted so the date + supervisor stay selected after navigating away and
  // back (separate keys from the Daily page — each page remembers its own).
  const [storedDate, setSelectedDate] = usePersistentState(B.pk("staff_selected_date"), "");
  const [selectedManagerId, setSelectedManagerId] = usePersistentState(B.pk("staff_selected_manager_id"), null);
  // Live: the page opens on the unit's CURRENT shift-day — never a day
  // remembered from an earlier visit (a live page reopened tomorrow showing
  // today is a page showing yesterday) — unless a link named one. `autoDay`
  // holds until the reader picks a day; while it holds, switching units
  // follows each unit's own shift-day (a night unit's is yesterday's date
  // until its next shift opens), which only the server can say.
  // /staff: the same, from the first live day on (`liveUI` below) — until a
  // unit's day is live the page keeps its remembered date and its picker.
  const [autoDay, setAutoDay] = useState(() => !new URLSearchParams(window.location.search).get("date"));
  // …and a link followed while this page is ALREADY open: the route is not
  // keyed, so useUrlScope (mount-only) would never see it.
  const staffLoc = useLocation();
  const staffNav = useNavigate();
  useEffect(() => {
    const v = readStaffLink(new URLSearchParams(staffLoc.search));
    if (!v) return;
    if (v.staff_tab) setTab(v.staff_tab);
    if (v.staff_selected_date) {
      setSelectedDate(v.staff_selected_date);
      setAutoDay(false);
    }
    if (v.staff_selected_manager_id != null) setSelectedManagerId(v.staff_selected_manager_id);
    staffNav({ pathname: staffLoc.pathname }, { replace: true });
  }, [staffLoc.search, staffLoc.pathname, staffNav, setTab, setSelectedDate, setSelectedManagerId]);
  const [docCreate, setDocCreate] = useState(null);   // {mode:"create"} | {mode:"edit", doc}

  // ── Delete modal state ────────────────────────────────────────────────────
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  // What a deletion did: removed (success — never red, which reads as a
  // failure) or sent for approval (info).
  const deleteToast = useToast();

  // Admins and shift-managers pick a supervisor to view. The backend scopes the
  // list to the shift-manager's own shift (admins see everyone). A top-manager
  // pinned to one plant (`factory_scope.PLANT_BOUND_ROLES`) picks too, among
  // that plant's units — the server lists no others, whatever their grant says.
  const { locked: plantLocked } = useFactory();
  const isManagerView = role === "admin" || role === "shift-manager" || seesAllUnits
    || (role === "top-manager" && plantLocked);

  const { data: allSupervisors = [] } = useQuery({
    queryKey: B.qk("staff-supervisors"),
    queryFn: () => api.get(`${B.base}/supervisors`).then(r => r.data),
    enabled: isManagerView,
    staleTime: 120_000,
  });
  // A unit whose загрузка is switched off (`zagruzka_on`) is not offered here
  // (the operator, 2026-11-26) — the viewer's own unit excepted.
  const supervisors = useMemo(
    () => allSupervisors.filter(s => s.zagruzka_on !== false || s.manager_id === auth?.role_id),
    [allSupervisors, auth?.role_id]);
  useEffect(() => {
    if (supervisors.length && selectedManagerId != null
        && !supervisors.some(s => s.manager_id === selectedManagerId)) setSelectedManagerId(null);
  }, [supervisors, selectedManagerId]); // eslint-disable-line react-hooks/exhaustive-deps
  // How many of this unit's workers still have no cell — the number the day
  // close will REFUSE on. It rides the day-state endpoint the close itself
  // consults (`needs_cell`), so the badge and the refusal can never disagree.
  // A brigadir with a unit on EACH shift (backend `unit_twins` — Artikova
  // Masuda, 2026-12-18): «Smena 1 / Smena 2» beside the tabs picks which of her
  // units the page works on. The pick stands in for her own unit everywhere
  // below and rides on every live request (utils/actingUnit.js) — set here,
  // during the render, so no child asks for data before it is in place. A
  // remembered pick is used at once (the server checks it on every request)
  // and dropped when the server no longer names it among her units.
  const { data: twinData } = useQuery({
    queryKey: ["staff-twins", auth?.role_id],
    queryFn: () => api.get("/api/staff-live/twins").then(r => r.data),
    enabled: role === "supervisor",
    staleTime: 10 * 60_000,
  });
  const twinUnits = twinData?.units ?? [];
  const [twinPick, setTwinPick] = usePersistentState(B.pk("staff_twin_unit"), null);
  const ownUnit = role === "supervisor" && twinPick != null && twinPick !== auth?.role_id
    && (twinData === undefined || twinUnits.some(u => u.id === twinPick))
    ? twinPick : auth?.role_id;
  const actingId = role === "supervisor" && ownUnit !== auth?.role_id ? ownUnit : null;
  setActingUnit(actingId);
  useLayoutEffect(() => {
    setActingUnit(actingId);
    return () => setActingUnit(null);
  }, [actingId]);
  const supervisorManagerIdEarly = role === "supervisor"
    ? (seesAllUnits ? (selectedManagerId ?? ownUnit) : ownUnit)
    : selectedManagerId;
  // From which shift-day the live source answers, and the plant's date —
  // asked once; until it answers (or if it fails) the page is the file page it
  // always was.
  const { data: liveFloor, isError: liveFloorErr } = useQuery({
    queryKey: ["staff-live-from"],
    queryFn: () => api.get("/api/staff-live/live-from").then(r => r.data),
    // Short: a page loaded while a deploy swaps the backend copies may get the
    // old copy's answer, and the floor (and the plant's date) must not stay
    // stale for half an hour behind it.
    staleTime: 60_000,
    retry: 1,
  });
  const liveFrom = liveFloor?.live_from || null;
  // The live source is in force on the plant's clock — only then is a unit's
  // own shift-day asked for (a night unit's «today» is yesterday's date until
  // its next shift opens, which only the server can say). Until it answers the
  // page has NO day, so nothing that depends on one is asked; it is asked
  // again when the next shift-day opens (`next_in_s`), not polled.
  const liveForce = !!liveFrom && !!liveFloor?.today && liveFloor.today >= liveFrom;
  // Asked AT ONCE, beside the floor above, not after it (2026-10-24): it reads
  // no Verifix data and answers for any unit, so waiting for the floor first
  // only put one more network round trip in a row before the day's table.
  // Whether its answer is USED still waits on the floor (`liveUI` below).
  const { data: liveToday, error: todayError, refetch: refetchToday } = useQuery({
    queryKey: TODAY_STAFF_API.qk("staff-today", supervisorManagerIdEarly),
    queryFn: () => api.get(`${TODAY_STAFF_API.base}/today`, { params: { manager_id: supervisorManagerIdEarly } }).then(r => r.data),
    enabled: !!supervisorManagerIdEarly,
    staleTime: 60_000,
    retry: 1,
    refetchInterval: (q) => {
      const n = q.state.data?.next_in_s;
      return n != null ? Math.min(n + 5, 6 * 3600) * 1000 : false;
    },
  });
  const todayIso = liveToday?.manager_id === supervisorManagerIdEarly ? liveToday.date : null;
  // THE day the page opens on. With no unit picked — an admin or a
  // shift-manager before they choose a brigadir — the unit's own shift-day
  // cannot be asked (`/today` answers 400 without one), so it is the PLANT's
  // own date, which the floor already named (2026-10-26). Without it the page
  // fell back to the date it remembered, which is a FILE day for everybody who
  // has not opened /staff since the switch, and then read the whole page — the
  // Requests tab included — off the file register: its newest rows predate
  // `LIVE_FROM`, so a shift-manager with 7 live drafts waiting saw 05.10's
  // approved ones under a badge counting 7, and the drafts only as the notice
  // line. The night-shift caveat that makes the page WAIT for a unit's own day
  // cannot apply where there is no unit to be on a night shift.
  const dayIso = todayIso
    || (liveForce && !supervisorManagerIdEarly ? liveFloor.today : null);
  // The live day control (‹ day › up to the day above, opening on it), once
  // that day is a live day.
  const liveUI = !!liveFrom && !!dayIso && dayIso >= liveFrom;
  // No day at all until the page knows which one it opens on — the floor
  // (which source), and on «today» the unit's own shift-day. Before, the page
  // fetched the date it showed LAST time meanwhile and then fetched again for
  // the real one: a wasted read, of a stored live day or a Verifix one.
  const floorKnown = liveFloor !== undefined || liveFloorErr;
  const waitDay = !floorKnown
    || (liveForce && autoDay && !!supervisorManagerIdEarly && !todayIso && !todayError);
  const selectedDate = waitDay ? "" : liveUI && autoDay ? (dayIso || "") : storedDate;
  useEffect(() => {
    if (liveUI && autoDay && dayIso && dayIso !== storedDate) setSelectedDate(dayIso);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayIso, autoDay, liveUI]);
  // Waiting for the day to be named — the floor, or the unit's today — reads
  // as loading on the Workers tab, never as «pick a date».
  const dayPending = !!supervisorManagerIdEarly
    && (!floorKnown || (liveForce && autoDay && !todayIso && !todayError));
  const dayError = liveForce && autoDay && !todayIso && todayError
    ? (todayError?.response?.data?.detail || todayError?.message || "error") : null;
  // THE data source of the day on screen: a day from `liveFrom` on is read
  // live, every earlier day keeps the file.
  const apiFor = (iso) => (liveFrom && iso && iso >= liveFrom ? TODAY_STAFF_API : B);
  const S = apiFor(selectedDate || (dayPending ? liveFrom : ""));
  const { data: dayState } = useQuery({
    queryKey: S.qk("daily-approval", supervisorManagerIdEarly, selectedDate),
    queryFn: () => api.get(`${S.base}/approvals/day`, {
      params: { attend_date: selectedDate, manager_id: supervisorManagerIdEarly },
    }).then(r => r.data),
    enabled: !!supervisorManagerIdEarly && !!selectedDate,
    staleTime: 30_000,
  });
  const needsCell = dayState?.needs_cell || 0;

  // ── Cells from the by-cell attendance import ───────────────────────────────
  // On a date that has a by-cell upload, the unit picker also lists the cells
  // carrying rows that day; picking one swaps the verifix table for a read-only
  // cell roster. Both queries share keys with the Yacheyka column above, so
  // neither costs a second fetch. A day with no by-cell upload yields no dates
  // → the section never appears (no retry: the answer won't change).
  const { data: cellDates = [] } = useQuery({
    queryKey: ["cell-attendance-dates"],
    queryFn: () => api.get("/api/cell-attendance/dates").then(r => r.data),
    enabled: isManagerView && !S.live,
    staleTime: 120_000,
    retry: false,
  });
  const hasCellData = !S.live && !!selectedDate && cellDates.some(d => d.date === selectedDate);

  const { data: cellDay } = useQuery({
    queryKey: ["cell-attendance", selectedDate],
    queryFn: () => api.get("/api/cell-attendance", { params: { date: selectedDate } }).then(r => r.data),
    enabled: isManagerView && hasCellData,
  });

  const cellOptions = useMemo(() => {
    if (!hasCellData || !cellDay) return [];
    const counts = new Map();
    for (const r of cellDay.rows || []) {
      const k = cellKey(r);
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    // `name` is the cell's LEADER, not its workshop — a cell is written out as
    // its code and the person answerable for it (utils/cellName.js).
    return (cellDay.cells || []).map(c => ({
      key:       cellKey(c),
      code:      c.verifix_code || null,
      name:      c.leader_name ? tl(c.leader_name) : null,
      unmatched: !!c.unmatched,
      count:     counts.get(cellKey(c)) || 0,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cellDay, hasCellData, lang]);

  // The pick survives navigation like the supervisor + date do. The code and
  // the leader are stored alongside the key so the trigger can label the cell
  // even on a date whose payload doesn't carry it (the body then explains, not
  // the label).
  const [rawSelCell, setSelCell] = usePersistentState(B.pk("staff_selected_cell"), null);
  const selCell = isManagerView && rawSelCell && typeof rawSelCell === "object" && rawSelCell.key
    ? rawSelCell
    : null;

  // A cell and a unit are never both selected — each pick clears the other.
  function pickSupervisorId(id) {
    setSelectedManagerId(id);
    setSelCell(null);
  }
  function pickCell(c) {
    setSelCell(c ? { key: c.key, code: c.code, name: c.name } : null);
    if (c) setSelectedManagerId(null);
  }

  // The Requests tab follows the source of the day on screen. A live day asks
  // for the live days only (`since`) — the live register's test filings of the
  // days before the floor (the retired /staff-live) are nobody's register.
  const docSince = S.live ? liveFrom : null;
  const { data: documents = [], isLoading: documentsLoading } = useQuery({
    queryKey: S.qk("staff-documents", docSince),
    queryFn: () => api.get(`${S.base}/documents`, { params: docSince ? { since: docSince } : {} }).then(r => r.data),
    refetchInterval: 30_000,
  });
  // …and on a live day, what the FILE register still has waiting — the
  // requests of the days before the switch — is named under the tab with a way
  // there, so nothing pending is out of sight.
  // Only the waiting ones are asked for — the whole register was ~2.7 MB a poll.
  const { data: fileDocs = [] } = useQuery({
    queryKey: ["staff-documents", null, "pending"],
    queryFn: () => api.get("/api/staff/documents", { params: { pending: 1 } }).then(r => r.data),
    enabled: S.live,
    refetchInterval: 60_000,
  });
  const filePending = useMemo(() => (S.live ? fileDocs.filter(d =>
    d._source === "deletion" ? d.status === "pending" : d.status === "draft") : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [fileDocs, S.live]);
  // …and the other way round: on a FILE day (one stepped back to, or a day
  // before the switch) once the live source is in force, what the LIVE
  // register has waiting — the badge counts it, so the tab must show the way.
  const { data: liveDocs = [] } = useQuery({
    queryKey: TODAY_STAFF_API.qk("staff-documents", liveFrom),
    queryFn: () => api.get(`${TODAY_STAFF_API.base}/documents`, { params: { since: liveFrom } }).then(r => r.data),
    enabled: !S.live && liveForce && !!liveFrom,
    refetchInterval: 60_000,
  });
  const livePending = useMemo(() => (!S.live && liveForce ? liveDocs.filter(d =>
    d._source === "deletion" ? d.status === "pending" : d.status === "draft") : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [liveDocs, S.live, liveForce]);

  // Rejected items also have approved=false — they are processed, so they
  // must not trigger the badge (mirrors the "pending" status filter)
  const pendingCount        = documents.filter(d =>
    d._source === "deletion" ? d.status === "pending" : d.status === "draft").length
    + filePending.length + livePending.length;
  // A widened supervisor may browse any unit, but their own stays the default
  // until they pick one — so the page opens exactly where it always did.
  const supervisorManagerId = role === "supervisor"
    ? (seesAllUnits ? (selectedManagerId ?? ownUnit) : ownUnit)
    : selectedManagerId;
  function pickDate(d) {
    setAutoDay(false);
    setSelectedDate(d);
  }
  // The live stepper: ‹ day › up to the day the page opens on — the unit's own
  // today, or the plant's with no unit picked — plus a way back to it. While
  // the server has not named the day it holds the stepper's place.
  const liveMax = dayIso || storedDate || null;
  const dayControl = liveUI ? (
    <>
      {selectedDate
        ? <DayStepper value={selectedDate} onChange={pickDate} max={liveMax} fillPhone />
        : dayPending ? <SkeletonBlock className="h-[38px] w-[268px] max-sm:w-full rounded-xl" /> : null}
      {!autoDay && dayIso && selectedDate !== dayIso && (
        <Button size="lg" variant="secondary" onClick={() => setAutoDay(true)}>{t("staffLive.backToday")}</Button>
      )}
    </>
  ) : (
    <DatePicker value={selectedDate} onChange={pickDate} />
  );
  // Live: the calendar shows the unit the other tabs show — it keeps its own
  // remembered unit otherwise, and opened on «pick a brigadir» after a unit
  // had just been read on Xodimlar.
  function changeTab(v) {
    if (liveUI && v === "approvals" && supervisorManagerId) {
      try {
        localStorage.setItem(B.pk("staff_approvals_manager_id"), JSON.stringify(supervisorManagerId));
        const [y, m] = String(selectedDate).split("-").map(Number);
        if (y && m) localStorage.setItem(B.pk("staff_approvals_month"), JSON.stringify({ year: y, month: m - 1 }));
      } catch { /* storage unavailable — the calendar opens where it was */ }
    }
    setTab(v);
  }

  const showWorkersTab      = true;
  const showApprovalsTab    = staffAdmin || role === "supervisor";
  // A shift-manager already reads every unit on their shift, so hiding the
  // placement tab from them would be inconsistent with the rest of the page.
  // WRITING it is a narrower question and the backend answers it per unit
  // (`_can_edit_placement`) — the tab is read-only for anyone but the unit's
  // own supervisor and an admin.
  const showCellsTab        = staffAdmin || role === "supervisor" || role === "shift-manager";
  // A restored tab from another profile's session must not strand a role that
  // can't see it — `staff_tab` is a bare localStorage string and the browser
  // profile wallet lets several profiles share one browser, so this is reachable
  // in normal use, not just in theory.
  const tabHidden = (rawTab === "approvals" && !showApprovalsTab)
                 || (rawTab === "cells"     && !showCellsTab);
  const tab = tabHidden
    ? (role === "shift-manager" ? "requests" : "workers")
    : rawTab;
  const canCreate           = staffAdmin || role === "supervisor";
  // …but a widened supervisor browsing ANOTHER unit is only reading it: the
  // backend files every supervisor document against their own unit, so the
  // create menu would produce a document for the wrong brigade. Hide it there.
  const canCreateHere       = canCreate
    && (role !== "supervisor" || staffAdmin || supervisorManagerId === ownUnit);

  // No new documents once the day is closed — supervisors check their own day,
  // admins the selected supervisor's (backend ignores manager_id for supervisors)
  const { data: dayInfo } = useQuery({
    queryKey: S.qk("daily-approval", supervisorManagerId, selectedDate),
    queryFn: () => api.get(`${S.base}/approvals/day`, {
      params: { attend_date: selectedDate, manager_id: supervisorManagerId },
    }).then(r => r.data),
    enabled: canCreate && !!supervisorManagerId && !!selectedDate,
  });
  const dayClosed = !!dayInfo && dayInfo.state !== "open";

  // Role Change needs a date (and, for admin, a supervisor) before it can start
  const createDisabled = !selectedDate || (staffAdmin && !supervisorManagerId) || dayClosed;
  const createHint     = dayClosed
    ? t("staff.dayClosedHint")
    : staffAdmin
      ? t("staff.createHintAdmin")
      : t("staff.createHint");

  function startCreate(docType = "role_change") {
    setDocCreate({ mode: "create", docType, date: selectedDate });
  }
  function startEdit(doc) {
    setDocCreate({ mode: "edit", doc, date: selectedDate });
  }
  function closeCreate() {
    setDocCreate(null);
  }
  function onSavedDoc() {
    setDocCreate(null);
    setTab("requests");
  }

  function handleDeleted(toastKey) {
    setTab("requests");
    if (toastKey === "success") deleteToast.success(t("staff.deleteSuccess"));
    else deleteToast.info(t("staff.deleteRequestSent"));
  }

  return (
    <Layout title={t("nav.staff")}>
      {/* Tabs — the shared view-tab template. NO overflow wrapper: the template
          caps itself at its container, scrolls, and scrolls the SELECTED segment
          into view; a bare wrapper hides that and leaves nothing looking picked. */}
      <div className={twinUnits.length > 1 ? "mb-6 flex flex-wrap items-center gap-2" : "mb-6"}>
        <SegmentedToggle
          asTabs
          className={twinUnits.length > 1 ? "min-w-0" : undefined}
          size={isPhone ? "lg" : "md"}
          value={tab}
          onChange={changeTab}
          options={[
            ...(showWorkersTab ? [{ value: "workers", label: t("staff.tabWorkers") }] : []),
            {
              value: "requests",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  {t("staff.tabRequests")}
                  {pendingCount > 0 && (
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                      style={{
                        background: tab === "requests" ? "rgba(255,255,255,0.3)" : "#ef4444",
                        color: "#fff", minWidth: 18, textAlign: "center",
                      }}
                    >
                      {pendingCount}
                    </span>
                  )}
                </span>
              ),
            },
            ...(showCellsTab ? [{
              value: "cells",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <LayoutGrid size={14} /> {t("staff.tabCells")}
                  {needsCell > 0 && (
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                      style={{
                        background: tab === "cells" ? "rgba(255,255,255,0.3)" : "#eab308",
                        color: "#fff", minWidth: 18, textAlign: "center",
                      }}
                    >
                      {needsCell}
                    </span>
                  )}
                </span>
              ),
            }] : []),
            ...(showApprovalsTab ? [{
              value: "approvals",
              label: <span className="inline-flex items-center gap-1.5"><Calendar size={14} /> {t("staff.tabApprovals")}</span>,
            }] : []),
          ]}
        />
        {/* Which of her two units the page works on (`ownUnit` above). */}
        {twinUnits.length > 1 && (
          <SegmentedToggle
            size={isPhone ? "lg" : "md"}
            value={ownUnit}
            onChange={(v) => setTwinPick(v)}
            options={twinUnits.map(u => ({
              value: u.id,
              label: `${t("filter.shift")} ${u.shift ?? "—"}`,
              title: tl(u.name),
            }))}
          />
        )}
      </div>

      {deleteToast.node}

      {/* Workers tab */}
      {tab === "workers" && showWorkersTab && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {isManagerView && (
              <SupervisorSelect
                value={selectedManagerId}
                onChange={pickSupervisorId}
                supervisors={supervisors}
                cells={cellOptions}
                cellValue={selCell}
                onCellChange={pickCell}
              />
            )}
            {dayControl}
            {/* The cell view is read-only import data — no documents, no
                day-close state; both controls belong to the verifix flow. */}
            {canCreateHere && !selCell && (
              <CreateMenu
                onSelect={(type) => startCreate(type)}
                disabled={createDisabled}
                disabledHint={createHint}
                // A delete grant deletes, a supervisor files requests for their
                // OWN unit; a page admin grant alone does neither (that door
                // asks its own grant).
                onDeleteSelected={canDeleteRowsDirectly
                  || (role === "supervisor" && supervisorManagerId === ownUnit)
                  ? () => setShowDeleteModal(selectedDate) : undefined}
                role={role}
              />
            )}
            {dayClosed && !selCell && (
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
                style={{ background: "#22c55e22", color: "#16a34a", border: "1px solid #22c55e55" }}>
                <Lock size={12} /> {t("staff.dayClosedBadge")}
              </span>
            )}
          </div>

          <div
            className="rounded-xl"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border)", overflow: "visible" }}
          >
            {selCell ? (
              <CellDayView
                date={selectedDate}
                cellSel={selCell}
                hasCellData={hasCellData}
              />
            ) : (
              <StaffApiProvider value={S}>
                <AttendanceTable
                  managerId={supervisorManagerId}
                  selectedDate={selectedDate}
                  pickSupervisor={isManagerView}
                  dayPending={dayPending}
                  dayError={dayError}
                  onDayRetry={() => refetchToday()}
                />
              </StaffApiProvider>
            )}
          </div>

          <div className="pb-16" />
        </div>
      )}

      {/* Requests tab */}
      {tab === "requests" && (
        <StaffApiProvider value={S}>
          {livePending.length > 0 && (
            <OlderRequestsLine live docs={livePending} liveFrom={liveFrom} onOpen={(iso) => { pickDate(iso); }} />
          )}
          {filePending.length > 0 && (
            <OlderRequestsLine docs={filePending} liveFrom={liveFrom} onOpen={(iso) => { pickDate(iso); }} />
          )}
          <DocumentsPanel
            role={role}
            myManagerId={ownUnit}
            myTelegramId={auth?.telegram_id}
            documents={documents}
            isLoading={documentsLoading}
            onEdit={startEdit}
          />
        </StaffApiProvider>
      )}

      {/* Cell placement tab — where the cell-less workers an accepted exchange
          delivered are put into the cells they actually worked in. */}
      {tab === "cells" && showCellsTab && (
        <div className="space-y-4">
          {/* The SAME scope controls as the Workers tab — this tab is about one
              unit on one DAY, so without them it silently inherits whatever the
              other tab was last left on and there is no way to steer it. The
              cell picker and CreateMenu are deliberately NOT here: they belong
              to the read-only import view and the document flow. */}
          <div className="flex flex-wrap items-center gap-2">
            {isManagerView && (
              <SupervisorSelect
                value={selectedManagerId}
                onChange={pickSupervisorId}
                supervisors={supervisors}
              />
            )}
            {dayControl}
            {dayClosed && (
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
                style={{ background: "#22c55e22", color: "#16a34a", border: "1px solid #22c55e55" }}>
                <Lock size={12} /> {t("staff.dayClosedBadge")}
              </span>
            )}
          </div>

          <StaffApiProvider value={S}>
            <CellPlacementPanel
              managerId={supervisorManagerId}
              selectedDate={selectedDate}
              canEdit={staffAdmin || (role === "supervisor" && supervisorManagerId === ownUnit)}
            />
          </StaffApiProvider>
        </div>
      )}

      {/* Approvals tab */}
      {tab === "approvals" && showApprovalsTab && (
        <ApprovalsCalendar role={role} supervisors={supervisors} liveFrom={liveFrom} ownUnit={ownUnit} />
      )}

      {/* Document create / edit overlay (Role Change or People Exchange) */}
      {docCreate && (() => {
        const editing = docCreate.mode === "edit" ? docCreate.doc : null;
        const docType = editing ? editing.doc_type : docCreate.docType;
        const Cmp = docType === "people_exchange" ? PeopleExchangeCreate : RoleChangeCreate;
        return (
          <StaffApiProvider value={apiFor(docCreate.date || selectedDate)}>
            <Cmp
              role={role}
              managerId={supervisorManagerId}
              selectedDate={docCreate.date || selectedDate}
              editDoc={editing}
              onClose={closeCreate}
              onSaved={onSavedDoc}
            />
          </StaffApiProvider>
        );
      })()}

      {/* Delete workers modal */}
      {showDeleteModal && (
        <StaffApiProvider value={apiFor(showDeleteModal)}>
        <DeleteWorkersModal
          managerId={supervisorManagerId}
          managerName={
            role === "supervisor"
              ? (auth?.full_name || "")
              : (supervisors.find(s => s.manager_id === selectedManagerId)?.full_name || "")
          }
          date={showDeleteModal}
          isAdmin={canDeleteRowsDirectly}
          onClose={() => setShowDeleteModal(false)}
          onDeleted={handleDeleted}
        />
        </StaffApiProvider>
      )}
    </Layout>
  );
}
