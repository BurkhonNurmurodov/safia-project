import { useState, useEffect, useMemo } from "react";
import { leaveRef } from "../utils/leave";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearchParams, useNavigate } from "react-router-dom";
import ReactApexChart from "react-apexcharts";
import {
  AlertTriangle,
  Clock, Lock, FileText, Trash2, BarChart2, Unlock, Eye, Loader2, Info,
} from "lucide-react";
import Layout from "../components/layout/Layout";
import BackButton from "../components/ui/BackButton";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import { SkeletonBlock, SkeletonChart } from "../components/ui/Skeleton";
import ShiftDaily from "./ShiftDaily";
import { useAuth } from "../context/AuthContext";
import { useCapabilities, CAP } from "../hooks/useCapabilities";
import { useTheme } from "../context/ThemeContext";
import { useLang } from "../context/LangContext";
import { useFilters } from "../context/FilterContext";
import { useTranslit } from "../utils/transliterate";
import { usePersistentState } from "../hooks/usePersistentState";
import useTwinUnit from "../hooks/useTwinUnit";
import SupervisorPerformance from "../components/ui/SupervisorPerformance";
import CategoryLegendModal from "../components/ui/CategoryLegendModal";
import DayStepper from "../components/ui/DayStepper";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import CloseDayIdleNote from "../components/idle/CloseDayIdleNote";
import LiveCloseCheck, { useLiveCloseCheck } from "../components/staff/LiveCloseCheck";
import { closeLockText } from "../utils/closeLock";
import { StaffApiProvider, TODAY_STAFF_API } from "../context/StaffApiContext";
import api from "../utils/api";
import { catColor } from "../components/idle/categories";
import {
  AttendanceTable,
  DeleteWorkersModal,
  SupervisorSelect,
  DocumentViewModal,
  DeletionStatusBadge,
  ActionBtn,
  DOC_TYPE_TKEY,
  fmtDateLabel,
  fmtCreatedAt,
} from "./Staff";

// ── date helpers ────────────────────────────────────────────────────────────
const pad2 = (n) => String(n).padStart(2, "0");
const toISO = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
function isoDaysAgo(n) { const d = new Date(); d.setDate(d.getDate() - n); return toISO(d); }
function fmtMin(m, minLabel = "min", hrsLabel = "hrs") {
  const v = Math.round(m || 0);
  if (v < 60) return `${v} ${minLabel}`;
  return `${Math.floor(v / 60)} ${hrsLabel} ${v % 60} ${minLabel}`;
}

// ── Single-day picker ─────────────────────────────────────────────────────────

// ── Idle-by-category donut ────────────────────────────────────────────────────
// Biggest first, and the same order everywhere (donut slices, legend, tooltip
// list). The COLOUR is not taken from that order: `catColor` keys it to the
// category's canonical A→Z position, so Cat I is the hue it is on the Ojidaniya
// page whether it is the day's largest wait or its smallest.
const idleEntries = (byCategory) =>
  Object.entries(byCategory || {}).filter(([, v]) => (v || 0) > 0).sort((a, b) => b[1] - a[1]);

// Pressable info icon on the donut header — opens the same category guide as
// the Downtime («Ojidaniya») page, listing what every Cat X actually means.
function IdleCatGuide({ byCategory }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const entries = idleEntries(byCategory);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label={t("downtime.catGuide")}
        title={t("downtime.catGuide")}
        className="flex-shrink-0 p-1 rounded-full transition-colors hover:bg-white/10"
        style={{ color: "var(--text-2)", border: "1px solid var(--border-md)" }}
      >
        <Info size={15} />
      </button>
      {open && (
        <CategoryLegendModal
          catNames={entries.map(([k]) => k)}
          catColors={entries.map(([k]) => catColor(k))}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function IdleDonut({ byCategory }) {
  const { theme } = useTheme();
  const { t } = useLang();
  const { tx } = useTranslit();
  const minLabel = t("general.min");
  const hrsLabel = t("general.hrs");
  const entries = idleEntries(byCategory);
  if (!entries.length) {
    return <div className="py-12 text-center text-sm" style={{ color: "var(--text-4)" }}>{t("daily.noIdle")}</div>;
  }
  const labels = entries.map(([k]) => tx(k));
  const series = entries.map(([, v]) => Math.round(v));
  const options = {
    chart: {
      type: "donut", background: "transparent",
      animations: { enabled: false },
      redrawOnParentResize: false, redrawOnWindowResize: false,
    },
    labels,
    colors: entries.map(([k]) => catColor(k)),
    legend: { position: "bottom", labels: { colors: theme === "dark" ? "#cbd5e1" : "#334155" } },
    dataLabels: { enabled: true, formatter: (val) => `${Math.round(val)}%` },
    stroke: { width: 0 },
    tooltip: { y: { formatter: (v) => `${v} ${minLabel}` }, theme: theme === "dark" ? "dark" : "light" },
    plotOptions: { pie: { donut: { labels: { show: true, total: { show: true, label: t("daily.donutTotal"), formatter: () => fmtMin(series.reduce((a, b) => a + b, 0), minLabel, hrsLabel) } } } } },
  };
  return <ReactApexChart type="donut" series={series} options={options} height={280} />;
}


function Section({ icon: Icon, title, action, children }) {
  return (
    <div className="rounded-xl p-4" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <div className="flex items-center gap-2 mb-3">
        {Icon && <Icon size={15} style={{ color: "var(--brand-text)" }} />}
        <div className="text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-2)" }}>{title}</div>
        {action && <div className="ml-auto flex items-center gap-2">{action}</div>}
      </div>
      {children}
    </div>
  );
}

// ── Per-supervisor day view ─────────────────────────────────────────────────
// Used by: supervisors (their own day), admins (with the picker), and the
// shift-manager drill-down (read-only, opened from the shift dashboard with a
// supervisor + date in the URL).
function SupervisorDaily() {
  const { auth } = useAuth();
  const { t, lang } = useLang();
  const { tl, tx } = useTranslit();
  const { unit, setUnit } = useFilters();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const role = auth?.role;
  const isSupervisor = role === "supervisor";
  const isAdmin      = role === "admin";
  // Personal grants, additive to the role rules above.
  const { can, seesAllOn, adminOn } = useCapabilities();
  // Closing any unit's day on its brigadir's behalf: an admin, or a page admin
  // grant on Kunlik / Xodimlar (`staff._staff_admin` — both pages, one door).
  const canCloseAny = isAdmin || adminOn("staff");   // «Davomat — admin» covers /daily too
  // A supervisor normally sees only their own unit's day and gets no picker.
  // A personal page grant at "all" on Kunlik / Xodimlar (both pages read the
  // same endpoints, so either counts) lifts exactly that pin: they may browse
  // any unit, while every supervisor ACTION stays tied to their own day below.
  const ownUnitOnly = isSupervisor && !(seesAllOn("daily") || seesAllOn("staff"));
  const canReopen = isAdmin || can(CAP.DAY_REOPEN);
  const canDeleteRows = isAdmin || can(CAP.ATTENDANCE_DELETE);
  // Shift-manager drill-down: a specific supervisor + date passed in the URL.
  const drillId   = searchParams.get("manager_id");
  const drillDate = searchParams.get("date");
  const isDrill   = role === "shift-manager" && !!drillId;
  // Admins and shift-managers pick a supervisor (like the Staff page); supervisors see their own day.
  // Persisted so the selection survives navigating away and back. A URL drill-down
  // (shift-manager opening a specific supervisor/day) takes precedence on first load.
  const [selectedManagerId, setSelectedManagerId] = usePersistentState(
    "daily_selected_manager_id",
    () => (drillId ? Number(drillId) : null),
  );
  // A brigadir with a unit on EACH shift picks which day she reads and closes —
  // «Smena 1 / Smena 2», the /staff switch and its pick. `actingId` = the unit
  // that is not her login's: its day state, close and documents go through the
  // live doors, the ones that honour the pick (`X-Acting-Unit`).
  const { units: twinUnits, ownUnit, actingId, pick: setTwinPick } = useTwinUnit(ownUnitOnly);
  const managerId = ownUnitOnly ? ownUnit : selectedManagerId;
  // "A supervisor looking at their OWN day" — the condition every close-day
  // control hangs off, so a widened supervisor browsing another unit reads it
  // like a manager does instead of being offered a close they can't perform.
  const actingHere = actingId != null && managerId === actingId;
  const ownUnitDay = isSupervisor && managerId === ownUnit;
  const [date, setDate] = usePersistentState("daily_selected_date", () => drillDate || isoDaysAgo(1));

  // A drill-down navigation (new URL params) overrides any persisted selection.
  useEffect(() => { if (drillId)   setSelectedManagerId(Number(drillId)); }, [drillId]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (drillDate) setDate(drillDate); }, [drillDate]);                     // eslint-disable-line react-hooks/exhaustive-deps

  const enabled = !!managerId && !!date;
  // A day from `live_day.LIVE_FROM` on is read live (the operator's rulings of
  // 2026-10-06): its table is the live day, and its close waits on the live
  // check. The floor is the server's.
  const { data: liveFloor } = useQuery({
    queryKey: ["staff-live-from"],
    queryFn: () => api.get("/api/staff-live/live-from").then(r => r.data),
    staleTime: 60_000,   // short — see Staff.jsx (a deploy's backend swap)
    retry: 1,
  });
  const dayLive = !!liveFloor?.live_from && !!date && date >= liveFloor.live_from;
  const dayApi = dayLive ? TODAY_STAFF_API : null;
  // Her other unit has live days only — there is nothing to close before them.
  const ownDay = ownUnitDay && (!actingHere || dayLive);
  const dayBase = actingHere ? "/api/staff-live" : "/api/staff";

  const { data: supervisors = [] } = useQuery({
    queryKey: ["staff-supervisors"],
    queryFn: () => api.get("/api/staff/supervisors").then(r => r.data),
    enabled: !ownUnitOnly,
    staleTime: 120_000,
  });
  const selectedSupName = supervisors.find(s => s.manager_id === managerId)?.full_name || "";
  // The picker offers only units whose загрузка counts (`managers.zagruzka_on`):
  // this page is a unit's загрузка day, and an OFF unit has none. Its
  // attendance day (close / reopen included) stays on /staff.
  const loadSupervisors = useMemo(
    () => supervisors.filter(s => s.zagruzka_on !== false), [supervisors]);
  // A remembered pick the picker no longer offers is dropped rather than left
  // reading that unit's day under a trigger that names nobody.
  const pickerShown = !isDrill && !ownUnitOnly;
  useEffect(() => {
    if (!pickerShown || selectedManagerId == null || !supervisors.length) return;
    if (!loadSupervisors.some(s => s.manager_id === selectedManagerId)) setSelectedManagerId(null);
  }, [pickerShown, selectedManagerId, supervisors, loadSupervisors]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: downtime } = useQuery({
    queryKey: ["daily-downtime", managerId, date],
    // kpi_only: Ojidaniya-page-only categories must not appear here — the donut
    // and total must match the загрузка KPI's idle. Cat I left that list on
    // 2026-08-22 and Cat H on 2026-10-16, so the list is empty today and this
    // is a no-op; it stays so a category taken back out leaves the donut too.
    queryFn: () => api.get("/api/downtime", { params: { manager_id: managerId, date_from: date, date_to: date, kpi_only: 1 } }).then(r => r.data),
    enabled,
  });

  // A live day's documents are the live register's (`since` = the floor).
  const { data: allDocs = [] } = useQuery({
    queryKey: dayLive ? ["live:staff-documents", liveFloor.live_from, ...(actingHere ? [managerId] : [])] : ["staff-documents", null],
    queryFn: () => (dayLive
      ? api.get("/api/staff-live/documents", { params: { since: liveFloor.live_from } })
      : api.get("/api/staff/documents")).then(r => r.data),
    enabled,
  });

  const { data: approval } = useQuery({
    queryKey: ["daily-approval", managerId, date],
    queryFn: () => api.get(`${dayBase}/approvals/day`, {
      params: { attend_date: date, ...(ownUnitOnly && !actingHere ? {} : { manager_id: managerId }) },
    }).then(r => r.data),
    enabled,
    // Before the brigadir's close clock (`close_lock`, S1 12:00 / S2 23:00) the
    // day is asked again the moment it lifts — the server's count, less the
    // time since that answer came (a restored answer has spent some of it);
    // never the browser's clock — so the button arms itself without a reload.
    refetchInterval: (q) => {
      const s = q.state.data?.close_lock?.opens_in_s;
      if (!s) return false;
      const left = s * 1000 - (Date.now() - q.state.dataUpdatedAt);
      return Math.min(Math.max(left, 1000), 30 * 60_000);
    },
  });

  const invalidateApproval = () => {
    qc.invalidateQueries({ queryKey: ["daily-approval", managerId, date] });
    qc.invalidateQueries({ queryKey: ["staff-approvals-calendar"] });
    qc.invalidateQueries({ queryKey: ["approved-cells"] });
  };
  const [showCloseModal, setShowCloseModal] = useState(false);
  const liveCheck = useLiveCloseCheck(managerId, date, dayLive && showCloseModal);
  const [closeErr, setCloseErr] = useState("");
  // Telegram's iOS WebView silently suppresses window.confirm, so on the
  // platform's primary device a confirm-gated button simply does nothing. Both
  // of these go through ConfirmDialog, which also lets a refusal stay on screen.
  const [showReopen, setShowReopen] = useState(false);
  const [reopenErr, setReopenErr] = useState("");
  const closeMut = useMutation({
    mutationFn: () => api.post(`${dayBase}/daily/close`, { manager_id: managerId, date }),
    onSuccess: () => { setShowCloseModal(false); setCloseErr(""); invalidateApproval(); },
    // Never an empty string — `error={closeErr || null}` would render nothing
    // and leave the dialog standing with no reason on it.
    onError: (e) => {
      const d = e?.response?.data?.detail;
      setCloseErr((typeof d === "string" && d) || t("staff.saveFailed"));
    },
  });
  const reopenMut = useMutation({
    mutationFn: () => api.post(`${dayBase}/approvals/reopen`, { manager_id: managerId, date }),
    onSuccess: () => { setShowReopen(false); setReopenErr(""); invalidateApproval(); },
    // Never an empty string: `error={reopenErr || null}` would then render
    // nothing and leave the dialog standing with no reason on it, which is the
    // exact state it exists to prevent.
    onError: (e) => setReopenErr(String(e?.response?.data?.detail || t("staff.saveFailed"))),
  });

  // ── Delete modal & toast state ─────────────────────────────────────────────
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteToast, setDeleteToast] = useState(null);
  // Change-document view modal (same modal as the Staff "Requests" tab).
  const [viewDocId, setViewDocId] = useState(null);

  function handleDeleted(toastKey) {
    setDeleteToast(toastKey);
    setTimeout(() => setDeleteToast(null), 4000);
  }

  const idleRow  = downtime?.rows?.[0];
  const dayDocs  = allDocs.filter(d => d.date === date && (ownUnitOnly || d.manager_id === managerId));

  // Day-close state machine: open → closed (waiting for request confirmation) → confirmed
  const dayState    = approval?.state;
  const isOpen      = dayState === "open";
  const isWaiting   = dayState === "closed";
  const isConfirmed = dayState === "confirmed";
  // The brigadir's own close waits for the shift's clock (admins never do).
  const closeLock = ownDay ? approval?.close_lock : null;
  const closeLockMsg = closeLockText(t, closeLock);

  return (
    <Layout title={t("daily.title")}>
      {/* Header: supervisor picker (admin/shift-manager) + day picker + approval status */}
      <div className="flex flex-wrap items-center gap-3 mb-5">
        {isDrill ? (
          // To the shift's board on the same day — not «the page before»,
          // which may be another brigadir's day.
          <BackButton onClick={() => navigate(`/daily?date=${date}`)} label={t("shiftDaily.back")} />
        ) : pickerShown ? (
          <SupervisorSelect
            value={selectedManagerId}
            onChange={setSelectedManagerId}
            supervisors={loadSupervisors}
          />
        ) : null}
        <DayStepper value={date} onChange={setDate} />
        {ownUnitOnly && twinUnits.length > 1 && (
          <SegmentedToggle
            value={ownUnit}
            onChange={(v) => setTwinPick(v)}
            options={twinUnits.map(u => ({
              value: u.id,
              label: `${t("filter.shift")} ${u.shift ?? "—"}`,
              title: tl(u.name),
            }))}
          />
        )}
        {isDrill && (
          <span className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold"
            style={{ background: "var(--bg-inner)", color: "var(--text-3)", border: "1px solid var(--border)" }}>
            {selectedSupName} · {t("shiftDaily.viewOnly")}
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <SegmentedToggle
            size="sm"
            value={unit}
            onChange={setUnit}
            options={[["min", t("general.min")], ["hrs", t("general.hrs")]]}
          />
          {!managerId || !approval ? null : (isConfirmed || isWaiting) ? (
            <>
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
                style={{ background: "#22c55e22", color: "#16a34a", border: "1px solid #22c55e55" }}>
                <Lock size={12} /> {t("daily.closedBadge")}{approval?.closed_by ? ` · ${approval.closed_by}` : ""}
              </span>
              {canReopen && (
                <button
                  onClick={() => { setReopenErr(""); setShowReopen(true); }}
                  disabled={reopenMut.isPending}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
                  style={{ background: "var(--bg-card)", color: "var(--text-2)", border: "1px solid var(--border-md)", opacity: reopenMut.isPending ? 0.6 : 1 }}
                >
                  {reopenMut.isPending ? <Loader2 size={13} className="animate-spin" /> : <Unlock size={13} />} {t("daily.reopenDay")}
                </button>
              )}
            </>
          ) : ownDay ? (
            <button
              onClick={() => { setCloseErr(""); setShowCloseModal(true); }}
              disabled={closeMut.isPending || !!closeLock}
              title={closeLockMsg || undefined}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
              style={{ background: "var(--brand)", color: "#fff",
                       opacity: closeLock ? 0.5 : 1, cursor: closeLock ? "not-allowed" : "pointer" }}
            >
              <Lock size={13} /> {t("daily.closeDay")}
            </button>
          ) : (
            <>
              <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
                style={{ background: "#f59e0b22", color: "#d97706", border: "1px solid #f59e0b55" }}>
                <Clock size={12} /> {t("daily.dayOpen")}
              </span>
              {canCloseAny && (
                <button
                  onClick={() => { setCloseErr(""); setShowCloseModal(true); }}
                  disabled={closeMut.isPending}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold"
                  style={{ background: "var(--brand)", color: "#fff" }}
                >
                  <Lock size={13} /> {t("daily.closeDay")}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Admin / shift-manager: prompt until a supervisor is chosen */}
      {!managerId && !ownUnitOnly && (
        <div className="py-24 text-center text-sm rounded-xl"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-4)" }}>
          {t("staff.apprSelectSup")}
        </div>
      )}

      {/* Loading — a supervisor is selected but the day's approval state hasn't arrived yet */}
      {managerId && !approval && (
        <div className="space-y-4">
          <div className="rounded-xl p-4" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <SkeletonBlock className="h-3 w-40 mb-4" />
            <SkeletonChart className="h-48" />
          </div>
          <div className="rounded-xl p-4" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <SkeletonBlock className="h-3 w-32 mb-4" />
            <SkeletonChart className="h-64" />
          </div>
        </div>
      )}

      {/* OPEN day — nothing is calculated or shown until the supervisor closes it */}
      {managerId && approval && isOpen && (
        <div className="flex flex-col items-center justify-center py-20 gap-4 rounded-xl mb-4"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <div className="w-14 h-14 rounded-full flex items-center justify-center"
            style={{ background: "#f59e0b22", border: "1px solid #f59e0b55" }}>
            <AlertTriangle size={26} style={{ color: "#d97706" }} />
          </div>
          <div className="text-center max-w-md px-4">
            <div className="text-sm font-semibold mb-1" style={{ color: "var(--text-1)" }}>
              {ownDay ? t("daily.closeWarnTitle") : t("daily.adminOpenBanner")}
            </div>
            <div className="text-xs leading-relaxed" style={{ color: "var(--text-3)" }}>
              {ownDay ? t("daily.closeWarnText") : t("daily.adminOpenBannerSub")}
            </div>
          </div>
          {(ownDay || canCloseAny) && (
            <button
              onClick={() => { setCloseErr(""); setShowCloseModal(true); }}
              disabled={closeMut.isPending || !!closeLock}
              className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold"
              style={{ background: "var(--brand)", color: "#fff",
                       opacity: closeLock ? 0.5 : 1, cursor: closeLock ? "not-allowed" : "pointer" }}
            >
              <Lock size={14} /> {t("daily.closeDay")}
            </button>
          )}
          {closeLock && (
            <div className="flex items-center gap-1.5 text-xs font-medium px-4 text-center"
              style={{ color: "var(--status-warn)" }}>
              <Clock size={13} className="flex-shrink-0" /> {closeLockMsg}
            </div>
          )}
        </div>
      )}

      {/* CLOSED day — requests still being reviewed; data hidden until confirmed */}
      {managerId && approval && isWaiting && (
        <div className="flex flex-col items-center justify-center py-20 gap-4 rounded-xl mb-4"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <div className="w-14 h-14 rounded-full flex items-center justify-center"
            style={{ background: "#22c55e22", border: "1px solid #22c55e55" }}>
            <Lock size={26} style={{ color: "#16a34a" }} />
          </div>
          <div className="text-center max-w-md px-4">
            <div className="text-sm font-semibold mb-1" style={{ color: "var(--text-1)" }}>
              {t("daily.closedBadge")}
            </div>
            <div className="text-xs leading-relaxed" style={{ color: "var(--text-3)" }}>
              {t("daily.waitConfirmSub")}
            </div>
          </div>
        </div>
      )}

      {/* CONFIRMED day — data is calculated and shown everywhere */}
      {managerId && approval && isConfirmed && (
      <>
      {/* Performance metrics — speedometers, workload bars, funnel, trend */}
      <div className="mb-4">
        <Section icon={BarChart2} title={ownUnitOnly ? t("daily.performanceTitle") : (selectedSupName || t("daily.performanceTitle"))}>
          <SupervisorPerformance managerId={managerId} date={date} unit={unit} />
        </Section>
      </div>

      {/* Delete toast */}
      {deleteToast && (
        <div
          ref={leaveRef}
          className="toast-in flex items-center gap-2.5 px-4 py-3 rounded-xl text-sm shadow-lg"
          style={{
            position: "fixed", top: 16, right: 16, zIndex: 9999,
            background: deleteToast === "success" ? "#ef4444" : "#C8973F",
            color: "#fff", maxWidth: 320,
            boxShadow: `0 8px 24px ${deleteToast === "success" ? "rgba(239,68,68,.35)" : "rgba(200,151,63,.35)"}`,
          }}
        >
          <Trash2 size={15} style={{ flexShrink: 0 }} />
          <span>{deleteToast === "success" ? t("staff.deleteSuccess") : t("staff.deleteRequestSent")}</span>
        </div>
      )}

      {/* Idle by category — always visible */}
      <div className="mb-4">
        <Section icon={Clock} title={t("daily.idleTitle")}
          action={<>
            {idleRow && <span className="text-xs" style={{ color: "var(--text-3)" }}>{fmtMin(idleRow.total)} {t("daily.total")}</span>}
            <IdleCatGuide byCategory={idleRow?.by_category} />
          </>}>
          <IdleDonut byCategory={idleRow?.by_category} />
        </Section>
      </div>

      {/* Documents of changes — same table layout as the Staff "Requests" tab */}
      <div className="mb-4">
        <Section icon={FileText} title={t("daily.docsTitle")}>
          {dayDocs.length === 0 ? (
            <div className="py-8 text-center text-sm" style={{ color: "var(--text-4)" }}>{t("daily.noDocs")}</div>
          ) : (
            <div className="rounded-xl overflow-hidden" style={{ border: "1px solid var(--border-md)" }}>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr style={{ background: "var(--bg-inner)", borderBottom: "1px solid var(--border)" }}>
                      <th className="text-left px-3 py-2.5 font-semibold uppercase tracking-wide text-[10px]" style={{ color: "var(--text-3)" }}>{t("staff.fDate")}</th>
                      <th className="text-left px-3 py-2.5 font-semibold uppercase tracking-wide text-[10px]" style={{ color: "var(--text-3)" }}>{t("staff.colDocType")}</th>
                      <th className="text-center px-3 py-2.5 font-semibold uppercase tracking-wide text-[10px]" style={{ color: "var(--text-3)" }}>{t("staff.colPosted")}</th>
                      <th className="text-left px-3 py-2.5 font-semibold uppercase tracking-wide text-[10px]" style={{ color: "var(--text-3)" }}>{t("staff.colApprovedBy")}</th>
                      <th className="text-left px-3 py-2.5 font-semibold uppercase tracking-wide text-[10px]" style={{ color: "var(--text-3)" }}>{t("staff.colCreatedAt")}</th>
                      <th className="px-3 py-2.5" />
                    </tr>
                  </thead>
                  <tbody>
                    {dayDocs.map(d => {
                      const isExchange = d.doc_type === "people_exchange";
                      return (
                        <tr key={d.id} className="border-b" style={{ borderColor: "var(--border)" }}>
                          <td className="px-3 py-3 whitespace-nowrap" style={{ color: "var(--text-3)" }}>
                            <span className="font-mono">{fmtDateLabel(d.date)}</span>
                            {isExchange && (d.transfer_time || d.return_time) && (
                              <span className="mt-0.5 flex items-center gap-1 font-mono text-[10px]"
                                style={{ color: "var(--text-4)" }}
                                title={d.transfer_time ? t("staff.transferTimeLabel") : t("staff.fromArrival")}>
                                {/* A return with no transfer time runs from each arrival. */}
                                <Clock size={10} />{d.transfer_time || `…–${d.return_time}`}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-3" style={{ color: "var(--text-1)" }}>
                            <span className="font-medium">
                              {DOC_TYPE_TKEY[d.doc_type] ? t(DOC_TYPE_TKEY[d.doc_type]) : (d.doc_type_label || d.doc_type)}
                            </span>
                            {isExchange
                              ? <span className="ml-1.5 text-[10px]" style={{ color: "var(--text-4)" }}>· {d.employee_count ?? 0} {t("daily.emp")} · → {d.target_type === "supervisor" ? `${tl(d.target_manager_name)}` : d.task_name}</span>
                              : <span className="ml-1.5 text-[10px]" style={{ color: "var(--text-4)" }}>· {d.employee_count ?? 0} {t("daily.emp")}{d.new_role ? ` · ${tx(d.new_role)}` : ""}</span>}
                          </td>
                          <td className="px-3 py-3 text-center">
                            <DeletionStatusBadge status={d.approved ? "approved" : (d.status === "rejected" ? "rejected" : "pending")} />
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap" style={{ color: "var(--text-3)" }}>{tl(d.approved_by_name) || "—"}</td>
                          <td className="px-3 py-3 whitespace-nowrap" style={{ color: "var(--text-3)" }}>{fmtCreatedAt(d.created_at, t, lang)}</td>
                          <td className="px-3 py-3 text-right whitespace-nowrap">
                            <ActionBtn icon={Eye} label={t("staff.view")} onClick={() => setViewDocId(d.id)} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </Section>
      </div>


      {/* Workers section — full table; supervisors can no longer submit changes */}
      {/* Full attendance table — same component as Staff page Workers tab */}
      <div className="rounded-xl mb-4"
        style={{ background: "var(--bg-card)", border: "1px solid var(--border)", overflow: "visible" }}>
        <StaffApiProvider value={dayApi}>
          <AttendanceTable managerId={managerId} selectedDate={date} pickSupervisor={!ownUnitOnly} />
        </StaffApiProvider>
      </div>
      </>
      )}

      {/* Change-document view modal */}
      {viewDocId && (
        <StaffApiProvider value={dayApi}>
          <DocumentViewModal docId={viewDocId} onClose={() => setViewDocId(null)} />
        </StaffApiProvider>
      )}

      {/* Delete workers modal */}
      {showDeleteModal && (
        <StaffApiProvider value={dayApi}>
          <DeleteWorkersModal
            managerId={managerId}
            managerName={ownUnitOnly ? (auth?.name || "") : selectedSupName}
            date={date}
            isAdmin={canDeleteRows}
            onClose={() => setShowDeleteModal(false)}
            onDeleted={handleDeleted}
          />
        </StaffApiProvider>
      )}

      {/* Close-the-day confirmation modal. The second line — «leaders entered
          N ojidaniya today, have you looked?» — is a question, not a gate: the
          close proceeds on confirm whatever the answer. It mounts with the
          dialog, so the day-summary is fetched only for a close being
          considered. */}
      <ConfirmDialog
        open={showCloseModal}
        onCancel={() => { setCloseErr(""); setShowCloseModal(false); }}
        onConfirm={() => closeMut.mutate()}
        title={t("daily.closeConfirmTitle")}
        message={<>
          {t(dayLive ? "staffClose.confirm" : "daily.closeConfirmText")}
          <CloseDayIdleNote managerId={managerId} date={date} />
          {dayLive && showCloseModal && <LiveCloseCheck managerId={managerId} date={date} />}
        </>}
        confirmDisabled={dayLive && liveCheck.data?.closable !== true}
        confirmLabel={closeMut.isPending ? t("daily.closing") : t("daily.closeConfirmBtn")}
        cancelLabel={t("daily.cancel")}
        loading={closeMut.isPending}
        error={closeErr || null}
      />

      <ConfirmDialog
        open={showReopen}
        onCancel={() => { setReopenErr(""); setShowReopen(false); }}
        onConfirm={() => reopenMut.mutate()}
        title={t("daily.reopenDay")}
        message={t(dayLive ? "staffClose.reopenConfirm" : "staff.apprReopenConfirm")}
        confirmLabel={t("daily.reopenDay")}
        cancelLabel={t("daily.cancel")}
        loading={reopenMut.isPending}
        error={reopenErr || null}
      />
    </Layout>
  );
}

// ── Route entry ──────────────────────────────────────────────────────────────
// Shift-managers get the overview-style shift dashboard; clicking a supervisor
// there opens this same /daily route with a `manager_id` param, which falls
// through to the per-supervisor read-only view. Supervisors and admins always
// get the per-supervisor view.
export default function Daily() {
  const { auth } = useAuth();
  const [searchParams] = useSearchParams();
  if (auth?.role === "shift-manager" && !searchParams.get("manager_id")) {
    return <ShiftDaily />;
  }
  return <SupervisorDaily />;
}
