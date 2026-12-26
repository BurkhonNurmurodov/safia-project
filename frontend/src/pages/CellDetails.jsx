import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Clock, Factory as FactoryIcon, Settings2, Activity, Pencil, SearchX,
  AlertTriangle, Archive, Target, Link2, History, CalendarClock, Flag, Package, Phone,
} from "lucide-react";
import BackButton from "../components/ui/BackButton";
import { useGoBack } from "../hooks/useGoBack";
import CellAttest from "../components/attestation/CellAttest";
import Layout from "../components/layout/Layout";
import Button from "../components/ui/Button";
import ErrorScreen from "../components/ui/ErrorScreen";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import CellFormModal from "../components/CellFormModal";
import CellTodayMark from "../components/CellTodayMark";
import { CellManagerDialog, PendingChip, ManualMark } from "../components/CellManagerPicker";
import PersonTile from "../components/people/PersonTile";
import { useCanOpen } from "../components/people/peopleUtil";
import GroupBadge from "../components/ui/GroupBadge";
import { wcGroupLabel } from "../utils/wcGroup";
import { phoneHref, phoneText } from "../utils/phone";
import TableCard, { SectionHead, Th } from "../components/ui/DataTable";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { useLang } from "../context/LangContext";
import { useTranslit } from "../utils/transliterate";
import { useCapabilities, CAP } from "../hooks/useCapabilities";
import { useAuth } from "../context/AuthContext";
import api from "../utils/api";

/**
 * One production cell's own page — /cells/:id, where every cell reference on
 * the platform lands (via components/ui/CellLink).
 *
 * Redesigned 2026-12-01 around one question — who answers for this cell:
 *   • the hero is the code (with its SAP code and group letter when it has
 *     them, and «Ishlayapti» / «Reja yo'q» — a product of it has a ПЛАН
 *     today), one line of where and when it works (shift · hours · plant), and
 *     the PEOPLE as tiles — brigadir, «Boshqaruvchi», «Egasi» — each named,
 *     coloured by their own avatar hue, pressable into their «Xodim kartasi».
 *     «Egasi» shares the «Boshqaruvchi»'s tile when it is the same profile
 *     (ids compared); a missing brigadir or «Boshqaruvchi» is a dashed amber
 *     tile. Every note a person row carried travels with it: the waiting
 *     change «13.10 dan: X», «qo'lda», an archived brigadir, the owner's unit
 *     and source. The «Boshqaruvchini tanlash» button sits on the
 *     «Boshqaruvchi» tile it changes.
 *   • «Hisobga olish» — zagruzka · jarayonlar · davomat, side by side where
 *     the card is wide, switches for an editor and the resolved answer for
 *     everybody else. No explanation paragraphs (the operator: no notes on the
 *     page).
 *   • «Mahsulotlar (SKU)» — the lines the cell makes NOW: its unit's current
 *     catalog at its work centre and letter (`wc_group.lines_of_cell`), the
 *     rows «Zagruzka fayli» → «Pozitsiyalar» lists; not drawn when none.
 *   • «Ma'lumotlar izi» shows only the tables that hold days for the cell,
 *     and is not drawn at all when none does.
 *   • «Verifix» — the tie, who decides the «Boshqaruvchi», the seat when no
 *     profile holds it, the waiting changes, the dated history and the spans
 *     it stood archived.
 * One column of full-width cards; anything side by side is split INSIDE a card
 * with container queries, so two cards never end at different heights.
 *
 * Access is a valid session only — deliberately NOT page.view.cells: cells
 * are pressable from attendance, setup times, production and quality, so
 * anyone who can see a cell somewhere may open its card (the backend read,
 * /api/profiles/cells/:id/details, is gated the same way). Everyone gets the
 * same read-only view; holders of admin.cells.manage additionally get the
 * shared CellFormModal (codes / names / owners — the same form as /cells)
 * and the «Zagruzkada hisoblanadi» (in_load) and «Jarayonlar» (one_process)
 * switches, written through the register's own PUT /api/profiles/admin/cells/:id.
 * The cell's own brigadir (or an admin / a register editor) gets
 * «Boshqaruvchini tanlash», the picker dialog the /cells register opens too.
 *
 * A cell is its CODE — the workshop name is never printed here
 * (utils/cellName.js); the people answerable for it are its context.
 */

// ── shared building blocks ────────────────────────────────────────────────────

const CARD = { background: "var(--bg-card)", border: "1px solid var(--border)" };

function Card({ icon, color, title, right, children }) {
  return (
    <div className="rounded-2xl overflow-hidden" style={CARD}>
      <SectionHead icon={icon} color={color} title={title} right={right} />
      <div className="px-4 py-4">{children}</div>
    </div>
  );
}

const LABEL = "text-[11px] font-semibold uppercase tracking-wider";

// A unit of measure's label; an unknown stored key prints as itself.
const uomLabel = (t, v) => {
  const s = t(`production.uom.${v}`);
  return s && s !== `production.uom.${v}` ? s : v;
};

function InfoRow({ label, children, top = false }) {
  return (
    <div className={`flex ${top ? "items-start" : "items-center"} justify-between gap-3 py-2 border-b last:border-b-0`}
         style={{ borderColor: "var(--border)" }}>
      <span className={`${LABEL} flex-shrink-0`} style={{ color: "var(--text-3)" }}>{label}</span>
      <span className="min-w-0 text-right text-[13px]" style={{ color: "var(--text-1)" }}>{children}</span>
    </div>
  );
}

// Status pill: colored dot + tinted body (Profile's StatusTag look).
function Tag({ color, children }) {
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap"
          style={{ background: `${color}1f`, color, border: `1px solid ${color}40` }}>
      <span className="w-1.5 h-1.5 rounded-full" style={{ background: color }} />
      {children}
    </span>
  );
}

function CodeChip({ children }) {
  return (
    <span className="font-mono text-xs px-2 py-0.5 rounded-md whitespace-nowrap"
          style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}>
      {children}
    </span>
  );
}

const GREEN = "#22c55e";
const GREY  = "#94a3b8";
// The colour /cells gives a cell that counts in the загрузка (its first card's
// bar and the table's dot) — the same state wears the same hue here.
const LOAD_ON = "#3b82f6";

// «Bitta jarayon» — a cell specialised for one process. A property of the
// cell, not a status, so it wears the neutral skin and never a traffic light.
function ProcChip({ children }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap"
          style={{ background: "var(--bg-inner)", color: "var(--text-1)", border: "1px solid var(--border-md)" }}>
      <Target size={11} aria-hidden="true" style={{ color: "var(--text-3)" }} />
      {children}
    </span>
  );
}

// Date-only ISO → localized short date, in the UI language (a browser-default
// locale reads as someone else's software on an uz/ru page).
const DT_LOCALE = { uz: "uz-Latn-UZ", uz_cyrl: "uz-Cyrl-UZ", ru: "ru-RU", en: "en-GB" };
function fmtDate(iso, lang) {
  if (!iso) return null;
  try {
    // T00:00:00 pins the date to the local day — a bare "YYYY-MM-DD" parses
    // as UTC midnight and can render as the previous day west of Greenwich.
    return new Date(`${iso}T00:00:00`).toLocaleDateString(DT_LOCALE[lang] || "ru-RU",
      { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return iso;
  }
}

// "12 soat 30 daq" from a derived minute count. The register stores only the two
// clocks — the length is always computed, never a column — so a null here just
// means the pair is unusable (equal times), not that the hours are unknown.
function fmtDur(min, t) {
  if (min == null || !Number.isFinite(min) || min <= 0) return null;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m
    ? t("admin.shiftTimes.durFmt").replace("{h}", h).replace("{m}", m)
    : t("admin.shiftTimes.durFmtH").replace("{h}", h);
}

// ── The people ────────────────────────────────────────────────────────────────

// The «Egasi»'s own notes: the unit their PROFILE stands in when that is not
// this cell's (amber when it has none yet — that profile still has to be given
// one), and where the value came from — Verifix's one read, or a person on the
// cell form. Verifix's own name / job and the date are on hover.
function ownerNotes(owner, unitId, t, tl, lang) {
  if (!owner) return { notes: [], tip: "" };
  const noUnit = owner.manager_id == null;
  const elsewhere = noUnit ? t("admin.profiles.cellOwnerNoUnit")
    : owner.manager_id !== unitId && owner.unit ? tl(owner.unit) : null;
  const when = owner.at ? fmtDate(String(owner.at).slice(0, 10), lang) : null;
  const src = owner.src === "verifix" ? t("cellPage.ownerSrcVerifix")
    : owner.src === "manual" ? t("cellPage.ownerSrcManual") : null;
  const tip = [
    owner.vfx_name ? `Verifix: ${owner.vfx_name}${owner.vfx_job ? ` · ${owner.vfx_job}` : ""}` : null,
    owner.src === "manual" ? [owner.by, when].filter(Boolean).join(" · ") : when,
  ].filter(Boolean).join("\n");
  const notes = [
    elsewhere && (
      <span key="unit" className="inline-flex items-center gap-1" style={noUnit ? { color: "var(--status-warn)" } : undefined}>
        {noUnit && <AlertTriangle size={12} aria-hidden="true" />}
        {elsewhere}
      </span>
    ),
    src && <span key="src">{src}</span>,
  ].filter(Boolean);
  return { notes, tip };
}

// ── The «Verifix» section ─────────────────────────────────────────────────────

// "2026-10-13" → "13.10.2026".
const dmy = (iso) => {
  const s = String(iso || "");
  return s.length >= 10 ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(0, 4)}` : s;
};
const fill = (s, vars) =>
  String(s ?? "").replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k])));

// A dated link's field, as the register's own columns name it.
const FIELD_KEY = {
  manager_id: "admin.profiles.colSupervisor",
  leader_id: "admin.profiles.colCellManager",
  owner_id: "admin.profiles.colCellOwner",
  archived: "cellVfx.fArchived",
};
const SRC_KEY = {
  verifix: "cellVfx.src.verifix", manual: "cellVfx.src.manual",
  grandfather: "cellVfx.src.grandfather", release: "cellVfx.src.release",
};

// One value of a dated link: a unit / a profile by name, the archive as a word.
function linkValue(field, value, name, t, tl) {
  if (field === "archived") return t(value ? "cellVfx.archivedOn" : "cellVfx.archivedOff");
  if (name) return tl(name);
  if (value == null) return t(field === "manager_id" ? "admin.profiles.cellNoSupervisor" : "admin.profiles.cellUnassigned");
  return `#${value}`;
}

// One dated change: when it counts, which link, before → after, who decided.
function HistoryRow({ h, t, tl }) {
  const after = linkValue(h.field, h.value, h.value_name, t, tl);
  // A «grandfather» mark keeps the value (value == prev): it states who
  // decides from then on and moves nothing, so it prints no «X → X».
  const before = h.field === "archived" || h.prev === h.value ? null
    : h.prev == null && !h.prev_name ? null : linkValue(h.field, h.prev, h.prev_name, t, tl);
  const who = [SRC_KEY[h.src] ? t(SRC_KEY[h.src]) : h.src, h.by && h.src !== "verifix" ? tl(h.by) : null]
    .filter(Boolean).join(" · ");
  return (
    <li className="py-2 border-b last:border-b-0" style={{ borderColor: "var(--border)" }}>
      <div className="flex items-center gap-2 flex-wrap min-w-0 text-[12px]">
        <span className="font-mono tabular-nums" style={{ color: "var(--text-3)" }}>{dmy(h.from)}</span>
        <span className="font-semibold" style={{ color: "var(--text-2)" }}>{t(FIELD_KEY[h.field] || h.field)}</span>
        {!h.applied && (
          <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-md"
                style={{ background: "var(--bg-inner)", color: "var(--text-2)", border: "1px solid var(--border-md)" }}>
            <CalendarClock size={11} aria-hidden="true" style={{ color: "var(--text-3)" }} />
            {t("cellVfx.waiting")}
          </span>
        )}
        <span className="ml-auto text-[11px]" style={{ color: "var(--text-3)" }}>{who}</span>
      </div>
      <div className="mt-0.5 text-[13px] break-words" style={{ color: "var(--text-1)" }}>
        {before && <><span style={{ color: "var(--text-3)" }}>{before}</span> → </>}
        {after}
      </div>
    </li>
  );
}

const HISTORY_SHOWN = 8;

// The changes waiting for their opening, {field: {value, from, src, by}},
// each named off the history row that recorded it.
function namedPending(vfx) {
  const history = vfx?.history || [];
  return Object.entries(vfx?.pending || {}).map(([field, p]) => {
    const h = history.find((x) => x.field === field && !x.applied && x.from === p.from
                                  && String(x.value) === String(p.value));
    return { field, ...p, name: h?.value_name || null };
  });
}

function VerifixCard({ vfx, pending, owner, t, tl }) {
  const [all, setAll] = useState(false);
  const history = vfx.history || [];
  const spans = vfx.archived_spans || [];
  const shown = all ? history : history.slice(0, HISTORY_SHOWN);
  const manual = vfx.manager_mode === "manual";
  return (
    <Card icon={Link2} color="#a855f7" title={t("cellVfx.title")}>
      <div className="-my-2">
        <InfoRow label={t("cellVfx.link")}>
          {vfx.tied ? (
            <span className="inline-flex items-center gap-1.5 flex-wrap justify-end">
              <Tag color={GREEN}>{t("cellVfx.tied")}</Tag>
              {vfx.code && <span>{vfx.code}</span>}
              {vfx.state && vfx.state !== "A" && <Tag color={GREY}>{t("cellVfx.closed")}</Tag>}
            </span>
          ) : (
            <Tag color={GREY}>{t("cellVfx.untied")}</Tag>
          )}
        </InfoRow>
        <InfoRow label={t("cellVfx.decides")}>
          {t(manual ? "cellVfx.modeManual" : "cellVfx.modeVerifix")}
        </InfoRow>
        {/* The seat's profile is the «Egasi» tile above; this row speaks only
            when no profile holds it, to say why. */}
        {!owner && (
          <InfoRow label={t("cellVfx.seat")}>
            <span style={{ color: "var(--text-3)" }}>
              {t(vfx.seat_employee ? "cellVfx.seatNoProfile" : "cellVfx.noSeat")}
            </span>
          </InfoRow>
        )}
        {pending.length > 0 && (
          <InfoRow label={t("cellVfx.pending")} top>
            <span className="flex flex-col items-end gap-1">
              {pending.map((p) => (
                <span key={p.field} className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
                  <span className="text-[11px] flex-shrink-0" style={{ color: "var(--text-3)" }}>
                    {t(FIELD_KEY[p.field] || p.field)}:
                  </span>
                  <PendingChip from={p.from} name={linkValue(p.field, p.value, p.name, t, tl)} />
                </span>
              ))}
            </span>
          </InfoRow>
        )}
      </div>

      <div className="mt-4">
        <div className="flex items-center gap-2 mb-1">
          <History size={13} aria-hidden="true" style={{ color: "var(--text-3)" }} />
          <span className={LABEL} style={{ color: "var(--text-3)" }}>{t("cellVfx.history")}</span>
        </div>
        {history.length === 0 ? (
          <p className="py-2 text-[12px]" style={{ color: "var(--text-3)" }}>{t("cellVfx.historyEmpty")}</p>
        ) : (
          <>
            <ul>
              {shown.map((h, i) => <HistoryRow key={`${i}-${h.field}-${h.from}-${h.at || ""}`} h={h} t={t} tl={tl} />)}
            </ul>
            {history.length > HISTORY_SHOWN && (
              <Button size="sm" variant="ghost" className="mt-1" onClick={() => setAll((v) => !v)}>
                {all ? t("cellVfx.less") : fill(t("cellVfx.more"), { n: history.length - HISTORY_SHOWN })}
              </Button>
            )}
          </>
        )}
      </div>

      {spans.length > 0 && (
        <div className="mt-4">
          <div className="flex items-center gap-2 mb-1">
            <Archive size={13} aria-hidden="true" style={{ color: "var(--text-3)" }} />
            <span className={LABEL} style={{ color: "var(--text-3)" }}>{t("cellVfx.spans")}</span>
          </div>
          <ul>
            {[...spans].reverse().map((sp) => (
              <li key={`${sp.from}-${sp.to || ""}`} className="py-1 text-[13px] tabular-nums" style={{ color: "var(--text-1)" }}>
                {dmy(sp.from)} — {sp.to ? dmy(sp.to) : <span style={{ color: "var(--text-3)" }}>{t("cellVfx.spanOpen")}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

// One accounting flag: its name, and under it the switch (an editor) or the
// state in force (everybody else).
function FlagCell({ label, children }) {
  return (
    <div className="min-w-0">
      <div className={LABEL} style={{ color: "var(--text-3)" }}>{label}</div>
      <div className="mt-2">{children}</div>
    </div>
  );
}

// The «Ma'lumotlar izi» grid's columns for the number of tables that hold days
// (whole class strings, so Tailwind sees them).
const ACT_COLS = { 1: "", 2: "@md:grid-cols-2", 3: "@xl:grid-cols-3", 4: "@md:grid-cols-2 @3xl:grid-cols-4" };


export default function CellDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const goBack = useGoBack("/");
  const canSku = useCanOpen("skus");   // a line opens its SKU page (/skus/view)
  // A technologist's face is their Verifix photo, served by «Texnologlar
  // biriktiruvi»'s own door — so it is drawn for a viewer who may open that
  // page, and never asked for by anybody else (initials there).
  const canTechFace = useCanOpen("technologists");
  const { t, lang } = useLang();
  const { tl, tx } = useTranslit();
  // «Zagruzkada hisoblanadi» is written through the register's own PUT
  // (CAP_CELLS_MANAGE) from 2026-10-04, like every other field of a cell.
  const { can, adminOn, isLoading: capLoading } = useCapabilities();
  const canEdit = !capLoading && (can(CAP.CELLS_MANAGE) || adminOn("cells"));
  const qc = useQueryClient();
  const toast = useToast();
  const { auth } = useAuth();
  const [editOpen, setEditOpen] = useState(false);
  const [pickOpen, setPickOpen] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["cell-details", id],
    queryFn: () => api.get(`/api/profiles/cells/${id}/details`).then((r) => r.data),
    // A dead id stays dead — retrying only delays the 404 screen.
    retry: (count, err) =>
      ![404, 422].includes(err?.response?.status) && count < 1,
  });

  // The edit modal's option lists — the register endpoint already ships them,
  // cached under the same key the /cells page uses, fetched only for editors.
  const { data: reg } = useQuery({
    queryKey: ["admin-cells"],
    queryFn: () => api.get("/api/profiles/admin/cells").then((r) => r.data),
    enabled: canEdit,
  });

  const inLoadMut = useMutation({
    mutationFn: (val) => api.put(`/api/profiles/admin/cells/${id}`, { in_load: val }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cell-details", id] });
      qc.invalidateQueries({ queryKey: ["admin-cells"] });
      toast.success(t("cellPage.saved"));
    },
    onError: (e) => toast.error(e?.response?.data?.detail || t("admin.profiles.error")),
  });

  // «Jarayonlar» — read by checklist task 3 alone (backend services/one_process).
  const procMut = useMutation({
    mutationFn: (val) => api.put(`/api/profiles/admin/cells/${id}`, { one_process: val }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cell-details", id] });
      qc.invalidateQueries({ queryKey: ["admin-cells"] });
      toast.success(t("cellPage.saved"));
    },
    onError: (e) => toast.error(e?.response?.data?.detail || t("admin.profiles.error")),
  });

  // Opened from a cell anywhere — back to that page; a link opened cold (a
  // leader's bot message) has none behind it and goes home: the route is
  // open to every role, «Yacheykalar» is not.
  const back = <BackButton />;

  if (isLoading) {
    // The page's own shape: the hero with its three person tiles, then the
    // full-width cards — so nothing jumps when the cell arrives.
    return (
      <Layout title={t("cellPage.title")}>
        <div className="mx-auto w-full max-w-4xl">
          {back}
          <div className="space-y-4">
            <div className="@container rounded-2xl p-5" style={CARD}>
              <SkeletonBlock className="h-7 w-28 mb-3" />
              <SkeletonBlock className="h-4 w-64" />
              <div className="mt-5 grid grid-cols-1 @2xl:grid-cols-3 gap-3">
                {[0, 1, 2].map((i) => <SkeletonBlock key={i} className="h-[76px] w-full rounded-xl" />)}
              </div>
            </div>
            <SkeletonBlock className="h-32 w-full rounded-2xl" />
            <SkeletonBlock className="h-56 w-full rounded-2xl" />
          </div>
        </div>
      </Layout>
    );
  }

  if (error) {
    // 422 = the :id segment isn't even a number — same "no such cell" story.
    const gone = [404, 422].includes(error?.response?.status);
    return (
      <Layout title={t("cellPage.title")}>
        <ErrorScreen
          inline
          tone={gone ? "neutral" : "danger"}
          icon={gone ? SearchX : AlertTriangle}
          code={gone ? "404" : undefined}
          title={gone ? t("cellPage.notFound") : t("error.title")}
          message={gone ? t("cellPage.notFoundMsg") : (error?.response?.data?.detail || t("error.reload"))}
          action={gone
            ? { label: t("profile.back"), onClick: goBack }
            : { label: t("error.reload"), onClick: () => refetch() }}
        />
      </Layout>
    );
  }

  const c = data.cell;
  const sup = data.supervisor;
  const leader = data.leader;
  // «Egasi» — the leader Verifix seats in the cell (null on a backend that
  // predates the slot, which reads exactly like a cell nobody owns).
  const owner = data.owner || null;
  const factory = data.factory;
  const act = data.activity || {};
  const skus = data.skus ?? [];   // ?? — an old worker during a swap sends none
  // The cell's technologists («Texnologlar biriktiruvi», docs/technologists.md)
  // — null on a worker that predates them, which says nothing either way.
  const technologists = data.technologists ?? null;
  const skuOps = skus.some((s) => s.op);
  // Working hours come resolved from the server (own pair, or the shift default
  // it inherits). Undefined on a backend that predates the register — the line
  // then reads exactly like a cell whose hours nobody has set.
  const hours = data.hours || null;
  // The Verifix live sync's block (null on a backend that predates it).
  const vfx = data.verifix || null;
  const pending = namedPending(vfx);
  const pendOf = (field) => pending.find((p) => p.field === field) || null;
  // «13.10 dan: X» beside a value in force — a change already waiting.
  const pendChip = (field) => {
    const p = pendOf(field);
    return p ? <PendingChip key={`pend-${field}`} from={p.from} name={linkValue(field, p.value, p.name, t, tl)} /> : null;
  };
  // Who may pick the «Boshqaruvchi» (backend `_may_pick_manager`): an admin (or
  // the cells page's admin grant) or a register editor anywhere, a brigadir on
  // their own unit's cell.
  const canPick = !c.archived_at && (
    canEdit || auth?.role === "admin" || adminOn("cells")
    || (auth?.role === "supervisor" && c.manager_id != null && Number(auth?.role_id) === c.manager_id));
  const onSavedText = (msg) => {
    qc.invalidateQueries({ queryKey: ["cell-details", id] });
    qc.invalidateQueries({ queryKey: ["admin-cells"] });
    if (msg) toast.success(msg);
  };

  const name = c.verifix_code || "";
  const factoryName = factory
    ? (factory[`name_${lang}`] || factory.name_ru || factory.name_uz || factory.code)
    : null;
  // att_included NULL = derived: a cell with a supervisor counts.
  const attResolved = c.att_included ?? !!sup;

  // Where and when the cell works: shift · hours (or that nobody set them) ·
  // plant. The hours' source — the cell's own pair or the shift default — is
  // on hover.
  const hoursSet = hours && hours.start && hours.end && hours.source !== "none";
  const dur = hoursSet ? fmtDur(hours.minutes, t) : null;
  const facts = [
    sup?.shift != null && (
      <span key="shift">{`${t("profile.shift")} ${sup.shift}`}</span>
    ),
    <span key="hours" className="inline-flex items-center gap-1.5"
          title={hoursSet ? t(hours.source === "own" ? "admin.shiftTimes.srcOwn" : "admin.shiftTimes.srcDefault") : undefined}>
      <Clock size={14} aria-hidden="true" style={{ color: "var(--text-3)" }} />
      {hoursSet ? (
        <>
          <span className="font-mono tabular-nums">{hours.start} → {hours.end}</span>
          {dur && <span style={{ color: "var(--text-3)" }}>({dur})</span>}
        </>
      ) : (
        <span style={{ color: "var(--text-3)" }}>
          {t("admin.shiftTimes.hoursLabel")}: {t("admin.shiftTimes.notSet")}
        </span>
      )}
    </span>,
    factoryName && (
      <span key="plant" className="inline-flex items-center gap-1.5">
        <FactoryIcon size={14} aria-hidden="true" style={{ color: "var(--text-3)" }} />
        {factoryName}
      </span>
    ),
  ].filter(Boolean);

  // The people. «Egasi» joins the «Boshqaruvchi»'s tile when it is the same
  // profile — compared by id; two cells nobody owns or runs are not «the same».
  const same = c.owner_id != null && c.owner_id === c.leader_id;
  const own = ownerNotes(owner, c.manager_id, t, tl, lang);
  const tiles = [
    {
      key: "sup", role: t("admin.profiles.colSupervisor"),
      raw: sup?.name || null, empty: t("admin.profiles.cellNoSupervisor"), warn: true,
      // Whose face the tile wears — the profile's key (`identity.profile_key`).
      profileKey: sup?.id ? `supervisor:${sup.id}` : undefined,
      meta: [
        sup?.archived && <span key="arch">{t("cellPage.archived")}</span>,
        pendChip("manager_id"),
      ],
    },
    {
      key: "mgr",
      role: same ? `${t("admin.profiles.colCellManager")} · ${t("admin.profiles.colCellOwner")}` : t("admin.profiles.colCellManager"),
      raw: leader?.name || null, empty: t("admin.profiles.cellUnassigned"), warn: true,
      profileKey: leader?.id ? `leader:${leader.id}` : undefined,
      tip: same ? own.tip : "",
      meta: [
        vfx?.manager_mode === "manual" && <ManualMark key="manual" />,
        pendChip("leader_id"),
        ...(same ? own.notes : []),
      ],
      action: canPick && (
        <Button size="sm" tint icon={<Flag size={12} />} onClick={() => setPickOpen(true)}>
          {t("cellMgr.pickTitle")}
        </Button>
      ),
    },
    !same && {
      key: "owner", role: t("admin.profiles.colCellOwner"),
      raw: owner?.name || null, empty: t("admin.profiles.cellUnassigned"), warn: false,
      profileKey: owner?.id ? `leader:${owner.id}` : undefined,
      tip: own.tip, meta: own.notes,
    },
    // Each technologist answering for the cell — their shift and the phone to
    // reach them on. A cell in the загрузка with nobody says so, quietly (the
    // register is kept on «Texnologlar biriktiruvi», not here); a cell outside
    // it gets no tile at all.
    ...(technologists || []).map((p) => ({
      key: `tech-${p.id}`, role: t("cellPage.technologist"), raw: p.name,
      employeeId: p.employee_id || undefined, plain: !p.employee_id,
      photoUrl: p.photo && canTechFace ? `/api/technologists/staff/${p.id}/photo?size=96` : undefined,
      meta: [
        p.shifts?.length > 0 && <span key="shift" className="tabular-nums">{fill(t("cellPage.techShift"), { s: p.shifts.join(" · ") })}</span>,
        p.phone && (
          <a key="phone" href={phoneHref(p.phone)} className="inline-flex items-center gap-1 tabular-nums whitespace-nowrap hover:underline underline-offset-2"
             style={{ color: "var(--text-2)" }}>
            <Phone size={11} aria-hidden="true" />{phoneText(p.phone)}
          </a>
        ),
      ],
    })),
    technologists && technologists.length === 0 && c.in_load && !c.archived_at && {
      key: "tech-none", role: t("cellPage.technologist"), raw: null, empty: t("cellPage.techNone"), warn: false,
    },
  ].filter(Boolean);
  // The tiles' grid, with no empty slot at any count: two side by side, three
  // in a row, four as 2 × 2, five as three over two.
  const n = tiles.length;
  const tileGrid = n === 3 ? "@2xl:grid-cols-3"
    : n === 5 ? "@md:grid-cols-2 @2xl:grid-cols-6"
    : n >= 6 ? "@md:grid-cols-2 @2xl:grid-cols-3"
    : "@md:grid-cols-2";
  const tileSpan = (i) => (n === 5 ? (i < 3 ? "@2xl:col-span-2" : "@2xl:col-span-3") : "");

  // The tables that hold days for this cell — the rest say nothing worth a row.
  const days = (n) => t("cellPage.actDays").replace("{n}", String(n));
  const last = (d) => t("cellPage.actLast").replace("{date}", fmtDate(d, lang) || "");
  const actItems = [
    act.attendance?.days > 0 && {
      key: "att", label: t("cellPage.actAttendance"), value: days(act.attendance.days),
      sub: [last(act.attendance.last),
            act.attendance.last_people > 0 ? t("cellPage.actPeople").replace("{n}", String(act.attendance.last_people)) : null],
    },
    act.ojidaniya?.days > 0 && {
      key: "idle", label: t("cellPage.actOjidaniya"), value: days(act.ojidaniya.days),
      sub: [last(act.ojidaniya.last)],
    },
    act.perenaladka?.days > 0 && {
      key: "setup", label: t("cellPage.actPerenaladka"), value: days(act.perenaladka.days),
      sub: [last(act.perenaladka.last),
            `Σ ${t("cellPage.actMin").replace("{n}", String(Math.round(act.perenaladka.minutes || 0)))}`],
    },
    act.production?.days > 0 && {
      key: "prod", label: t("cellPage.actProduction"), value: days(act.production.days),
      sub: [last(act.production.last)],
    },
  ].filter(Boolean);

  return (
    <Layout title={name}>
      <div className="mx-auto w-full max-w-4xl">
        {back}
        <div className="space-y-4">

          {c.archived_at && (
            <div className="rounded-2xl px-4 py-3 flex items-center gap-2.5 text-sm"
                 style={{ background: "rgba(148,163,184,0.12)", border: "1px solid rgba(148,163,184,0.28)", color: "var(--text-2)" }}>
              <Archive size={16} className="flex-shrink-0" style={{ color: "#94a3b8" }} />
              <span>
                {t("admin.profiles.cellArchivedBanner")
                  .replace("{date}", new Date(c.archived_at).toLocaleString("ru-RU", {
                    timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit", year: "numeric",
                    hour: "2-digit", minute: "2-digit",
                  }))
                  .replace("{by}", c.archived_by || "—")}
              </span>
            </div>
          )}

          {/* The hero: the code, where and when it works, who answers for it */}
          <div className="@container rounded-2xl p-5" style={CARD}>
            <div className="flex items-start gap-4 min-w-0">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="text-[28px] leading-none font-semibold font-mono tabular-nums break-all"
                        style={{ color: "var(--text-1)" }}>
                    {name}
                  </span>
                  {c.sap_code && <CodeChip>SAP · {c.sap_code}</CodeChip>}
                  {/* The work-centre group letter, right after the code it
                      qualifies (services/wc_group.py) — none for a lone cell. */}
                  {c.sap_code && <GroupBadge group={c.wc_group} title={wcGroupLabel(c.sap_code, c.wc_group)} />}
                  <CellTodayMark today={data.today} pill />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px]" style={{ color: "var(--text-2)" }}>
                  {facts}
                </div>
              </div>
              {canEdit && (
                <div className="flex-shrink-0">
                  {/* Secondary: the cell and its people are the page, not the pen. */}
                  <Button variant="secondary" icon={<Pencil size={13} />} onClick={() => setEditOpen(true)}>
                    {t("admin.profiles.edit")}
                  </Button>
                </div>
              )}
            </div>

            <div className={`mt-5 grid grid-cols-1 gap-3 ${tileGrid}`}>
              {tiles.map((p, i) => (
                <PersonTile key={p.key} role={p.role} raw={p.raw} shown={p.raw ? tl(p.raw) : ""}
                            // The cell's code narrows namesakes on /people — a
                            // brigadir is not one of the cell's own workers.
                            code={p.key === "sup" ? undefined : c.verifix_code} empty={p.empty} warn={p.warn}
                            meta={p.meta} tip={p.tip} action={p.action} profileKey={p.profileKey} photoUrl={p.photoUrl}
                            employeeId={p.employeeId} plain={p.plain} className={tileSpan(i)} />
              ))}
            </div>
          </div>

          {/* learn's attestation of the cell's people (2026-12-19) — nothing
              for a viewer without «Attestatsiya» or a cell nobody was tested in */}
          <CellAttest cellId={Number(id)} />

          {/* Accounting flags — switches for an editor, the answer for everybody */}
          <Card icon={Settings2} color={LOAD_ON} title={t("cellPage.secFlags")}>
            <div className="@container">
              <div className="grid grid-cols-1 @xl:grid-cols-3 gap-x-6 gap-y-4">
                <FlagCell label={t("cellPage.inLoad")}>
                  {canEdit
                    ? <SegmentedToggle
                        size="sm"
                        ariaLabel={t("cellPage.inLoad")}
                        value={c.in_load ? "1" : "0"}
                        onChange={(v) => {
                          if (inLoadMut.isPending) return;
                          const want = v === "1";
                          if (want !== Boolean(c.in_load)) inLoadMut.mutate(want);
                        }}
                        options={[
                          { value: "1", label: t("profile.zagruzka.on") },
                          { value: "0", label: t("profile.zagruzka.off") },
                        ]}
                      />
                    : <Tag color={c.in_load ? LOAD_ON : GREY}>
                        {t(c.in_load ? "cellPage.inLoadOn" : "cellPage.inLoadOff")}
                      </Tag>}
                </FlagCell>
                <FlagCell label={t("cellPage.oneProcess")}>
                  {canEdit
                    ? <SegmentedToggle
                        size="sm"
                        ariaLabel={t("cellPage.oneProcess")}
                        value={c.one_process ? "one" : "many"}
                        onChange={(v) => {
                          if (procMut.isPending) return;
                          const want = v === "one";
                          if (want !== Boolean(c.one_process)) procMut.mutate(want);
                        }}
                        options={[
                          { value: "one", label: t("cellPage.oneProcessOn") },
                          { value: "many", label: t("cellPage.oneProcessOff") },
                        ]}
                      />
                    : c.one_process
                      ? <ProcChip>{t("cellPage.oneProcessOn")}</ProcChip>
                      : <span className="text-[13px]" style={{ color: "var(--text-2)" }}>{t("cellPage.oneProcessOff")}</span>}
                </FlagCell>
                <FlagCell label={t("cellPage.attIncluded")}>
                  {/* The answer in force, and «Avtomatik» when nobody fixed it
                      (it then follows the brigadir). */}
                  <Tag color={attResolved ? GREEN : GREY}>
                    {t(attResolved ? "cellPage.attYes" : "cellPage.attNo")}
                    {c.att_included == null && <span style={{ fontWeight: 500 }}>· {t("cellPage.attAuto")}</span>}
                  </Tag>
                </FlagCell>
              </div>
            </div>
          </Card>

          {/* What the cell makes now — its lines in the unit's current catalog */}
          {skus.length > 0 && (
            <TableCard icon={Package} color="#f97316" title={t("cellPage.secSkus")}
              right={<span className="tabular-nums">{skus.length}</span>}>
              <thead>
                <tr>
                  <Th label={t("production.col.sapCode")} />
                  <Th label={t("production.col.name")} cls="w-full" />
                  {skuOps && <Th label={t("production.col.op")} />}
                  <Th label={t("production.col.labor")} hint={t("production.col.laborHint")} align="right" />
                  <Th label={t("production.col.uom")} />
                </tr>
              </thead>
              <tbody>
                {skus.map((s) => (
                  <tr key={s.id} className={canSku && s.key ? "cursor-pointer" : undefined}
                      onClick={canSku && s.key ? () => navigate(`/skus/view?k=${encodeURIComponent(s.key)}`) : undefined}>
                    <td className="px-3 py-2 tabular-nums">
                      {s.sap_code || "—"}
                      <GroupBadge group={s.wc_group} className="ml-1.5" />
                    </td>
                    <td className="px-3 py-2 max-w-0 truncate" title={tx(s.name)}>{tx(s.name)}</td>
                    {skuOps && <td className="px-3 py-2">{s.op ? tx(s.op) : ""}</td>}
                    <td className="px-3 py-2 text-right tabular-nums">{s.labor != null ? +s.labor.toFixed(2) : ""}</td>
                    <td className="px-3 py-2">{s.uom ? uomLabel(t, s.uom) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </TableCard>
          )}

          {/* Footprint across the cell-keyed tables — only those holding days */}
          {actItems.length > 0 && (
            <Card icon={Activity} color="#14b8a6" title={t("cellPage.secActivity")}>
              <div className="@container">
                <div className={`grid grid-cols-1 gap-3 ${ACT_COLS[actItems.length]}`}>
                  {actItems.map((a) => (
                    <div key={a.key} className="rounded-xl px-3.5 py-3 min-w-0" style={{ background: "var(--bg-inner)" }}>
                      <div className={LABEL} style={{ color: "var(--text-3)" }}>{a.label}</div>
                      <div className="mt-1 text-lg font-semibold tabular-nums leading-tight" style={{ color: "var(--text-1)" }}>
                        {a.value}
                      </div>
                      <div className="mt-0.5 text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>
                        {a.sub.filter(Boolean).join(" · ")}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </Card>
          )}

          {vfx && <VerifixCard vfx={vfx} pending={pending} owner={owner} t={t} tl={tl} />}

        </div>

        {/* Admin edit — the same form the /cells register opens */}
        {editOpen && (
          <CellFormModal
            mode="edit"
            // The form reads the waiting changes and the seat's name off the
            // register's row shape; this page holds them apart.
            item={{ ...c, pending: vfx?.pending || {}, owner: owner?.name || null }}
            units={(reg?.supervisors ?? []).filter((s) => !s.archived)}
            leaders={reg?.leaders ?? []}
            onClose={() => setEditOpen(false)}
            onSaved={onSavedText}
          />
        )}

        {/* The «Boshqaruvchi» picker alone — a brigadir's door on their cell */}
        {pickOpen && (
          <CellManagerDialog
            cell={c}
            subtitle={sup ? tl(sup.name) : undefined}
            onClose={() => setPickOpen(false)}
            onSaved={onSavedText}
          />
        )}

        {toast.node}
      </div>
    </Layout>
  );
}
