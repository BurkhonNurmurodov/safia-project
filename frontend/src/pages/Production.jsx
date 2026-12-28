import { useState, useMemo, useRef, useEffect, Fragment } from "react";
import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import {
  ChevronRight, ChevronDown,
  AlertTriangle, Pencil, Save, Plus, Trash2,
  Target, Users, ClipboardList, Clock, Gauge, Boxes, Loader2, Layers,
  Download, CheckCircle, Lock, Unlock, Undo2, Redo2, X, History,
  Archive, ArchiveRestore, Scale, ListOrdered, GripVertical, Check, ClipboardPen,
} from "lucide-react";
import Layout from "../components/layout/Layout";
import { SkeletonBlock, SkeletonTable } from "../components/ui/Skeleton";
import CellLink from "../components/ui/CellLink";
import { FilterPanel, OptsFilter, PickFilter } from "../components/ui/ColumnFilter";
import DayStepper from "../components/ui/DayStepper";
import StyledSelect from "../components/ui/StyledSelect";
import SearchInput from "../components/ui/SearchInput";
import ColumnsPicker from "../components/ui/ColumnsPicker";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import TableCard, { SectionHead, Th } from "../components/ui/DataTable";
import Modal from "../components/ui/Modal";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import Field from "../components/ui/FormField";
import Button from "../components/ui/Button";
import EmptyState from "../components/ui/EmptyState";
import GroupBadge from "../components/ui/GroupBadge";
import CountStepper from "../components/ui/CountStepper";
import { useToast } from "../components/ui/Toast";
import api from "../utils/api";
import { useAuth } from "../context/AuthContext";
import { useOpenFrom } from "../hooks/useOpenFrom";
import { useCapabilities, CAP } from "../hooks/useCapabilities";
import { usePageAccess } from "../hooks/usePageAccess";
import { canAccessPage } from "../config/pages";
import { usePersistentState } from "../hooks/usePersistentState";
import { useNavigate } from "react-router-dom";
import { QtyCell, QtyField } from "../components/ui/QtyCell";
import { useUrlScope } from "../hooks/useUrlScope";
import { dayParam } from "../utils/scopeLinks";
import useUndoStack, { useUndoHotkeys } from "../hooks/useUndoStack";
import { useLang } from "../context/LangContext";
import { useFactory, inFactory } from "../context/FactoryContext";
import { useFactorySection } from "../components/ui/FactorySelect";
import { useTranslit } from "../utils/transliterate";
import { CATEGORY_COLORS } from "../utils/chartPalette";
import { GREEN, AMBER, RED, vypColor, vypTone, loadColor, loadTone } from "../utils/statusBands";
// The bands these colours are judged by are an admin setting now, edited on
// «Smena hisoboti». This page paints them, so it subscribes: the helpers above
// answer from module state, and without the subscription this page would go on
// painting the defaults until something else happened to re-render it.
import useStatusBands from "../hooks/useStatusBands";
import { exportXlsx } from "../utils/exportXlsx";
import { GROUP_LETTERS, wcGroupLabel } from "../utils/wcGroup";
import { cellLabel } from "../utils/cellName";
import StaffingProofModal from "../components/production/StaffingProofModal";
import HourlyContainers from "../components/production/HourlyContainers";
import PositionModal from "../components/production/PositionModal";
import DayTiles from "../components/production/DayTiles";
import { PlanRequestButton, PlanRequestCell, PlanRequestModal } from "../components/production/PlanRequest";
import { diffOf, pctInk, pctText, refusal } from "../components/production/planRequestUtil";
import PriorityOrderModal, { teamKeyOf } from "../components/production/PriorityOrderModal";
import { ddmm, hhmm } from "../components/production/staffingClock";
import ActionMenu from "../components/ui/ActionMenu";
import useIsMobile from "../hooks/useIsMobile";
import useLeaderPhone from "../hooks/useLeaderPhone";
import { useFloorText, fill as fillF } from "./floorPhoneText";

// ── helpers ────────────────────────────────────────────────────────────────
// Timezone-safe: build/shift dates from calendar parts, never via toISOString()
// (which converts through UTC and drops a day east of Greenwich, e.g. Tashkent).
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const fmt = (v, d = 1) =>
  v === null || v === undefined || Number.isNaN(v) ? "—" : Number(v).toLocaleString("ru-RU", { maximumFractionDigits: d });
const pct = (v) => (v === null || v === undefined || Number.isNaN(v) ? "—" : `${(v * 100).toFixed(0)}%`);
// A row's «Вып %» — one spelling for the table cell and its Excel twin.
// Team-card workload: minutes ÷ 60 ÷ people = hours per person; "—" without people.
const laborHoursText = (labor, people, t, fmt) => {
  const n = Number(people);
  return n > 0 ? `${fmt(Number(labor || 0) / 60 / n, 1)} ${t("production.hourUnit")}` : "—";
};
const rowVyp = (r) => (r.total_labor ? r.actual_labor / r.total_labor : null);
// The decimals each numeric column prints with — read by the cell AND the
// export, so the file shows the very digits the table does.
// ПЛАН / ФАКТ and the SAP columns keep up to 2 decimals (2026-12-16): a SAP
// figure divided down (`pp_calc.STEP_DIV`) can be 0.42, and a whole-number cut
// printed it as a plan of 0. A whole number still prints without decimals.
const NUM_DEC = { labor: 2, people: 1, plan: 2, fact: 2, cap: 2, cnt: 0,
  actual_labor: 1, labor_total: 1, minutes: 1 };
// The Excel twin: a whole quantity keeps its «0» format, a fractional one «0.00».
const qtyDec = (v) => (Number.isInteger(Math.round(Number(v) * 100) / 100) ? 0 : NUM_DEC.plan);
// The four containers a position is packed into (services/pp_containers, the
// brigadirs' «Umar oka» form): a CAPACITY per container on the catalog line, in
// the same unit as the line's ПЛАН — a «kg» line's numbers are grams on both
// sides (2026-11-09, the operator) — and the count the day's plan needs,
// ROUNDUP(ПЛАН ÷ capacity), rounded to six places first, as the form does.
const CONTAINERS = [
  { id: "yellow", field: "cap_yellow" },   // rectangle
  { id: "round", field: "cap_round" },     // circular yellow
  { id: "grey", field: "cap_grey" },
  { id: "bucket", field: "cap_bucket" },
  { id: "box", field: "cap_box" },
];
const CONTAINER_BY_KEY = Object.fromEntries(CONTAINERS.flatMap((c) =>
  [[`cap_${c.id}`, { ...c, kind: "cap" }], [`cnt_${c.id}`, { ...c, kind: "cnt" }]]));
// «Jamoalar» → «Soatlik» is shown to these roles only (the operator,
// 2026-11-12, admins and shift managers; supervisors — brigadirs — added
// 2026-11-23).
const HOURLY_ROLES = ["admin", "shift-manager", "supervisor"];
const containerCount = (r, field) => {
  const cap = Number(r[field]);
  const plan = r.plan_qty;
  if (!cap || plan == null || Number.isNaN(Number(plan))) return null;
  const q = Number(plan) / cap;
  return Math.ceil(Math.round(q * 1e6) / 1e6);
};
// Excel inks for the screen's muted / warning text (light theme values).
const XL_SOFT = "#6b7280";
const XL_WARN = "#a16207";
// A «SAP» column number that differs from the row's ПЛАН/ФАКТ (light --status-bad).
const XL_BAD = "#b91c1c";
const XL_DASH = { t: "—", m: true };
// No remembered rows — one shared empty set, so «nothing kept» is one identity.
const NO_IDS = new Set();
const ddmmyyyy = (iso) => { const [y, m, d] = iso.split("-"); return `${d}.${m}.${y}`; };
// The page scope's shift filter — the platform runs two shifts and
// `Manager.shift` holds nothing else, so the control offers the same three
// answers everywhere rather than a set derived from the loaded rows.
const SHIFTS = ["all", "1", "2"];

// Status colours and the completion / load bands live in utils/statusBands.js —
// the «Smena hisoboti» table on Overview paints these same two figures, and one
// number must not read green here and yellow there. Both bands compare the
// WHOLE percent `pct` prints.

// per-команда identity colour — stable for a given work-center code (hash → palette),
// so the same team keeps its colour across the cards and the table regardless of order.
const WC_PALETTE = CATEGORY_COLORS; // shared generic-first category order
const wcColor = (wc) => {
  const s = String(wc ?? "");
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return WC_PALETTE[h % WC_PALETTE.length];
};
const hexToRgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

// «Команда» → the registry cell standing there: the backend resolves each
// work-center code against the cells registry (code → cells.sap_code) and rides
// the result on work_centers[].cell (and groups[].cell). As a TOOLTIP a cell is
// its CODE — with the group letter it carries — and the leader answerable for
// it, never its workshop name («A cell is its CODE», utils/cellName.js). The chip
// it sits on prints the work centre's code, so this is what says WHICH cell the
// link opens. `group` defaults to the cell's own letter.
const cellTitle = (cell, tl, group = cell?.wc_group) => (cell?.verifix_code
  ? cellLabel(wcGroupLabel(cell.verifix_code, group), cell.leader ? tl(cell.leader) : "")
  : "");

// Column definitions — labels/hints resolved via t() at render (see COLS map below).
// Order follows the ABC Excel ("Sheet1 ...") with ONE deliberate departure: ПЛАН
// comes before Факт (the operator's call, 2026-09-01). A row reads as "what was
// asked for, then what came of it", and the form's own order put the answer
// first.
// The «Excel» button is the brigadirs' «ABC форма» workbook (live formulas),
// and every column of THIS table the form lacks is inserted into it after ПЛАН
// (the operator, 2026-10-29: «keep that style, but when new columns are added
// add them also») — the visible ones, in the picker's order, each cell as
// `posExport` prints it. A new column needs a case in BOTH `posCell` and
// `posExport`; one missing from `posExport` still reaches the file through its
// raw field, never dropped. `edit` marks a column a person types on the table —
// the form paints it green, as it paints its own inputs.
const COLS = [
  { key: "seq", labelKey: "production.col.seq", align: "center", hintKey: "production.col.seqHint" },
  // «Navbat» (2026-11-12, the operator): which product the team makes first,
  // second… today — typed by the supervisor or the leader, counted inside one
  // team, read by the hourly containers timeline.
  { key: "priority", labelKey: "production.col.priority", align: "center", edit: true, hintKey: "production.col.priorityHint" },
  { key: "sap_code", labelKey: "production.col.sapCode", align: "left" },
  { key: "op", labelKey: "production.col.op", align: "center", hintKey: "production.col.opHint" },
  { key: "name", labelKey: "production.col.name", align: "left" },
  { key: "labor", labelKey: "production.col.labor", align: "center", hintKey: "production.col.laborHint" },
  // «O'lchov birligi» (2026-10-24, the operator's request): what this line's
  // REJA and FAKT are counted in. Directly after «Trud.» because that column is
  // the seconds ONE of these costs, so the pair reads as one statement; a
  // property of the position like the two beside it, never a verdict, so it
  // wears a neutral chip and no colour.
  { key: "uom", labelKey: "production.col.uom", align: "center", edit: true, hintKey: "production.col.uomHint" },
  { key: "wc", labelKey: "production.col.wc", align: "center" },
  // The line's GROUP at its Команда (services/wc_group.py) — beside the Команда
  // because it is the second half of that answer: which of the cells standing
  // at one work centre this line's minutes belong to.
  { key: "wc_group", labelKey: "production.col.group", align: "center", hintKey: "production.col.groupHint" },
  { key: "people", labelKey: "production.col.people", align: "center" },
  { key: "vyp", labelKey: "production.col.vyp", align: "center", hintKey: "production.col.vypHint" },
  { key: "plan", labelKey: "production.col.plan", align: "center", edit: true, hintKey: "production.col.planHint" },
  { key: "fact", labelKey: "production.col.fact", align: "center", edit: true, hintKey: "production.col.factHint" },
  // What the SAP file said for this line's SAP code at its Команда — read-only,
  // beside the two typed columns it is compared with. From
  // `pp_calc.TYPED_ONLY_FROM` (05.11.2026, the operator's call) ПЛАН/ФАКТ are
  // what a person typed and the file's numbers live here, counted by no figure.
  { key: "sap_plan", labelKey: "production.col.sapPlan", align: "center", hintKey: "production.col.sapPlanHint" },
  // «Farq %» (2026-12-23): how far ПЛАН is from «SAP reja» — admins only, with
  // the plan changes it was asked for (`absentCols`).
  { key: "plan_diff", labelKey: "production.planReq.pct", align: "center", hintKey: "production.planReq.pctHint" },
  { key: "sap_fact", labelKey: "production.col.sapFact", align: "center", hintKey: "production.col.sapFactHint" },
  // Where the two columns above come from — the file, or a person. It sits
  // directly after them because that is the question it answers.
  { key: "autofill", labelKey: "production.col.source", align: "center", hintKey: "production.col.sourceHint" },
  // «Reja o'zgarishi» (2026-12-23) — changing a plan nobody may type.
  // Admins only while it is tried (`absentCols`).
  { key: "plan_req", labelKey: "production.planReq.col", align: "center", hintKey: "production.planReq.colHint" },
  { key: "actual_labor", labelKey: "production.col.actualLabor", align: "center", hintKey: "production.col.actualLaborHint" },
  { key: "labor_total", labelKey: "production.col.totalLabor", align: "center", hintKey: "production.col.totalLaborHint" },
  { key: "minutes", labelKey: "production.col.minutes", align: "center" },
  { key: "pareto", labelKey: "production.col.pareto", align: "center", hintKey: "production.col.paretoHint" },
  // The four containers (CONTAINERS above), each a capacity typed on the line
  // and the count the plan needs — last, after «Pareto» (the operator's
  // call). Replaced «Kontiner krishka» on 2026-10-30.
  ...CONTAINERS.flatMap((c) => [
    { key: `cap_${c.id}`, labelKey: `production.col.cap.${c.id}`, align: "center", edit: true, hintKey: "production.col.capHint" },
    { key: `cnt_${c.id}`, labelKey: `production.col.cnt.${c.id}`, align: "center", hintKey: "production.col.cntHint" },
  ]),
];

// Notion-style column picker for the Positions table: per-profile pref key and
// the columns that can never be hidden (the row's identity).
const COL_PREF_KEY = "production.positions.cols";
const LOCKED_COLS = new Set(["name"]);
// Hidden until the reader unhides it. «Опер.» (the operator's call,
// 2026-09-02) is blank on almost every row, so it spent a column on nothing.
// «Манба» was hidden from everybody but an admin from 2026-09-09 until it was
// brought back for everyone on 2026-12-15 («SAP plan or by hand» — `planSource`).
// A default is not a lock: applied only while a profile has never saved a
// visibility choice — a saved `hidden` list, an empty one included («Show
// all»), is that person's answer and stands.
// «Guruh»: only an admin sets a line's group, and the Команда chip already
// carries the letter beside the code for everybody else.
const defaultHidden = (isAdmin) => (isAdmin ? ["op"] : ["op", "wc_group"]);
// The nine columns a day is typed and read by, in this order (2026-12-23, the
// operator: fewer columns, the rest of a product in its window) — the admins'
// first, everybody's from `NINE_FROM`. Everything else is in
// `PositionModal`, which a click on the row opens, and one press away in the
// picker. `NINE_ORDER` seats the hidden ones where COLS has them.
const NINE_COLS = ["seq", "priority", "sap_code", "name", "wc", "sap_plan", "plan", "fact", "vyp"];
const NINE_ORDER = COLS.map((c) => c.key).filter((k) => k !== "sap_plan" && k !== "vyp")
  .flatMap((k) => (k === "plan" ? ["sap_plan", "plan"] : k === "fact" ? ["fact", "vyp"] : [k]));
const NINE_HIDDEN = NINE_ORDER.filter((k) => !NINE_COLS.includes(k));
// When that table and the window open to EVERY role — 26 December 2026, 15:00
// Tashkent (the operator: «can you make it visible for all around 15:00-16:00»).
const NINE_FROM = Date.parse("2026-12-26T15:00:00+05:00");
// The group column exists only for a unit that HAS groups — on every other unit
// it would be a column of «—» and a picker row that toggles nothing, and a unit
// nobody has grouped must read exactly as it did before groups existed.
const GROUP_COL = "wc_group";
// «SAP reja» / «SAP fakt», and the two KPI cards worked out from them, are for
// these roles only (the operator: admins 2026-11-04, shift managers 2026-11-06,
// brigadirs 2026-12-03, leaders 2026-12-12 — their own team's lines).
// The server serves their figures to the same roles and nobody else
// (production.SAP_ROLES), so `absentCols` and the cards read this one list.
const SAP_COLS = ["sap_plan", "sap_fact"];
const SAP_ROLES = ["admin", "shift-manager", "supervisor", "leader"];
// The ten container columns (CONTAINERS above) — capacities and counts — are
// for these roles only from 2026-11-15 (the operator: the brigadirs' time to
// fill the capacities is over). Like the «SAP» pair they are ABSENT for
// everybody else, not merely hidden; the server takes a capacity from the same
// roles (production.CONTAINER_ROLES).
const CONTAINER_COLS = CONTAINERS.flatMap((c) => [`cap_${c.id}`, `cnt_${c.id}`]);
const CONTAINER_ROLES = ["admin", "shift-manager"];
// «O'lchov birligi» — the stored key («dona») to the word the reader sees. The
// four keys are served on the payload (services/pp_uom is their one definition,
// `catalog.uoms`), so this page holds no copy of the LIST — only of how each one
// is spelled in the reader's language.
// `t` answers with the KEY itself when a string is missing, so a fifth unit
// added on the backend before its four translations land would otherwise print
// «production.uom.tonna» at an operator. Compared explicitly: the stored key is
// what shows until somebody writes the word, which is readable and true.
const uomLabel = (t, v) => {
  if (!v) return "";
  const s = t(`production.uom.${v}`);
  return s && s !== `production.uom.${v}` ? s : v;
};
// The bulk control has to express BOTH «count these in dona» and «say nothing
// about them», and «say nothing» is the empty string — the very value a picker
// uses for «nothing chosen yet». So the clear rides a sentinel the save maps
// back to "" before it leaves the page. The CELL picker needs none: there the
// row's own value IS "" when the measure is not stated, so the two meanings
// never have to share one slot.
const UOM_CLEAR = "__clear__";
// Letters are served sorted, but a letter appended as an `extra` is not.
const byLetter = (a, b) => GROUP_LETTERS.indexOf(a) - GROUP_LETTERS.indexOf(b);
// A work centre is grouped when the dashboard lists groups under it (contract:
// its cells carry a letter, a line there carries one, or a group pin exists).
// That answers «are there letters to SHOW», never «is there a group to TYPE».
const isGrouped = (w) => Array.isArray(w?.groups) && w.groups.length > 0;
// Is the centre's «Кол-во» typed per group? Only while a CELL carries one of its
// letters. A centre lettered by ORPHANS alone (an unlettered cell, lines lettered
// «A» from an ABC file) has no group anybody can type — an orphan row is
// read-only and the backend refuses a new pin under its letter — so reading it as
// grouped left its «Bugungi fakt» typable nowhere on this page while pp_calc went
// on reading the whole-centre pin. Such a centre takes the ordinary input and its
// letters stay on screen as display-only badges. This decides every INPUT shape
// and every typed/complete rule; `isGrouped` is left deciding only the display.
const typesPerGroup = (w) => isGrouped(w) && w.groups.some((g) => !g.orphan);
// The letters a centre NOT typed per group still holds GROUP pins under. Two
// kinds of centre have them: one lettered by orphans alone (the pins sit on its
// `groups`), and a work centre ONE cell stands at — which lists no group at all
// (pp_calc's single-cell rule, 2026-12-05) and names the pins typed while it was
// shared in `pin_groups`. Either way the centre's one box shows their Σ, and
// emptying it has to clear each of them by name (`centreStaffRows`).
const pinLetters = (w) => (isGrouped(w)
  ? w.groups.filter((g) => g.people_overridden).map((g) => g.group)
  : (w?.pin_groups || []));

// A work centre the day plans NOTHING at (2026-10-26, the operator: «make it
// only possible to write Odam soni on the cells with plans» / «ignore the Odam
// soni where they're written on the cells without plan»). The backend decides
// it — `people_locked`, pp_calc's `day_has_plan` ∩ `q_by_wc` — and the page
// never re-derives it from `total_labor == 0`: a day whose plan has not landed
// at all locks nothing, so «no minutes on this row» and «no headcount may be
// typed here» are two different facts.
const isLocked = (w) => w?.people_locked === true;
// The pin such a row still HOLDS, as stored. pp_calc publishes `people` and
// `people_overridden` as the uncounted row this now is and hands the number
// over as `people_ignored` instead — so it stays readable on the page that
// collects it, and clearable.
const lockedPin = (w) => (w?.people_ignored ?? null);
const lockedGroupPin = (g) => (g?.people_ignored ?? null);
// What a centre's / a group's pin IS, locked or not — the value a body re-sends
// and an undo restores. Locked rows must go back untouched: the backend accepts
// an unchanged value and a clear on them and refuses a new or changed one
// (`_refuse_unplanned_pin`), so a Save about another work centre can never
// delete a stray and the row's own ✕ stays the one thing that does.
const storedPin = (w) => (isLocked(w) ? lockedPin(w) : (w?.people_overridden ? w.people : null));
const storedGroupPin = (w, g) => (isLocked(w) ? lockedGroupPin(g)
  : (g?.people_overridden ? g.people : null));
// Is a work centre's «Кол-во» a FACT for the whole centre, off the SAVED pins?
// Not typed per group (`typesPerGroup`): its pin — pp_calc raises the flag for a
// stored orphan pin as well, since that pin answers for the centre. Typed per
// group: once any group pin stands, every group a CELL
// carries needs its own — an ORPHAN letter has no cell and nobody to count, so
// it can never be what keeps a centre incomplete — and with no group pin, the
// whole-centre pin (the cells share it). `people_overridden` alone read a centre
// with one of two groups typed as fully typed: its ΣN and СР. ЗАГРУЖЕННОСТЬ lost
// their «*» while the «Кол-во» tab marked the same centre incomplete. ONE rule
// for the KPIs, the команда cards and that tab.
const typedCentre = (w) => {
  if (!typesPerGroup(w)) return !!w.people_overridden;
  if (w.groups.some((g) => g.people_overridden)) {
    return w.groups.filter((g) => !g.orphan).every((g) => g.people_overridden);
  }
  return w.people_whole != null;
};
// The draft key of one group's «Кол-во» — a work-centre code never holds «|».
const gKey = (wc, group) => `${wc}|${group}`;
// A group badge's tooltip: the cell carrying the letter, named by its CODE
// («7421 · A», wcGroupLabel — the order /cells and the backend print) and its
// leader — or, for an ORPHAN letter, that no cell of the unit carries it.
const groupTitle = (t, g, tl) => (g?.orphan ? t("production.group.orphan")
  : g?.cell?.verifix_code ? cellTitle(g.cell, tl, g.group) : g?.group);
// Why an untyped group's figure is not a typed fact. An untyped group a cell
// carries reads its SHARE of what the centre holds (wc_group.share) — the
// whole-centre pin while no group is typed — so that is named; an orphan has no
// cell at all; anything else is simply not entered.
const groupUntypedTitle = (t, w, g) => (g.orphan ? t("production.group.orphan")
  : g.people != null && w.people_whole != null && !w.groups.some((x) => x.people_overridden)
    ? t("production.group.wholeCell") : t("production.peopleNotEnteredCell"));

// «Manba» — where the row's ПЛАН came from: "sap" · "manual" — every row one
// of the two (the operator, 2026-12-15: «make it all same SAP and qo'lda»).
// Before `TYPED_ONLY_FROM` (05.11.2026) the file filled ПЛАН/ФАКТ unless the
// line's auto-fill switch said otherwise, so that switch is the answer. From
// then on ПЛАН is typed, except on a «ПЛАН из SAP» unit-day (`sap_locked`,
// services/sap_qty), where a SAP-coded line's ПЛАН IS the file's number — and
// a line nobody typed yet is still a typed line (the operator, 2026-12-15,
// asked for the column back: «SAP plan or by hand»).
const planSource = (r, typedOnly) => {
  if (!typedOnly) return r.sap_filled !== false ? "sap" : "manual";
  // `sap_locked`: the unit's «ПЛАН из SAP» (the plan IS the file's);
  // `sap_line`: the line's own «Manba» mark — a label, it moves no number.
  return r.sap_locked || r.sap_line ? "sap" : "manual";
};

// A catalog line's identity, as its day rows and its plan changes are keyed.
const reqLineKey = (r) => `${r.qty_key}\u0001${r.work_center}\u0001${r.line_key}`;

// «Farq %»: the ПЛАН the row shows against its «SAP reja»; null = no pair.
const planDiff = (r, plan) => diffOf(r.sap_plan_qty, plan);

// Sort accessor per column — mirrors how each cell derives its value, so a header
// click sorts on exactly what the row shows. Returns null for "missing" cells
// (no labour / no plan) so they sink to the bottom regardless of direction.
const sortVal = (r, key, typedOnly) => {
  switch (key) {
    case "seq":          return r.seq ?? null;
    case "priority":     return r.priority ?? null;
    case "sap_code":     return r.sap_code;
    case "op":           return r.op ?? null;
    case "name":         return r.name;
    case "labor":        return r.has_labor ? r.labor_time : null;
    case "wc":           return r.work_center;
    case "wc_group":     return r.wc_group ?? null;
    case "uom":          return r.uom ?? null;
    case "people":       return r.people;
    case "vyp":          return r.total_labor ? r.actual_labor / r.total_labor : null;
    case "fact":         return r.actual_qty;
    // Groups the manual rows together; the chip below says which is which.
    case "autofill":     return planSource(r, typedOnly) === "sap" ? 1 : 0;
    case "plan":         return r.plan_qty;
    // Lines a request can be made on come together; an approved one first.
    case "plan_req":     return r.plan_approved ? 2 : r.sap_locked ? 1 : 0;
    case "sap_plan":     return r.sap_plan_qty ?? null;
    case "plan_diff":    return planDiff(r, typedOnly && !r.sap_locked && !r.plan_overridden ? null : r.plan_qty);
    case "sap_fact":     return r.sap_actual_qty ?? null;
    case "actual_labor": return r.actual_labor;
    case "labor_total":  return r.total_labor;
    case "minutes":      return r.minutes;
    case "pareto":       return r.pareto;
    default: {
      const c = CONTAINER_BY_KEY[key];
      if (!c) return null;
      return c.kind === "cap" ? (r[c.field] ?? null) : containerCount(r, c.field);
    }
  }
};

// ── thin progress bar ────────────────────────────────────────────────────────
function Bar({ value, color, height = 6, track = "var(--bg-inner)" }) {
  const w = Math.max(0, Math.min(1, value ?? 0)) * 100;
  return (
    <div className="rounded-full overflow-hidden w-full" style={{ height, background: track }}>
      <div className="h-full rounded-full" style={{ width: `${w}%`, background: color, transition: "width .35s ease" }} />
    </div>
  );
}

// ── KPI tile ────────────────────────────────────────────────────────────────
function Kpi({ label, value, icon: Icon, accent, bar, barColor, primary, title, className = "" }) {
  return (
    <div
      title={title}
      className={`rounded-2xl px-4 py-3.5 flex-1 min-w-[150px] max-md:min-w-0 max-md:px-3 ${className}`}
      style={{
        background: primary ? "var(--brand-bg)" : "var(--bg-card)",
        border: `1px solid ${primary ? "var(--brand-border)" : "var(--border)"}`,
      }}
    >
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[10px] max-md:text-xs uppercase tracking-wider max-md:tracking-wide font-semibold text-[var(--text-4)] max-md:text-[var(--text-3)]">{label}</span>
        {Icon && <Icon size={15} style={{ color: accent || "var(--text-4)", opacity: 0.85 }} />}
      </div>
      <div className="text-2xl font-bold tabular-nums leading-none" style={{ color: accent || "var(--text-1)" }}>{value}</div>
      {bar !== undefined && <div className="mt-2.5"><Bar value={bar} color={barColor || accent || "var(--brand)"} height={5} /></div>}
    </div>
  );
}

// ── completion cell (Вып %) — bar + colour ───────────────────────────────────
function VypCell({ value }) {
  if (value == null) return <span style={{ color: "var(--text-4)" }}>—</span>;
  const c = vypColor(value);
  return (
    <div className="flex items-center gap-2 justify-center">
      <div className="w-10 hidden sm:block"><Bar value={value} color={c} height={4} /></div>
      <span className="tabular-nums font-semibold" style={{ color: c, minWidth: 46, textAlign: "right" }}>{pct(value)}</span>
    </div>
  );
}

// ── a team's headcount on a leader's phone card (2026-11-21) ─────────────────
// «Odam soni» typed on the team card itself, so a leader fills the whole day —
// people, then each line's REJA / FAKT — on one screen (the «Odamlar soni» tab
// is not offered on a leader's phone). The count template at a finger's 44px:
// − / + are one tap each, the box takes a typed number. A run of presses is
// ONE save: the figure goes out after a short pause, or at once when the box
// loses focus, through the tab's own body (`headcountBody` → /staffing), so the
// write, its undo and every rule about group pins are the tab's. «Saqlandi»
// answers in a slot that is always there, so nothing on the card moves.
const HEADCOUNT_PAUSE_MS = 900;
function HeadcountField({ value, onCommit, disabled = false, label, aria, savedText, hint = null }) {
  const [draft, setDraft] = useState(value ?? null);
  const [saved, setSaved] = useState(false);
  const timer = useRef(null);
  const savedTimer = useRef(null);
  const pending = useRef(false);
  // The server's figure takes over whenever no change of ours is waiting.
  useEffect(() => { if (!pending.current) setDraft(value ?? null); }, [value]);
  useEffect(() => () => { clearTimeout(timer.current); clearTimeout(savedTimer.current); }, []);
  const commit = async (n) => {
    clearTimeout(timer.current);
    if (!pending.current) return;
    pending.current = false;
    if ((n ?? null) === (value ?? null)) return;
    const ok = await onCommit(n ?? null);
    if (ok) {
      setSaved(true);
      clearTimeout(savedTimer.current);
      savedTimer.current = setTimeout(() => setSaved(false), 1800);
    } else {
      setDraft(value ?? null);   // refused: the box shows what stands
    }
  };
  const change = (n) => {
    setDraft(n);
    pending.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => commit(n), HEADCOUNT_PAUSE_MS);
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2 text-xs" style={{ color: "var(--text-3)" }}>
        <span className="font-medium">{label}</span>
        {/* One slot, always there: why the box is shut (no plan yet), or the
            «Saqlandi» that answers a save. */}
        {hint ? <span className="text-right">{hint}</span> : (
          <span aria-live="polite" className="inline-flex items-center gap-1 transition-opacity"
            style={{ color: "var(--status-ok)", opacity: saved ? 1 : 0 }}>
            <Check size={13} aria-hidden="true" />{savedText}
          </span>
        )}
      </div>
      <CountStepper size="lg" fill min={1} max={999} value={draft} disabled={disabled}
        onChange={change} onBlur={() => commit(draft)} aria-label={aria} placeholder="—" />
    </div>
  );
}

// ── catalog edit-modal input (Сап код / Наименование / Труд. / Команда) ───────
// The standard full-width modal text input (matches the Concerns/Staff forms).
function ModalInput({ value, onChange, type = "text", className = "", placeholder }) {
  return (
    <input
      value={value}
      type={type}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full rounded-lg px-3 py-2 text-sm outline-none ${className}`}
      style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-1)" }}
    />
  );
}

// Catalog form body — the editable catalog fields (Сап код / Команда /
// Наименование / Труд. / Опер. / SAP auto-fill), shared by the create and edit
// modals so both stay identical. `draft` = { sap_code, name, labor_time,
// work_center, op, auto_fill }; `setDraft` is the curried (key) => (value) => …
// updater. A blank фаза keeps the cell following the day's фаза upload.
//
// `groupOpts` = [{ group, code }] — the letters this line may carry at the
// Команда the draft names right now (its cells' letters, plus the line's own),
// each with the verifix code of the cell that carries it (a cell is its CODE, so
// that is the one fact that tells the reader which cell a letter is). Empty ⇒
// the field is not drawn at all: a work centre nobody has grouped offers only
// «—», and a control with one answer is a control that says nothing.
//
// `mode` narrows the form for a holder of «Zagruzka fayli — SAP kodlari»
// (`CAP.CATALOG_SAP`, never an admin): "create" draws the four fields its door
// takes (code, Команда, name, Трудоемкость); "sap" draws the code alone and
// names the line it belongs to, read-only. "full" is the admin's form.
function CatalogFields({ draft, setDraft, groupOpts = [], uomOpts = [], mode = "full", line = null,
                         sapSwitch = true, wcOpts = [] }) {
  const { t } = useLang();
  if (mode === "sap") {
    return (
      <>
        <Field label={t("production.col.sapCode")} hint={t("production.cat.codeOptional")}>
          <ModalInput value={draft.sap_code} onChange={setDraft("sap_code")} className="font-mono" />
        </Field>
        {/* Which line this is, as the table names it — read-only: the grant
            reaches the code and nothing else, and a disabled input would read
            as a field that is merely waiting to be unlocked. */}
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs mt-1">
          <dt style={{ color: "var(--text-3)" }}>{t("production.col.name")}</dt>
          <dd className="min-w-0 truncate" style={{ color: "var(--text-1)" }} title={line?.name || undefined}>
            {line?.name || "—"}
          </dd>
          <dt style={{ color: "var(--text-3)" }}>{t("production.col.wc")}</dt>
          <dd className="font-mono" style={{ color: "var(--text-1)" }}>{line?.work_center || "—"}</dd>
        </dl>
        <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-3)" }}>
          {t("production.sapGrant.onlyCode")}
        </p>
      </>
    );
  }
  const full = mode !== "create";
  // The auto-fill switch appears only on a CODED line, because only a coded one
  // has a choice to make: the фаза file reaches a position through its SAP code,
  // so a code-less line is entered by hand whatever the flag says (the backend
  // answers the same way — a 400 rather than a setting nothing honours). It
  // follows the code box live, so typing a code reveals it.
  const hasCode = (draft.sap_code ?? "").trim() !== "";
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        {/* only the code field carries a hint, so BOTH cells of the row take
            `alignTop` — otherwise the hint's height pushes Команда's input a
            line below its partner's (see FormField). */}
        <Field label={t("production.col.sapCode")} hint={t("production.cat.codeOptional")} alignTop>
          <ModalInput value={draft.sap_code} onChange={setDraft("sap_code")} className="font-mono" />
        </Field>
        {/* Команда is PICKED from the unit's teams, never typed (2026-11-09):
            a typo made a team nobody runs. */}
        <Field label={t("production.col.wc")} required alignTop>
          <StyledSelect
            value={draft.work_center ?? ""}
            onChange={setDraft("work_center")}
            searchable
            options={wcOpts}
          />
        </Field>
      </div>
      <Field label={t("production.col.name")}>
        <ModalInput value={draft.name} onChange={setDraft("name")} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={`${t("production.col.labor")} — ${t("production.col.laborHint")}`}>
          <ModalInput value={draft.labor_time} onChange={setDraft("labor_time")} type="number" />
        </Field>
        {full && (
          <Field label={t("production.col.op")}>
            <ModalInput value={draft.op ?? ""} onChange={setDraft("op")} className="font-mono" />
          </Field>
        )}
      </div>
      {/* «O'lchov birligi» — never a free-text box: four options and «not
          stated», so one position can never be «dona» and another «dоna». The
          hint is the consequence, not a description: it says what the unit
          qualifies, since no figure on the page reads it. */}
      {full && uomOpts.length > 0 && (
        <Field label={t("production.uom.label")} hint={t("production.uom.fieldHint")}>
          <StyledSelect
            value={draft.uom ?? ""}
            onChange={setDraft("uom")}
            options={[
              { value: "", label: t("production.uom.none") },
              // The label IS a plain string, so `StyledSelect` already reads
              // it for the closed trigger — a `title` here would only repeat
              // the word the reader can already see.
              ...uomOpts.map((u) => ({ value: u, label: uomLabel(t, u) })),
            ]}
          />
        </Field>
      )}
      {full && groupOpts.length > 0 && (
        // The hint is the consequence, not a description: the letter is written
        // on THIS line and on no other (2026-09-18), so the two operations of one
        // position may name two cells — which is what the hint has to say, since
        // until that date choosing it here moved every line of the SKU.
        <Field label={t("production.col.group")} hint={t("production.group.fieldHint")}>
          <StyledSelect
            value={draft.wc_group ?? ""}
            onChange={setDraft("wc_group")}
            options={[
              { value: "", label: "—" },
              ...groupOpts.map(({ group, code }) => ({
                value: group,
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <GroupBadge group={group} />
                    {code
                      ? <span className="font-mono">{code}</span>
                      : <span style={{ color: "var(--text-4)" }}>{t("production.group.noCell")}</span>}
                  </span>
                ),
                title: code ? wcGroupLabel(code, group) : group,
              })),
            ]}
          />
        </Field>
      )}
      {/* `sapSwitch` false on a day ПЛАН/ФАКТ are typed only (pp_calc.TYPED_ONLY_FROM):
          the switch decides whether the file fills them, which it no longer does. */}
      {full && hasCode && sapSwitch && (
        <Field label={t("production.autofill.label")} hint={t("production.autofill.hint")}>
          <SegmentedToggle
            fill
            value={draft.auto_fill === false ? "manual" : "sap"}
            onChange={(v) => setDraft("auto_fill")(v === "sap")}
            options={[["sap", t("production.autofill.sap")],
                      ["manual", t("production.autofill.manual")]]}
            ariaLabel={t("production.autofill.label")}
          />
        </Field>
      )}
    </>
  );
}

// Revealed-row action button — matches the Concerns / Staff requests ActionBtn
// (outlined chip, icon + label), so the selected-row action strip here reads the
// same as those tables. `loading` swaps the icon for a spinner and disables.
function ActionBtn({ icon: Icon, label, color, onClick, loading }) {
  return (
    <button
      onClick={onClick}
      disabled={loading}
      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-opacity"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border-md)", color: color || "var(--text-2)", opacity: loading ? 0.6 : 1 }}
    >
      {loading ? <Loader2 size={12} className="animate-spin" /> : <Icon size={12} />} {label}
    </button>
  );
}

// ── raw SAP file view (Фаза / Заголовок) ─────────────────────────────────────
// The two views RawView serves. THE list — the tab options, the render guard and
// the persisted-pick fallback all read it, so a role that cannot see these tabs
// cannot be left sitting on one of them either.
const RAW_VIEWS = ["faza", "zaga"];

function RawView({ fileType, date, managerParam, ready = true }) {
  const { t } = useLang();
  const [search, setSearch] = usePersistentState("production_raw_search", "");
  const { data, isLoading } = useQuery({
    queryKey: ["production-raw", fileType, date, managerParam.manager_id ?? "self"],
    queryFn: () => api.get("/api/production/raw", { params: { file_type: fileType, date, ...managerParam } }).then((r) => r.data),
    enabled: ready,
  });
  // clear a stale query when the file/date changes so its matches don't hide the new rows
  // (mount-guarded so the restored search survives the first render)
  const searchResetMounted = useRef(false);
  useEffect(() => {
    if (!searchResetMounted.current) { searchResetMounted.current = true; return; }
    setSearch("");
  }, [fileType, date]);

  // free-text filter across every column — the endpoint returns all rows, so this is client-side
  const rows = data?.rows;
  const filteredRows = useMemo(() => {
    if (!rows) return [];
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.some((cell) => cell != null && String(cell).toLowerCase().includes(q)));
  }, [rows, search]);

  if (isLoading) return (
    <div className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <SkeletonTable rows={8} cols={6} />
    </div>
  );
  if (!data?.present) {
    return (
      <div className="rounded-2xl p-8 text-center text-sm" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-4)" }}>
        {t("production.file")} «{fileType === "faza" ? t("production.viewFaza") : t("production.viewZaga")}» {t("production.notLoadedForDate")}
      </div>
    );
  }
  // The denominator is what the FILE holds for this date, not what this viewer
  // was served. A viewer pinned to part of the plant (supervisor / leader /
  // shift-manager) is served a slice, and printing «85 rows» over a slice reads
  // as the whole upload — the misreading this view was just fixed for. Falls
  // back to the served count, so a bundle talking to a backend that does not
  // send `total_rows` renders exactly what it always did.
  const fileRows = data.scoped ? (data.total_rows ?? data.row_count) : data.row_count;
  const filtering = filteredRows.length !== fileRows;
  return (
    <div className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs" style={{ borderBottom: "1px solid var(--border)", color: "var(--text-3)" }}>
        <span className="font-semibold truncate" style={{ color: "var(--text-2)" }}>{data.filename || "—"}</span>
        <span className="flex-shrink-0 tabular-nums">{filtering ? `${filteredRows.length} / ${fileRows}` : fileRows} {t("production.rows")}{data.uploaded_at ? " · " + new Date(data.uploaded_at).toLocaleString("ru-RU") : ""}</span>
      </div>
      <div className="px-4 py-2.5" style={{ borderBottom: "1px solid var(--border)" }}>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder={t("production.rawSearchPlaceholder")}
          className="w-full sm:w-64"
          inputClassName="text-xs pl-8 pr-7 py-1.5"
        />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs whitespace-nowrap" style={{ color: "var(--text-1)" }}>
          <thead>
            <tr style={{ color: "var(--text-3)", background: "var(--bg-inner)" }}>
              {data.columns.map((c, i) => (
                <th key={i} className="px-3 py-2 font-medium text-left">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={data.columns.length || 1} className="px-3 py-8 text-center" style={{ color: "var(--text-4)" }}>
                  {t("production.noMatch")}
                </td>
              </tr>
            ) : filteredRows.map((r, ri) => (
              <tr key={ri} className="transition-colors hover:bg-[var(--bg-inner)]" style={{ borderTop: "1px solid var(--border)" }}>
                {r.map((cell, ci) => {
                  const num = typeof cell === "number";
                  return (
                    <td key={ci} className={`px-3 py-1.5 ${num ? "text-right tabular-nums" : "text-left"}`} style={ci === 0 ? { color: "var(--text-3)" } : undefined}>
                      {cell === null || cell === undefined || cell === "" ? "—" : String(cell)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── «Odamlar soni» tab ───────────────────────────────────────────────────────
// Two tables side by side.
//   LEFT  — what the formula SUGGESTS: N = ROUND(W × Σmehnat / S), with S = the
//           day's productive minutes per head. The efficiency box on top drives
//           it; «Qo'llash» only re-runs this preview, nothing is written, so a
//           brigadir can try «what if 90%» before committing.
//   RIGHT — the day's ACTUAL numbers, typed by the brigadir. Blank = follow the
//           formula, identical semantics to the staffing-card pin.
// Save writes the efficiency AND every pin in one call; the whole page (load %,
// ЛЮДИ, Минут, KPIs) then recomputes off them, for THIS date only.
const roundHalfUp = (x) => Math.floor(x + 0.5);

// The efficiency % is anchored to the real shift clock: N% × shift_min (480) =
// productive minutes per head, so 85% → 408. (The Excel's legacy «Для 85% труд»
// = 425 was 85% of a 500-minute nominal base — deliberately dropped: it made the
// suggestion staff cells to 88.5%+ of the shift while the load cards divide by
// 480, so a cell staffed "at 85%" showed ~100% load.)

// Both tables pin every row to ONE height so the cell rows sit side by side —
// a text row and a row of inputs are naturally 10px apart, which compounds down
// the table. Tall enough to clear the inputs (34px + padding).
const PT_ROW = "h-[48px]";

// The rows ONE grouped work centre contributes to POST /api/production/staffing.
// `groupPeople` = [[letter, people|null], …] — the value each group should hold.
//
// Normally that is a header row carrying the centre's штатка (people null) plus
// one row per group: once the body names a group, the groups are authoritative
// and the whole-centre «Кол-во» is cleared. The ONE exception is a centre that
// still holds a whole-centre figure while no group has been typed, on the
// server or in this save: it goes back as the ordinary row carrying that figure.
// Sending the grouped shape there would erase a number somebody typed on a save
// that was about something else — a штатка, another team — and the hint under
// the card already asks for it to be retyped per group. Typing any group moves
// the centre onto the grouped shape, which is also what the backend does to the
// whole-centre figure the moment a group pin is written.
//
// Shared by the tab's Save and by its undo snapshot, so the inverse of a save is
// always built by the same rule as the save itself.
function groupedStaffRows(w, shtatka, groupPeople) {
  const anyGroup = w.groups.some((g) => g.people_overridden) || groupPeople.some(([, v]) => v != null);
  if (w.people_whole != null && !anyGroup) {
    return [{ work_center: w.work_center, people: w.people_whole, shtatka }];
  }
  return [
    { work_center: w.work_center, people: null, shtatka },
    ...groupPeople.map(([group, people]) => ({ work_center: w.work_center, group, people })),
  ];
}

// The rows a centre NOT typed per group contributes (`typesPerGroup` false) —
// ungrouped, lettered by orphans alone, or a single-cell work centre. The
// ordinary row, with one exception that CLEARS: a stored group pin still answers
// for such a centre (`pinLetters` — pp_calc folds it into `people`, and the box
// seeds from that), while a whole-centre row with no people leaves group pins
// standing — the backend drops them only for a typed figure — so an emptied box
// would spring back to the very number just removed.
// Emptying goes out as the grouped shape instead, every stored letter null: a
// clear is never refused for a letter no cell carries, only a NEW pin is.
// Shared by the tab's Save and its undo snapshot, like `groupedStaffRows`.
function centreStaffRows(w, people, shtatka) {
  const stored = pinLetters(w);
  if (people == null && stored.length) {
    return [
      { work_center: w.work_center, people: null, shtatka },
      ...stored.map((group) => ({ work_center: w.work_center, group, people: null })),
    ];
  }
  return [{ work_center: w.work_center, people, shtatka }];
}

// The rows a LOCKED centre contributes — its pins exactly as they stand, so an
// ordinary Save re-sends them and only a ✕ turns one into null. A centre holding
// GROUP pins sends the grouped shape (the backend answers at one level: a listed
// group is authoritative and the whole-centre pin is cleared), which is why the
// two are never mixed; one holding only a whole-centre pin sends that — through
// `centreStaffRows`, so the ✕ on a single-cell work centre whose stray is stored
// under a letter clears that pin too (`pinLetters`).
function lockedStaffRows(w, shtatka, people, groupPeople) {
  if (groupPeople.length) {
    return [
      { work_center: w.work_center, people: null, shtatka },
      ...groupPeople.map(([group, p]) => ({ work_center: w.work_center, group, people: p })),
    ];
  }
  return centreStaffRows(w, people, shtatka);
}

// The groups of a locked centre that hold a pin — the ones `lockedStaffRows`
// carries and the ones whose ✕ has something to clear.
const lockedGroups = (w) => (w.groups || []).filter((g) => lockedGroupPin(g) != null);

// `canEditEff` gates the EFFICIENCY box separately from the cell rows: it pins
// the whole brigadir's unit for the day, so a leader — whose page is cut to
// their own cells — may type their cells' headcount but never re-time cells
// that are not theirs. Their save carries rows only; the backend refuses a
// `productive_min` from a cell-scoped caller and leaves the unit's pin alone.
//
// «Bugungi fakt» → ШТАТКА is READ, never typed (2026-10-05, the operator): the
// people Verifix put in each work centre's cells that day — the direct roles the
// загрузка counts (`_verifix_staffing` in routers/production.py, off the day's
// saved attendance). `verifix.read` false = the day has not been read from
// Verifix yet, which is «—», never 0. The day's штатка pin is no longer written
// from here: a save sends back whatever is stored, so it moves nothing.
function PeopleTab({ wcs, constants, verifix, date, managerParam, loading, canEdit, canEditEff = canEdit, hint, onSave, saving, savedAt }) {
  const { t } = useLang();
  const { tl } = useTranslit();
  const shiftMin = Number(constants?.shift_min) || 480;
  const curPm = Number(constants?.productive_min) || 408;
  const pctOf = (min) => Math.round((min / shiftMin) * 1000) / 10;   // 408 → 85
  const minOf = (p) => (p * shiftMin) / 100;                         // 85 → 408

  const [effPct, setEffPct] = useState(() => String(pctOf(curPm)));
  const [appliedPm, setAppliedPm] = useState(curPm);
  const [draft, setDraft] = useState({});

  // Re-seed only when the SAVED state changes (date switch, brigadir switch, or
  // our own save landing) — a background refetch returning identical pins must
  // not wipe what the user is in the middle of typing.
  // A centre typed per group keeps its typed figures on its GROUPS, so they are
  // part of the saved state too — a group pin landing must re-seed like any
  // other. An orphan-only centre's box seeds from `people`, which already moves
  // with a stored orphan pin, so its letters need no draft of their own.
  // A LOCKED centre seeds from `people_ignored` — the pin it still holds —
  // because its `people` is null by then: seeding from that would send `people:
  // null` on the next Save and silently delete a stray nobody had asked about.
  const draftGroups = (w) => (typesPerGroup(w) || isLocked(w) ? (w.groups || []) : []);
  const seedKey = wcs.map((w) => `${w.work_center}:${storedPin(w) ?? ""}`
    + draftGroups(w).map((g) => `/${g.group}=${storedGroupPin(w, g) ?? ""}`).join("")).join("|");
  useEffect(() => {
    setDraft(Object.fromEntries(wcs.flatMap((w) => [
      [w.work_center, { people: storedPin(w) != null ? String(storedPin(w)) : "" }],
      // One draft per group, keyed `${wc}|${group}`.
      ...draftGroups(w).map((g) => [gKey(w.work_center, g.group), {
        people: storedGroupPin(w, g) != null ? String(storedGroupPin(w, g)) : "",
      }]),
    ])));
  }, [seedKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setEffPct(String(pctOf(curPm))); setAppliedPm(curPm); }, [curPm]); // eslint-disable-line react-hooks/exhaustive-deps

  const typedPct = Number(String(effPct).replace(",", "."));
  // capped by the shift itself — a head can't be productive longer than the clock
  const pctValid = Number.isFinite(typedPct) && typedPct > 0 && minOf(typedPct) <= shiftMin;
  const previewPm = pctValid ? minOf(typedPct) : curPm;   // minutes + share follow typing

  // The suggestion runs off the CONFIGURED штатка, so it stays a stable
  // reference to compare the typed actuals against. S is always W × the
  // previewed per-head minutes — which is exactly what saving the % makes the
  // backend do, so the preview can never promise a number Save won't deliver.
  // (W then cancels out: N = ROUND(Q / pm).)
  // A GROUP row runs the same formula with its own share of the minutes as Q and
  // the work centre's W — the group has no штатка of its own, and the backend's
  // `people_calc` for a group is exactly ROUND(W × total_labor ÷ S).
  const suggestQ = (shtatka, labor, pm) => {
    const W = Number(shtatka) || 0;
    const Q = Number(labor) || 0;
    const S = W * pm;
    return S > 0 && W > 0 ? roundHalfUp((W * Q) / S) : 0;
  };
  const suggest = (w, pm) => suggestQ(w.shtatka_cfg, w.total_labor, pm);

  const setCell = (code, key) => (v) =>
    setDraft((d) => ({ ...d, [code]: { ...(d[code] || { people: "" }), [key]: v } }));

  const num = (v) => {
    const s = String(v ?? "").trim();
    if (s === "") return null;
    const n = Number(s.replace(",", "."));
    return Number.isFinite(n) ? Math.round(n) : null;
  };

  const dirty =
    (canEditEff && pctValid && Math.abs(previewPm - curPm) > 0.001) ||
    wcs.some((w) => {
      const d = draft[w.work_center] || { people: "" };
      // A LOCKED centre has no input at all; its ✕ emptying a draft is the one
      // thing that can make it dirty, on the centre or on one of its groups.
      if (isLocked(w)) {
        return String(storedPin(w) ?? "") !== String(d.people).trim()
          || lockedGroups(w).some((g) => String(lockedGroupPin(g)) !==
            String((draft[gKey(w.work_center, g.group)] || { people: "" }).people).trim());
      }
      // A centre typed per group has no «Кол-во» input of its own — its groups
      // are. An ORPHAN group is read-only, so it can never make the tab dirty.
      if (typesPerGroup(w)) {
        return w.groups.some((g) => !g.orphan &&
          String(g.people_overridden ? g.people : "")
            !== String((draft[gKey(w.work_center, g.group)] || { people: "" }).people).trim());
      }
      return String(w.people_overridden ? w.people : "") !== String(d.people).trim();
    });

  const apply = () => { if (pctValid) setAppliedPm(previewPm); };
  const save = () => {
    if (canEditEff && !pctValid) return;
    if (canEditEff) setAppliedPm(previewPm);   // committing also lands it in the preview
    onSave({
      ...(canEditEff ? { productive_min: Math.round(previewPm * 100) / 100 } : {}),
      rows: wcs.flatMap((w) => {
        const d = draft[w.work_center] || { people: "" };
        // The day's штатка pin goes back EXACTLY as stored: this tab no longer
        // types one (the column reads Verifix), and the endpoint reads an
        // omitted or null штатка as «clear the pin» — so sending nothing would
        // quietly delete a pin set on the «Команды» card.
        const sht = w.shtatka_overridden ? w.shtatka : null;
        // A LOCKED centre goes back as it stands (`lockedStaffRows`): a ✕ has
        // put an empty draft in place of one pin, and that is the only change
        // the backend will take on it.
        if (isLocked(w)) {
          return lockedStaffRows(w, sht, num(d.people),
            lockedGroups(w).map((g) => [g.group,
              num((draft[gKey(w.work_center, g.group)] || {}).people)]));
        }
        if (typesPerGroup(w)) {
          // An ORPHAN group goes back exactly as stored: the backend refuses a
          // new or changed pin for a letter no cell carries, and this tab never
          // offers one — re-sending the stored value (or null) is accepted.
          return groupedStaffRows(w, sht,
            w.groups.map((g) => [g.group, g.orphan
              ? (g.people_overridden ? g.people : null)
              : num((draft[gKey(w.work_center, g.group)] || {}).people)]));
        }
        return centreStaffRows(w, num(d.people), sht);
      }),
    });
  };

  const totalShtat = wcs.reduce((s, w) => s + (Number(w.shtatka_cfg) || 0), 0);
  const totalSuggest = wcs.reduce((s, w) => s + suggest(w, appliedPm), 0);
  // What a cell currently COUNTS as. The two columns answer differently and
  // that is the point: ШТАТКА is configuration, so an empty box legitimately
  // falls back to the unit's configured roster — while «Кол-во» is a fact
  // about one day, so an empty box counts as NOTHING. The formula's
  // ROUND(W × Q ÷ S) beside it is a suggestion and is never substituted for it
  // (see `people_typed_only` in services/pp_calc.py); `w.people` itself is
  // already null when nothing was typed, so the read-only branch needs no
  // second rule.
  // A work centre TYPED PER GROUP has no «Кол-во» typed on the centre — it is the sum
  // of its groups, exactly as the backend resolves `work_centers[].people`. The
  // one exception mirrors `groupedStaffRows`: a whole-centre figure nobody has
  // yet retyped per group still counts, because the загрузка still reads it.
  // `mode` says which of the two the number is (for its tooltip) and `complete`
  // whether anything it stands for is missing (for the «*»).
  // The SUM runs over every typed group, orphans included — the backend's ΣN
  // counts an orphan pin too — while COMPLETENESS asks only about the groups a
  // cell carries (`typedCentre`): an orphan has no people anybody could type, so
  // demanding one left a «*» that only a phantom headcount could clear.
  const groupedPeople = (w) => {
    const typedOnServer = w.groups.some((g) => g.people_overridden);
    if (!canEdit) {
      if (typedOnServer) return { value: w.people ?? null, mode: "sum", complete: typedCentre(w) };
      if (w.people_whole != null) return { value: w.people_whole, mode: "whole", complete: true };
      return { value: null, mode: "sum", complete: false };
    }
    const vals = w.groups.map((g) => [g, num((draft[gKey(w.work_center, g.group)] || {}).people)]);
    if (vals.some(([, v]) => v != null)) {
      return {
        value: vals.reduce((s, [, v]) => s + (v ?? 0), 0),
        mode: "sum",
        complete: vals.every(([g, v]) => g.orphan || v != null),
      };
    }
    if (w.people_whole != null && !typedOnServer) return { value: w.people_whole, mode: "whole", complete: true };
    return { value: null, mode: "sum", complete: false };
  };
  const effPeople = (w) => {
    // A locked centre counts NOWHERE — its draft holds the stored pin so the
    // body can re-send it, and ΣN must not read that number back in.
    if (isLocked(w)) return 0;
    if (typesPerGroup(w)) return groupedPeople(w).value ?? 0;
    if (!canEdit) return Number(w.people) || 0;
    return num((draft[w.work_center] || {}).people) ?? 0;
  };
  const totalActPeople = wcs.reduce((s, w) => s + effPeople(w), 0);
  // ШТАТКА — Verifix's count, summed over the centres that HAVE one (a centre
  // no cell stands at has nobody to count). Unread day → no total at all.
  const vfxRead = !!verifix?.read;
  const totalVfx = vfxRead
    ? Math.round(wcs.reduce((s, w) => s + (Number(w.verifix_hc) || 0), 0) * 100) / 100
    : null;
  const vfxUnplaced = vfxRead && Number(verifix?.unplaced) > 0 ? Number(verifix.unplaced) : 0;
  // The newest «Davomat» read that supplied this unit's cells — Verifix's API
  // or (the days before 4 Oct) an Excel file — printed under the card, so the
  // number's source is stated, not assumed.
  const vfxLast = (verifix?.reads || [])[0] || null;
  // The row whose ШТАТКА was pressed: { work_center, group } → the proof dialog.
  const [proof, setProof] = useState(null);

  // Did somebody TYPE this «Кол-во»? The `people_overridden` flag is the only
  // thing that can answer it: `w.people` is null when nothing was typed, but a
  // typed 0 is a real answer (a cell that ran empty) and testing the value
  // would read that as missing. The загрузка reads the typed half alone
  // (`zagruzka_source.typed_people`, whose whole predicate is `people IS NOT
  // NULL`). While editing, what counts as typed is what is in the INPUT rather
  // than what was last saved, so the JAMI mark follows the operator's typing
  // instead of lagging a save behind it.
  // A grouped centre counts as typed only when EVERY group is (or the one
  // whole-centre figure still stands): one group left blank is one cell's people
  // missing from the sum, and the JAMI «*» must say so.
  const isTyped = (w) =>
    typesPerGroup(w)
      ? groupedPeople(w).complete
      : canEdit
        ? num((draft[w.work_center] || {}).people) != null
        : w.people_overridden;
  // Centres typed per group whose «Кол-во» was typed for the WHOLE centre and
  // not yet per group. Read off the saved state: it is a fact about what is
  // stored. Never an orphan-only centre: there the whole figure IS the answer,
  // and the hint would ask for per-group numbers no row lets anybody type.
  const wholeOnly = wcs.filter((w) => typesPerGroup(w) && w.people_whole != null
    && !w.groups.some((g) => g.people_overridden)).map((w) => w.work_center);
  // Locked rows are out of both counts, exactly as they are out of the
  // backend's: «nobody typed it» and «nobody may type it» are different facts,
  // and counting the second as the first left the «*» promising boxes that do
  // not exist.
  const countable = wcs.filter((w) => !isLocked(w));
  const allTyped = countable.every((w) => isTyped(w));
  const anyUntyped = countable.length > 0 && !allTyped;

  const chip = (code, cell) => {
    const c = wcColor(code);
    // A registry-matched WC chip opens the cell's page; unmatched stays inert.
    return (
      <CellLink id={cell?.id} className="font-mono text-xs font-bold px-2 py-0.5 rounded-md" title={cellTitle(cell, tl) || code}
        style={{ background: hexToRgba(c, 0.16), color: c, border: `1px solid ${hexToRgba(c, 0.3)}`, textDecorationColor: "currentColor" }}>{code}</CellLink>
    );
  };
  // A group row: the centre's chip — linked to the cell carrying the letter, and
  // ONLY that cell: an orphan letter has none and its chip stays inert, never
  // borrowing the centre's first cell (which carries another letter) — and the
  // letter beside it. Indented, so the rows read as parts of the centre above
  // them; an ORPHAN letter (no cell of the unit carries it) is the warning tone.
  const groupLabel = (w, g) => (
    <span className="inline-flex items-center gap-1.5 pl-4">
      {chip(w.work_center, g.cell)}
      <GroupBadge group={g.group} tone={g.orphan ? "warn" : "neutral"} title={groupTitle(t, g, tl)} />
    </span>
  );
  // The two faces of a typed pin, shared by the centre rows and the group rows.
  // Editable: typed is gold and bold, blank is muted — the placeholder is what an
  // EMPTY box will count as. Read-only: the same vocabulary plus a «*» the legend
  // under the card explains (see the read-only branch below for why).
  const pinInput = (value, onChange, placeholder) => (
    <input
      value={value}
      type="number"
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className="w-20 rounded-lg px-2 py-1.5 text-sm text-center outline-none tabular-nums"
      style={{
        background: "var(--bg-inner)", border: "1px solid var(--border-md)",
        color: String(value).trim() === "" ? "var(--text-2)" : "var(--brand-text)",
        fontWeight: String(value).trim() === "" ? 400 : 700,
      }}
    />
  );
  // `digits` 1 for a GROUP: an untyped group reads its even SHARE of the centre
  // (wc_group.share), a fraction of a person. `mark` false drops the «*» where
  // nothing is missing — an orphan group has nobody to type.
  const pinRead = (value, typed, untypedTitle, { digits = 0, mark = true } = {}) => (
    <span
      className="tabular-nums"
      title={typed ? undefined : untypedTitle}
      style={{ color: typed ? "var(--brand-text)" : "var(--text-3)", fontWeight: typed ? 700 : 400 }}
    >
      {fmt(value, digits)}
      {!typed && mark && <sup className="max-md:hidden" style={{ color: "var(--text-4)" }}>*</sup>}
    </span>
  );
  // A LOCKED row's «Кол-во»: no input, because no headcount is entered on a work
  // centre the day plans nothing at. A pin already stored is shown STRUCK
  // THROUGH — it is on screen so it can be read and removed, and the strike is
  // what says the number counts nowhere — with a ✕ that empties the draft, which
  // the next Save turns into a clear. Nothing to show reads «—».
  const lockedCell = (value, onClear) => {
    const v = String(value ?? "").trim();
    if (v === "") return (
      <span className="tabular-nums" title={t("production.noPlanCell")} style={{ color: "var(--text-4)" }}>
        {fmt(null, 0)}
      </span>
    );
    return (
      <span className="inline-flex items-center gap-1 justify-center" title={t("production.pinOnlyHint")}>
        <span className="tabular-nums line-through" style={{ color: "var(--text-3)" }}>{v}</span>
        {canEdit && (
          <button type="button" onClick={onClear}
            title={t("production.noPlanClear")} aria-label={t("production.noPlanClear")}
            className="inline-flex items-center justify-center rounded-md min-w-[26px] min-h-[26px]"
            style={{ color: "var(--text-3)" }}>
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </span>
    );
  };
  // ШТАТКА on «Bugungi fakt» — Verifix's count, read-only. Muted ink: nobody
  // typed it, so it never wears the typed gold. A blank says WHY on hover — the
  // day not read yet, no cell at this team, or an orphan letter.
  // `digits` 1: a worker split across two cells is a fraction in each.
  // A number opens the list of the people it counts (StaffingProofModal) —
  // the proof that it is Verifix's, row by row. A blank stays inert.
  const vfxCell = (value, blankTitle, target) => (value == null ? (
    <span className="tabular-nums font-semibold" title={blankTitle} style={{ color: "var(--text-4)" }}>
      {fmt(value, 1)}
    </span>
  ) : (
    <button type="button" onClick={() => setProof(target)}
      className="cell-link tabular-nums font-semibold"
      title={`${t("production.vfxStaffCell")} — ${t("production.vfxClick")}`}
      style={{ color: "var(--text-2)" }}>
      {fmt(value, 1)}
    </button>
  ));
  const vfxBlank = (w, g) => (!vfxRead ? t("production.vfxNotRead")
    : g?.orphan ? t("production.group.orphanLocked")
      : t("production.vfxNoCell"));

  return (
    <>
    {/* Efficiency governs the suggestion AND, once saved, the whole page — so it
        spans the full width above BOTH tables rather than living inside one of
        them. Keeping the cards free of a toolbar is also what lets their rows
        line up: they end up structurally identical, header for header. */}
    <div className="rounded-2xl px-4 py-3 mb-3 flex items-center gap-2 flex-wrap"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>
        {t("production.efficiency")}
      </span>
      <span className="flex items-center gap-1.5">
        <input
          value={effPct}
          type="number"
          step="0.1"
          disabled={!canEditEff}
          onChange={(e) => setEffPct(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") apply(); }}
          className="w-20 rounded-lg px-3 py-2 text-sm outline-none tabular-nums"
          style={{
            background: "var(--bg-inner)", color: "var(--text-1)",
            border: `1px solid ${pctValid ? "var(--border-md)" : "#ef4444"}`,
          }}
        />
        <span className="text-sm" style={{ color: "var(--text-3)" }}>%</span>
      </span>
      {/* the minutes follow the % as it is typed — the table waits for Apply */}
      <span className="text-[11px] tabular-nums px-2 py-1 rounded-md"
        title={`${fmt(shiftMin, 0)} ${t("production.minUnit")} × ${fmt(typedPct, 1)}%`}
        style={{ background: "var(--bg-inner)", color: "var(--text-3)", border: "1px solid var(--border)" }}>
        = {fmt(previewPm, 0)} {t("production.minUnit")} / {t("production.perPerson")}
      </span>
      {canEditEff && (
        <Button size="lg" variant="secondary" className="ml-auto" onClick={apply}
          disabled={!pctValid || Math.abs(previewPm - appliedPm) < 0.001}>
          {t("production.apply")}
        </Button>
      )}
    </div>

    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
      {/* suggestion — formula output at the previewed efficiency */}
      <TableCard
        icon={Gauge}
        title={t("production.peopleSuggested")}
        right={<span className="text-[11px]" style={{ color: "var(--text-4)" }}>{loading ? "" : `${wcs.length} ${t("production.unitsCount")}`}</span>}
      >
        <thead>
          <tr>
            <Th label={t("production.col.wc")} />
            <Th label={t("production.shtatka")} align="center" />
            <Th label={t("production.oSoni")} align="center" hint={t("production.peopleSuggestedHint")} />
          </tr>
        </thead>
        <tbody>
          {loading && Array.from({ length: 4 }).map((_, i) => (
            <tr key={`sg-sk-${i}`} className={PT_ROW}>
              {Array.from({ length: 3 }).map((__, j) => (
                <td key={j} className="px-3 py-2"><SkeletonBlock className="h-4 w-full" /></td>
              ))}
            </tr>
          ))}
          {/* A grouped centre is a header row plus one row per group — in BOTH
              tables, in the same order, so the two cards stay row-for-row level.
              The header keeps the centre's own W and suggestion; a group row has
              no W of its own («—») and suggests off its share of the minutes. */}
          {!loading && wcs.map((w) => (
            <Fragment key={w.work_center}>
              <tr className={PT_ROW}>
                <td className="px-3 py-2">{chip(w.work_center, w.cell)}</td>
                <td className="px-3 py-2 text-center tabular-nums" style={{ color: "var(--text-2)" }}>{fmt(w.shtatka_cfg, 0)}</td>
                <td className="px-3 py-2 text-center tabular-nums font-semibold" style={{ color: "var(--text-1)" }}>{fmt(suggest(w, appliedPm), 0)}</td>
              </tr>
              {isGrouped(w) && w.groups.map((g) => (
                <tr key={gKey(w.work_center, g.group)} className={PT_ROW}>
                  <td className="px-3 py-2">{groupLabel(w, g)}</td>
                  <td className="px-3 py-2 text-center" style={{ color: "var(--text-4)" }}>—</td>
                  <td className="px-3 py-2 text-center tabular-nums" style={{ color: "var(--text-2)" }}>
                    {fmt(suggestQ(w.shtatka_cfg, g.total_labor, appliedPm), 0)}
                  </td>
                </tr>
              ))}
            </Fragment>
          ))}
          {!loading && wcs.length > 0 && (
            <tr className={PT_ROW}>
              <td className="px-3 py-2 text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{t("production.peopleTotal")}</td>
              <td className="px-3 py-2 text-center tabular-nums font-bold" style={{ color: "var(--text-2)" }}>{fmt(totalShtat, 0)}</td>
              <td className="px-3 py-2 text-center tabular-nums font-bold" style={{ color: "var(--text-1)" }}>{fmt(totalSuggest, 0)}</td>
            </tr>
          )}
          {!loading && wcs.length === 0 && (
            <tr><td colSpan={3} className="px-3 py-6 text-center text-sm" style={{ color: "var(--text-4)" }}>{t("production.noUnits")}</td></tr>
          )}
        </tbody>
      </TableCard>

      {/* actuals — what the day really ran with */}
      <div>
        <TableCard
          icon={Users}
          title={t("production.peopleActual")}
          right={<span className="text-[11px]" style={{ color: "var(--text-4)" }}>{loading ? "" : dirty ? t("production.unsaved") : ""}</span>}
        >
          <thead>
            <tr>
              <Th label={t("production.col.wc")} />
              <Th label={t("production.oSoni")} align="center" />
              <Th label={t("production.shtatka")} align="center" hint={t("production.vfxStaffHint")} />
            </tr>
          </thead>
          <tbody>
            {loading && Array.from({ length: 4 }).map((_, i) => (
              <tr key={`ac-sk-${i}`} className={PT_ROW}>
                {Array.from({ length: 3 }).map((__, j) => (
                  <td key={j} className="px-3 py-2"><SkeletonBlock className="h-4 w-full" /></td>
                ))}
              </tr>
            ))}
            {!loading && wcs.map((w) => {
              const d = draft[w.work_center] || { people: "" };
              // `grouped` = typed per group: the header «Кол-во» is their sum.
              // An orphan-only centre gets the ordinary input instead.
              const grouped = typesPerGroup(w);
              const gp = grouped ? groupedPeople(w) : null;
              return (
                <Fragment key={w.work_center}>
                <tr className={PT_ROW}>
                  <td className="px-3 py-2">
                    <span className="inline-flex items-center gap-1.5">
                      {chip(w.work_center, w.cell)}
                      {/* No plan at this work centre today, so no headcount is
                          entered here and none is counted (`people_locked`,
                          pp_calc). This table has no minutes column, so without
                          the mark the row reads exactly like a work centre that
                          is part of the day — and the whole reason a row holding
                          a stray pin is drawn at all is so it can be seen and
                          cleared. Driven by the LOCK, never by `pin_only`: on a
                          day whose plan has not landed nothing is locked and
                          every pin counts, and a chip there would say the
                          opposite. Neutral, never a status colour — it states a
                          fact about the row, not a verdict about the unit. */}
                      {isLocked(w) && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-md whitespace-nowrap"
                          title={t("production.pinOnlyHint")}
                          style={{ background: "var(--bg-inner)", color: "var(--text-3)",
                                   border: "1px solid var(--border)" }}>
                          {t("production.pinOnly")}
                        </span>
                      )}
                    </span>
                  </td>
                  {/* The placeholder is what an EMPTY box will count as.
                      «Кол-во» falls back to nothing at all, so it shows «—» —
                      previewing the formula there would promise that leaving
                      the box empty adopts that number, which is exactly what
                      this page stopped doing. */}
                  <td className="px-3 py-1 text-center">
                    {isLocked(w) ? (
                      lockedCell(d.people, () => setCell(w.work_center, "people")(""))
                    ) : grouped ? (
                      // A grouped centre's «Кол-во» is typed on its groups and
                      // only SUMMED here, so it is never an input and never
                      // gold: nobody typed this number, they typed its parts.
                      <span
                        className="tabular-nums font-semibold"
                        title={t(gp.mode === "whole" ? "production.group.wholeCell" : "production.group.sumHint")}
                        style={{ color: "var(--text-3)" }}
                      >
                        {fmt(gp.value, 0)}
                        {!gp.complete && <sup className="max-md:hidden" style={{ color: "var(--text-4)" }}>*</sup>}
                      </span>
                    ) : canEdit ? (
                      pinInput(d.people, setCell(w.work_center, "people"), fmt(null, 0))
                    ) : (
                      // READ-ONLY — a closed day, or a viewer who may not type
                      // here. «Кол-во» no longer resolves to the suggestion
                      // (pp_calc's `people_typed_only`) and prints «—» when
                      // nobody typed it. Same vocabulary as the editable branch
                      // above — typed is gold and bold, anything else is muted —
                      // plus a «*» the legend under the card explains. A closed
                      // day is exactly the one read after the event, so this is
                      // where the distinction matters most.
                      pinRead(w.people, isTyped(w), t("production.peopleNotEnteredCell"))
                    )}
                  </td>
                  {/* ШТАТКА — Verifix, never typed: the Σ over every cell of the
                      centre (a grouped centre's groups listed below it). */}
                  <td className="px-3 py-2 text-center">{vfxCell(w.verifix_hc, vfxBlank(w), { work_center: w.work_center })}</td>
                </tr>
                {/* One row per group: its own «Кол-во» (the group pin), and its
                    own cell's Verifix count under ШТАТКА. An ORPHAN group is never an
                    input: no cell carries its letter, so there is nobody to count
                    and the backend refuses a new pin for it — it shows what is
                    stored and says why it cannot be typed. Listed for EVERY
                    lettered centre, as the suggestion card lists them, so the two
                    cards stay row-for-row level: under an orphan-only centre's
                    ordinary input they are its display-only letters. */}
                {isGrouped(w) && w.groups.map((g) => {
                  const k = gKey(w.work_center, g.group);
                  const gd = draft[k] || { people: "" };
                  return (
                    <tr key={k} className={PT_ROW}>
                      <td className="px-3 py-2">{groupLabel(w, g)}</td>
                      <td className="px-3 py-1 text-center">
                        {isLocked(w)
                          ? lockedCell(gd.people, () => setCell(k, "people")(""))
                          : canEdit && !g.orphan
                          ? pinInput(gd.people, setCell(k, "people"), fmt(null, 0))
                          : g.orphan
                            ? (
                              <span title={t("production.group.orphanLocked")}>
                                {pinRead(g.people, g.people_overridden, t("production.group.orphanLocked"), { digits: 1, mark: false })}
                              </span>
                            )
                            : pinRead(g.people, g.people_overridden, groupUntypedTitle(t, w, g), { digits: 1 })}
                      </td>
                      <td className="px-3 py-2 text-center">{vfxCell(g.verifix_hc, vfxBlank(w, g), { work_center: w.work_center, group: g.group })}</td>
                    </tr>
                  );
                })}
                </Fragment>
              );
            })}
            {/* mirrors the suggestion's JAMI row — same position, so the two
                tables end level; counts typed values and formula fallbacks
                alike, and carries the «*» whenever any of what it added up was
                a fallback. The total is the one number a reader quotes, so it
                must not be the last place the distinction is dropped. */}
            {!loading && wcs.length > 0 && (
              <tr className={PT_ROW}>
                <td className="px-3 py-2 text-xs font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{t("production.peopleTotal")}</td>
                <td className="px-3 py-2 text-center tabular-nums font-bold" style={{ color: "var(--text-1)" }}>
                  {fmt(totalActPeople, 0)}{!allTyped && <sup className="max-md:hidden" style={{ color: "var(--text-4)" }}>*</sup>}
                </td>
                <td className="px-3 py-2 text-center tabular-nums font-bold"
                  title={vfxRead ? t("production.vfxStaffCell") : t("production.vfxNotRead")}
                  style={{ color: vfxRead ? "var(--text-2)" : "var(--text-4)" }}>
                  {fmt(totalVfx, 1)}
                </td>
              </tr>
            )}
            {!loading && wcs.length === 0 && (
              <tr><td colSpan={3} className="px-3 py-6 text-center text-sm" style={{ color: "var(--text-4)" }}>{t("production.noUnits")}</td></tr>
            )}
          </tbody>
        </TableCard>

        {/* «*» legend. Renders in BOTH states, unlike the hint below it: a
            closed day has no editing affordance to carry the meaning, and it is
            the state in which these numbers are read back as the record of what
            happened. --text-3 at 11px — never --text-4, where the eye skips
            exactly the line that says the number above it is not a fact. */}
        {!loading && anyUntyped && (
          <p className="text-[11px] leading-relaxed mt-2.5" style={{ color: "var(--text-3)" }}>
            {t("production.peopleNotTyped")}
          </p>
        )}

        {/* Where ШТАТКА comes from, said once under the card in both states —
            and, when it cannot answer yet, why: «—» on every row of an unread
            day must not read as «nobody came». Above the save row, and present
            whether or not the day was read, so reading it never moves it. */}
        {!loading && wcs.length > 0 && (
          <p className="text-[11px] leading-relaxed mt-2.5" style={{ color: "var(--text-3)" }}>
            {vfxRead ? t("production.vfxStaffNote")
              : verifix?.live ? t("production.vfxLiveNotClosed")
                : vfxLast ? t("production.vfxReadNotSaved").replace("{d}", ddmm(vfxLast.at)).replace("{t}", hhmm(vfxLast.at))
                  : t("production.vfxNotReadNote")}
            {vfxUnplaced > 0 && (
              <>{" "}{t("production.vfxUnplaced").replace("{n}", fmt(vfxUnplaced, 1))}</>
            )}
            {vfxRead && vfxLast && (
              <span className="block mt-1" style={{ color: "var(--text-2)" }}>
                {t(vfxLast.kind === "live" ? "production.vfxSourceLive"
                  : vfxLast.kind === "verifix" ? "production.vfxSourceVerifix" : "production.vfxSourceFile")
                  .replace("{d}", ddmm(vfxLast.at)).replace("{t}", hhmm(vfxLast.at))
                  .replace("{by}", vfxLast.by ? tl(vfxLast.by) : "—")}
                {verifix?.saved_at && (
                  <>{" · "}{t("production.vfxSaved").replace("{d}", ddmm(verifix.saved_at)).replace("{t}", hhmm(verifix.saved_at))}</>
                )}
              </span>
            )}
          </p>
        )}
        <StaffingProofModal target={proof} date={date} managerParam={managerParam} onClose={() => setProof(null)} />

        {/* A centre that became grouped after its «Кол-во» was typed for the
            whole of it. That figure still counts, but the groups cannot share it
            out by anything but an even guess — which is what grouping replaces —
            so the page asks for it per group, by code. Both states: a closed day
            carries the same stale figure and is read back as the record. */}
        {!loading && wholeOnly.length > 0 && (
          <p className="text-[11px] leading-relaxed mt-2.5" style={{ color: "#a16207" }}>
            {t("production.group.wholeTyped").replace("{codes}", wholeOnly.join(", "))}
          </p>
        )}

        {canEdit && (
          <div className="flex items-center justify-between gap-3 mt-2.5 flex-wrap">
            <p className="text-[11px] leading-relaxed flex-1 min-w-[200px]" style={{ color: "var(--text-3)" }}>
              {hint || t("production.peopleHint")}
            </p>
            <Button
              size="lg"
              icon={savedAt ? <CheckCircle size={14} /> : <Save size={14} />}
              loading={saving}
              disabled={!dirty || (canEditEff && !pctValid)}
              onClick={save}
            >
              {savedAt ? t("production.savedOk") : t("production.save")}
            </Button>
          </div>
        )}
      </div>
    </div>
    </>
  );
}

// A link that opens this page on one unit and one day (utils/scopeLinks.js
// `productionLink` — the «Smena hisoboti» board's load and plan-fulfilment
// cells). It decides the unit, the day and the tab, and clears the scope
// filters it does not name (plant-wide shift pick, search, Команда), so the
// page shows the very figures the link was pressed on. Read by `useUrlScope`.
const readLinkScope = (q) => {
  const unit = Number(q.get("unit"));
  if (!q.has("unit") || !Number.isInteger(unit) || unit <= 0) return null;
  return {
    production_manager: unit,
    production_date: dayParam(q, "date"),              // none → today
    production_view: q.get("tab") === "people" ? "people" : "zagruzka",
    production_shift: null,
    production_search: null,
    production_wc_filter: null,
    production_cell: null,
  };
};

// ── main page ────────────────────────────────────────────────────────────────
export default function Production() {
  const { auth } = useAuth();
  const navigate = useNavigate();
  const { seesAllOn, can, adminOn, capTabs, capPages, deniedPages } = useCapabilities();
  // An admin's powers on this page — an admin, or a holder of
  // `page.admin.production` (capabilities.page_admin).
  const prodAdmin = auth?.role === "admin" || adminOn("production");
  // The nine-column table and the product window: the admins' since 2026-12-23,
  // everybody's from `NINE_FROM`. A layout, not a power — what each viewer may
  // write in the window is their own `can…` below.
  const nineOpen = useOpenFrom(NINE_FROM);
  const nineLayout = nineOpen || auth?.role === "admin";
  // «Today first» (2026-12-28) — the ADMINS' alone for now: the day in four
  // tiles, the teams as a strip that filters, the positions cut to the day's
  // own lines behind one switch, the toolbar's actions in one ⋮, and the
  // product window read as a summary first. A layout, like the nine columns:
  // it decides what is drawn, never what anybody may write. Every other role
  // keeps the page exactly as it was.
  const dayFirst = auth?.role === "admin";
  // Subscribes this page to the admin's bands (see the import's note).
  useStatusBands();
  const { t, lang } = useLang();
  const { tl, tx } = useTranslit();
  const qc = useQueryClient();
  const toast = useToast();
  // The phone layout (below md, 2026-11-20 — the leader-phone redesign,
  // docs/plan-leader-mobile.md): `phone` for what every phone gets (the
  // positions toolbar's ⋮, no notes), `leaderPhone` for what only a LEADER's
  // phone gets (their cells by code as the page's one switch, the positions as
  // cards, no «Odamlar soni» tab). md+ is untouched for everybody.
  const phone = useIsMobile(768);
  const leaderPhone = useLeaderPhone();
  const F = useFloorText();
  // Before every persisted filter below: a scope link writes them first.
  useUrlScope(readLinkScope);
  const [date, setDate] = usePersistentState("production_date", todayISO());
  const [viewPref, setView] = usePersistentState("production_view", "zagruzka"); // zagruzka | people | faza | zaga
  // A LEADER owns CELLS, not a unit, so the backend pins their whole page to the
  // cells they own. A deliberate twin of `_leader_wc_scope`: leader, minus
  // anyone holding «Ishlab chiqarish» at "all", the grant that unpins this page.
  // Read off the SESSION rather than off `data.scope`, so nothing gated on it
  // flickers while the dashboard is still loading.
  const cellPinned = auth?.role === "leader" && !seesAllOn("production");
  // The two RAW views print the SAP upload as the file was sent — фаза and
  // заголовок, unreconciled, plant-wide — so they answer a question about the
  // FILE and not about anybody's shopfloor. ADMINS ONLY (the operator's call):
  // the same spelling `canEditCatalog` / `canEditStaffingRole` use below, so one
  // word means one thing on this page. Deliberately NOT `cellPinned` — that one
  // now also gates the efficiency pin, and two rules on one predicate is how
  // widening a role's reach silently hands it a tab nobody meant to give it.
  const canSeeRaw = prodAdmin;
  // The pick is PERSISTED, so anyone who chose фаза before this rule — or whose
  // role changed since — would land on a tab that no longer exists beside a
  // panel nothing renders. Fall back to the dashboard instead.
  // «Odamlar soni» is a manager's tool and is not offered on a leader's phone
  // (the operator's decision, 2026-11-20); a persisted pick falls back too.
  const view = (!canSeeRaw && RAW_VIEWS.includes(viewPref)) || (leaderPhone && viewPref === "people")
    ? "zagruzka" : viewPref;
  const [unknownOpen, setUnknownOpen] = useState(false);
  // table controls: free-text search (Сап код + Наименование), Команда multi-select, sort
  const [search, setSearch] = usePersistentState("production_search", "");
  const [wcSel, setWcSel] = usePersistentState("production_wc_filter", []); // [] = all teams
  // «Today first»: which lines the positions table lists — the day's own
  // (planned, or with something recorded), the planned ones still without a
  // fact, or the whole catalog. Kept per device like the other table controls.
  const [posScopeSaved, setPosScope] = usePersistentState("production_pos_scope", "today"); // today | report | all
  const posTop = useRef(null);   // the positions card's top — where «show these lines» lands
  const [sort, setSort] = usePersistentState("production_sort", { key: null, dir: "asc" }); // 3-state cycle: asc → desc → off
  const [exporting, setExporting] = useState(false);
  const [staffingSaved, setStaffingSaved] = useState(false); // «Saqlandi» flash on the people tab
  const toggleSort = (key) =>
    setSort((s) => (s.key !== key ? { key, dir: "asc" }
      : s.dir === "asc" ? { key, dir: "desc" } : { key: null, dir: "asc" }));

  // Catalog row selection → action bar → edit (admin only). Selecting a row opens
  // an action strip below it; «Tahrirlash» opens the edit modal.
  const [posId, setPosId] = useState(null);        // line open in the product window
  const [catSel, setCatSel] = useState(null);      // selected PPProduct id, or null
  const [editRow, setEditRow] = useState(null);    // row being edited in the modal, or null
  const [createOpen, setCreateOpen] = useState(false); // "new position" modal open?
  const [confirmDel, setConfirmDel] = useState(null);  // row pending delete-confirm, or null
  // The brigadir's bulk measure: null = closed, else { uom } — "" is «nothing
  // picked yet» (the Save stays shut) and `UOM_CLEAR` is «say nothing about
  // them», which is a real answer and must not share a slot with the first.
  const [uomBulk, setUomBulk] = useState(null);
  // Lines pending the archive confirm: { ids, label } — label names a single
  // row, null for a bulk selection.
  const [confirmArch, setConfirmArch] = useState(null);
  const [archErr, setArchErr] = useState("");   // a refused archive, shown ON its dialog
  const [delErr, setDelErr] = useState("");     // a refused delete, shown ON its dialog
  const [archOpen, setArchOpen] = usePersistentState("production_archive_open", false);
  const [catDraft, setCatDraft] = useState({});    // { sap_code, name, labor_time, work_center }
  const [wcEdit, setWcEdit] = useState(null);      // staffing card being edited, or null
  const [wcDraft, setWcDraft] = useState({ people: "", shtatka: "" }); // "" = follow the formula
  const stripRef = useRef(null);                   // revealed action strip → scroll into view
  // Bulk edit: the SELECTION is the scope (the ShiftTimes / Factories model),
  // never the filter. Filters narrow to a Команда, but the rows an operator
  // needs to leave alone are exactly the ones a filter cannot express — so a
  // tick SURVIVES a filter change, and the bar states how many picks the
  // current filter is hiding rather than letting «12 selected» stand silently
  // over 3 rows on screen. In memory only: a selection restored from storage
  // would aim a bulk at rows nobody can see.
  const [catPick, setCatPick] = useState([]);      // picked PPProduct ids
  const [bulkDraft, setBulkDraft] = useState(null); // { work_center, labor_time } or null

  // Supervisors are pinned to their own unit (the backend derives it from the
  // JWT). Everyone above them picks a configured brigadir: shift-managers within
  // their own shift, top-managers and admins across every unit — as does anyone
  // holding a personal «Sahifalar ▸ Ishlab chiqarish» grant at "all", which is
  // exactly the scope that unpins them (mirrors _resolve_manager_id).
  const canPickManager = ["admin", "top-manager", "shift-manager"].includes(auth?.role)
    || seesAllOn("production");
  const [selManager, setSelManager] = usePersistentState("production_manager", null);

  const { data: mgrData } = useQuery({
    queryKey: ["production-managers"],
    queryFn: () => api.get("/api/production/managers").then((r) => r.data),
    enabled: canPickManager,
  });
  const managers = mgrData?.managers ?? [];

  // ── the page scope chain: plant → shift → brigadir ─────────────────────────
  // Each level narrows the one below it, and each says so (`note` / `empty`), so
  // a shortened brigadir list reads as scope rather than as missing data. The
  // brigadir is the only one the page actually READS — the plant and the shift
  // exist to cut a fleet-wide list down to the unit somebody is looking for,
  // which is why the shift left the brigadir LABELS: a name that carries its own
  // shift beside a shift filter says the same thing twice.
  const factorySection = useFactorySection();
  const { factory, enabled: factoryOn } = useFactory();
  const [shiftSel, setShiftSel] = usePersistentState("production_shift", "all");

  // The plant narrows the list only where the plant is a real dimension. On a
  // single-plant install there is no switcher at all, so filtering here would
  // silently drop every unit whose factory_id nobody has filled in — with no
  // control on screen to widen back out.
  const byFactory = useMemo(
    () => (!factoryOn || factory == null ? managers : managers.filter((m) => inFactory(factory, m.factory_id))),
    [managers, factory, factoryOn],
  );
  // Two shifts, always — `Manager.shift` is the one shift dimension on the
  // platform, so the control offers the same two options on every plant and on
  // every page. Deriving them from whichever brigadirs happen to be loaded made
  // the filter disappear on a plant that runs one shift, which reads as the
  // page having lost a control rather than as the scope having one answer.
  const shiftPick = SHIFTS.includes(shiftSel) ? shiftSel : "all";
  const mgrOpts = useMemo(
    () => (shiftPick === "all" ? byFactory : byFactory.filter((m) => String(m.shift) === shiftPick)),
    [byFactory, shiftPick],
  );

  // Default to the first configured brigadir, and re-sync if the current pick
  // falls out of the list (list just loaded, a shift-manager's scope narrows, or
  // the plant/shift above it moved — a picker naming a unit its own list no
  // longer offers is worse than a reset). A narrowing that empties the list
  // leaves the pick alone: the page says so instead of jumping somewhere else.
  useEffect(() => {
    if (!canPickManager) return;
    if (mgrOpts.some((m) => m.manager_id === selManager)) return;
    if (mgrOpts.length) setSelManager(mgrOpts[0].manager_id);
    else if (managers.length && (selManager == null || !managers.some((m) => m.manager_id === selManager)))
      setSelManager(managers[0].manager_id);
  }, [mgrOpts, managers, canPickManager]); // eslint-disable-line react-hooks/exhaustive-deps

  // A LEADER whose cells stand in two or more units on the day (one cell moved
  // to another brigadir and took its positions, the other stayed) reads ONE of
  // them at a time: the server opens the unit holding most of their cells and
  // offers the rest as `leader_units`; a pick here is sent as manager_id, and
  // the server ignores one that is not among that day's units. In memory only —
  // the server's default is the right one to come back to.
  const [leaderUnit, setLeaderUnit] = useState(null);
  const managerParam = canPickManager
    ? (selManager != null ? { manager_id: selManager } : {})
    : (leaderUnit != null ? { manager_id: leaderUnit } : {});
  // The page bar's «Yacheyka» pick (cells.id, null = every cell): the server
  // reads the unit the way that cell's leader reads it — KPIs, teams, positions
  // and the Excel all narrow — and offers the choice as `unit_cells`. It rides
  // on the reads and on the «Odamlar soni» save (so that save deletes no group
  // pin the page was not showing), never on the per-row writes, which name
  // their own line or team.
  const [cellPick, setCellPick] = usePersistentState("production_cell", null);
  const cellParam = cellPick != null ? { cell: cellPick } : {};
  // A picker role hasn't resolved a unit yet (list still loading) → hold the
  // manager-scoped queries so they don't 400 on the missing id.
  const managerReady = !canPickManager || selManager != null;
  // Picker role, list loaded, nothing in scope → no brigadir has production set up.
  const noManagers = canPickManager && mgrData != null && managers.length === 0;
  // Configured brigadirs exist, but not inside the plant/shift picked above. An
  // EMPTY scope is a real answer, not a reason to silently show another plant's
  // unit — the chips beside the filter button are the way back out.
  const noInScope = canPickManager && mgrData != null && managers.length > 0 && mgrOpts.length === 0;

  // Catalog fields (Сап код / Наименование / Труд. / Команда) are admin-editable
  // only — supervisors keep the read-only cells and just edit Факт/ПЛАН. Which
  // DAYS may show the controls is decided below, off the dashboard.
  // Its doors (`/admin/production/catalog…`) also admit the admin panel's
  // «production» tab holder (production._catalog_admin), so the page does too.
  const canEditCatalogRole = prodAdmin || capTabs.includes("production");
  // Staffing-card pins (O.soni / штатка, per date) are admin-only as well.
  const canEditStaffingRole = prodAdmin || capTabs.includes("production");
  // The «Odamlar soni» tab is the brigadir's own entry point for the same pins —
  // they type the day's real headcount there, so supervisors edit it too. A
  // LEADER edits it as well (2026-09-02), for their own cells only: the backend
  // pins their write to the same cell scope that pins their read, and the
  // unit-wide efficiency box stays theirs to look at, not to move.
  const canEditPeopleRole = prodAdmin || ["admin", "supervisor", "leader"].includes(auth?.role);

  const { data, isLoading, isPlaceholderData, isError, error } = useQuery({
    queryKey: ["production", date, managerParam.manager_id ?? "self", cellPick ?? "all"],
    queryFn: () => api.get("/api/production/dashboard", { params: { date, ...managerParam, ...cellParam } }).then((r) => r.data),
    placeholderData: keepPreviousData,
    enabled: managerReady,
  });
  // True on first load AND while a freshly-picked date is still fetching (its data
  // isn't cached yet, so keepPreviousData hands back the old date's snapshot). Drives
  // skeletons so stale numbers don't linger after the user switches dates.
  const loading = isLoading || isPlaceholderData;
  // The cells the «Yacheyka» pick offers — this unit's on this day (a leader's
  // own only). A pick the fresh list no longer carries (another brigadir or
  // day picked above it) is dropped: the server has already ignored it, and a
  // chip naming a cell the page is not showing is worse than a reset. An older
  // backend sends no list and the pick stands.
  const unitCells = data?.unit_cells ?? [];
  useEffect(() => {
    if (isPlaceholderData || !data?.unit_cells || cellPick == null) return;
    if (!data.unit_cells.some((c) => c.id === cellPick)) setCellPick(null);
  }, [data, isPlaceholderData, cellPick]); // eslint-disable-line react-hooks/exhaustive-deps

  // The day's lock, straight off the dashboard — the SAME ladder /idle-cell
  // reads (services/day_state via services/idle_lock), never a second closing of
  // this page's own. A closed day is read-only here for every role, admins
  // included: they re-open it on «Verifix to'g'irlash» first, exactly as they do
  // for ojidaniya. Missing (an older backend, a placeholder frame) reads as
  // OPEN, so the page can only ever fail toward the behaviour it always had.
  // A refusal the operator can act on. The STRUCTURE lives on `detail_raw` —
  // api.js flattens every non-string `detail` to text and keeps the original
  // there, so reading `detail` alone would find a JSON blob where the code is.
  // Twin of IdleCell's `errText`, for the one 409 shape idle_lock raises.
  const writeErr = (e) => {
    const raw = e?.response?.data?.detail_raw;
    const d = e?.response?.data?.detail;
    if (raw && typeof raw === "object" && raw.code === "day_closed") {
      // The page was open when somebody closed the day: refetch so the banner
      // appears and the cells go read-only, instead of leaving live-looking
      // editors over a day the API refuses.
      qc.invalidateQueries({ queryKey: ["production", date] });
      return t("production.dayClosedErr");
    }
    if (raw && typeof raw === "object" && raw.code === "lines_moved") {
      // A catalog writer whose row followed its cell to another brigadir while
      // the page was open (production._hold_catalog_rows): reload, so the row
      // leaves this list instead of staying under an editor that cannot save.
      qc.invalidateQueries({ queryKey: ["production", date] });
      return t("production.linesMoved");
    }
    // A headcount aimed at a work centre the day plans nothing at — an older tab,
    // or a plan that moved to another date between the page load and the Save.
    // Refetch, so the row goes read-only under the operator's hands instead of
    // leaving a live-looking box over a number the API refuses.
    if (raw && typeof raw === "object" && raw.code === "wc_no_plan") {
      qc.invalidateQueries({ queryKey: ["production", date] });
      return t("production.wcNoPlanErr").replace("{code}", raw.work_center || "");
    }
    return (typeof d === "string" && d) || t("admin.saveFailed");
  };
  const isLinesMoved = (e) => e?.response?.data?.detail_raw?.code === "lines_moved";

  const dayLock = data?.day ?? null;
  const dayOpen = dayLock ? dayLock.can_write !== false : true;
  // From `pp_calc.TYPED_ONLY_FROM` (05.11.2026) ПЛАН/ФАКТ are what a person
  // typed and nothing else — the SAP file's numbers sit in the «SAP» columns and
  // count nowhere. On such a day a line nobody typed shows «—» (its figures
  // count 0), and the per-line SAP switch is not drawn: it fills them on no
  // line. «Manba» stays, answering for ПЛАН alone (`planSource`).
  const typedOnly = !!data?.typed_only;
  // «ПЛАН из SAP» (services/sap_qty, 2026-12-07): on such a unit-day a
  // SAP-coded row's ПЛАН (`sap_locked`) IS the file's number — read-only, «—»
  // where the file has no row for it. ФАКТ, and a code-less row, are typed.
  const shownQty = (r, field) => (r.sap_locked && field === "plan"
    ? (r.sap_plan_qty == null && !r.plan_approved ? null : r.plan_qty)
    : field === "actual"
      ? (typedOnly && !r.actual_overridden ? null : r.actual_qty)
      : (typedOnly && !r.plan_overridden ? null : r.plan_qty));
  // Did the SAP file reach this unit on this day at all — any row carrying a
  // SAP number? Without it a missing SAP number says only that no file was
  // uploaded for the unit (or it is not on SAP auto-fill), not that SAP has no
  // plan, so nothing is set against it.
  const sapReached = useMemo(
    () => (data?.rows ?? []).some((r) => r.sap_plan_qty != null || r.sap_actual_qty != null),
    [data],
  );
  // How far a «SAP» column's number is from the ПЛАН / ФАКТ the row shows:
  // SAP − ПЛАН/ФАКТ, or null when they agree. A blank on either side counts as
  // 0 (the operator, 2026-11-05: «yes flag them, and also the vice versa») — a
  // ПЛАН nobody typed beside a SAP plan is red, and so is a typed ПЛАН where SAP
  // has none. Never on a line with no SAP code (SAP can have no row for it) or
  // on a unit-day the file did not reach (`sapReached`). One answer for the
  // cell, its tooltip and the workbook's red.
  const sapGap = (r, key) => {
    if (!sapReached || !r.sap_code) return null;
    const sap = key === "sap_plan" ? r.sap_plan_qty : r.sap_actual_qty;
    const own = shownQty(r, key === "sap_plan" ? "plan" : "actual");
    if (sap == null && own == null) return null;
    const gap = Number(sap ?? 0) - Number(own ?? 0);
    return Number.isNaN(gap) || Math.abs(gap) < 1e-6 ? null : gap;
  };
  // Per-day editing is gated by ROLE **and** by the day's closing.
  const canEditStaffing = canEditStaffingRole && dayOpen;
  const canEditPeople = canEditPeopleRole && dayOpen;
  // The catalog is DATED (services/pp_catalog.py, 2026-09-24): an edit counts
  // from the shift in progress, and every day before it keeps the catalog it
  // had. So the edit / add / delete / bulk controls exist only on a day an edit
  // made NOW would reach — on an earlier one a save would change nothing on
  // screen. The closing ladder plays no part: a closed day in progress still
  // takes the edit (the operator's ruling). A missing block (an older backend)
  // reads as editable, the behaviour the page always had.
  const catalogInfo = data?.catalog ?? null;
  const catalogEditable = catalogInfo ? catalogInfo.editable !== false : true;
  // The «O'lchov birligi» options are the SERVER's list (services/pp_uom), so
  // the picker can never offer a value the endpoint refuses. A payload from
  // before this shipped carries none and the control simply does not appear,
  // which is what every other field on these forms does with a value it has
  // not been handed.
  const uomOpts = Array.isArray(catalogInfo?.uoms) ? catalogInfo.uoms : [];
  const canEditCatalog = canEditCatalogRole && catalogEditable && !isPlaceholderData;
  // «Zagruzka fayli — SAP kodlari» (`CAP.CATALOG_SAP`, 2026-10-30): a holder
  // who is not an admin adds positions (code, name, Трудоемкость, Команда) and
  // changes an existing line's SAP code, in any unit — through two doors of
  // their own (`routers/production.add_catalog_line` / `set_catalog_sap_code`)
  // that the server decides again. Everything else about a line stays the
  // admin's. An admin keeps the full form; `sapGrant` is only ever the narrowed one.
  const sapGrant = !canEditCatalogRole && can(CAP.CATALOG_SAP);
  const canAddLine = (canEditCatalogRole || sapGrant) && catalogEditable && !isPlaceholderData;
  const canEditSap = sapGrant && catalogEditable && !isPlaceholderData;
  // Who may open a row's action strip: the admin (edit / archive / delete) or
  // the grant holder (the SAP code alone).
  const canSelectRows = canEditCatalog || canEditSap;
  // «O'lchov birligi» is the ONE catalog field a BRIGADIR keeps (2026-10-26,
  // the operator: «unit column should be editable to all supervisors»). It is a
  // REGISTER — what this position is counted in — and no figure on the platform
  // reads it, so it is handed to the people who know the answer while every
  // other field of a line (the code, the name, Трудоемкость, Команда, the
  // letter, the SAP switch, add / archive / delete) stays admin-only. Same DAY
  // rule as the rest of the catalog: an edit counts from the shift in progress,
  // so on an earlier day nothing here is offered — a save would change nothing
  // on screen. The backend decides it again on its own door
  // (`routers/production.set_catalog_uom`); this is what draws the control.
  // Shift managers set it too (2026-10-30, the operator) — over the units of
  // their shift ∩ plant, the reach `_resolve_manager_id` already gives them.
  // CLOSED to everybody but admins on 2026-11-17 (the operator: «close unit of
  // measurement for all except for admins») — supervisors and shift-managers
  // read the column, the backend's `UOM_ROLES` refuses their write.
  // REOPENED to supervisors on 2026-11-23 (the operator: «open this page for
  // all supervisors … to fill them all») — shift- and top-managers stay out.
  const canEditUomRole = prodAdmin || auth?.role === "supervisor";
  const canEditUom = canEditUomRole && catalogEditable && !isPlaceholderData
    && uomOpts.length > 0;
  // The checkbox column, the row-pick model and the sticky bar below the table
  // serve BOTH audiences — what each may then do with a selection is the bar's
  // own question, not this one.
  const canPickRows = canEditCatalog || canEditUom;
  // Container capacities keep their own audience (`CONTAINER_ROLES`), no
  // longer the measure's since the measure became admin-only.
  // A person outside them holds the personal grant (`CAP.CONTAINER_COLS`).
  const canEditCaps = (prodAdmin || CONTAINER_ROLES.includes(auth?.role) || can(CAP.CONTAINER_COLS))
    && catalogEditable && !isPlaceholderData;
  // …and each catalog form says so BEFORE it is saved.
  const catalogFromHint = catalogInfo?.from
    ? t("production.catalog.fromHint").replace("{d}", ddmmyyyy(catalogInfo.from))
    : "";

  // Re-opening is the ONE way back, and it is the Staff page's own endpoint —
  // there is exactly one closing, so there must be exactly one re-opening.
  const [reopen, setReopen] = useState(false);
  const [reopenErr, setReopenErr] = useState("");
  const reopenMut = useMutation({
    mutationFn: () => api.post("/api/staff/approvals/reopen",
                               { manager_id: data?.manager_id, date }),
    onSuccess: () => {
      setReopen(false);
      qc.invalidateQueries({ queryKey: ["production", date] });
    },
    // The dialog stays standing with the reason ON it: a failure that closed the
    // dialog would be a failure the operator never read.
    onError: (e) => setReopenErr(e?.response?.data?.detail || t("admin.saveFailed")),
  });

  // Positions-table column visibility/order — Notion-style picker, persisted
  // per ACTIVE profile via /api/ui-prefs (follows the user across devices).
  // Which columns start hidden depends on the role — see `defaultHidden`. Same
  // spelling as `canSeeRaw` / `canEditCatalog` above, so one word means one
  // thing on this page.
  const isAdmin = prodAdmin;
  // May this viewer see the «SAP» columns and the two cards (`SAP_ROLES`)?
  const sapRole = prodAdmin || SAP_ROLES.includes(auth?.role);
  // …and the container columns (`CONTAINER_ROLES`, or the personal grant)?
  const containerRole = prodAdmin || CONTAINER_ROLES.includes(auth?.role) || can(CAP.CONTAINER_COLS);
  // Does the unit on screen carry any group at all — a centre that lists groups,
  // or a line with a letter? Read off the dashboard, so the «Guruh» column and
  // the group controls appear the day a letter lands and not a moment before.
  const hasGroups = useMemo(
    () => (data?.work_centers ?? []).some(isGrouped) || (data?.rows ?? []).some((r) => r.wc_group),
    [data],
  );
  const { data: savedCols } = useQuery({
    queryKey: ["ui-pref", COL_PREF_KEY],
    queryFn: () => api.get(`/api/ui-prefs/${COL_PREF_KEY}`).then((r) => r.data?.value),
    // 0: the device's kept copy (utils/offlineCache) draws the table at once and
    // the server confirms it — under `Infinity` a reload within a minute of a
    // change kept the choice before it.
    staleTime: 0,
  });
  const [colsLocal, setColsLocal] = useState(null); // user edits this session — wins over the fetch
  const colCfg = useMemo(() => {
    // Reconcile the saved pref against the current catalog: drop keys that no
    // longer exist, seat new ones where COLS puts them, never let a locked one
    // hide.
    const saved = colsLocal ?? savedCols;
    // A choice saved before the nine-column table has no `nine` stamp
    // and says nothing about it: they start on the nine once, whatever it hid.
    if (nineLayout && !saved?.nine) return { order: NINE_ORDER, hidden: NINE_HIDDEN };
    const keys = COLS.map((c) => c.key);
    const savedOrder = Array.isArray(saved?.order) ? saved.order.filter((k) => keys.includes(k)) : [];
    // A column added to COLS lands where COLS puts it — straight after the
    // nearest column ahead of it that the saved order still has — instead of
    // being appended. Appending is what a column added at the FRONT cannot
    // survive: «№» would have shown up past Парето for everyone who has ever
    // touched the picker, i.e. for exactly the people who use it.
    const order = [...savedOrder];
    keys.forEach((k, idx) => {
      if (order.includes(k)) return;
      let at = 0;
      for (let j = idx - 1; j >= 0; j--) {
        const prev = order.indexOf(keys[j]);
        if (prev >= 0) { at = prev + 1; break; }
      }
      order.splice(at, 0, k);
    });
    const hidden = Array.isArray(saved?.hidden)
      ? saved.hidden.filter((k) => keys.includes(k) && !LOCKED_COLS.has(k))
      : defaultHidden(isAdmin).filter((k) => keys.includes(k) && !LOCKED_COLS.has(k));
    // A saved list written before «Guruh» existed never answered anything about
    // it, so it gets the default like a profile that never saved. Only this one
    // column: every picker commit writes the full order (the reconcile above), so
    // a saved order WITHOUT it can only predate it — and widening the test to the
    // older columns would move choices people already live with.
    if (Array.isArray(saved?.hidden) && !savedOrder.includes(GROUP_COL)
        && defaultHidden(isAdmin).includes(GROUP_COL) && !hidden.includes(GROUP_COL)) {
      hidden.push(GROUP_COL);
    }
    // «Manba» was hidden by default for everybody but an admin until
    // 2026-12-15, so a list saved before then hides it without anybody having
    // chosen to (the operator: «show this to all supervisors and editable»).
    // Such a list — one without the `manba` stamp every save now writes —
    // shows it once; hiding it again afterwards is that person's answer.
    if (Array.isArray(saved?.hidden) && !saved?.manba) {
      return { order, hidden: hidden.filter((k) => k !== "autofill") };
    }
    return { order, hidden };
  }, [colsLocal, savedCols, isAdmin, nineLayout]);
  const saveCols = useMutation({
    mutationFn: (value) => api.put(`/api/ui-prefs/${COL_PREF_KEY}`, { value }),
  });
  // The columns this view does not draw at all: «Guruh» on a unit with no
  // groups, «Manba» on a day ПЛАН/ФАКТ are typed only, the two «SAP»
  // columns for anybody outside `SAP_ROLES` (the dashboard drops their figures
  // for everybody else too), and the ten container columns outside
  // `CONTAINER_ROLES`, and «Birlik» for anybody but an admin (2026-11-17, the
  // operator: closed to them, then «remove it too for them»). None is offered
  // to the picker either, since a picker row that toggles nothing is a
  // control that says nothing.
  // «Reja o'zgarishi» · «Farq %»: a brigadir's on their own unit, on a day a
  // line's ПЛАН is the SAP file's (the server's `plan_ask`); an admin's always.
  const planAsk = prodAdmin || !!data?.plan_ask;
  const absentCols = useMemo(
    () => [...(hasGroups ? [] : [GROUP_COL]), ...(sapRole ? [] : SAP_COLS), ...(containerRole ? [] : CONTAINER_COLS),
           ...(canEditUomRole ? [] : ["uom"]),
           // «Manba» on a unit whose marks only an admin sets (sap_qty.MANBA_HIDDEN)
           ...(data?.manba_hidden ? ["autofill"] : []),
           ...(planAsk ? [] : ["plan_req", "plan_diff"])],
    [hasGroups, sapRole, containerRole, canEditUomRole, data?.manba_hidden, planAsk],
  );
  const onColsChange = (value) => {
    // The picker is never shown an absent column, and its hide-all / show-all /
    // drag commits rebuild the lists from the columns it WAS shown — so they
    // would quietly drop the reader's own choice for it. Put that half back
    // exactly as the config had it.
    let next = value;
    for (const key of absentCols) {
      const hidden = next.hidden.filter((k) => k !== key);
      if (colCfg.hidden.includes(key)) hidden.push(key);
      const order = next.order.filter((k) => k !== key);
      const at = colCfg.order.indexOf(key);
      const before = at > 0 ? colCfg.order[at - 1] : null;
      if (at === 0) order.unshift(key);
      else if (before && order.includes(before)) order.splice(order.indexOf(before) + 1, 0, key);
      // else: the reconcile above seats it where COLS puts it
      next = { order, hidden };
    }
    next = { ...next, manba: 1 };   // a choice made after «Manba» opened to all
    if (nineLayout) next.nine = 1; // …and on the nine-column table
    setColsLocal(next);
    qc.setQueryData(["ui-pref", COL_PREF_KEY], next);
    saveCols.mutate(next);
  };
  const visibleCols = useMemo(() => {
    const hiddenSet = new Set(colCfg.hidden);
    return colCfg.order.map((k) => COLS.find((c) => c.key === k))
      .filter((c) => c && !hiddenSet.has(c.key) && !absentCols.includes(c.key));
  }, [colCfg, absentCols]);
  // What the Excel carries: the table's columns — and on the nine-column table the hidden
  // ones too («Faza» aside, hidden before as well), so moving a column into the
  // product window took nothing out of the file.
  const fileCols = useMemo(() => (!nineLayout ? visibleCols
    : colCfg.order.map((k) => COLS.find((c) => c.key === k))
      .filter((c) => c && !absentCols.includes(c.key) && (c.key !== "op" || !colCfg.hidden.includes("op")))),
  [nineLayout, visibleCols, colCfg, absentCols]);
  // Every colSpan on this table counts the pick column too, or the skeleton, the
  // empty row and the action strip each stop one cell short of the header.
  const colCount = visibleCols.length + (canPickRows ? 1 : 0);

  const priorityM = useMutation({
    mutationFn: (body) => api.post("/api/production/priority", body, { params: managerParam }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["production", date] }),
    onError: (e) => toast.error(writeErr(e)),
  });
  // «Kechagi tartib» — today's order := the last earlier day's, on a press only.
  const [copyAsk, setCopyAsk] = useState(false);
  const [copyErr, setCopyErr] = useState(null);
  const priorityCopy = useMutation({
    mutationFn: () => api.post("/api/production/priority/copy", { date }, { params: managerParam }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["production", date] });
      setCopyAsk(false);
      const c = res?.data?.priority_copied;
      if (c) toast.success(t("production.priority.copied")
        .replace("{d}", ddmmyyyy(c.from)).replace("{n}", String(c.changed)));
    },
    onError: (e) => setCopyErr(writeErr(e)),
  });
  // «Navbatni tartiblash» — a team's whole order from the drag dialog.
  const [orderOpen, setOrderOpen] = useState(false);
  const priorityTeam = useMutation({
    mutationFn: (body) => api.post("/api/production/priority/team", { date, ...body }, { params: managerParam }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["production", date] });
      setOrderOpen(false);
      toast.success(t("production.priority.orderSaved"));
    },
    onError: (e) => toast.error(writeErr(e)),
  });
  // «Manba» — a line marked «SAP» or «Qo'lda», from today on (2026-12-15,
  // `/api/production/sap-line`, sap_qty.set_line). A LABEL only: ПЛАН and
  // ФАКТ stay typed. Asked first: the mark holds on every day from today.
  const [sapAsk, setSapAsk] = useState(null);   // {row, on}
  const [sapErr, setSapErr] = useState(null);
  const sapLineM = useMutation({
    mutationFn: (body) => api.post("/api/production/sap-line", { date, ...body }, { params: managerParam }),
    onSuccess: (_res, body) => {
      qc.invalidateQueries({ queryKey: ["production", date] });
      setSapAsk(null);
      toast.success(t(body.on ? "production.autofill.setSap" : "production.autofill.setManual"));
    },
    onError: (e) => setSapErr(writeErr(e)),
  });
  // «Reja o'zgarishi» (services/plan_requests) — a brigadir asks on
  // their own unit, an admin on any; an admin answers.
  // `day` is this unit-day's changes (newest first); every unit's are collected
  // on their own page, /plan-requests.
  const [reqRow, setReqRow] = useState(null);     // the line whose dialog is open
  const [reqErr, setReqErr] = useState(null);
  const reqUnit = isPlaceholderData ? null : data?.manager_id ?? null;
  const reqQ = useQuery({
    queryKey: ["plan-requests", reqUnit, date],
    queryFn: () => api.get("/api/production/plan-requests", { params: { manager_id: reqUnit, date } }).then((r) => r.data),
    enabled: planAsk && reqUnit != null,
    staleTime: 0,
  });
  const reqsOf = useMemo(() => {
    const m = new Map();
    for (const r of reqQ.data?.day ?? []) {
      const k = reqLineKey(r);
      if (m.has(k)) m.get(k).push(r); else m.set(k, [r]);
    }
    return m;
  }, [reqQ.data]);
  // What a row shows: its newest request, one dropped before an answer aside.
  const reqShown = (r) => reqsOf.get(reqLineKey(r))?.find((q) => q.status !== "cancelled");
  const reqFail = (e) => {
    setReqErr(refusal(e, t) || writeErr(e));
    qc.invalidateQueries({ queryKey: ["plan-requests"] });
  };
  const reqDone = () => {
    qc.invalidateQueries({ queryKey: ["plan-requests"] });
    qc.invalidateQueries({ queryKey: ["production"] });
  };
  const reqAsk = useMutation({
    mutationFn: (body) => api.post("/api/production/plan-requests", { date, ...body }, { params: managerParam }),
    onSuccess: () => { reqDone(); setReqRow(null); toast.success(t("production.planReq.sent")); },
    onError: reqFail,
  });
  const reqAct = useMutation({
    mutationFn: ({ id, kind, note }) => (kind === "cancel" || kind === "drop"
      ? api.post(`/api/production/plan-requests/${id}/cancel`)
      : api.post(`/api/production/plan-requests/${id}/decide`, { approve: kind === "approve", note })),
    onSuccess: (_res, v) => {
      reqDone();
      setReqRow(null);
      toast.success(t(`production.planReq.done.${v.kind}`));
    },
    onError: reqFail,
  });
  const reqAction = (v) => { setReqErr(null); reqAct.mutate(v); };
  const reqBusy = reqAct.isPending ? reqAct.variables : null;
  const { access } = usePageAccess();
  const reqPage = prodAdmin && canAccessPage(auth?.role, "plan-requests", access, capPages, deniedPages);
  // …and WHY a row's switch cannot move here (null = it can) — every row draws
  // the same «SAP · Qo'lda» switch, a locked one with its other side greyed and
  // this reason on it, so the column reads one way on every product.
  const sapLineLock = (r) => (
    !data?.can_sap_line ? "production.autofill.lockRole"
    : !dayOpen ? "production.autofill.lockClosed"
    : !typedOnly || !data?.today || date < data.today ? "production.autofill.lockPast"
    : !r.sap_code || !r.line_key ? "production.autofill.lockNoCode"
    : r.sap_locked && !r.sap_line ? "production.autofill.lockUnit"
    : null);
  const override = useMutation({
    mutationFn: (body) => api.post("/api/production/override", body, { params: managerParam }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["production", date] });
      qc.invalidateQueries({ queryKey: ["production-dates"] });
    },
    // A spreadsheet cell commits on blur, so a refusal with no toast is a value
    // that simply springs back with nothing said about why.
    onError: (e) => toast.error(writeErr(e)),
  });
  // Staffing-card pin (O.soni / штатка) for one work center on the SELECTED date.
  // Admin-only; both fields ride every call, null = drop the pin and go back to
  // the computed N / configured штатка. Other dates and the config are untouched.
  // The modal is closed by `saveWcEdit` once its WHOLE save has landed, not
  // here: a grouped centre saves as a chain of calls (one per group, then the
  // штатка), and closing on the first success would hide a failure in the next.
  const wcOverride = useMutation({
    mutationFn: (body) => api.post("/api/production/wc-override", { date, ...body }, { params: managerParam }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["production", date] });
    },
    onError: (e) => toast.error(writeErr(e)),
  });
  const [wcSaving, setWcSaving] = useState(false);
  // «Odamlar soni» tab — the day's efficiency + every cell's actual O.soni /
  // штатка in ONE commit, after which the whole page recomputes off them.
  // A catalog write that moves a line onto another SAP key fills that key's
  // snapshot on every stored date (`_rejoin_lines`). It touches days already
  // closed and reported, so the operator is TOLD — a silent write into the past
  // is the one outcome this must not have. Nothing filled ⇒ nothing said, so an
  // ordinary edit stays as quiet as it was.
  const fillText = (res) => {
    const f = res?.data?.filled;
    return f?.rows
      ? " · " + t("production.catalog.filled")
          .replace("{r}", String(f.rows)).replace("{d}", String(f.days))
      : "";
  };
  // A group is written on the line the operator picked and on NO other
  // (2026-09-18, services/wc_group.py), so a save has nothing extra to report —
  // the «siblings follow» count this used to print is gone with the rule.
  // Every catalog write counts from the shift in progress
  // (services/pp_catalog.py) and the save says from which day: after 20:00 a
  // day-shift unit's edit starts TOMORROW, which the page on screen cannot show.
  const fromText = (res) => (res?.data?.from
    ? " · " + t("production.catalog.fromDay").replace("{d}", ddmmyyyy(res.data.from))
    : "");
  const sapFilled = (res) => {
    const s = fromText(res) + fillText(res);
    if (s) toast.success(s.slice(3));
  };
  const staffing = useMutation({
    mutationFn: (body) => api.post("/api/production/staffing", { date, ...body }, { params: { ...managerParam, ...cellParam } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["production", date] });
      setStaffingSaved(true);
      setTimeout(() => setStaffingSaved(false), 2500);
    },
    onError: (e) => toast.error(writeErr(e)),
  });
  // Catalog line edit (PPProduct: sap_code / name / labor_time / work_center).
  // Admin-only. All four are part of what the line's stored ПЛАН/ФАКТ are keyed
  // by, so the backend carries every TYPED value onto the new identity as part
  // of the same write — the numbers follow the line.
  //
  // Moving either half of the SAP key also re-runs the join for the new one
  // (`_rejoin_lines`), so the line no longer reads 0 on every already-uploaded
  // date until somebody re-uploads each file. `filled` says how much that
  // reached: it writes into PAST days, so it is reported rather than silent.
  const catalog = useMutation({
    // The grant holder's edit is the SAP code and nothing else, on a door of
    // its own; an admin edits the whole line.
    mutationFn: ({ id, body }) => (sapGrant
      ? api.put(`/api/production/catalog/${id}/sap-code`, { sap_code: body.sap_code ?? "" })
      : api.put(`/admin/production/catalog/${id}`, body)),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["production", date] });
      qc.invalidateQueries({ queryKey: ["production-dates"] });
      sapFilled(res);
    },
    // The modal stays open over a refusal it can fix; a row that moved to
    // another brigadir has nothing left to edit here, so the modal goes with it.
    onError: (e) => {
      if (isLinesMoved(e)) { setEditRow(null); setCatSel(null); setPosId(null); }
      toast.error(writeErr(e));
    },
  });
  // Add a new catalog line (PPProduct). Admin-only; scoped to the manager the
  // admin is previewing (managerParam.manager_id).
  const createCatalog = useMutation({
    mutationFn: (body) => api.post(
      sapGrant ? "/api/production/catalog/line" : "/admin/production/catalog", body),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["production", date] });
      qc.invalidateQueries({ queryKey: ["production-dates"] });
      sapFilled(res);
    },
    onError: (e) => {
      // The same line is already set aside: bring THAT one back — it keeps the
      // фаза pin, the letter and the SAP switch somebody already chose.
      const raw = e?.response?.data?.detail_raw;
      if (raw && typeof raw === "object" && raw.code === "in_archive") {
        // Bringing a line back is the admin's: the grant holder is told where
        // it is and who can return it, with no button that would 403.
        if (sapGrant) {
          toast.warning(t("production.sapGrant.inArchive"), 15000, { icon: Archive });
          return;
        }
        toast.warning(t("production.archive.inArchive"), 15000, {
          icon: Archive,
          action: {
            label: t("production.archive.restoreIt"),
            onClick: () => archiveCatalog.mutate(
              { ids: [raw.id], archived: false },
              { onSuccess: () => setCreateOpen(false) }),
          },
        });
        return;
      }
      toast.error(writeErr(e));
    },
  });
  // Remove a catalog line (PPProduct). Admin-only; hard delete — the daily
  // plan/fact rows join on the SAP key, not this row's id, so no daily data goes.
  const deleteCatalog = useMutation({
    mutationFn: (id) => api.delete(`/admin/production/catalog/${id}`),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["production", date] });
      qc.invalidateQueries({ queryKey: ["production-dates"] });
      setConfirmDel(null);
      setDelErr("");
      setCatSel(null);
      setPosId(null);
      sapFilled(res);
    },
    // Shown ON the dialog, which stays standing (ConfirmDialog's rule).
    onError: (e) => setDelErr(writeErr(e)),
  });
  // Set lines ASIDE, or bring them back (admin_archive_catalog). Nothing is
  // deleted: an archived line keeps every field and comes back in one press,
  // from the shift in progress like any catalog edit.
  const archiveCatalog = useMutation({
    mutationFn: (body) => api.post("/admin/production/catalog/archive", body),
    onSuccess: (res, body) => {
      qc.invalidateQueries({ queryKey: ["production", date] });
      setConfirmArch(null);
      setCatSel(null);
      setPosId(null);
      const gone = new Set(body.ids);
      setCatPick((p) => p.filter((id) => !gone.has(id)));
      const r = res?.data ?? {};
      let msg = t(body.archived ? "production.archive.done" : "production.archive.restored")
        .replace("{n}", String(r.changed ?? 0));
      if (r.already) msg += " · " + t("production.archive.already").replace("{n}", String(r.already));
      msg += fromText(res);
      if (r.skipped_duplicate) {
        toast.warning(msg + " · " + t("production.archive.dup")
          .replace("{n}", String(r.skipped_duplicate))
          .replace("{list}", (r.duplicates || []).join(", ")));
      } else if (r.changed) {
        toast.success(msg);
      } else {
        toast.info(msg);
      }
    },
    // Setting aside goes through its dialog, which shows the refusal itself
    // (archErr); a restore has no dialog, so it is a toast.
    onError: (e, body) => { if (!body?.archived) toast.error(writeErr(e)); },
  });

  // Change the same field on every picked line at once. ONE call, ONE
  // transaction, ONE action-log row — see admin_bulk_update_catalog for why the
  // identity carry has to run over the whole batch rather than row by row.
  const bulkCatalog = useMutation({
    mutationFn: (body) => api.put("/admin/production/catalog/bulk", body),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["production", date] });
      qc.invalidateQueries({ queryKey: ["production-dates"] });
      const n = res?.data?.updated ?? 0;
      // Code-less lines cannot carry the auto-fill choice, so the backend skips
      // them. Saying nothing would report a clean success over rows that did not
      // move — the reader has to know which ones the press could not reach.
      const skipped = res?.data?.skipped_no_code ?? 0;
      setBulkDraft(null);
      setCatPick([]);
      const fill = fromText(res) + fillText(res);
      if (skipped > 0) {
        toast.warning(`${t("production.bulk.done").replace("{n}", String(n))} · `
          + t("production.bulk.skippedNoCode").replace("{n}", String(skipped)) + fill);
      } else {
        toast.success(t("production.bulk.done").replace("{n}", String(n)) + fill);
      }
    },
    onError: (e) => {
      // Some of the picked rows followed their cell to another brigadir: the
      // selection names rows this list no longer holds, so it goes.
      if (isLinesMoved(e)) { setBulkDraft(null); setCatPick([]); }
      toast.error(writeErr(e));
    },
  });

  // «O'lchov birligi», the one catalog field a brigadir writes — its own door
  // (`PUT /api/production/catalog/uom`), because the three admin catalog
  // endpoints carry the fields that move numbers. Scoped server-side: a
  // supervisor is pinned to their own unit whatever `manager_id` rides along.
  //
  // The pick is held locally until the dashboard has been read again
  // (`uomPending`), so the control shows what was chosen instead of springing
  // back to the old value for the length of a refetch. Cleared on the answer
  // either way — a refusal then snaps the cell back, which is what a refusal
  // looks like, with the reason on a toast beside it.
  const [uomPending, setUomPending] = useState({});
  const uomCatalog = useMutation({
    mutationFn: (body) => api.put("/api/production/catalog/uom", body, { params: managerParam }),
    onSuccess: async (res) => {
      await qc.invalidateQueries({ queryKey: ["production", date] });
      const r = res?.data ?? {};
      // A pick every row already carried: say so rather than report a save.
      // One row changed needs no toast — the cell itself is the answer.
      if (!r.updated) toast.info(t("production.uom.same"));
      else if (r.updated > 1) {
        toast.success(t("production.uom.saved").replace("{n}", String(r.updated)) + fromText(res));
      }
    },
    onError: (e) => toast.error(writeErr(e)),
    onSettled: (_res, _err, body) => setUomPending((p) => {
      const next = { ...p };
      (body?.ids || []).forEach((id) => { delete next[id]; });
      return next;
    }),
  });
  // A container capacity (services/pp_containers) — the measure's twin door,
  // with the measure's audience. Undoable like a ПЛАН cell: the inverse is the
  // same call with the capacity that stood before (null clears).
  const capCatalog = useMutation({
    mutationFn: (body) => api.put("/api/production/catalog/containers", body, { params: managerParam }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["production", date] }),
    onError: (e) => toast.error(writeErr(e)),
  });
  const saveCapacity = (row, field, key) => (value) => {
    const prev = row[field] ?? null;
    return tracked({
      label: `${row.name} · ${t(`production.col.cap.${key.slice(4)}`)}`,
      forward: () => capCatalog.mutateAsync({ ids: [row.id], field, value }),
      back: () => capCatalog.mutateAsync({ ids: [row.id], field, value: prev }),
    });
  };
  // One cell, one pick, one save. "" is «not stated» and is a real answer.
  const setRowUom = (row, value) => {
    if (!canEditUom || row.id == null || (row.uom ?? "") === value) return;
    setUomPending((p) => ({ ...p, [row.id]: value }));
    uomCatalog.mutate({ ids: [row.id], uom: value });
  };

  // ── undo / redo over the day's writes ─────────────────────────────────────
  // Ctrl+Z takes back the last per-day write on this page; Ctrl+Y (or
  // Ctrl/⌘+Shift+Z) puts it back. Three writers are on the stack — the
  // Факт/ПЛАН cells, the staffing pin and the «Odamlar soni» commit — because
  // each is ONE idempotent call whose previous value is on screen at the moment
  // it is made, so the inverse is the same endpoint with that value. The
  // CATALOG writes are deliberately NOT: adding, renaming and deleting a
  // position is configuration for every date rather than a fact about this one,
  // and a delete's inverse would be a re-create under a NEW id — a lossy
  // reverser, which is the one kind this platform does not ship (the
  // `task.status_changed` lesson). Its confirm still says it cannot be undone,
  // and that stays true.
  //
  // The stack is scoped to the (date, unit) pair the writes were made against
  // and empties when either moves: replaying an edit onto a different day would
  // write a plausible-looking figure with nothing on screen saying it happened.
  // …and the cell pick: an «Odamlar soni» commit replayed under another pick
  // would judge its group pins against cells it was never made over.
  const undoScope = `${date}|${managerParam.manager_id ?? "self"}|${cellPick ?? "all"}`;
  const history = useUndoStack({ scope: undoScope });

  // A write that can be taken back. `forward` performs it, `back` is its exact
  // inverse. Nothing reaches the stack until the server has ACCEPTED the write —
  // an entry for a write that never landed offers to reverse a change that never
  // happened. The refusal itself is already on screen: every one of these
  // mutations toasts `writeErr` from its own onError.
  // Answers whether the write landed, so a caller holding a dialog open can close
  // it on success and leave it standing on a refusal.
  const tracked = async ({ label, forward, back }) => {
    try {
      await forward();
      history.push({ label, undo: back, redo: forward });
      return true;
    } catch { /* the mutation's own onError already said why */ }
    return false;
  };

  const doUndo = async () => {
    if (!history.canUndo) return;
    const label = await history.undo();
    if (label != null) toast.info(t("production.undo.undone").replace("{x}", label));
  };
  const doRedo = async () => {
    if (!history.canRedo) return;
    const label = await history.redo();
    if (label != null) toast.info(t("production.undo.redone").replace("{x}", label));
  };

  // The shortcut mirrors the cells: a closed day is read-only for everyone, so
  // the keystroke is inert there too rather than firing a write the API refuses.
  // It also stands down while a dialog is open — the operator's context is the
  // dialog, and Ctrl+Z inside one means the field they are typing in — and on
  // the two RAW file views, which edit nothing and show no undo control: a
  // keystroke that silently rewrites a figure on a tab the operator cannot see
  // is the one thing an undo must never do.
  const editableView = view === "zagruzka" || view === "people";
  useUndoHotkeys({
    undo: doUndo,
    redo: doRedo,
    enabled: editableView && dayOpen && !editRow && posId == null && !createOpen && !confirmDel && !confirmArch && !wcEdit && !reopen,
  });

  // The pair is rendered on the page bar, not only in the Позиции toolbar: the
  // history spans BOTH computed views (the people tab's commit is on it), and
  // this platform is used on phones inside Telegram, where there is no keyboard
  // at all — a keyboard-only undo would reach nobody on the primary device.
  const undoBar = editableView && (history.canUndo || history.canRedo) ? (
    <div className="flex items-center gap-1.5">
      <Button
        size="lg" variant="secondary" tint
        icon={<Undo2 size={15} />}
        aria-label={t("production.undo.undoTitle")}
        title={t("production.undo.undoTitle")}
        disabled={!history.canUndo || !dayOpen || history.busy === "redo"}
        loading={history.busy === "undo"}
        onClick={doUndo}
        style={{ width: 38, height: 38, padding: 0 }}
      />
      <Button
        size="lg" variant="secondary" tint
        icon={<Redo2 size={15} />}
        aria-label={t("production.undo.redoTitle")}
        title={t("production.undo.redoTitle")}
        disabled={!history.canRedo || !dayOpen || history.busy === "undo"}
        loading={history.busy === "redo"}
        onClick={doRedo}
        style={{ width: 38, height: 38, padding: 0 }}
      />
    </div>
  ) : null;

  // Dates that actually have an uploaded snapshot — drives the switcher.
  const { data: datesData } = useQuery({
    queryKey: ["production-dates", managerParam.manager_id ?? "self"],
    queryFn: () => api.get("/api/production/dates", { params: managerParam }).then((r) => r.data),
    enabled: managerReady,
  });
  const markedDates = useMemo(() => new Set(datesData?.dates ?? []), [datesData]);

  const rows = data?.rows ?? [];
  // «Navbat» is counted inside ONE team (work centre + group letter): the same
  // number twice in a team is allowed but marked, two cells may each hold a 1.
  const prioKey = (r) => `${String(r.work_center ?? "").trim().toUpperCase()}|${r.wc_group ?? ""}|${r.priority}`;
  const prioCount = useMemo(() => {
    const m = new Map();
    for (const r of rows) if (r.priority != null) m.set(prioKey(r), (m.get(prioKey(r)) ?? 0) + 1);
    return m;
  }, [rows]);
  const wcs = data?.work_centers ?? [];
  // The «Команды» panel draws ONE CARD PER GROUP for a work centre typed per
  // group (`typesPerGroup`): each group is its own cell with its own people,
  // minutes and load, and a single card summing them hid exactly the figure a
  // brigadir reads it for. An ORPHAN letter keeps a small display-only card, so
  // a letter no cell carries stays visible. Every other centre — ungrouped, or
  // lettered by orphans alone — keeps its one whole-centre card.
  const teamCards = wcs.flatMap((w) => (typesPerGroup(w)
    ? w.groups.map((g) => ({ w, g }))
    : [{ w, g: null }]));
  // The «Jamoalar» card's second view (2026-10-30, the operator): per team, the
  // total of each container the day's plan needs — Σ over the team's positions
  // of the row's own count (`containerCount`, the table's «soni» columns). A
  // whole-centre card sums every line at its Команда; a group card the lines
  // carrying its letter. «—» where no line of the team states a capacity.
  // «Soatlik» (hourly containers) is offered to HOURLY_ROLES only (admins,
  // shift managers and — from 2026-11-23 — supervisors); anyone else who had saved
  // "hourly" reads «Yuklama».
  const showHourly = prodAdmin || HOURLY_ROLES.includes(auth?.role);
  const [teamsViewSaved, setTeamsView] = usePersistentState("production_teams_view", "load");
  const teamsView = !showHourly && teamsViewSaved === "hourly" ? "load" : teamsViewSaved;
  const teamContainers = useMemo(() => {
    const norm = (v) => String(v ?? "").trim().toUpperCase();
    const out = new Map();
    for (const r of rows) {
      const wcKey = norm(r.work_center);
      for (const key of [wcKey, `${wcKey}|${r.wc_group ?? ""}`]) {
        let e = out.get(key);
        if (!e) { e = {}; out.set(key, e); }
        for (const c of CONTAINERS) {
          const n = containerCount(r, c.field);
          if (n != null) e[c.id] = (e[c.id] ?? 0) + n;
        }
      }
    }
    return out;
  }, [rows]);
  const containersOf = (w, g) => teamContainers.get(g
    ? `${String(w.work_center ?? "").trim().toUpperCase()}|${g.group}`
    : String(w.work_center ?? "").trim().toUpperCase()) ?? {};
  // Read the other way round (2026-10-31, the operator): ONE card per container,
  // listing the teams that need it and how many each, in the load view's team
  // order so a cell sits on the same line of every card. A team none of whose
  // positions states this container's capacity is not listed; the card's total
  // is the sum of the rows it lists.
  // A grouped centre's UNLETTERED lines (2026-11-09, the operator: Abdukarimov
  // Sanjar's capacities all sat on lines of A2891 / A28910 carrying no letter,
  // so every card read «none») get one more row after that centre's letters —
  // the code with «harfsiz» — so no typed capacity falls off the cards.
  const containerTeams = teamCards.flatMap((x, i) => {
    const next = teamCards[i + 1];
    const lastOfGrouped = x.g && next?.w !== x.w;
    return lastOfGrouped ? [x, { w: x.w, g: null, rest: true }] : [x];
  });
  const restOf = (w) => teamContainers.get(`${String(w.work_center ?? "").trim().toUpperCase()}|`) ?? {};
  const containerCards = teamsView !== "containers" ? [] : CONTAINERS.map((c) => {
    const list = containerTeams
      .filter(({ g }) => !g?.orphan)
      .map(({ w, g, rest }) => ({ w, g, rest, n: (rest ? restOf(w) : containersOf(w, g))[c.id] }))
      .filter((x) => x.n != null);
    return { c, list, total: list.length ? list.reduce((s, x) => s + x.n, 0) : null };
  });
  // work-center code → canonical cell (workshop name / owner), from the staffing
  // list; every positions row's WC also appears here, so one map covers both.
  const wcCell = useMemo(
    () => Object.fromEntries(wcs.filter((w) => w.cell).map((w) => [w.work_center, w.cell])),
    [wcs]
  );
  // A work centre's tooltip: the cell its chip opens, by CODE and leader.
  const wcTitle = (code) => cellTitle(wcCell[code], tl) || code;
  // A work centre as a visible LABEL (the Команда filter): its code, plus the
  // leader answerable for it when exactly ONE cell stands there and nobody
  // grouped it — with several, the first cell's leader would name the wrong
  // people. Never the workshop name («A cell is its CODE»).
  const wcLabel = (code) => {
    // A group's own entry («A2733 · B», 2026-12-01): the letter's cell leader.
    if (String(code).includes("|")) {
      const [wc, g] = String(code).split("|");
      const lead = groupOf[gKey(wc, g)]?.cell?.leader;
      return cellLabel(wcGroupLabel(wc, g), lead ? tl(lead) : "");
    }
    const w = wcs.find((x) => x.work_center === code);
    const lead = w?.cell?.leader && !isGrouped(w) && (w.cells_n ?? 1) <= 1 ? tl(w.cell.leader) : "";
    return cellLabel(code, lead);
  };
  // `${work_center}|${letter}` → that group's entry on its centre (cell, orphan),
  // so a positions row can link its chip to the ONE cell its letter names.
  const groupOf = useMemo(
    () => Object.fromEntries(wcs.flatMap((w) => (isGrouped(w)
      ? w.groups.map((g) => [gKey(w.work_center, g.group), g]) : []))),
    [wcs]
  );
  // The letters a catalog line may carry at the Команда its draft names RIGHT
  // NOW — so moving the draft to another Команда offers that centre's cells —
  // plus any letter the line already has (`extra`), even where no cell carries
  // it, or the select could not show the value it is about to send. Each comes
  // with the verifix code of the cell carrying it.
  const groupOptsFor = (wcCode, extra = []) => {
    const code = String(wcCode ?? "").trim().toUpperCase();
    const w = wcs.find((x) => String(x.work_center ?? "").trim().toUpperCase() === code);
    const opts = isGrouped(w)
      ? w.groups.filter((g) => !g.orphan).map((g) => ({ group: g.group, code: g.cell?.verifix_code ?? null }))
      : [];
    for (const g of extra) if (g && !opts.some((o) => o.group === g)) opts.push({ group: g, code: null });
    return opts.sort((a, b) => byLetter(a.group, b.group));
  };
  const totals = data?.totals ?? {};
  // «Вып % · SAP» and «Ср. загруженность · SAP» (2026-11-06): the same two
  // figures worked out from the «SAP» columns, for `SAP_ROLES`. The server
  // serves those totals to the same roles only (production.SAP_ROLES), so the
  // cards wait for its keys too.
  const showSapKpi = sapRole && (loading || "sap_completion" in totals);
  // Teams whose «Кол-во» nobody typed for this date. `people_overridden` is the
  // ONE thing that tells a typed figure from an absent one — `w.people` is null
  // for the second, but a typed 0 is a real answer and must not read as
  // missing, so the flag is what is counted and never the value.
  // A grouped centre counts as typed by `typedCentre` — every group a cell
  // carries, or the whole-centre pin — never by `people_overridden`, which is
  // true the moment ONE group is typed.
  // …over the work centres a headcount CAN be typed on. A locked one (no plan
  // today) is out of both halves, exactly as it is out of the backend's own
  // `people_typed` / `people_untyped`: «nobody typed it» and «nobody may type
  // it» are different facts, and counting the second as the first put a «*» on
  // ΣN and a «2 of 3» under it for a box that does not exist.
  const peopleCountable = wcs.filter((w) => !isLocked(w));
  const peopleUntyped = peopleCountable.filter((w) => !typedCentre(w)).length;
  const unknown = data?.unknown_skus ?? [];
  // Lines set aside on this day's catalog (`_archived_lines`); only a unit-wide
  // view carries them, and an older backend none.
  const archived = data?.archived ?? [];
  // A copy a cell's move JOINED into the unit's own twin (`twin_live`) is not
  // waiting to come back — one quantity now serves both cells — so it is listed
  // and marked, but never counted in the head or offered for restoring.
  const archWaiting = archived.filter((r) => !r.twin_live);
  const archWithPlan = archWaiting.filter((r) => r.plan_qty > 0).length;
  const missingLabor = data?.missing_labor_count ?? 0;
  // A leader owns CELLS, not a unit: the backend narrows this whole page —
  // catalog, teams, KPIs, raw SAP rows, export — to the cells they own and says
  // so here. `cells` = the SAP codes assigned to them (empty = none yet),
  // `work_centers` = the ones this brigadir's unit actually runs. Null for every
  // role that sees the whole unit, so `!cellScope` is "unit-wide view".
  const cellScope = data?.scope ?? null;
  const scopeCodes = cellScope
    ? (cellScope.work_centers?.length ? cellScope.work_centers : cellScope.cells)
    : [];
  // No cell assigned (or none with a SAP code): every panel below would be a row
  // of zeros, which reads as "the factory did nothing today".
  const noCells = cellScope != null && !cellScope.cells?.length;
  // …and WHY, when the server knows: a «Boshqaruvchi» pick waits for the unit's
  // next shift opening (the profile page already lists it), or the cells this
  // leader runs carry no SAP code. «No cell assigned» stays for the true case.
  const waitingCells = cellScope?.waiting ?? [];
  const noSapCells = cellScope?.no_sap ?? [];
  const noCellsCopy = waitingCells.length
    ? {
        title: t("production.cellWaitingTitle")
          .replace("{c}", waitingCells.map((w) => w.code).join(", "))
          .replace("{d}", ddmmyyyy(waitingCells[0].from))
          .replace("{t}", waitingCells[0].at),
        message: t("production.cellWaitingMsg"),
      }
    : noSapCells.length
      ? {
          title: t("production.cellNoSapTitle").replace("{c}", noSapCells.join(", ")),
          message: t("production.cellNoSapMsg"),
        }
      : { title: t("production.noCellsTitle"), message: t("production.noCellsMsg") };
  // Catalog SKU → work centers it's configured on. Lets us tell a true
  // "missing SKU" apart from a work-center mismatch (same SKU, different участок).
  const catalogWcsBySku = rows.reduce((m, r) => {
    (m[r.sap_code] ||= []).push(r.work_center);
    return m;
  }, {});
  const maxPareto = Math.max(0.0001, ...rows.map((r) => r.pareto || 0));

  // Команда options for the select — distinct work centers in the current snapshot.
  const wcCodes = useMemo(
    () => [...new Set(rows.map((r) => r.work_center).filter(Boolean))].sort(),
    [rows]
  );
  // The «Jamoa» filter: every team, and right after a lettered one each letter
  // its lines carry as a team of its own — «A2733 · B» (2026-12-01, the
  // operator: «add b team here»). A letter's key is `${wc}|${letter}` (gKey,
  // the priority dialog's team key too); it picks that letter's lines only.
  const wcOptions = useMemo(() => {
    const letters = new Map();
    for (const r of rows) {
      if (!r.work_center || !r.wc_group) continue;
      if (!letters.has(r.work_center)) letters.set(r.work_center, new Set());
      letters.get(r.work_center).add(r.wc_group);
    }
    return wcCodes.flatMap((wc) => [wc,
      ...[...(letters.get(wc) ?? [])].sort().map((g) => gKey(wc, g))]);
  }, [rows, wcCodes]);
  // A line is in the filter when its whole team or its own letter is picked.
  const inWcSel = (r) => wcSel.includes(r.work_center)
    || (!!r.wc_group && wcSel.includes(gKey(r.work_center, r.wc_group)));
  // The catalog form's Команда choices: the unit's teams, every centre its
  // catalog names, and the draft's own so the select can always show it.
  const wcPickOpts = (current) => [...new Set(
    [...wcs.map((w) => w.work_center), ...wcCodes, current]
      .map((c) => String(c ?? "").trim()).filter(Boolean))].sort();
  // Filtered + sorted view of rows. Search matches Сап код OR Наименование OR
  // an EXACT Трудоемкость; sort is applied only when a column is active
  // (otherwise original SAP order).
  //
  // The labor time is matched as a NUMBER and never as a substring, which is
  // the whole reason it can be searched at all: «13» read as text also answers
  // 130, 1.3 and every SAP code carrying "13", i.e. it buries the one line the
  // operator asked for under the rows they did not. A comma is read as the
  // decimal point (the catalog form's own convention), and a line carrying no
  // labor time (has_labor false) can never be a numeric match — nothing is
  // "0 minutes" here, it is simply unset.
  const baseRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const qNum = q === "" ? NaN : Number(q.replace(",", "."));
    const laborQ = Number.isFinite(qNum) ? qNum : null;
    return rows.filter((r) =>
      (!q
        || String(r.sap_code).toLowerCase().includes(q)
        || String(r.name ?? "").toLowerCase().includes(q)
        || (laborQ != null && r.has_labor
            && Math.abs(Number(r.labor_time) - laborQ) < 1e-9)) &&
      (!wcSel.length || inWcSel(r))
    );
  }, [rows, search, wcSel]);
  // «Today first» — the three lists the positions table offers (`posScope`).
  // A line is the DAY's when it is planned or anything stands on it: a plan or
  // a fact as the row shows them (`shownQty` — a typed 0 is an answer), or a
  // number of SAP's. It still owes a FACT while it is planned and none is
  // typed. The whole catalog is the third list, and the only one everybody
  // outside this layout has.
  const qtyOf = (v) => (v == null || Number.isNaN(Number(v)) ? null : Number(v));
  const isPlanned = (r) => (qtyOf(shownQty(r, "plan")) ?? 0) > 0;
  const inToday = (r) => isPlanned(r) || qtyOf(shownQty(r, "actual")) != null
    || (qtyOf(r.sap_plan_qty) ?? 0) > 0 || (qtyOf(r.sap_actual_qty) ?? 0) > 0;
  const owesFact = (r) => isPlanned(r) && qtyOf(shownQty(r, "actual")) == null;
  const posScope = !dayFirst ? "all" : ["report", "all"].includes(posScopeSaved) ? posScopeSaved : "today";
  const scopeTest = posScope === "today" ? inToday : posScope === "report" ? owesFact : null;
  // …counted over what the search and the Команда filter leave, so a number on
  // the switch is the number of rows a press on it lists.
  const scopeCount = useMemo(() => ({
    today: baseRows.filter(inToday).length, report: baseRows.filter(owesFact).length, all: baseRows.length,
  }), [baseRows, typedOnly]);   // eslint-disable-line react-hooks/exhaustive-deps
  // The unit's own two counts, whatever is filtered: the fourth tile's.
  const factDebt = useMemo(() => ({
    count: rows.filter(owesFact).length, of: rows.filter(isPlanned).length,
  }), [rows, typedOnly]);       // eslint-disable-line react-hooks/exhaustive-deps
  // A line STAYS in the list it was read in: a fact typed under «no fact»
  // would otherwise pull its own row out from under the cursor, and «Saqlash
  // va keyingisi» would lose its place. What a list has shown is remembered
  // until the list, the day or the unit changes — keyed by the DATA's own day,
  // since the rows on screen are the previous day's while the next one loads.
  // Kept as state adjusted while rendering (React's own pattern for «what the
  // last render showed»): the guard below is false again on the very next pass.
  const [kept, setKept] = useState({ key: "", ids: NO_IDS });
  const scopeKey = `${posScope}|${data?.date ?? ""}|${data?.manager_id ?? ""}`;
  const scopeIds = useMemo(
    () => (scopeTest ? rows.filter((r) => r.id != null && scopeTest(r)).map((r) => r.id) : []),
    [rows, scopeKey, typedOnly],   // eslint-disable-line react-hooks/exhaustive-deps
  );
  const keptIds = kept.key === scopeKey ? kept.ids : NO_IDS;
  if (scopeTest ? (kept.key !== scopeKey || scopeIds.some((id) => !keptIds.has(id))) : kept.key !== "") {
    setKept(scopeTest ? { key: scopeKey, ids: new Set([...keptIds, ...scopeIds]) } : { key: "", ids: NO_IDS });
  }
  const viewRows = useMemo(() => {
    let out = scopeTest ? baseRows.filter((r) => scopeTest(r) || keptIds.has(r.id)) : baseRows;
    if (sort.key) {
      const dir = sort.dir === "asc" ? 1 : -1;
      out = [...out].sort((a, b) => {
        const av = sortVal(a, sort.key, typedOnly), bv = sortVal(b, sort.key, typedOnly);
        const aNull = av == null || (typeof av === "number" && Number.isNaN(av));
        const bNull = bv == null || (typeof bv === "number" && Number.isNaN(bv));
        if (aNull && bNull) return 0;
        if (aNull) return 1;            // missing values always last
        if (bNull) return -1;
        if (typeof av === "number" && typeof bv === "number") return (av - bv) * dir;
        return String(av).localeCompare(String(bv), "ru", { numeric: true }) * dir;
      });
    }
    return out;
  }, [baseRows, scopeKey, keptIds, sort, typedOnly]);   // eslint-disable-line react-hooks/exhaustive-deps

  // «№» inside a Команда (2026-11-12, the operator: «by choosing a team it
  // should start from 1 for every team»). Each line's place among its OWN
  // Команда's lines in catalog order — 1…n per team. It belongs to the line,
  // not to the screen, so a search or a sort never renumbers it; the table
  // prints it while a Команда filter is on, the catalog number otherwise.
  // A picked LETTER numbers its own lines 1…n the same way (`letterSeq`).
  const [teamSeq, letterSeq] = useMemo(() => {
    const byWc = new Map(), byLetter = new Map();
    for (const r of rows) {
      if (r.seq == null) continue;
      const k = r.work_center ?? "";
      if (!byWc.has(k)) byWc.set(k, []);
      byWc.get(k).push(r);
      if (r.wc_group) {
        const lk = gKey(k, r.wc_group);
        if (!byLetter.has(lk)) byLetter.set(lk, []);
        byLetter.get(lk).push(r);
      }
    }
    const number = (groups) => {
      const out = new Map();
      for (const list of groups.values()) {
        list.sort((a, b) => a.seq - b.seq);
        list.forEach((r, i) => out.set(r, i + 1));
      }
      return out;
    };
    return [number(byWc), number(byLetter)];
  }, [rows]);
  const shownSeq = (r) => (!wcSel.length ? r.seq
    : wcSel.includes(r.work_center) ? teamSeq.get(r) : letterSeq.get(r)) ?? null;

  // ── bulk selection over the catalog ───────────────────────────────────────
  const pickSet = useMemo(() => new Set(catPick), [catPick]);
  // Only a row with an id is a CATALOG line — an unknown SKU the SAP file
  // carries has no PPProduct behind it, so there is nothing to edit and it
  // never offers a checkbox.
  const pickableIds = useMemo(
    () => viewRows.filter((r) => r.id != null).map((r) => r.id), [viewRows]);
  const pickHidden = useMemo(() => {
    const vis = new Set(pickableIds);
    return catPick.filter((id) => !vis.has(id)).length;
  }, [catPick, pickableIds]);
  const allPicked = pickableIds.length > 0 && pickableIds.every((id) => pickSet.has(id));
  const togglePick = (id) =>
    setCatPick((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  // «Select all» adds the visible rows and unticking removes only those, rather
  // than replacing the whole selection: picks the filter is hiding belong to the
  // operator who made them, and a header checkbox must not throw them away.
  const toggleAllVisible = (on) =>
    setCatPick((sel) => (on
      ? Array.from(new Set([...sel, ...pickableIds]))
      : sel.filter((id) => !pickableIds.includes(id))));
  // The catalog belongs to ONE brigadir, so a pick cannot outlive a unit switch:
  // the backend refuses a mixed-unit batch, and a selection carried across would
  // otherwise aim at rows that are no longer on screen.
  useEffect(() => { setCatPick([]); setBulkDraft(null); setUomBulk(null); },
            [managerParam.manager_id]);
  // `auto_fill: "keep"` is the third state a boolean cannot carry — "leave every
  // row as it is" — which is what a blank text field means beside it.
  // `wc_group` carries the same "keep" state, and "" for «no group» — a blank
  // cannot mean "leave alone" here, because clearing a group is a real answer.
  const openBulk = () => setBulkDraft({ work_center: "", labor_time: "", auto_fill: "keep",
                                        wc_group: "keep", uom: "keep" });
  const bulkWc = (bulkDraft?.work_center ?? "").trim();
  const bulkLaborRaw = String(bulkDraft?.labor_time ?? "").trim();
  const bulkLabor = bulkLaborRaw === "" ? null : Number(bulkLaborRaw.replace(",", "."));
  const bulkLaborBad = bulkLaborRaw !== "" && !(Number.isFinite(bulkLabor) && bulkLabor >= 0);
  // A blank field means "leave every row alone", so a form with both blank has
  // nothing to say — the primary action stays disabled rather than sending a
  // call the backend answers 400 to.
  const bulkAuto = bulkDraft?.auto_fill ?? "keep";
  // The letters the bulk editor may write: those a CELL carries at EVERY work
  // centre the picked lines will stand at — the Команда typed in this form, or
  // else each line's own. The union of the unit's letters offered «F» for lines
  // at a centre whose cells stop at «D», and the backend writes it unchecked,
  // i.e. an orphan letter no cell reads.
  const bulkCentres = bulkWc
    ? [bulkWc]
    : [...new Set(rows.filter((r) => pickSet.has(r.id)).map((r) => r.work_center))];
  const bulkLetters = bulkCentres.length
    ? bulkCentres.map((c) => groupOptsFor(c).map((o) => o.group))
        .reduce((acc, ls) => acc.filter((x) => ls.includes(x)))
    : [];
  // A letter that dropped out of that set (the Команда box changed under it)
  // reads as «unchanged» and is never sent.
  const bulkGroupRaw = bulkDraft?.wc_group ?? "keep";
  const bulkGroup = bulkGroupRaw === "keep" || bulkGroupRaw === "" || bulkLetters.includes(bulkGroupRaw)
    ? bulkGroupRaw : "keep";
  // «keep» is the third state a value cannot carry — "leave every row as it
  // is" — because "" is a real answer here («not stated»), as it is for the
  // group beside it. A unit the payload no longer offers reads as unchanged.
  const bulkUomRaw = bulkDraft?.uom ?? "keep";
  const bulkUom = bulkUomRaw === "keep" || bulkUomRaw === "" || uomOpts.includes(bulkUomRaw)
    ? bulkUomRaw : "keep";
  const canSaveBulk = !!bulkDraft && catPick.length > 0 && !bulkLaborBad
    && (bulkWc !== "" || bulkLabor != null || bulkAuto !== "keep" || bulkGroup !== "keep"
        || bulkUom !== "keep");
  const saveBulk = () => {
    if (!canSaveBulk) return;
    const body = { ids: catPick };
    if (bulkWc) body.work_center = bulkWc;
    if (bulkLabor != null) body.labor_time = bulkLabor;
    if (bulkAuto !== "keep") body.auto_fill = bulkAuto === "sap";
    if (bulkGroup !== "keep") body.wc_group = bulkGroup;   // "" clears
    if (bulkUom !== "keep") body.uom = bulkUom;           // "" clears
    bulkCatalog.mutate(body);
  };

  // Consolidated filter button (the shared <FilterPanel> used on other tables):
  // a single Команда multi-select section. The free-text search lives in its own
  // always-visible bar next to it. Never a native <select>.
  const filterSections = [{
    key: "wc", icon: Users, label: t("production.col.wc"),
    active: wcSel.length > 0,
    display: `${wcSel.length} ${t("filter.selected2")}`,
    render: () => <OptsFilter opts={wcOptions} sel={wcSel} onChange={setWcSel}
      render={wcLabel} />,
  }];
  const filterActiveCount = wcSel.length > 0 ? 1 : 0;

  // Catalog is present but no SAP «фаза» upload exists for this date → all zeros.
  const noSapData = !loading && rows.length > 0 &&
    (totals.total_plan_labor || 0) === 0 && (totals.total_actual_labor || 0) === 0;
  // …the same day as the KPI cards see it (no catalog rows needed): nothing
  // planned and nothing done. For everybody but an admin the cards then read
  // «—» instead of the engine's 0 / 0 = 0% (see the KPI row).
  // A leader's phone, mid-shift: the day is planned but no FAKT has been typed
  // on any line, and the engine counts no done minutes anywhere in the cards'
  // scope. Completion is then «not reported yet», not a red 0% — the same
  // reading each position card gives its own line (2026-11-21).
  const noFactYet = leaderPhone && !loading && rows.length > 0
    && !((totals.total_actual_labor || 0) > 0)
    && rows.every((r) => shownQty(r, "actual") == null);
  const blankDay = !loading && !prodAdmin
    && !((totals.total_plan_labor || 0) > 0) && !((totals.total_actual_labor || 0) > 0);
  // The page is cut below the team level — a lettered work centre shows fewer
  // of its cells' letters than it holds (a picked cell, or a leader running one
  // letter of it) — while the KPI cards stay the work centre's.
  const teamCut = cellScope != null && wcs.some((w) => isGrouped(w)
    && (w.cells_n ?? 0) > (w.groups || []).filter((g) => !g.orphan).length);

  // `qty_key` is what pp_daily is keyed by for this line — the SAP code, or a
  // name-derived token for a code-less line (several of those can share one
  // Команда, so keying them by a blank code would make them one row).
  // «Odamlar soni» commits the day's efficiency and EVERY cell's pins in one
  // call, so its inverse is that same shape rebuilt from the state before the
  // press — a complete snapshot either way, which is why one entry can put the
  // whole tab back rather than leaving half of it moved.
  // `constants.productive_min` is the rate IN FORCE, which on an unpinned day is
  // derived rather than stored — so the inverse of a save that pinned it is
  // `null`, the value that DELETES the day's pin and hands the unit back to the
  // global/derived rate. Restoring the number instead would leave the day pinned
  // at a figure that reads identically today and stops moving with the platform
  // the moment either changes. `productive_pinned` is what tells the two apart.
  // A cell-pinned caller never touches the efficiency pin, so their snapshot
  // must not carry it either — sending `null` back would read as "delete the
  // unit's pin", which is exactly the write the backend refuses them.
  const staffingSnapshot = () => ({
    ...(cellPinned ? {} : {
      productive_min: data?.constants?.productive_pinned
        ? Number(data.constants.productive_min)
        : null,
    }),
    // Every centre is restored through the same rule its save used, from the
    // pins as they stood: a centre typed per group from its groups, or the
    // whole-centre figure nobody had yet retyped per group; any other from its
    // figure. A stored ORPHAN pin a save removed comes back as that same figure
    // on the whole centre — the backend refuses a new pin under a letter no cell
    // carries, and the centre reads one number either way.
    // A LOCKED centre comes back as it stood, so the inverse of a ✕ really
    // restores the pin instead of clearing it a second time.
    rows: wcs.flatMap((w) => (isLocked(w)
      ? lockedStaffRows(w, w.shtatka_overridden ? w.shtatka : null, lockedPin(w),
          lockedGroups(w).map((g) => [g.group, lockedGroupPin(g)]))
      : typesPerGroup(w)
      ? groupedStaffRows(w, w.shtatka_overridden ? w.shtatka : null,
          w.groups.map((g) => [g.group, g.people_overridden ? g.people : null]))
      : centreStaffRows(w, w.people_overridden ? w.people : null,
          w.shtatka_overridden ? w.shtatka : null))),
  });
  const saveStaffing = (body) => {
    const prev = staffingSnapshot();
    tracked({
      label: t("production.viewPeople"),
      forward: () => staffing.mutateAsync(body),
      back: () => staffing.mutateAsync(prev),
    });
  };
  // ONE team's «Odam soni» typed on a leader's phone card (`HeadcountField`).
  // The body is the snapshot above with that one figure changed: /staffing
  // reads every centre it lists as authoritative, so every OTHER centre and
  // group goes back exactly as it stands — a typed group never wipes its
  // sibling's pin, a locked centre is re-sent untouched, the штатка pin
  // survives — and the save, its undo and the group rules are the tab's own.
  // `target` = { wc, group } (group null = the whole centre's figure).
  // Answers whether the write landed.
  const headcountBody = (target, value) => ({
    rows: wcs.flatMap((w) => {
      const sht = w.shtatka_overridden ? w.shtatka : null;
      const mine = target.wc === w.work_center;
      if (isLocked(w)) {
        return lockedStaffRows(w, sht, lockedPin(w), lockedGroups(w).map((g) => [g.group, lockedGroupPin(g)]));
      }
      if (typesPerGroup(w)) {
        return groupedStaffRows(w, sht, w.groups.map((g) => [g.group,
          mine && !g.orphan && target.group === g.group ? value : (g.people_overridden ? g.people : null)]));
      }
      return centreStaffRows(w, mine && target.group == null ? value : (w.people_overridden ? w.people : null), sht);
    }),
  });
  const saveHeadcount = (target, label) => (value) => {
    const prev = staffingSnapshot();
    const body = headcountBody(target, value);
    return tracked({
      label: `${label} · ${F.people}`,
      forward: () => staffing.mutateAsync(body),
      back: () => staffing.mutateAsync(prev),
    });
  };

  // The inverse is the SAME call with the figure that stood in the cell before —
  // `null` included, which is what clears the override back to the SAP file's own
  // number, so Delete on a cell is as reversible as typing over it.
  // `line_key` is WHICH catalog line of the (SAP, Команда) group this row is —
  // several lines share one SAP code because they are separate operations, and
  // without it the write lands on the group and moves every one of them. It is
  // the line's own name and Трудоемкость rather than its position, so a catalog
  // import that reorders the sheet cannot hand this number to another operation.
  // It rides the undo too, so the inverse edit reaches the same line.
  // «Navbat» — its own door (/api/production/priority), never /override, so a
  // Jurnal reader never takes an order for a typed ПЛАН/ФАКТ.
  const savePriority = (row) => (value) => {
    // The team's order has no gap and no repeat (the operator): a number may go
    // up to one past the lines already ordered — the server moves the others.
    const team = teamKeyOf(row);
    const top = rows.filter((x) => teamKeyOf(x) === team && x.priority != null && x !== row).length + 1;
    if (value != null && (!Number.isInteger(value) || value < 1 || value > top)) {
      toast.error(t("production.priority.bad").replace("{max}", String(top)));
      return;
    }
    const at = { date, sap_code: row.qty_key ?? row.sap_code, work_center: row.work_center,
                 line_key: row.line_key };
    const prev = row.priority ?? null;
    tracked({
      label: `${row.name} · ${t("production.col.priority")}`,
      forward: () => priorityM.mutateAsync({ ...at, value }),
      back: () => priorityM.mutateAsync({ ...at, value: prev }),
    });
  };
  const saveOverride = (row, field) => (value) => {
    const at = { date, sap_code: row.qty_key ?? row.sap_code, work_center: row.work_center,
                 field, line_key: row.line_key };
    const prev = shownQty(row, field) ?? null;
    return tracked({
      label: `${row.name} · ${t(field === "actual" ? "production.col.fact" : "production.col.plan")}`,
      forward: () => override.mutateAsync({ ...at, value }),
      back: () => override.mutateAsync({ ...at, value: prev }),
    });
  };

  // Where ПЛАН came from (`planSource`), as ONE switch on every row. A row that
  // may move here asks first (`sapAsk`); a locked one shows its side and greys
  // the other, the reason in the tooltip (`sapLineLock`).
  const sourceToggle = (r, className) => {
    const src = planSource(r, typedOnly);
    const lock = sapLineLock(r);
    const hint = (v) => t(lock ?? (v === "sap" ? "production.autofill.toSapHint" : "production.autofill.toManualHint"));
    return (
      <SegmentedToggle size="sm" className={className}
        value={src}
        onChange={(v) => {
          if (lock || v === src) return;
          setSapErr(null);
          setSapAsk({ row: r, on: v === "sap" });
        }}
        options={[
          { value: "sap", label: t("production.autofill.sap"), title: hint("sap"),
            disabled: !!lock && src !== "sap" },
          { value: "manual", label: t("production.autofill.manual"), title: hint("manual"),
            disabled: !!lock && src !== "manual" },
        ]} />
    );
  };
  const openReq = (row) => { setReqErr(null); setReqRow(row); };

  // One renderer per column so the picker can hide/reorder freely — each case
  // is the exact cell markup the table previously hard-coded in SAP order.
  const posCell = (key, r, vyp, wc, i) => {
    switch (key) {
      case "seq":
        // The catalog's own number for this line, served with the row — NOT a
        // counter over what is on screen. It stays with the position through a
        // search or a sort by Парето, which is what lets two people name the
        // same row; sorting on this column puts the table back in catalog
        // order. With a Команда filter on it is the line's number WITHIN its
        // Команда (`teamSeq`), so every team reads 1…n.
        return (
          <td key={key} className="px-3 py-2 text-center tabular-nums" style={{ color: "var(--text-3)" }}>
            {shownSeq(r) ?? "—"}
          </td>
        );
      case "sap_code":
        // a line without a SAP code is a real position (dough mixes, unlisted
        // pastries) — mark the gap the same way the «Опер.» column does
        return <td key={key} className="px-3 py-2 text-left font-mono" style={{ color: "var(--text-3)" }}>{r.sap_code || "—"}</td>;
      // «Faza» — a catalog field, typed straight into the cell like the
      // quantities (the operator, 2026-11-24). An admin's whole-line edit;
      // the SAP-codes grant's door carries the code alone, so it stays read.
      case "op":
        return (
          <QtyCell key={key} col={key} row={i} text className="font-mono"
            readOnly={!canEditCatalog || sapGrant || r.id == null}
            value={r.op ?? ""} onSave={(v) => catalog.mutate({ id: r.id, body: { op: v } })} />
        );
      case "name":
        return (
          <td key={key} className="px-3 py-2 text-left max-w-[220px]">
            {nineLayout && r.id != null
              // The row's click by keyboard: the name is the button.
              ? <button type="button" className="press-none block max-w-[200px] truncate font-medium text-left" title={r.name}
                  aria-haspopup="dialog" onClick={(e) => { e.stopPropagation(); setPosId(r.id); }}>{r.name || "—"}</button>
              : <span className="block max-w-[200px] truncate font-medium" title={r.name}>{r.name}</span>}
          </td>
        );
      case "labor":
        return (
          <td key={key} className="px-3 py-2 text-center tabular-nums">
            {r.has_labor ? fmt(r.labor_time, NUM_DEC.labor)
              : <span className="inline-flex items-center gap-1" style={{ color: "#a16207" }}><AlertTriangle size={11} />—</span>}
          </td>
        );
      case "wc": {
        // A grouped line names ONE of the cells at its Команда, so the chip
        // links to that cell and carries the letter beside it; a line with no
        // group renders exactly the chip it always did.
        const g = r.wc_group ? groupOf[gKey(r.work_center, r.wc_group)] : null;
        // WCs ARE cells (Cell.sap_code): a registry match links to the cell's
        // page; unmatched codes stay inert chips. A LETTERED line links only to
        // the cell carrying its letter — an orphan letter has none and stays
        // inert rather than opening the centre's first cell, which is another
        // group's — and its tooltip names the cell the link actually opens.
        const linked = r.wc_group ? g?.cell : wcCell[r.work_center];
        const link = (
          <CellLink id={linked?.id} className="font-mono text-[11px] px-1.5 py-0.5 rounded" title={cellTitle(linked, tl, r.wc_group || linked?.wc_group) || r.work_center}
            style={{ background: hexToRgba(wc, 0.14), color: wc, border: `1px solid ${hexToRgba(wc, 0.28)}`, textDecorationColor: "currentColor" }}>{r.work_center}</CellLink>
        );
        return (
          <td key={key} className="px-3 py-2 text-center">
            {r.wc_group ? (
              <span className="inline-flex items-center gap-1">
                {link}
                <GroupBadge group={r.wc_group} tone={g?.orphan ? "warn" : "neutral"}
                  title={g ? groupTitle(t, g, tl) : r.wc_group} />
              </span>
            ) : link}
          </td>
        );
      }
      case "wc_group": {
        const g = r.wc_group ? groupOf[gKey(r.work_center, r.wc_group)] : null;
        return (
          <td key={key} className="px-3 py-2 text-center">
            {r.wc_group
              ? <GroupBadge group={r.wc_group} tone={g?.orphan ? "warn" : "neutral"} title={g ? groupTitle(t, g, tl) : r.wc_group} />
              : <span style={{ color: "var(--text-4)" }}>—</span>}
          </td>
        );
      }
      case "uom": {
        // A property of the position, never a status — a neutral chip in the
        // «Manba» column's own resting skin, so it can read as no traffic
        // light. Not stated is a dash: the platform has not been told what this
        // line is counted in, which is not the same as «kg».
        //
        // EDITABLE IN PLACE for whoever may set it (admins and the unit's own
        // brigadir, 2026-10-26). A picker in the cell rather than a trip
        // through the row strip and a modal: it is one value with four answers,
        // and a brigadir filling a 77-SKU catalog should spend one tap on each.
        // The trigger wears the chip's own compact skin, so a row the reader
        // cannot edit and one they can are the SAME height — the platform's
        // one-line-per-row rule holds either way. `short` keeps «not stated» a
        // dash on the closed control, where the panel spells it out.
        if (!canEditUom || r.id == null) {
          return (
            <td key={key} className="px-3 py-2 text-center">
              {r.uom
                ? <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium whitespace-nowrap"
                        style={{ color: "var(--text-2)", border: "1px solid var(--border)" }}>
                    {uomLabel(t, r.uom)}
                  </span>
                : <span style={{ color: "var(--text-4)" }}>—</span>}
            </td>
          );
        }
        return (
          // The row itself is a selection target for an admin, so the cell
          // swallows the click — picking a measure must not also open the
          // row's action strip underneath it.
          <td key={key} className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
            <StyledSelect
              className="inline-block min-w-[86px] text-left"
              triggerClassName="px-2 py-1 text-[11px]"
              // A pick still in flight, else what the dashboard last said.
              // "" is «not stated» and is a real answer, so `??` and never `||`.
              value={uomPending[r.id] ?? r.uom ?? ""}
              onChange={(v) => setRowUom(r, v)}
              options={[
                // The trigger's own ink is `--text-1` for any picked option,
                // and «not stated» IS one here — so the dash carries the muted
                // colour the read-only cell gives it, or a row nobody has
                // answered would read as a row somebody had.
                { value: "", label: t("production.uom.none"),
                  short: <span style={{ color: "var(--text-4)" }}>—</span> },
                ...uomOpts.map((u) => ({ value: u, label: uomLabel(t, u) })),
              ]}
              ariaLabel={t("production.uom.setCell")
                .replace("{name}", r.sap_code || r.name || String(r.id))}
            />
          </td>
        );
      }
      case "people":
        // One decimal: a line of an untyped group reads that group's SHARE of
        // the centre, a fraction of a person (integers print unchanged).
        return <td key={key} className="px-3 py-2 text-center tabular-nums">{fmt(r.people, NUM_DEC.people)}</td>;
      case "vyp":
        // «Today first»: a fact nobody has typed is not a red 0% — the window
        // and a leader's card already say so in words; the table says «—».
        return (
          <td key={key} className="px-3 py-2 text-center"
            title={dayFirst && vyp != null && shownQty(r, "actual") == null ? t("production.pos.noFact") : undefined}>
            <VypCell value={dayFirst && shownQty(r, "actual") == null ? null : vyp} />
          </td>
        );
      // QtyCell IS the <td> — the spreadsheet editor fills the cell, so the cell
      // has to be what owns it (padding box, borders and all).
      // A row the upload does not fill says so ON the cell: the number stands
      // until somebody changes it, which is not what the column next door
      // promises. That statement outranks «shared by N lines» — a row reading no
      // group figure is not sharing one.
      case "fact":
        return (
          <QtyCell key={key} col={key} row={i} readOnly={!dayOpen}
            title={typedOnly ? (r.actual_overridden ? undefined : t("production.qty.notTyped"))
              : r.sap_filled === false ? t("production.autofill.cellHint")
              : r.actual_shared ? t("production.qty.shared").replace("{n}", r.group_size) : undefined}
            decimals={NUM_DEC.fact} value={shownQty(r, "actual")} onSave={saveOverride(r, "actual")} />
        );
      // «Navbat»: a whole number, the team's order for the day. Two lines of
      // ONE team holding the same number turn red (allowed, but worth a look).
      case "priority": {
        const dup = r.priority != null && (prioCount.get(prioKey(r)) ?? 0) > 1;
        return (
          <QtyCell key={key} col={key} row={i} readOnly={!dayOpen}
            warn={dup} title={dup ? t("production.priority.dup") : t("production.col.priorityHint")}
            value={r.priority ?? null} onSave={savePriority(r)} />
        );
      }
      case "plan":
        return (
          <QtyCell key={key} col={key} row={i} readOnly={!dayOpen || r.sap_locked}
            title={r.plan_approved ? t("production.planReq.changed").replace("{sap}", fmt(r.sap_plan_file, 2))
              : r.sap_locked ? t("production.qty.sapLocked")
              : typedOnly ? (r.plan_overridden ? undefined : t("production.qty.notTyped"))
              : r.sap_filled === false ? t("production.autofill.cellHint")
              : r.plan_shared ? t("production.qty.shared").replace("{n}", r.group_size) : undefined}
            // Without their own columns the nine-column table says both on the number:
            // a lock = the plan is SAP's, a clock = a change waits for an answer.
            mark={!nineLayout ? null
              : planAsk && reqShown(r)?.status === "asked"
                ? <Clock size={11} className="inline ml-1 align-[-1px]" style={{ color: "var(--status-warn)" }}
                    role="img" aria-label={t("production.planReq.st.asked")} />
              : r.sap_locked
                ? <Lock size={10} aria-hidden="true" className="inline ml-1 align-[-1px]" style={{ color: "var(--text-3)" }} />
              : null}
            decimals={NUM_DEC.plan} value={shownQty(r, "plan")} onSave={saveOverride(r, "plan")} />
        );
      // The SAP file's number for this SAP code at this Команда — read-only and
      // muted, so it never reads as one of the typed figures beside it. Where it
      // is NOT the number the row's ПЛАН / ФАКТ holds (the operator, 2026-11-04)
      // it turns red and says by how much, on the same line: SAP − ПЛАН/ФАКТ.
      case "sap_plan":
      case "sap_fact": {
        const v = key === "sap_plan" ? r.sap_plan_qty : r.sap_actual_qty;
        const gap = sapGap(r, key);
        if (v == null && gap == null) {
          return (
            <td key={key} className="px-3 py-2 text-center tabular-nums"
                title={t("production.sapCol.none")} style={{ color: "var(--text-4)" }}>—</td>
          );
        }
        const own = shownQty(r, key === "sap_plan" ? "plan" : "actual");
        // The trial on one unit (services/sap_mirror): a line not
        // marked «SAP» on «Manba» shows its typed ПЛАН here — said with a pencil.
        if (key === "sap_plan" && r.sap_mirrored && v != null) {
          return (
            <td key={key} className="px-3 py-2 text-center tabular-nums whitespace-nowrap"
                title={t("production.sapCol.mirrored")} style={{ color: "var(--text-2)" }}>
              <Pencil size={10} className="inline mr-1 align-[-1px]" style={{ color: "var(--brand-text)" }} />
              {fmt(v, NUM_DEC.plan)}
            </td>
          );
        }
        return (
          <td key={key} className="px-3 py-2 text-center tabular-nums whitespace-nowrap"
              title={gap == null ? undefined : t("production.sapCol.diffHint")
                .replace("{sap}", fmt(v, 2))
                .replace("{col}", t(key === "sap_plan" ? "production.col.plan" : "production.col.fact"))
                .replace("{own}", fmt(own, 2))
                .replace("{gap}", `${gap > 0 ? "+" : "−"}${fmt(Math.abs(gap), 2)}`)}
              style={{ color: gap == null ? "var(--text-2)" : "var(--status-bad)" }}>
            <span className={gap == null ? undefined : "font-semibold"}>{fmt(v, NUM_DEC.plan)}</span>
            {gap != null && (
              <span className="ml-1 text-[11px]">({gap > 0 ? "+" : "−"}{fmt(Math.abs(gap), 2)})</span>
            )}
          </td>
        );
      }
      case "plan_diff": {
        const p = planDiff(r, shownQty(r, "plan"));
        return (
          <td key={key} className="px-3 py-2 text-center tabular-nums whitespace-nowrap font-medium"
            style={{ color: pctInk(p) }}>{pctText(p)}</td>
        );
      }
      case "autofill": {
        return <td key={key} className="px-2 py-1.5 text-center">{sourceToggle(r, "mx-auto")}</td>;
      }
      case "plan_req":
        return (
          <PlanRequestCell key={key} row={r} req={reqShown(r)} open={dayOpen}
            onOpen={openReq} />
        );
      case "actual_labor":
        return <td key={key} className="px-3 py-2 text-center tabular-nums">{fmt(r.actual_labor, NUM_DEC.actual_labor)}</td>;
      case "labor_total":
        return <td key={key} className="px-3 py-2 text-center tabular-nums font-medium">{fmt(r.total_labor, NUM_DEC.labor_total)}</td>;
      case "minutes":
        return <td key={key} className="px-3 py-2 text-center tabular-nums" style={{ color: "var(--text-3)" }}>{fmt(r.minutes, NUM_DEC.minutes)}</td>;
      case "pareto":
        return (
          <td key={key} className="px-3 py-2 text-center">
            <div className="flex items-center gap-2 justify-center">
              <div className="w-8 hidden sm:block"><Bar value={(r.pareto || 0) / maxPareto} color="var(--brand)" height={4} /></div>
              <span className="tabular-nums" style={{ color: "var(--text-3)", minWidth: 34, textAlign: "right" }}>{pct(r.pareto)}</span>
            </div>
          </td>
        );
      default: {
        const c = CONTAINER_BY_KEY[key];
        if (!c) return null;
        if (c.kind === "cap") {
          // Typed like ПЛАН/ФАКТ — the same spreadsheet cell — but a catalog
          // field: the measure's audience writes it, dated like the measure.
          return (
            <QtyCell key={key} col={key} row={i} readOnly={!canEditCaps || r.id == null}
              title={t("production.cap.inUnits")}
              value={r[c.field] ?? null} onSave={saveCapacity(r, c.field, key)} />
          );
        }
        const n = containerCount(r, c.field);
        return (
          <td key={key} className="px-3 py-2 text-center tabular-nums font-medium"
              style={{ color: n == null ? "var(--text-4)" : "var(--text-1)" }}>
            {n == null ? "—" : fmt(n, 0)}
          </td>
        );
      }
    }
  };

  // ONE cell of the table as the export prints it — the twin of `posCell`,
  // which draws it. Numbers stay numbers (the decimals of NUM_DEC), words are
  // the screen's words, «—» is a placeholder (a blank cell in the form). A
  // column with no case here still reaches the file through its raw field, so
  // a column added to the table is never silently missing from the Excel.
  const posExport = (key, r, vyp) => {
    const num = (v, d) => (v === null || v === undefined || v === "" || Number.isNaN(Number(v))
      ? XL_DASH : { v: Number(v), d });
    switch (key) {
      case "seq": return shownSeq(r) == null ? XL_DASH : { v: shownSeq(r), d: 0, fg: XL_SOFT };
      case "priority": return r.priority == null ? XL_DASH : { v: r.priority, d: 0 };
      case "sap_code": return r.sap_code ? { t: String(r.sap_code), fg: XL_SOFT } : XL_DASH;
      case "op": return r.op != null && r.op !== "" ? { t: String(r.op), fg: XL_SOFT } : XL_DASH;
      case "name": return { t: r.name ?? "" };
      case "labor": return r.has_labor ? num(r.labor_time, NUM_DEC.labor) : { t: "—", fg: XL_WARN };
      case "uom": return r.uom ? { t: uomLabel(t, r.uom) } : XL_DASH;
      case "wc": return r.work_center
        ? { t: wcGroupLabel(r.work_center, r.wc_group), fg: wcColor(r.work_center) } : XL_DASH;
      case "wc_group": return r.wc_group ? { t: r.wc_group } : XL_DASH;
      case "people": return num(r.people, NUM_DEC.people);
      case "vyp": return vyp == null || Number.isNaN(vyp) ? XL_DASH
        : { v: vyp, k: "pct", fg: vypColor(vyp), b: true };
      case "plan": return num(r.plan_qty, qtyDec(r.plan_qty));
      case "fact": return num(r.actual_qty, qtyDec(r.actual_qty));
      case "sap_plan":
      case "sap_fact": {
        const sv = key === "sap_plan" ? r.sap_plan_qty : r.sap_actual_qty;
        const c = num(sv, qtyDec(sv));
        return sapGap(r, key) == null ? c : { ...c, fg: XL_BAD, b: true };
      }
      case "plan_diff": {
        const p = planDiff(r, shownQty(r, "plan"));
        return p == null ? XL_DASH : { v: p / 100, k: "pct", ...(p < 0 ? { fg: XL_BAD, b: true } : null) };
      }
      case "autofill": {
        const src = planSource(r, typedOnly);
        return src === "sap"
          ? { t: t("production.autofill.sap"), fg: XL_SOFT }
          : { t: t("production.autofill.manual"), fg: "#b07828" };
      }
      case "plan_req": {
        const q = reqShown(r);
        return q ? { t: `${fmt(q.was, 3)} → ${fmt(q.want, 3)} · ${t(`production.planReq.st.${q.status}`)}` } : XL_DASH;
      }
      case "actual_labor": return num(r.actual_labor, NUM_DEC.actual_labor);
      case "labor_total": return num(r.total_labor, NUM_DEC.labor_total);
      case "minutes": { const c = num(r.minutes, NUM_DEC.minutes); return c.m ? c : { ...c, fg: XL_SOFT }; }
      case "pareto": return r.pareto == null || Number.isNaN(r.pareto) ? XL_DASH
        : { v: r.pareto, k: "pct", fg: XL_SOFT };
      default: {
        const c = CONTAINER_BY_KEY[key];
        if (c) return c.kind === "cap" ? num(r[c.field], NUM_DEC.cap)
          : num(containerCount(r, c.field), NUM_DEC.cnt);
        const v = r[key];
        if (v === null || v === undefined || v === "") return XL_DASH;
        return typeof v === "number" ? { v, d: 2 } : { t: String(v) };
      }
    }
  };

  // Delivered where this session can use it: a download in a browser, the
  // caller's own Telegram chat inside Telegram (utils/exportXlsx.js).
  const deliverToast = (via) =>
    toast.success(t(via === "download" ? "staff.exportDownloaded" : "staff.exportToast"));
  const exportFail = (e) => toast.error(e?.response?.data?.detail || t("production.exportFailed"));

  // «Excel» — the brigadirs' «ABC форма» workbook, live formulas and all
  // (totals row 1, headers row 2, the team and indicator blocks — see
  // /api/production/export.xlsx), with every column this table SHOWS that the
  // form does not carry inserted after ПЛАН, in the table's order (the
  // operator, 2026-10-29: «keep that style, but when new columns are added add
  // them also»). The server decides which columns the form already has; this
  // sends `fileCols` with each row's cells as `posExport` prints them, so
  // a column added to the table reaches the file with no other change. `order`
  // is the rows on screen (search, Команда filter, sort) in their order.
  async function exportExcel() {
    setExporting(true);
    try {
      const lines = viewRows.filter((r) => r.id != null);
      const via = await exportXlsx("/api/production/export.xlsx", {
        body: {
          date,
          ...managerParam,
          cell: cellPick != null ? [cellPick] : [],
          lang,
          order: lines.map((r) => r.id),
          columns: fileCols.map((c) => c.key),
          cols: fileCols.map((c) => ({ key: c.key, label: t(c.labelKey), input: Boolean(c.edit) })),
          cells: lines.map((r) => {
            const vyp = rowVyp(r);
            return fileCols.map((c) => posExport(c.key, r, vyp));
          }),
        },
        fallbackName: `ABC ${date}.xlsx`,
      });
      deliverToast(via);
    } catch (e) {
      console.error("export failed", e);
      exportFail(e);
    } finally {
      setExporting(false);
    }
  }

  // Row-select toggle: a click anywhere on a catalog row (admin) opens/closes its
  // action strip. A second click on the same row collapses it (like the other
  // reveal-action tables).
  const selectRow = (r) => {
    if (nineLayout) { if (r.id != null) setPosId(r.id); return; }
    if (!canSelectRows || r.id == null) return;
    setCatSel((id) => (id === r.id ? null : r.id));
  };
  // «Tahrirlash» seeds the draft from the row and opens the edit modal.
  const catSeed = (r) => ({
    sap_code: r.sap_code ?? "",
    name: r.name ?? "",
    labor_time: r.labor_time == null ? "" : String(r.labor_time),
    work_center: r.work_center ?? "",
    op: r.op ?? "",
    // the STORED flag, not `sap_filled` — a code-less row answers "not filled"
    // while its switch is untouched, and the switch is what this seeds.
    auto_fill: r.auto_fill !== false,
    wc_group: r.wc_group ?? "",
    uom: r.uom ?? "",
  });
  const startCatEdit = (r) => {
    setCatDraft(catSeed(r));
    setEditRow(r);
  };
  const setDraft = (k) => (v) => setCatDraft((d) => ({ ...d, [k]: v }));
  const sameWc = (a, b) =>
    String(a ?? "").trim().toUpperCase() === String(b ?? "").trim().toUpperCase();
  // The letters a CELL carries at a Команда — the only ones a catalog line may be
  // GIVEN there. Any other letter makes the line an orphan no cell reads.
  const cellLettersAt = (wcCode) => groupOptsFor(wcCode).map((o) => o.group);
  // The catalog modals' setter. Two keys are not plain: a picked group records
  // that it was PICKED (`group_picked`), and a Команда change settles the letter
  // at once — kept while a cell carries it at the new Команда (or it is the line's
  // own letter and the Команда is still the line's own); otherwise put back to
  // the line's own letter at home, and to «—», unpicked, anywhere else. An
  // unpicked letter at a new Команда is never sent, so the backend's adopt rule
  // decides — the letter picked for the old Команda used to ride along and land
  // on the destination's siblings.
  const moveWc = (row, d, v) => {
    const home = row != null && sameWc(v, row.work_center);
    const own = row?.wc_group ?? "";
    const grp = d.wc_group ?? "";
    const keep = grp === ""
      ? home && d.group_picked
      : cellLettersAt(v).includes(grp) || (home && grp === own);
    return keep
      ? { ...d, work_center: v }
      : { ...d, work_center: v, wc_group: home ? own : "", group_picked: false };
  };
  const setCatField = (k) => {
    if (k === "wc_group") return (v) => setCatDraft((d) => ({ ...d, wc_group: v, group_picked: true }));
    if (k !== "work_center") return setDraft(k);
    return (v) => setCatDraft((d) => moveWc(editRow, d, v));
  };
  // «Qo'shish» opens the create modal with a blank draft (same four fields).
  const openCreate = () => {
    setCatDraft({ sap_code: "", name: "", labor_time: "", work_center: "", op: "",
                  auto_fill: true, wc_group: "", uom: "" });
    setCreateOpen(true);
  };
  // Команда is always required; the SAP code is not — a line without one is
  // identified by its name (the backend keys its plan/fact by that name).
  const canSubmitCreate =
    (catDraft.work_center?.trim() ?? "") !== "" &&
    ((catDraft.sap_code?.trim() ?? "") !== "" || (catDraft.name?.trim() ?? "") !== "");
  const saveCatCreate = () => {
    const sap = catDraft.sap_code.trim();
    const wc = catDraft.work_center.trim();
    if (!wc || (!sap && !catDraft.name.trim())) return;
    const laborRaw = String(catDraft.labor_time).trim();
    const labor = laborRaw === "" ? null : Number(laborRaw.replace(",", "."));
    // The grant's door takes the four fields its form draws, and only those.
    if (sapGrant) {
      createCatalog.mutate(
        {
          manager_id: managerParam.manager_id,
          sap_code: sap,
          name: catDraft.name.trim(),
          work_center: wc,
          labor_time: labor != null && !Number.isNaN(labor) ? labor : null,
        },
        { onSuccess: () => setCreateOpen(false) },
      );
      return;
    }
    createCatalog.mutate(
      {
        manager_id: managerParam.manager_id,
        sap_code: sap,
        name: catDraft.name.trim(),
        work_center: wc,
        op: (catDraft.op ?? "").trim() || null,
        labor_time: labor != null && !Number.isNaN(labor) ? labor : null,
        // Only a coded line carries the choice; sending it for a code-less one
        // is a 400, and rightly so — there would be nothing for it to decide.
        ...(sap ? { auto_fill: catDraft.auto_fill !== false } : {}),
        // Only a picked letter is sent. With none the line is created
        // UNGROUPED — since 2026-09-18 it no longer adopts the letter its SKU's
        // other operations carry, because they may be made in another cell — so
        // its minutes go to the even split until somebody letters it. And only
        // a letter a cell carries there: anything else would be an orphan.
        ...(catDraft.wc_group && cellLettersAt(wc).includes(catDraft.wc_group)
          ? { wc_group: catDraft.wc_group } : {}),
        // Only a picked unit is sent; with none the line is created without
        // one, which is «not stated» and what every line carried before.
        ...(catDraft.uom && uomOpts.includes(catDraft.uom) ? { uom: catDraft.uom } : {}),
      },
      { onSuccess: () => setCreateOpen(false) },
    );
  };
  // What a save of the line's catalog fields sends (the edit form and the
  // product window alike): `d` is the draft, `r` the row it was opened on.
  const catalogBody = (r, d) => {
    // Send only changed fields; name/work_center are never blanked. A cleared SAP
    // code IS sent when the line has a name to identify it by — code-less lines
    // are legitimate. `op` is optional, so a cleared box is always sent — it
    // un-pins the фаза for this line.
    const body = {};
    const sap = d.sap_code.trim();
    const name = d.name.trim();
    const wc = d.work_center.trim();
    const op = (d.op ?? "").trim();
    const laborRaw = String(d.labor_time).trim();
    const labor = laborRaw === "" ? null : Number(laborRaw.replace(",", "."));
    if (sap !== (r.sap_code ?? "") && (sap || name)) body.sap_code = sap;
    if (name && name !== (r.name ?? "")) body.name = name;
    if (wc && wc !== (r.work_center ?? "")) body.work_center = wc;
    if (op !== (r.op ?? "")) body.op = op;
    if (labor != null && !Number.isNaN(labor) && labor !== (r.labor_time ?? null)) body.labor_time = labor;
    // Judged against the code the line ENDS UP with, exactly as the endpoint
    // judges it: clearing the code and setting auto-fill in one save is a
    // contradiction, and the field is simply not sent.
    const autoFill = d.auto_fill !== false;
    if (sap && autoFill !== (r.auto_fill !== false)) body.auto_fill = autoFill;
    // Sent only when it cannot make an orphan. At the line's own Команда: when
    // changed ("" clears) to a letter a cell carries. At a NEW Команда: only a
    // letter the operator PICKED there that a cell carries (or a picked «—») —
    // with none picked the backend drops the letter, since it named a cell at
    // the Команда the line has just left.
    const grp = d.wc_group ?? "";
    if (sameWc(wc || r.work_center, r.work_center)) {
      if (grp !== (r.wc_group ?? "") && (grp === "" || cellLettersAt(r.work_center).includes(grp))) {
        body.wc_group = grp;
      }
    } else if (d.group_picked && (grp === "" || cellLettersAt(wc).includes(grp))) {
      body.wc_group = grp;
    }
    // "" CLEARS — «not stated» is a real answer here, so a blank cannot also
    // mean «leave alone» on a form that shows the current value. Sent only when
    // it actually moved, like every other field above.
    const uomPick = d.uom ?? "";
    if (uomPick !== (r.uom ?? "") && (uomPick === "" || uomOpts.includes(uomPick))) {
      body.uom = uomPick;
    }
    return body;
  };
  const saveCatEdit = () => {
    const r = editRow;
    if (!r) return;
    if (sapGrant) {
      const sap = catDraft.sap_code.trim();
      // The code is all this form carries. A blank is sent only while the line
      // has a name to be kept by — the server answers the same.
      const done = () => { setEditRow(null); setCatSel(null); };
      if (sap !== (r.sap_code ?? "") && (sap || (r.name ?? "").trim())) {
        catalog.mutate({ id: r.id, body: { sap_code: sap } }, { onSuccess: done });
      } else done();
      return;
    }
    const body = catalogBody(r, catDraft);
    const done = () => { setEditRow(null); setCatSel(null); };
    if (Object.keys(body).length) catalog.mutate({ id: r.id, body }, { onSuccess: done });
    else done();
  };

  // The product window (`PositionModal`): every changed field through
  // the door it always had, one at a time — the day's figures FIRST, because a
  // new name, code, Трудоемкость or Команда changes the line's identity and the
  // catalog door carries what is already typed onto it. In that case the day's
  // writes stay off the undo stack: their inverse names a line that is gone.
  const posRow = posId == null ? null : rows.find((r) => r.id === posId) ?? null;
  const posSeed = (r) => ({
    ...catSeed(r),
    plan: shownQty(r, "plan") == null ? "" : String(shownQty(r, "plan")),
    fact: shownQty(r, "actual") == null ? "" : String(shownQty(r, "actual")),
    ...Object.fromEntries(CONTAINERS.map((c) => [c.field, r[c.field] == null ? "" : String(r[c.field])])),
  });
  const savePosition = async (r, d, changed) => {
    const renamed = ["sap_code", "name", "labor_time", "work_center"].some((k) => changed.includes(k));
    const quiet = async (write) => { try { await write(); return true; } catch { return false; } };
    const qty = (field, value) => (renamed
      ? quiet(() => override.mutateAsync({ date, sap_code: r.qty_key ?? r.sap_code, work_center: r.work_center,
                                           field, line_key: r.line_key, value }))
      : saveOverride(r, field)(value));
    let ok = true;
    if (changed.includes("plan")) ok = await qty("plan", d.plan);
    if (ok && changed.includes("fact")) ok = await qty("actual", d.fact);
    for (const c of CONTAINERS) {
      if (ok && changed.includes(c.field)) ok = await saveCapacity(r, c.field, `cap_${c.id}`)(d[c.field]);
    }
    // A brigadir's one catalog field has a door of its own; the admin's carries
    // it with the rest of the line.
    if (ok && changed.includes("uom") && !canEditCatalog) {
      ok = await quiet(() => uomCatalog.mutateAsync({ ids: [r.id], uom: d.uom }));
    }
    if (ok) {
      const body = catalogBody(r, d);
      if (!canEditCatalog) delete body.uom;
      if (Object.keys(body).length) ok = await quiet(() => catalog.mutateAsync({ id: r.id, body }));
    }
    // The window reads the row again before it lets go of what was typed.
    await qc.invalidateQueries({ queryKey: ["production", date] });
    return ok;
  };

  // Staffing card «tahrirlash»: pre-fill only the values that are already pinned,
  // so a blank input keeps meaning "follow the formula / the configured штатка".
  const startWcEdit = (w) => {
    // A LOCKED centre seeds from the pin it still holds (`storedPin`): its
    // «Кол-во» is read-only here, so the save re-sends that value untouched —
    // seeding from `people_overridden` would send a clear and delete the stray
    // on a save about the штатка.
    setWcDraft({
      people: storedPin(w) != null ? String(storedPin(w)) : "",
      shtatka: w.shtatka_overridden ? String(w.shtatka) : "",
      groups: typesPerGroup(w) || isLocked(w)
        ? Object.fromEntries((w.groups || []).map((g) =>
            [g.group, storedGroupPin(w, g) != null ? String(storedGroupPin(w, g)) : ""]))
        : {},
    });
    setWcEdit(w);
  };
  const saveWcEdit = async () => {
    if (!wcEdit) return;
    const w = wcEdit;
    const num = (v) => {
      const s = String(v ?? "").trim();
      if (s === "") return null;                       // blank → clear the pin
      const n = Number(s.replace(",", "."));
      return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
    };
    const at = { work_center: w.work_center };
    const label = `${t("production.wcEditTitle")} · ${w.work_center}`;
    let op;
    if (typesPerGroup(w)) {
      // A centre typed per group saves as an AWAITED CHAIN, never in parallel: every
      // call rewrites the same (unit, day, centre) pins, and two racing writes
      // to one unique key is how a save reports success and keeps one of them.
      // Groups first — one call per CHANGED group, people only — then the
      // whole-centre штатка, only when it moved. That last call carries the
      // whole-centre «Кол-во» the centre should end with: none once a group is
      // typed (the backend clears it the moment a group pin lands anyway), and
      // otherwise the figure it already held, so a штатка edit never erases it.
      const prevG = Object.fromEntries(w.groups.map((g) => [g.group, storedGroupPin(w, g)]));
      // An ORPHAN group is read-only in the dialog, so it ends where it began —
      // the backend refuses a new or changed pin for a letter no cell carries.
      // So is every group of a LOCKED centre, for the same reason one step up:
      // no plan here today, so no headcount is typed on it.
      const nextG = Object.fromEntries(w.groups.map((g) => [g.group,
        (g.orphan || isLocked(w)) ? prevG[g.group] : num(wcDraft.groups?.[g.group])]));
      const changed = w.groups.map((g) => g.group).filter((k) => prevG[k] !== nextG[k]);
      const prevSht = w.shtatka_overridden ? w.shtatka : null;
      const nextSht = num(wcDraft.shtatka);
      const shtMoved = prevSht !== nextSht;
      if (!changed.length && !shtMoved) { setWcEdit(null); return; }
      const whole = isLocked(w) ? lockedPin(w) : (w.people_whole ?? null);
      const anyBefore = Object.values(prevG).some((v) => v != null);
      const anyAfter = Object.values(nextG).some((v) => v != null);
      const chain = async (vals, centre) => {
        for (const group of changed) await wcOverride.mutateAsync({ ...at, group, people: vals[group] });
        if (centre) await wcOverride.mutateAsync({ ...at, ...centre });
      };
      op = {
        forward: () => chain(nextG, shtMoved ? { people: anyAfter ? null : whole, shtatka: nextSht } : null),
        // The inverse also puts back a whole-centre figure the forward save's
        // first group pin cleared — that write happened server-side, unasked.
        back: () => chain(prevG, shtMoved || (whole != null && anyAfter)
          ? { people: anyBefore ? null : whole, shtatka: prevSht } : null),
      };
    } else {
      // Both fields ride every call, so the inverse is the pins as they stood —
      // `null` where nothing was pinned, which is what puts the card back on the
      // computed N / configured штатка rather than freezing today's figure.
      const prev = {
        people: storedPin(w),
        shtatka: w.shtatka_overridden ? w.shtatka : null,
      };
      const next = { people: num(wcDraft.people), shtatka: num(wcDraft.shtatka) };
      // An emptied box on an orphan-only centre — or on a single-cell work
      // centre — also clears the group pins it still holds (`pinLetters`), one
      // awaited call each (see `centreStaffRows`): a whole-centre write with no
      // people leaves them answering, and the number would spring back.
      const stale = next.people == null ? pinLetters(w) : [];
      op = {
        forward: async () => {
          for (const group of stale) await wcOverride.mutateAsync({ ...at, group, people: null });
          await wcOverride.mutateAsync({ ...at, ...next });
        },
        back: () => wcOverride.mutateAsync({ ...at, ...prev }),
      };
    }
    // A refusal leaves the dialog standing with the draft in it; the mutation's
    // own onError has already said why. A chain that failed part-way has written
    // its earlier groups — pressing Save again rewrites them idempotently.
    setWcSaving(true);
    const ok = await tracked({ label, ...op });
    setWcSaving(false);
    if (ok) setWcEdit(null);
  };

  // The reveal strip is appended below its row inside the scroll container, so
  // selecting the LAST row leaves the strip below the fold. Nudge it into view.
  useEffect(() => {
    if (catSel != null) stripRef.current?.scrollIntoView({ block: "nearest" });
  }, [catSel]);


  // ── the page bar's one filter zone ────────────────────────────────────────
  // Plant → shift → brigadir, the same broad→narrow chain every other scoped
  // page reads left to right, consolidated into ONE row with the day stepper
  // instead of a stack of loose selects above the content.
  //
  // Surname + initials on the chip: full passport names ("XAKIMOV RUSLAN
  // ABDULLAYEVICH") truncate to nothing useful in a chip, and the full name
  // still rides the tooltip and the page title.
  const shortName = (n) => {
    const parts = tl(n || "").trim().split(/\s+/);
    return parts.length < 2 ? parts[0] : `${parts[0]} ${parts.slice(1).map((w) => w[0] + ".").join("")}`;
  };
  const shiftLabel = shiftPick === "all" ? null : `${t("filter.shift")} ${shiftPick}`;
  const plantLabel = factoryOn && factory != null ? (factorySection?.display || "") : null;
  // The note names the NEAREST narrowing level — that is the control the user
  // has to touch to get a missing name back, and one short line beats a recital
  // of the whole chain. Same order for the way OUT: widen the tightest level
  // first, and offer nothing where the plant is locked and has no ✕ of its own.
  const chainNote = (parent, n) =>
    parent ? `${t("production.narrowedBy").replace("{x}", parent)} · ${n}` : null;
  const widenTo = (label, onClick) => (
    <div className="text-center py-1">
      <p className="text-xs mb-2" style={{ color: "var(--text-3)" }}>{t("production.noneInScope")}</p>
      <Button size="sm" variant="secondary" onClick={onClick}>{label}</Button>
    </div>
  );
  const widenOut = shiftLabel
    ? widenTo(t("production.shiftAll"), () => setShiftSel("all"))
    : plantLabel && factorySection?.onClear
      ? widenTo(t("factory.all"), factorySection.onClear)
      : null;
  const selManagerName = managers.find((m) => m.manager_id === selManager)?.name || "";

  // The leader's own unit switch (`leader_units`, two or more units that day) —
  // a scope control like the brigadir picker, so a FilterPanel section, pinned
  // to the bar: it is the one thing that steers a leader's page.
  const leaderUnits = !canPickManager ? (data?.leader_units ?? []) : [];
  const leaderUnitName = leaderUnits.find((u) => u.id === data?.manager_id)?.name || "";
  const leaderSections = leaderUnits.length > 1 ? [{
    key: "unit", icon: Users, label: t("production.leaderUnit"),
    // Always on: the page reads exactly one of the units, and the chip names it.
    active: true,
    pinned: true,
    display: shortName(leaderUnitName),
    render: ({ close } = {}) => (
      <PickFilter
        close={close}
        note={t("production.leaderUnitNote").replace("{n}", String(leaderUnits.length))}
        opts={leaderUnits.map((u) => ({
          value: u.id,
          label: [shortName(u.name), (u.cells || []).join(", ")].filter(Boolean).join(" · "),
          title: tl(u.name),
        }))}
        value={data?.manager_id}
        onChange={(v) => setLeaderUnit(v)}
      />
    ),
  }] : [];

  // A brigadir with a unit on EACH shift (`shift_units`, services/unit_twins —
  // Artikova Masuda, 2026-12-17): «Smena» picks which of her units the page
  // reads; the pick rides as manager_id, like the leader's unit switch above.
  const shiftUnits = !canPickManager ? (data?.shift_units ?? []) : [];
  const shiftUnitNow = shiftUnits.find((u) => u.id === data?.manager_id);
  const shiftSections = shiftUnits.length > 1 ? [{
    key: "unitShift", icon: Layers, label: t("filter.shift"),
    active: true,
    pinned: true,
    display: shiftUnitNow ? `${t("filter.shift")} ${shiftUnitNow.shift ?? "—"}` : "",
    render: () => (
      <SegmentedToggle
        fill
        value={data?.manager_id}
        onChange={(v) => setLeaderUnit(v)}
        options={shiftUnits.map((u) => [u.id, `${t("filter.shift")} ${u.shift ?? "—"}`])}
      />
    ),
  }] : [];

  // The «Yacheyka» pick — the chain's last level, after the brigadir. Each cell
  // by its CODE and leader, then the work centre (+ letter) its team card on
  // this page prints, which is how a reader finds it there. Always on the bar
  // for whoever sees a whole unit, so the toolbar does not change shape as a
  // unit loads; a leader gets it only with two or more cells to choose from.
  const cellWc = (c) => wcGroupLabel(c.sap, c.group);
  const pickedCell = unitCells.find((c) => c.id === cellPick);
  const showCellPick = !cellPinned || unitCells.length > 1 || cellPick != null;
  const cellSection = showCellPick ? {
    key: "cell", icon: Boxes, label: t("production.cell"),
    active: cellPick != null,
    display: pickedCell ? `${pickedCell.code} (${cellWc(pickedCell)})` : "",
    onClear: () => setCellPick(null),
    render: ({ close } = {}) => (
      <PickFilter
        searchable
        close={close}
        note={canPickManager ? chainNote(selManagerName && shortName(selManagerName), unitCells.length) : null}
        opts={[
          { value: null, label: t("production.cellAll") },
          ...unitCells.map((c) => ({
            value: c.id,
            label: `${cellLabel(c.code, c.leader ? shortName(c.leader) : "")} · ${cellWc(c)}`,
            title: [c.code, cellWc(c), c.leader ? tl(c.leader) : ""].filter(Boolean).join(" · "),
          })),
        ]}
        value={cellPick}
        onChange={(v) => setCellPick(v)}
      />
    ),
  } : null;

  // A LEADER's phone: their cells ARE the page's one switch — «Hammasi ·
  // 7213 · A · 7214 · B» as one segmented toggle, by verifix code and letter
  // (a cell is its CODE, never the work centre «A2723» the strip used to
  // print). It replaces both the «Faqat sizning yacheykalaringiz» strip and the
  // filter button's cell section, and is drawn in BOTH states, so picking a
  // cell moves nothing above the page (audit F6). One cell: a quiet line names it.
  const cellTag = (c) => `${c.code}${c.group ? ` · ${c.group}` : ""}`;
  const leaderCellToggle = leaderPhone && cellPinned && unitCells.length > 1;
  const leaderOneCell = leaderPhone && cellPinned && unitCells.length === 1 ? unitCells[0] : null;

  const pageSections = !canPickManager ? [...shiftSections, ...leaderSections, ...(cellSection ? [cellSection] : [])] : [
    ...(factorySection ? [factorySection] : []),
    {
      key: "shift", icon: Layers, label: t("filter.shift"),
      active: shiftPick !== "all",
      display: shiftLabel || "",
      onClear: () => setShiftSel("all"),
      render: () => (
        <SegmentedToggle
          fill
          value={shiftPick}
          onChange={setShiftSel}
          options={[["all", t("production.shiftAll")], ...SHIFTS.filter((v) => v !== "all").map((v) => [v, `${t("filter.shift")} ${v}`])]}
        />
      ),
    },
    {
      key: "brigadir", icon: Users, label: t("filter.brigadir"),
      // Always on: the dashboard reads exactly one unit, so this chip is what
      // names the unit on screen rather than an optional narrowing.
      active: selManager != null,
      display: shortName(selManagerName),
      render: ({ close } = {}) => (
        <PickFilter
          searchable
          close={close}
          note={chainNote(shiftLabel || plantLabel, mgrOpts.length)}
          empty={widenOut}
          opts={mgrOpts.map((m) => ({ value: m.manager_id, label: shortName(m.name), title: tl(m.name) }))}
          value={selManager}
          onChange={(v) => setSelManager(v)}
        />
      ),
    },
    ...(cellSection ? [cellSection] : []),
  ];

  // ── a team's «Odam soni» on a leader's phone card ────────────────────────
  // The figure the team's pin holds (locked or not — `storedPin`), typed through
  // `saveHeadcount`. Shut on a closed day (the banner says so) and on a team the
  // day plans nothing at (`people_locked`: the backend refuses a new figure
  // there — the slot says why, and it opens by itself once a REJA is typed).
  const headcountInput = (w, g, label) => {
    const locked = isLocked(w);
    return (
      <HeadcountField
        key={`${date}|${w.work_center}|${g?.group ?? ""}`}
        label={F.people}
        savedText={F.peopleSaved}
        aria={fillF(F.peopleFor, { team: label })}
        value={g ? storedGroupPin(w, g) : storedPin(w)}
        disabled={!canEditPeople || locked}
        hint={locked && dayOpen ? F.peopleNoPlan : null}
        onCommit={saveHeadcount({ wc: w.work_center, group: g?.group ?? null }, label)}
      />
    );
  };

  // ── the positions as phone CARDS (a leader's phone, below md) ─────────────
  // The table opened on №, Navbat, SAP kod and Faza with the product's name off
  // screen (audit P2). A card names its line as the SAP sheet and the
  // brigadir's form do (the operator, 2026-11-21: «each row should show the
  // workstation, the group and the SAP code of the process») — the work centre
  // («Jamoa») chip in its own colour, the group letter, the operation's SAP
  // code — then the product's NAME, then the two figures the leader types —
  // REJA and FAKT, editable in place through the table's own saves — and the
  // line's completion: «—» until a FAKT is typed, never a red 0% for a line
  // whose shift has simply not reported yet.
  const lineCell = (r) => {
    if (r.wc_group) {
      const g = groupOf[gKey(r.work_center, r.wc_group)];
      return { key: `${r.work_center}|${r.wc_group}`, code: g?.cell?.verifix_code || r.work_center, group: r.wc_group, orphan: !!g?.orphan, id: g?.cell?.id };
    }
    const w = wcs.find((x) => x.work_center === r.work_center);
    const one = w && !isGrouped(w) && (w.cells_n ?? 1) <= 1 ? w.cell : null;
    return { key: r.work_center || "", code: one?.verifix_code || r.work_center, group: null, id: one?.id };
  };
  const posCards = !leaderPhone ? undefined : loading ? (
    <ul>
      {Array.from({ length: 4 }).map((_, i) => (
        <li key={`pc-sk-${i}`} className="px-3 py-3" style={{ borderTop: i ? "1px solid var(--border)" : "none" }}>
          <SkeletonBlock className="h-4 w-2/3 mb-3" />
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((j) => <SkeletonBlock key={j} className="h-11 w-full" />)}
          </div>
        </li>
      ))}
    </ul>
  ) : viewRows.length === 0 ? (
    <div className="px-4 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>
      {rows.length === 0 ? t("production.noDataForDate") : t("production.noMatch")}
    </div>
  ) : (
    <ul>
      {viewRows.map((r, i) => {
        const vyp = shownQty(r, "actual") == null ? null : rowVyp(r);
        const tag = lineCell(r);
        const nm = r.name || r.sap_code || "—";
        const wcg = r.work_center ? wcColor(r.work_center) : null;
        return (
          <li key={r.id ?? `${r.sap_code}-${r.work_center}-${i}`} className="px-3 py-3"
            style={{ borderTop: i ? "1px solid var(--border)" : "none" }}>
            {/* Which line this is: Jamoa · guruh · SAP kod, as the sheet names it. */}
            <div className="flex items-center gap-1.5 flex-wrap mb-1.5 min-h-[22px]">
              {r.work_center && (
                <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded-md"
                  title={wcTitle(r.work_center)}
                  style={{ background: hexToRgba(wcg, 0.16), color: wcg, border: `1px solid ${hexToRgba(wcg, 0.3)}` }}>
                  {r.work_center}
                </span>
              )}
              {tag.group && <GroupBadge group={tag.group} tone={tag.orphan ? "warn" : "neutral"}
                title={tag.code && tag.code !== r.work_center ? `${t("production.col.group")} ${tag.group} · ${tag.code}` : undefined} />}
              {r.sap_code && (
                <span className="text-xs min-w-0" style={{ color: "var(--text-3)" }}>
                  {t("production.col.sapCode")}{" "}
                  <span className="font-mono tabular-nums" style={{ color: "var(--text-2)" }}>{r.sap_code}</span>
                </span>
              )}
            </div>
            {/* …and the name opens the product's window, like a table row. */}
            {nineLayout && r.id != null ? (
              <button type="button" aria-haspopup="dialog" onClick={() => setPosId(r.id)}
                className="press-none w-full min-h-[44px] flex items-center justify-between gap-2 text-left text-sm font-medium leading-snug"
                style={{ color: "var(--text-1)" }}>
                <span className="line-clamp-2 min-w-0">{nm}</span>
                <ChevronRight size={18} aria-hidden="true" className="flex-shrink-0" style={{ color: "var(--text-3)" }} />
              </button>
            ) : (
              <div className="text-sm font-medium leading-snug line-clamp-2" style={{ color: "var(--text-1)" }}>
                {nm}
              </div>
            )}
            <div className="mt-2 grid grid-cols-3 gap-2 items-end">
              <QtyField label={F.plan} decimals={NUM_DEC.plan} value={shownQty(r, "plan")} readOnly={!dayOpen || r.sap_locked}
                aria={fillF(F.editQty, { what: F.plan, name: nm })} onSave={saveOverride(r, "plan")} />
              <QtyField label={F.fact} decimals={NUM_DEC.fact} value={shownQty(r, "actual")} readOnly={!dayOpen}
                aria={fillF(F.editQty, { what: F.fact, name: nm })} onSave={saveOverride(r, "actual")} />
              <div className="flex flex-col gap-1 min-w-0">
                <span className="text-xs font-medium" style={{ color: "var(--text-3)" }}>{F.vyp}</span>
                {/* Text takes the band's theme-aware ink (`--status-*`), never
                    the raw fill hex: yellow-500 on a light card is 1.9:1. */}
                <span className="min-h-[44px] flex items-center text-base font-semibold tabular-nums"
                  style={{ color: vyp == null ? "var(--text-4)" : `var(--status-${vypTone(vyp) || "none"}, var(--text-3))` }}>
                  {vyp == null ? "—" : pct(vyp)}
                </span>
              </div>
            </div>
            {/* The SAP file's own numbers for this line (2026-12-21, the
                operator: «add the sap plan and sap actual for all leaders»):
                read-only under the typed pair, red with the gap where they
                differ (`sapGap`, the table's one answer), and SAP's own
                completion beside them. A line with no SAP code has no row. */}
            {sapRole && r.sap_code && (() => {
              const sp = r.sap_plan_qty, sf = r.sap_actual_qty;
              const sv = sf == null || !(Number(sp) > 0) ? null : Number(sf) / Number(sp);
              const cellOf = (key, v) => {
                const gap = sapGap(r, key);
                return (
                  <span className="min-h-[26px] flex items-center text-[15px] tabular-nums whitespace-nowrap"
                    style={{ color: v == null && gap == null ? "var(--text-4)" : gap == null ? "var(--text-2)" : "var(--status-bad)" }}>
                    <span className={gap == null ? undefined : "font-semibold"}>{v == null ? "—" : fmt(v, NUM_DEC.plan)}</span>
                    {gap != null && <span className="ml-1 text-[11px]">({gap > 0 ? "+" : "−"}{fmt(Math.abs(gap), 2)})</span>}
                  </span>
                );
              };
              const lbl = (txt) => (
                <span className="text-[11px] font-medium truncate" style={{ color: "var(--text-3)" }}>{txt}</span>
              );
              return (
                <div className="mt-2.5 grid grid-cols-3 gap-2 px-2.5 py-2 rounded-xl"
                  style={{ background: "var(--bg-inner)", border: "1px dashed var(--border)" }}>
                  <div className="flex flex-col min-w-0">{lbl(t("production.col.sapPlan"))}{cellOf("sap_plan", sp)}</div>
                  <div className="flex flex-col min-w-0">{lbl(t("production.col.sapFact"))}{cellOf("sap_fact", sf)}</div>
                  <div className="flex flex-col min-w-0">
                    {lbl(t("production.card.sapVyp"))}
                    <span className="min-h-[26px] flex items-center text-[15px] font-semibold tabular-nums"
                      style={{ color: sv == null ? "var(--text-4)" : `var(--status-${vypTone(sv) || "none"}, var(--text-3))` }}>
                      {sv == null ? "—" : pct(sv)}
                    </span>
                  </div>
                </div>
              );
            })()}
          </li>
        );
      })}
    </ul>
  );
  // «Today first»: a team as a small TILE that filters the positions table —
  // its load, its bar, its people against the staffing list. A pressed tile is
  // the Команда filter's own pick (`wcSel`), so the filter's chip and the tile
  // say one thing; pressed again, the pick is gone. A filter never navigates,
  // so the code is a plain chip here (the cell's page stays one press away in
  // the two other views). An ORPHAN letter has nothing to filter and stays a
  // still tile. The people keep the page's vocabulary: gold = typed, muted
  // with a «*» = not typed. The pencil is the staffing dialog's, as before.
  const teamTile = ({ w, g }) => {
    const key = g ? gKey(w.work_center, g.group) : w.work_center;
    const hue = wcColor(w.work_center);
    const title = g ? groupTitle(t, g, tl) : wcTitle(w.work_center);
    const chip = (
      <span className="flex items-center gap-1.5 min-w-0">
        <span className="font-mono text-[13px] font-bold px-1.5 py-0.5 rounded-md" title={title}
          style={{ background: hexToRgba(hue, 0.16), color: hue, border: `1px solid ${hexToRgba(hue, 0.3)}` }}>{w.work_center}</span>
        {g && <GroupBadge group={g.group} tone={g.orphan ? "warn" : "neutral"} title={title} />}
      </span>
    );
    if (g?.orphan) {
      return (
        <div key={key} className="rounded-xl p-2.5" style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
          {chip}
          <span className="block mt-2 text-xs truncate" title={t("production.group.orphan")}
            style={{ color: "var(--text-3)" }}>{t("production.group.orphan")}</span>
        </div>
      );
    }
    const load = g ? g.load : w.load;
    const people = g ? g.people : w.people;
    const typed = g ? !!g.people_overridden : typedCentre(w);
    const on = wcSel.includes(key);
    const tone = loadTone(load);
    return (
      <div key={key} className="relative rounded-xl"
        style={{ background: on ? "var(--bg-accent)" : "var(--bg-inner)", border: `1px solid ${on ? "var(--brand)" : "var(--border)"}` }}>
        <button type="button" aria-pressed={on} title={t("production.day.teamPick")}
          onClick={() => setWcSel(on ? wcSel.filter((k) => k !== key) : [key])}
          className="block w-full text-left rounded-xl p-2.5">
          <span className="flex items-center justify-between gap-2 mb-2">
            {chip}
            <span className="text-sm font-bold tabular-nums" style={{ color: tone ? `var(--status-${tone})` : "var(--text-3)" }}>{pct(load)}</span>
          </span>
          <Bar value={load} color={loadColor(load)} height={5} track="var(--bg-card)" />
          <span className="block mt-2 pr-7 text-xs tabular-nums truncate" style={{ color: "var(--text-3)" }}
            title={`${t("production.oSoni")} / ${t("production.shtatka")} · ${laborHoursText(g ? g.total_labor : w.total_labor, people, t, fmt)}`}>
            <b style={{ color: typed ? "var(--brand-text)" : "var(--text-3)" }}>
              {fmt(people, g ? 1 : 0)}{!typed && people != null && <sup>*</sup>}
            </b>
            {" / "}{fmt(w.shtatka, 0)} {t("production.day.persons")}
          </span>
        </button>
        {canEditStaffing && (
          <Button variant="ghost" size="sm" icon={<Pencil size={13} />} onClick={() => startWcEdit(w)}
            title={t("production.editManually")} aria-label={`${t("production.editManually")}: ${w.work_center}`}
            className="!absolute right-1 bottom-1 !px-1.5" />
        )}
      </div>
    );
  };
  // The fourth tile: cut the table to the planned lines with no fact — over
  // the whole unit, so a search or a Команда pick that would hide some of the
  // lines the tile counted is dropped — and bring the table up. Pressed again,
  // the day's own lines come back.
  const showFactDebt = () => {
    const on = posScope === "report" && !wcSel.length && !search.trim();
    setPosScope(on ? "today" : "report");
    if (on) return;
    setWcSel([]);
    setSearch("");
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    posTop.current?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" });
  };
  // The positions toolbar's secondary actions on a PHONE: one ⋮ instead of a
  // second and third row of buttons, and the Excel export quiet in it instead
  // of a big green button (green is a status colour) — md+ keeps its buttons.
  const posMenu = [
    canAddLine && { key: "add", label: t("production.addRow"), icon: Plus, onSelect: openCreate },
    dayOpen && rows.length > 0 && { key: "order", label: t("production.priority.order"), icon: GripVertical, onSelect: () => setOrderOpen(true) },
    dayOpen && rows.length > 0 && {
      key: "copy", label: t("production.priority.copy"), icon: ListOrdered,
      disabled: priorityCopy.isPending,
      onSelect: () => {
        setCopyErr(null);
        if (rows.some((r) => r.priority != null)) setCopyAsk(true);
        else priorityCopy.mutate(undefined, { onError: (e) => toast.error(writeErr(e)) });
      },
    },
    reqPage && { key: "planreq", label: t("production.planReq.list"), icon: ClipboardPen,
      onSelect: () => navigate("/plan-requests") },
    { key: "xlsx", label: F.exportExcel, icon: Download, disabled: loading || exporting || viewRows.length === 0, onSelect: exportExcel },
  ];

  return (
    <Layout title={leaderPhone ? t("production.title")
      : `${t("production.title")}${data?.manager_name ? " — " + data.manager_name : ""}`}>
      {toast.node}
      {/* ONE page bar: the day stepper (its calendar dots the days that hold
          an upload, and offers «Bugun» itself), then the consolidated filter
          zone (plant → shift → brigadir) whose chips wrap under it on a phone,
          then undo/redo. No second date control: a jump-to-a-loaded-date
          select beside the stepper was the same question asked twice. */}
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <DayStepper value={date} onChange={setDate} max={null} marked={markedDates} />
        {pageSections.length > 0 && !leaderCellToggle && (
          // A leader's unit switch has nothing to clear (the page always
          // reads one of their units), so it never counts: only the cell pick
          // does, and «clear all» clears that alone.
          <FilterPanel sections={pageSections} chipsWrap
            {...(canPickManager ? {} : { activeCount: cellPick != null ? 1 : 0, anyActive: cellPick != null })} />
        )}
        {/* A leader's phone whose cells stand in two units: the unit switch
            alone stays in the panel — the cell pick has its own toggle below. */}
        {leaderCellToggle && leaderSections.length > 0 && <FilterPanel sections={leaderSections} chipsWrap />}
        {/* Undo / redo for the day's writes. It appears only once there IS a
            history — an always-visible pair of dead buttons says the page can
            take something back when there is nothing to take back. */}
        {undoBar}
      </div>

      {/* The day's lock, stated ONCE at the top rather than as an absence of
          editors the reader has to notice. Same banner, same words and the same
          way out as /idle-cell — the two pages are shut by one closing, so they
          must not explain it two different ways. */}
      {dayLock && !dayOpen && (
        // Below md ONE line: the state and who shut it — the «read-only, re-open
        // to change» sentence is a note, and the cells already read as read-only.
        <div
          className="flex flex-wrap max-md:flex-nowrap items-center gap-2 px-3 py-2 rounded-xl text-xs mb-3"
          style={{
            background: "rgba(100,116,139,0.14)",
            border: "1px solid rgba(100,116,139,0.35)",
            color: "var(--text-2)",
          }}
        >
          <Lock size={14} style={{ color: "#94a3b8", flexShrink: 0 }} />
          <span className="font-semibold whitespace-nowrap">{t("production.dayClosedTitle")}</span>
          {dayLock.closed_by && <span className="max-md:truncate max-md:min-w-0" style={{ color: "var(--text-3)" }}>· {tl(dayLock.closed_by)}</span>}
          <span className="max-md:hidden w-full sm:w-auto sm:ml-1" style={{ color: "var(--text-3)" }}>
            {t("production.dayClosedHint")}
          </span>
          {dayLock.can_reopen && (
            <Button
              size="sm" variant="secondary" tint icon={<Unlock size={13} />}
              className="ml-auto max-md:flex-shrink-0 max-md:min-h-[44px]"
              onClick={() => { setReopenErr(""); setReopen(true); }}
            >
              {t("production.reopenDay")}
            </Button>
          )}
        </div>
      )}

      {noManagers ? (
        <EmptyState
          title={t("production.noConfiguredTitle")}
          message={t("production.noConfiguredMsg")}
          showUploadLink={false}
        />
      ) : noInScope ? (
        <EmptyState
          title={t("production.noInScopeTitle")}
          message={t("production.noInScopeMsg")}
          showUploadLink={false}
        />
      ) : noCells ? (
        <EmptyState
          title={noCellsCopy.title}
          message={noCellsCopy.message}
          showUploadLink={false}
        />
      ) : (<>
      {/* The page is pinned to the leader's own cells — say so and name them, so
          a short «Позиции» list reads as scope rather than as missing data. */}
      {leaderCellToggle && (
        <SegmentedToggle
          size="lg"
          fill
          asTabs
          ariaLabel={t("production.cell")}
          value={cellPick == null ? "all" : String(cellPick)}
          onChange={(v) => setCellPick(v === "all" ? null : Number(v))}
          options={[["all", F.cellsAll], ...unitCells.map((c) => [String(c.id), cellTag(c)])]}
          className="mb-4"
        />
      )}
      {leaderOneCell && (
        <div className="flex items-center gap-2 rounded-xl px-3 py-2 mb-4 text-xs"
          style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-3)" }}>
          <Boxes size={14} style={{ color: "var(--brand)" }} className="flex-shrink-0" />
          <span>{F.cell}</span>
          <CellLink id={leaderOneCell.id} className="font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>
            {cellTag(leaderOneCell)}
          </CellLink>
        </div>
      )}
      {cellScope && cellScope.kind !== "pick" && !leaderCellToggle && !leaderOneCell && (
        <div className="flex items-center gap-2 flex-wrap rounded-xl px-3 py-2 mb-4 text-xs"
          style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-3)" }}>
          <Users size={14} style={{ color: "var(--brand)" }} className="flex-shrink-0" />
          <span>{t("production.cellScope")}</span>
          {scopeCodes.map((code) => {
            const c = wcColor(code);
            return (
              <CellLink key={code} id={wcCell[code]?.id} className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md"
                title={wcTitle(code)}
                style={{ background: hexToRgba(c, 0.16), color: c, border: `1px solid ${hexToRgba(c, 0.3)}`, textDecorationColor: "currentColor" }}>
                {code}
              </CellLink>
            );
          })}
        </div>
      )}

      {/* view switcher: computed dashboard / staffing / raw фаза / raw заголовок
          (the two raw file views are admin-only) */}
      {!leaderPhone && <div className="mb-4">
        <SegmentedToggle
          value={view}
          onChange={setView}
          options={[
            ["zagruzka", t("production.viewZagruzka")],
            ["people", t("production.viewPeople")],
            ...(canSeeRaw ? [
              ["faza", t("production.viewFaza")],
              ["zaga", t("production.viewZaga")],
            ] : []),
          ]}
        />
      </div>}

      {RAW_VIEWS.includes(view) && (
        <RawView fileType={view} date={date} managerParam={managerParam} ready={managerReady} />
      )}

      {/* both computed views read the same dashboard fetch — surface its error */}
      {isError && (view === "zagruzka" || view === "people") && (
        <div className="rounded-2xl p-4 text-sm mb-4" style={{ background: "var(--bg-card)", border: "1px solid #ef4444", color: "#ef4444" }}>
          {error?.response?.data?.detail || t("production.loadError")}
        </div>
      )}

      {view === "people" && !isError && (
        <PeopleTab
          wcs={wcs}
          constants={data?.constants}
          verifix={data?.verifix}
          date={date}
          managerParam={managerParam}
          loading={loading}
          canEdit={canEditPeople}
          canEditEff={canEditPeople && !cellPinned}
          hint={cellPinned ? t("production.peopleHintLeader") : undefined}
          onSave={saveStaffing}
          saving={staffing.isPending}
          savedAt={staffingSaved}
        />
      )}

      {view === "zagruzka" && (<>
      {/* The upload instruction is an ADMIN's task; everybody else is told the
          state only — no plan for the day — in a neutral line, never an order
          to go to an admin page they cannot open (audit S2). */}
      {noSapData && prodAdmin && (
        <div className="flex items-center gap-2 rounded-xl px-3 py-2.5 mb-4 text-xs"
          style={{ background: "var(--brand-bg)", border: "1px solid var(--brand-border)", color: "var(--brand-text)" }}>
          <AlertTriangle size={14} />
          {t("production.noSapData")}
        </div>
      )}
      {noSapData && !prodAdmin && (
        <div className="flex items-center gap-2 rounded-xl px-3 py-2.5 mb-4 text-xs"
          style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}>
          <ClipboardList size={14} className="flex-shrink-0" style={{ color: "var(--text-3)" }} />
          {F.noPlan}
        </div>
      )}

      {/* The cards are the TEAM's (the work centre's) figures — the engine's
          for the brigadir, never recomputed over a slice — while the team
          cards and positions below are cut to the picked cell's or the
          leader's own letter. Where that cut hides a sibling letter, a phone
          says whose the cards are (audit F5), rather than leaving «100% · 12
          people» above a team card reading «91% · 3». */}
      {!loading && teamCut && (
        <p className="md:hidden text-xs mb-2 flex items-center gap-1.5" style={{ color: "var(--text-3)" }}>
          <Users size={13} className="flex-shrink-0" aria-hidden="true" />
          {F.kpiTeamScope}
        </p>
      )}

      {/* KPI row — the five tiles everybody has always had, unchanged. Below
          md a two-column grid, completion across the top: five tiles one per
          row were a screen and a half for five numbers on a narrow phone.
          «Today first» (the admins' for now) says the same day in four. */}
      {dayFirst ? (
        <DayTiles loading={loading} totals={totals} sap={showSapKpi} star={peopleUntyped > 0}
          noFact={factDebt} noFactOn={posScope === "report" && !wcSel.length && !search.trim()}
          onNoFact={showFactDebt} fmt={fmt} pct={pct} />
      ) : (
      <div className="flex flex-wrap gap-3 mb-4 max-md:grid max-md:grid-cols-2">
        {loading ? Array.from({ length: 5 }).map((_, i) => (
          <div key={`kpi-sk-${i}`} className={`rounded-2xl px-4 py-3.5 flex-1 min-w-[150px] max-md:min-w-0${i ? "" : " max-md:col-span-2"}`}
            style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <SkeletonBlock className="h-3 w-20 mb-3" />
            <SkeletonBlock className="h-7 w-24" />
          </div>
        )) : (<>
          {/* A day with NOTHING planned or done reads «—» on every card but the
              headcount for whoever is not an admin, at every width (audit S2):
              the engine answers 0 / 0 as a 0% completion and a 0% load, which
              painted five red zeros over a day that simply has no file yet.
              Admins keep the engine's figures — their banner says why. */}
          {blankDay ? (<>
            <Kpi label={t("production.kpiVyp")} value="—" icon={Target} primary className="max-md:col-span-2" />
            <Kpi label={t("production.kpiPeople")} icon={Users}
              value={<>{fmt(totals.total_people, 0)}{peopleUntyped > 0 && <sup className="max-md:hidden" style={{ color: "var(--text-4)" }}>*</sup>}</>} />
            <Kpi label={t("production.kpiTotalLabor")} value="—" icon={Clock} />
            <Kpi label={t("production.kpiActualLabor")} value="—" icon={ClipboardList} />
            <Kpi label={t("production.kpiAvgLoad")} icon={Gauge} value="—" />
          </>) : (<>
          {noFactYet
            ? <Kpi label={t("production.kpiVyp")} value="—" icon={Target} primary className="max-md:col-span-2" />
            : <Kpi label={t("production.kpiVyp")} value={pct(totals.completion)} icon={Target} accent={vypColor(totals.completion)}
                bar={totals.completion} barColor={vypColor(totals.completion)} primary className="max-md:col-span-2" />}
          <Kpi label={t("production.kpiPeople")} icon={Users}
            value={<>{fmt(totals.total_people, 0)}{peopleUntyped > 0 && <sup className="max-md:hidden" style={{ color: "var(--text-4)" }}>*</sup>}</>} />
          <Kpi label={t("production.kpiTotalLabor")} value={fmt(totals.total_plan_labor, 0)} icon={Clock} />
          <Kpi label={t("production.kpiActualLabor")} value={noFactYet ? "—" : fmt(totals.total_actual_labor, 0)} icon={ClipboardList} />
          <Kpi label={t("production.kpiAvgLoad")} icon={Gauge} accent={loadColor(totals.avg_load)}
            value={<>{pct(totals.avg_load)}{peopleUntyped > 0 && <sup className="max-md:hidden" style={{ color: "var(--text-4)" }}>*</sup>}</>}
            bar={totals.avg_load ?? undefined} barColor={loadColor(totals.avg_load)} />
          </>)}
        </>)}
      </div>
      )}

      {/* The two SAP twins on a line of their own (admins and shift managers).
          A grid of five equal tracks, the width the row above gives each
          tile, so on a wide card each one stands directly under the figure it
          is read against — «Вып % · SAP» under «Вып %», «Ср. загруженность ·
          SAP» under «Ср. загруженность». The grid starts at 50rem, the width
          at which the row above stops wrapping (5 × 150px + gaps); below it
          this row wraps exactly as that one does. Measured on the column's own
          width (@container), not the screen. */}
      {showSapKpi && !dayFirst && (
        <div className="@container mb-4">
          <div className="flex flex-wrap gap-3 @min-[50rem]:grid @min-[50rem]:grid-cols-5">
            {loading ? [0, 1].map((i) => (
              <div key={`kpi-sap-sk-${i}`} className={`rounded-2xl px-4 py-3.5 flex-1 min-w-[150px] ${i ? "col-start-5" : ""}`}
                style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
                <SkeletonBlock className="h-3 w-20 mb-3" />
                <SkeletonBlock className="h-7 w-24" />
              </div>
            )) : (<>
              <Kpi label={t("production.kpiVypSap")} value={pct(totals.sap_completion)} icon={Target}
                accent={vypColor(totals.sap_completion)} title={t("production.kpiVypSapHint")}
                bar={totals.sap_completion ?? undefined} barColor={vypColor(totals.sap_completion)} />
              <Kpi label={t("production.kpiAvgLoadSap")} icon={Gauge} accent={loadColor(totals.sap_avg_load)}
                title={t("production.kpiAvgLoadSapHint")} className="col-start-5"
                value={<>{pct(totals.sap_avg_load)}{peopleUntyped > 0 && totals.sap_avg_load != null
                  && <sup className="max-md:hidden" style={{ color: "var(--text-4)" }}>*</sup>}</>}
                bar={totals.sap_avg_load ?? undefined} barColor={loadColor(totals.sap_avg_load)} />
            </>)}
          </div>
        </div>
      )}

      {/* Both figures above are DIVIDED BY, or ARE, ΣN — and ΣN counts only the
          «Кол-во» somebody typed. So whenever any team is missing one the pair
          carries a «*» and this line says what it means, in the same place and
          the same words as the «Количество людей» tab's own legend. Without it
          the card printed the formula's suggestion as the unit's headcount
          while /zagruzka marked the same unit-day «Нет данных» — two answers to
          one question, and the blank that was meant to be the warning never
          landed. --text-3 at 11px, never --text-4: this is the line that says
          the number above it is not a fact. */}
      {!loading && peopleUntyped > 0 && (
        <p className="max-md:hidden text-[11px] leading-relaxed mb-4 -mt-2" style={{ color: "var(--text-3)" }}>
          {t("production.peopleTypedOnly")
            .replace("{typed}", String(peopleCountable.length - peopleUntyped))
            .replace("{total}", String(peopleCountable.length))}
        </p>
      )}

      {/* warnings */}
      {/* Data-quality warnings are the catalog keeper's, not a leader's: off a
          leader's phone (they stay on every wider screen). */}
      {(missingLabor > 0 || unknown.length > 0) && !leaderPhone && (
        <div className="flex flex-col gap-2 mb-4">
          {missingLabor > 0 && (
            <div className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs"
              style={{ background: "rgba(234,179,8,0.12)", border: "1px solid rgba(234,179,8,0.3)", color: "#a16207" }}>
              <AlertTriangle size={14} /> {missingLabor} {t("production.missingLaborSuffix")}
            </div>
          )}
          {unknown.length > 0 && (
            <div className="rounded-xl px-3 py-2 text-xs"
              style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.3)", color: "#b91c1c" }}>
              <button type="button" onClick={() => setUnknownOpen((o) => !o)}
                className="flex items-center gap-2 font-medium w-full text-left">
                <AlertTriangle size={14} />
                <span>{unknown.length} {t("production.unknownSkusSuffix")}</span>
                {unknownOpen ? <ChevronDown size={14} className="ml-auto opacity-70" />
                  : <ChevronRight size={14} className="ml-auto opacity-70" />}
              </button>
              {unknownOpen && (
              <div className="flex flex-col gap-1 mt-2">
                {unknown.map((u) => {
                  const otherWcs = (catalogWcsBySku[u.sap_code] || []).filter((w) => w !== u.work_center);
                  return (
                    <div key={`${u.sap_code}-${u.work_center}`} className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono px-1.5 py-0.5 rounded"
                        style={{ background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.25)" }}>{u.sap_code}</span>
                      <span style={{ opacity: 0.7 }}>{t("production.uchastok")}</span>
                      <span className="font-mono px-1.5 py-0.5 rounded"
                        style={{ background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.25)" }}>{u.work_center}</span>
                      {otherWcs.length > 0 ? (
                        <span style={{ opacity: 0.85 }}>— {t("production.catalogOnUnit")} {otherWcs.join(", ")} {t("production.unitMismatch")}</span>
                      ) : (
                        <span style={{ opacity: 0.85 }}>— {t("production.skuNotInCatalog")}</span>
                      )}
                    </div>
                  );
                })}
              </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* staffing panel — work-center cards with load bars */}
      <div className="rounded-2xl overflow-hidden mb-4" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
        <SectionHead icon={Users} title={t("production.teams")} right={
          <span className="flex items-center gap-3">
            {dayFirst && teamsView === "load"
              ? <span className="text-xs hidden md:inline" style={{ color: "var(--text-3)" }}>{t("production.day.teamsHint")}</span>
              : <span className="text-[11px] hidden sm:inline" style={{ color: "var(--text-4)" }}>{loading ? "" : `${teamCards.filter(({ g }) => !g?.orphan).length} ${t("production.unitsCount")}`}</span>}
            <SegmentedToggle size={phone ? "lg" : "sm"} value={teamsView} onChange={setTeamsView}
              options={[["load", t("production.teams.load")], ["containers", t("production.teams.containers")],
                ...(showHourly ? [["hourly", t("production.teams.hourly")]] : [])]} />
          </span>
        } />
        {!loading && teamsView === "hourly" ? (
          <div className="p-3">
            <HourlyContainers
              teams={containerTeams.filter(({ g }) => !g?.orphan)}
              rows={rows} constants={data?.constants} date={data?.date ?? date}
              containers={CONTAINERS} t={t} fmt={fmt}
              renderTeam={({ w, g, rest }) => {
                const wcg = wcColor(w.work_center);
                return (
                  <>
                    <CellLink id={g ? g.cell?.id : w.cell?.id} className="font-mono text-xs font-bold px-1.5 py-0.5 rounded-md"
                      title={g ? groupTitle(t, g, tl) : wcTitle(w.work_center)}
                      style={{ background: hexToRgba(wcg, 0.16), color: wcg, border: `1px solid ${hexToRgba(wcg, 0.3)}`, textDecorationColor: "currentColor" }}>{w.work_center}</CellLink>
                    {g && <GroupBadge group={g.group} tone="neutral" title={groupTitle(t, g, tl)} />}
                    {rest && <span className="text-[11px] truncate" style={{ color: "var(--text-3)" }}
                      title={t("production.cont.noGroupHint")}>{t("production.cont.noGroup")}</span>}
                  </>
                );
              }} />
          </div>
        ) : (
        <div className={dayFirst && teamsView === "load"
          ? "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-2 p-3"
          : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 p-3"}>
          {loading && Array.from({ length: 6 }).map((_, i) => (
            <div key={`wc-sk-${i}`} className="rounded-xl p-3" style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
              <div className="flex items-center justify-between mb-2">
                <SkeletonBlock className="h-5 w-14" />
                <SkeletonBlock className="h-5 w-10" />
              </div>
              <SkeletonBlock className="h-1.5 w-full" />
              <SkeletonBlock className="h-3 w-3/4 mt-2.5" />
            </div>
          ))}
          {!loading && teamsView === "containers" && containerCards.map(({ c, list, total }) => (
            <div key={c.id} className="rounded-xl p-3" style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
              <div className="flex items-baseline justify-between gap-2 pb-2 mb-1.5" style={{ borderBottom: "1px solid var(--border)" }}>
                <span className="text-sm font-semibold min-w-0" style={{ color: "var(--text-1)" }}>{t(`production.cont.${c.id}`)}</span>
                <span className="flex items-baseline gap-1.5 shrink-0">
                  <span className="text-[11px]" style={{ color: "var(--text-3)" }}>{t("production.cont.total")}</span>
                  <span className="text-base font-bold tabular-nums"
                    style={{ color: total == null ? "var(--text-4)" : "var(--text-1)" }}>{total == null ? "—" : fmt(total, 0)}</span>
                </span>
              </div>
              {list.length === 0 ? (
                <p className="text-[11px] py-1" style={{ color: "var(--text-3)" }}>{t("production.cont.none")}</p>
              ) : (
                <ul className="flex flex-col">
                  {list.map(({ w, g, rest, n }) => {
                    const wcg = wcColor(w.work_center);
                    return (
                      <li key={g ? gKey(w.work_center, g.group) : `${w.work_center}${rest ? "|" : ""}`}
                        className="flex items-center justify-between gap-2 min-h-[30px]">
                        <span className="flex items-center gap-1.5 min-w-0">
                          <CellLink id={g ? g.cell?.id : w.cell?.id} className="font-mono text-xs font-bold px-1.5 py-0.5 rounded-md"
                            title={g ? groupTitle(t, g, tl) : wcTitle(w.work_center)}
                            style={{ background: hexToRgba(wcg, 0.16), color: wcg, border: `1px solid ${hexToRgba(wcg, 0.3)}`, textDecorationColor: "currentColor" }}>{w.work_center}</CellLink>
                          {g && <GroupBadge group={g.group} tone="neutral" title={groupTitle(t, g, tl)} />}
                          {rest && <span className="text-[11px] truncate" style={{ color: "var(--text-3)" }}
                            title={t("production.cont.noGroupHint")}>{t("production.cont.noGroup")}</span>}
                        </span>
                        <span className="text-sm font-semibold tabular-nums shrink-0" style={{ color: "var(--text-1)" }}>{fmt(n, 0)}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          ))}
          {!loading && teamsView === "load" && dayFirst && teamCards.map(teamTile)}
          {!loading && teamsView === "load" && !dayFirst && teamCards.map(({ w, g }) => {
            if (g) {
              // One group of a work centre typed per group: its own load, its own
              // people (a typed pin gold, an untyped share muted and starred) and
              // its share of the minutes. Штатка is configured for the whole work
              // centre and is not split, so it prints the centre's and says so.
              const gc = loadColor(g.load);
              const wcg = wcColor(w.work_center);
              const title = groupTitle(t, g, tl);
              return (
                <div key={gKey(w.work_center, g.group)} className="rounded-xl p-3" style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", borderLeft: `4px solid ${wcg}` }}>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="flex items-center gap-1.5 min-w-0">
                      {/* Links to the cell carrying this letter only — an orphan
                          has none, so its chip stays inert. */}
                      {/* A leader's phone names the CELL («7214» + its letter), not
                          the work centre the leader never says (audit P1). */}
                      <CellLink id={g.orphan ? undefined : g.cell?.id} className="font-mono text-sm font-bold px-2 py-0.5 rounded-md" title={title} style={{ background: hexToRgba(wcg, 0.16), color: wcg, border: `1px solid ${hexToRgba(wcg, 0.3)}`, textDecorationColor: "currentColor" }}>{leaderPhone && !g.orphan && g.cell?.verifix_code ? g.cell.verifix_code : w.work_center}</CellLink>
                      <GroupBadge group={g.group} tone={g.orphan ? "warn" : "neutral"} title={title} />
                    </span>
                    {!g.orphan && (
                      <span className="flex items-center gap-2 shrink-0">
                        <span className="text-sm font-bold tabular-nums" style={{ color: gc }}>{pct(g.load)}</span>
                        {canEditStaffing && (
                          <Button
                            variant="secondary"
                            icon={<Pencil size={14} />}
                            onClick={() => startWcEdit(w)}
                            title={t("production.editManually")}
                            aria-label={t("production.editManually")}
                            style={{ background: "var(--bg-card)", paddingLeft: 8, paddingRight: 8 }}
                          />
                        )}
                      </span>
                    )}
                  </div>
                  {g.orphan ? (
                    // Display only: an orphan's minutes and pin are already inside
                    // the cells' shares, so no load and nothing to add up here.
                    <div className="text-[11px]" style={{ color: "var(--text-3)" }}>
                      {t("production.group.orphan")}
                      {g.people != null && (
                        <>{" · "}{t("production.oSoni")} <b className="tabular-nums" style={{ color: "var(--text-2)" }}>{fmt(g.people, 1)}</b></>
                      )}
                    </div>
                  ) : (
                    <>
                      <Bar value={g.load} color={gc} height={6} track="var(--bg-card)" />
                      {leaderPhone && (
                        <div className="mt-3">
                          {headcountInput(w, g, `${g.cell?.verifix_code || w.work_center} · ${g.group}`)}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2 mt-2.5 text-[11px] max-md:text-xs" style={{ color: "var(--text-3)" }}>
                        {leaderPhone ? (
                          <span className="truncate">
                            {t("production.shtatka")} <b className="tabular-nums"
                              title={t("production.group.shtatkaShared").replace("{code}", w.work_center)}
                              style={{ color: "var(--text-2)" }}>{fmt(w.shtatka, 0)}</b>
                          </span>
                        ) : (
                        <span className="truncate">
                          {t("production.oSoni")} <b className="tabular-nums"
                            title={g.people_overridden ? undefined : groupUntypedTitle(t, w, g)}
                            style={{ color: g.people_overridden ? "var(--brand-text)" : "var(--text-3)" }}>
                            {fmt(g.people, 1)}
                            {!g.people_overridden && <sup className="max-md:hidden" style={{ color: "var(--text-4)" }}>*</sup>}
                          </b>
                          {" · "}
                          {t("production.shtatka")} <b className="tabular-nums"
                            title={t("production.group.shtatkaShared").replace("{code}", w.work_center)}
                            style={{ color: w.shtatka_overridden ? "var(--brand-text)" : "var(--text-2)" }}>{fmt(w.shtatka, 0)}</b>
                        </span>
                        )}
                        <span className="tabular-nums shrink-0">{laborHoursText(g.total_labor, g.people, t, fmt)}</span>
                      </div>
                    </>
                  )}
                </div>
              );
            }
            const c = loadColor(w.load);
            const wc = wcColor(w.work_center);
            return (
              <div key={w.work_center} className="rounded-xl p-3" style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", borderLeft: `4px solid ${wc}` }}>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <CellLink id={w.cell?.id} className="font-mono text-sm font-bold px-2 py-0.5 rounded-md" title={wcTitle(w.work_center)} style={{ background: hexToRgba(wc, 0.16), color: wc, border: `1px solid ${hexToRgba(wc, 0.3)}`, textDecorationColor: "currentColor" }}>{leaderPhone && !isGrouped(w) && (w.cells_n ?? 1) <= 1 && w.cell?.verifix_code ? w.cell.verifix_code : w.work_center}</CellLink>
                  {/* The staffing pin governs BOTH numbers below, so its control sits
                      in the header — above the pair — not appended to one of them. */}
                  <span className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-bold tabular-nums" style={{ color: c }}>{pct(w.load)}</span>
                    {canEditStaffing && (
                      <Button
                        variant="secondary"
                        icon={<Pencil size={14} />}
                        onClick={() => startWcEdit(w)}
                        title={t("production.editManually")}
                        aria-label={t("production.editManually")}
                        // the card surface IS --bg-inner, so the secondary fill would
                        // vanish into it — lift the button to the card colour instead
                        style={{ background: "var(--bg-card)", paddingLeft: 8, paddingRight: 8 }}
                      />
                    )}
                  </span>
                </div>
                <Bar value={w.load} color={c} height={6} track="var(--bg-card)" />
                {leaderPhone && (
                  <div className="mt-3">
                    {headcountInput(w, null, (!isGrouped(w) && (w.cells_n ?? 1) <= 1 && w.cell?.verifix_code) || w.work_center)}
                  </div>
                )}
                <div className="flex items-center justify-between gap-2 mt-2.5 text-[11px] max-md:text-xs" style={{ color: "var(--text-3)" }}>
                  {leaderPhone ? (
                    <span className="truncate">
                      {t("production.shtatka")} <b className="tabular-nums" style={{ color: "var(--text-2)" }}>{fmt(w.shtatka, 0)}</b>
                    </span>
                  ) : (<>
                  {/* a pinned staffing value goes brand-gold + bold. The Факт/ПЛАН
                      cells deliberately no longer do: a quantity somebody typed IS the
                      day’s quantity, while a pinned headcount overrides a figure the
                      attendance still holds beside it. */}
                  <span className="truncate">
                    {t("production.oSoni")} <b
                      // A grouped centre's figure is the sum of its group pins —
                      // unless none is typed and the whole-centre pin still stands,
                      // which is a number typed for the centre and must say so.
                      title={typesPerGroup(w)
                        ? t(w.groups.some((g) => g.people_overridden) || w.people_whole == null
                            ? "production.group.sumHint" : "production.group.wholeCell")
                        : w.people_overridden ? undefined : t("production.peopleNotEnteredCell")}
                      // Gold only for a COMPLETE figure (`typedCentre`): a grouped
                      // centre with one group typed printed that partial sum gold,
                      // as if it were the centre's headcount. The «*» marks it —
                      // centres typed per group only; any other untyped one reads «—».
                      style={{ color: typedCentre(w) ? "var(--brand-text)" : "var(--text-3)" }}>
                      {fmt(w.people, 0)}
                      {typesPerGroup(w) && !typedCentre(w) && <sup className="max-md:hidden" style={{ color: "var(--text-4)" }}>*</sup>}
                    </b>
                    {" · "}
                    {t("production.shtatka")} <b style={{ color: w.shtatka_overridden ? "var(--brand-text)" : "var(--text-2)" }}>{fmt(w.shtatka, 0)}</b>
                  </span>
                  </>)}
                  <span className="tabular-nums shrink-0">{laborHoursText(w.total_labor, w.people, t, fmt)}</span>
                </div>
                {/* A centre typed per group: its «Кол-во» above is the sum of
                    these — each group's own typed figure beside its letter, in
                    the same typed-gold / blank-muted vocabulary. An orphan-only
                    centre shows them too, display-only, under its own figure. */}
                {isGrouped(w) && (
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-1.5 text-[11px] max-md:text-xs" style={{ color: "var(--text-3)" }}>
                    {w.groups.map((g) => (
                      <span key={g.group} className="inline-flex items-center gap-1">
                        <GroupBadge group={g.group} tone={g.orphan ? "warn" : "neutral"} title={groupTitle(t, g, tl)} />
                        {/* An untyped group reads its SHARE — a fraction, muted and
                            starred, never dressed as a typed figure. Display only:
                            an orphan's figure is already inside the cells' shares
                            and is never added into anything. */}
                        <b className="tabular-nums"
                          title={g.people_overridden ? undefined : groupUntypedTitle(t, w, g)}
                          style={{ color: g.people_overridden ? "var(--brand-text)" : "var(--text-3)" }}>
                          {fmt(g.people, 1)}
                          {!g.people_overridden && !g.orphan && <sup className="max-md:hidden" style={{ color: "var(--text-4)" }}>*</sup>}
                        </b>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          {!loading && wcs.length === 0 && (
            <div className="col-span-full text-center py-6 text-sm" style={{ color: "var(--text-4)" }}>{t("production.noUnits")}</div>
          )}
          {!loading && teamsView === "containers" && (() => {
            // Every container type's total added up — the overall count, bottom-right.
            const typed = containerCards.filter((x) => x.total != null);
            const all = typed.length ? typed.reduce((s, x) => s + x.total, 0) : null;
            return (
              <div className="col-span-full flex items-baseline justify-end gap-2 px-1 pt-1">
                <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>{t("production.cont.grandTotal")}</span>
                <span className="text-2xl font-bold tabular-nums"
                  style={{ color: all == null ? "var(--text-4)" : "var(--brand-text)" }}>{all == null ? "—" : fmt(all, 0)}</span>
              </div>
            );
          })()}
        </div>
        )}
      </div>

      {/* main table */}
      {dayFirst && <div ref={posTop} className="scroll-mt-3" />}
      <TableCard
        className="mb-4"
        icon={Boxes}
        title={t("production.positions")}
        // «Today first»: what the switch left out is said UNDER the list.
        footer={dayFirst && !loading && scopeTest && baseRows.length > viewRows.length ? (
          <p className="text-xs" style={{ color: "var(--text-3)" }}>
            {t("production.day.foot").replace("{n}", String(baseRows.length - viewRows.length))}
          </p>
        ) : undefined}
        mobile={posCards}
        mobileUntil="md"
        mobileMaxHeight="none"
        right={
          <div className="flex items-center gap-2.5">
            <span className="text-[11px] max-md:text-xs tabular-nums whitespace-nowrap max-md:text-[var(--text-3)]" style={phone ? undefined : { color: "var(--text-4)" }}>
              {loading ? "" : viewRows.length === rows.length ? `${rows.length} SKU` : `${viewRows.length} / ${rows.length}`}
            </span>
            {/* «Today first» keeps the export in the toolbar's ⋮ */}
            {!dayFirst && (
            <Button
              size="lg"
              variant="success"
              icon={<Download size={16} />}
              loading={exporting}
              disabled={loading || viewRows.length === 0}
              onClick={exportExcel}
              className="whitespace-nowrap max-md:hidden"
              title={t("production.exportExcelHint")}
            >
              {t("production.exportExcel")}
            </Button>
            )}
          </div>
        }
        toolbar={!loading && (
          <>
            {/* «Today first»: the day's lines · those still without a fact ·
                the whole catalog. Each count keeps its width, so a fact typed
                under it moves nothing on the bar. */}
            {dayFirst && (
              <SegmentedToggle value={posScope} onChange={setPosScope} fill={phone} className="max-md:w-full"
                options={["today", "report", "all"].map((k) => ({
                  value: k, title: t(`production.day.scope.${k}Hint`),
                  label: (
                    <>
                      {t(`production.day.scope.${k}`)}
                      <span className="inline-block min-w-[2ch] ml-1.5 tabular-nums font-normal opacity-80">{scopeCount[k]}</span>
                    </>
                  ),
                }))} />
            )}
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder={t("production.filterPlaceholder")}
              className="w-52 sm:w-64 max-md:w-auto max-md:flex-1 max-md:min-w-0"
            />
            {/* A phone draws the Команда filter only where it can narrow
                something (two or more teams, or one picked). */}
            {(!phone || wcOptions.length > 1 || wcSel.length > 0) && (
              <FilterPanel
                sections={filterSections}
                activeCount={filterActiveCount}
                anyActive={wcSel.length > 0}
                onClearAll={() => setWcSel([])}
              />
            )}
            {phone && (
              <ActionMenu
                items={posMenu}
                label={`${F.actions}: ${t("production.positions")}`}
                className="!w-[38px] !h-[38px] !border-[var(--border)] !bg-[var(--bg-inner)]"
              />
            )}
            {canAddLine && !dayFirst && (
              <Button
                size="lg"
                className="flex-1 sm:flex-none whitespace-nowrap max-md:hidden"
                icon={<Plus size={14} />}
                onClick={openCreate}
              >
                {t("production.addRow")}
              </Button>
            )}
            {/* «Kechagi tartib»: copies the last earlier day's «Navbat» onto
                today, on a press only. Asks first when today already has an
                order, because the copy replaces it. */}
            {dayOpen && rows.length > 0 && !dayFirst && (
              <Button
                size="lg"
                variant="secondary"
                className="whitespace-nowrap max-md:hidden"
                icon={<GripVertical size={14} />}
                onClick={() => setOrderOpen(true)}
              >
                {t("production.priority.order")}
              </Button>
            )}
            {dayOpen && rows.length > 0 && !dayFirst && (
              <Button
                size="lg"
                variant="secondary"
                className="whitespace-nowrap max-md:hidden"
                icon={<ListOrdered size={14} />}
                loading={priorityCopy.isPending && !copyAsk}
                title={t("production.priority.copyHint")}
                onClick={() => {
                  setCopyErr(null);
                  if (rows.some((r) => r.priority != null)) setCopyAsk(true);
                  else priorityCopy.mutate(undefined, { onError: (e) => toast.error(writeErr(e)) });
                }}
              >
                {t("production.priority.copy")}
              </Button>
            )}
            {/* «Reja o'zgarishlari» — every unit's changes and the report. */}
            {reqPage && !dayFirst && (
              <Button
                size="lg"
                variant="secondary"
                className="whitespace-nowrap max-md:hidden"
                icon={<ClipboardPen size={14} />}
                onClick={() => navigate("/plan-requests")}
              >
                {t("production.planReq.list")}
              </Button>
            )}
            {/* A day an edit made now cannot reach: it keeps the catalog it
                had, so the controls are gone — and the admin is told where
                they are instead of wondering why. */}
            {(canEditUomRole || containerRole || sapGrant) && !catalogEditable && catalogInfo?.from && (
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <span className="flex items-center gap-1.5 text-[11px] min-w-0" style={{ color: "var(--text-3)" }}>
                  <History size={13} className="flex-shrink-0" />
                  {t("production.catalog.pastDay").replace("{d}", ddmmyyyy(catalogInfo.from))}
                </span>
                <Button
                  size="lg"
                  variant="secondary"
                  className="whitespace-nowrap"
                  onClick={() => setDate(catalogInfo.from)}
                >
                  {t("production.catalog.openFrom").replace("{d}", ddmmyyyy(catalogInfo.from))}
                </Button>
              </div>
            )}
            <ColumnsPicker
              className={`ml-auto${leaderPhone ? " hidden" : ""}`}
              columns={COLS.filter((c) => !absentCols.includes(c.key))
                .map((c) => ({ key: c.key, label: t(c.labelKey), locked: LOCKED_COLS.has(c.key) }))}
              order={colCfg.order}
              hidden={colCfg.hidden}
              onChange={onColsChange}
            />
            {/* «Today first»: the toolbar's actions are ONE ⋮ at every width —
                add, order, yesterday's order, plan changes, Excel. */}
            {dayFirst && !phone && (
              <ActionMenu
                items={posMenu}
                label={`${F.actions}: ${t("production.positions")}`}
                className="!w-[38px] !h-[38px] !border-[var(--border)] !bg-[var(--bg-inner)]"
              />
            )}
          </>
        )}
      >
            <thead>
              <tr>
                {/* The pick column is NOT in the ColumnsPicker: it is a control,
                    not one of the day's facts, so it can never be hidden away
                    from the bar that acts on it. */}
                {canPickRows && (
                  <Th
                    cls="w-9"
                    label={
                      <input
                        type="checkbox"
                        checked={allPicked}
                        disabled={pickableIds.length === 0}
                        onChange={(e) => toggleAllVisible(e.target.checked)}
                        aria-label={t("common.selectAll")}
                        style={{ accentColor: "var(--brand)" }}
                      />
                    }
                  />
                )}
                {visibleCols.map((c) => (
                  <Th key={c.key} label={t(c.labelKey)} k={c.key} sort={sort} onSort={toggleSort}
                    align={c.align} hint={c.hintKey ? t(c.key === "autofill" && data?.sap_line_locks ? "production.col.sourceHintLock" : c.hintKey) : undefined} />
                ))}
              </tr>
            </thead>
            <tbody>
              {loading && Array.from({ length: 8 }).map((_, i) => (
                <tr key={`sk-${i}`}>
                  {Array.from({ length: colCount }).map((_c, j) => (
                    <td key={j} className="px-3 py-2.5"><SkeletonBlock className="h-4 w-full" /></td>
                  ))}
                </tr>
              ))}
              {!loading && viewRows.length === 0 && (
                <tr><td colSpan={colCount} className="px-3 py-8 text-center" style={{ color: "var(--text-4)" }}>
                  {rows.length === 0 ? t("production.noDataForDate")
                    // the switch is what emptied the list: say so, and offer the way out
                    : scopeTest && baseRows.length > 0 ? (
                      <span className="inline-flex flex-wrap items-center justify-center gap-3" style={{ color: "var(--text-3)" }}>
                        {t(`production.day.empty.${posScope}`)}
                        <Button variant="secondary" onClick={() => setPosScope(posScope === "report" ? "today" : "all")}>
                          {t(`production.day.scope.${posScope === "report" ? "today" : "all"}`)}
                        </Button>
                      </span>
                    ) : t("production.noMatch")}
                </td></tr>
              )}
              {!loading && viewRows.map((r, i) => {
                const vyp = rowVyp(r);
                const wc = wcColor(r.work_center);
                // TWO different rights, and they must not share one flag: a
                // brigadir may TICK a row (the measure reaches a selection) but
                // never open the row's action strip, which is Edit / Archive /
                // Delete. Read off one, their checkbox could never show as
                // ticked — `picked` was false whatever the selection held.
                const pickable = canPickRows && r.id != null;
                const selectable = (canSelectRows || nineLayout) && r.id != null;
                const selected = selectable && !nineLayout && catSel === r.id;
                const picked = pickable && pickSet.has(r.id);
                return (
                  <Fragment key={r.id ?? `${r.sap_code}-${r.work_center}-${i}`}>
                  <tr
                    onClick={() => selectRow(r)}
                    className="transition-colors"
                    style={{
                      borderLeft: `2px solid ${r.has_labor ? "transparent" : AMBER}`,
                      background: selected ? "var(--bg-inner)" : picked ? "var(--brand-bg)" : undefined,
                      cursor: selectable ? "pointer" : undefined,
                    }}>
                    {canPickRows && (
                      <td className="px-3 py-2">
                        {r.id != null && (
                          <input
                            type="checkbox"
                            checked={picked}
                            onClick={(e) => e.stopPropagation()}
                            onChange={() => togglePick(r.id)}
                            aria-label={r.sap_code || r.name || String(r.id)}
                            style={{ accentColor: "var(--brand)" }}
                          />
                        )}
                      </td>
                    )}
                    {visibleCols.map((c) => posCell(c.key, r, vyp, wc, i))}
                  </tr>
                  {selected && (
                    <tr ref={stripRef} style={{ background: "var(--bg-inner)" }}>
                      <td colSpan={colCount} className="px-3 py-2" onClick={(e) => e.stopPropagation()}>
                        <div className="flex flex-wrap items-center gap-2">
                          {canEditCatalog ? (
                            <>
                              <ActionBtn icon={Pencil} label={t("production.editRow")} onClick={() => startCatEdit(r)} />
                              <ActionBtn icon={Archive} label={t("production.archiveRow")}
                                onClick={() => setConfirmArch({ ids: [r.id], label: `${r.sap_code || ""}${r.name ? (r.sap_code ? " — " : "") + r.name : ""}` })} />
                              <ActionBtn icon={Trash2} label={t("production.deleteRow")} color="#ef4444" onClick={() => setConfirmDel(r)} />
                            </>
                          ) : (
                            <ActionBtn icon={Pencil} label={t("production.sapGrant.editCode")} onClick={() => startCatEdit(r)} />
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
      </TableCard>

      {/* The ARCHIVE — catalog lines set aside, kept whole and one press from
          coming back. UNDER the table, and only while it holds something, so
          setting a row aside never moves the list above; collapsed by default,
          the head saying how many and how many the day's plan asks for. */}
      {!loading && archived.length > 0 && (
        <TableCard
          className="mb-4"
          collapsed={!archOpen}
          head={
            <button type="button" className="block w-full text-left" aria-expanded={archOpen}
                    onClick={() => setArchOpen((o) => !o)}>
              <SectionHead icon={Archive} title={t("production.archive.card")} right={
                <span className="flex items-center gap-2 text-[11px] tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>
                  {archWithPlan > 0 && (
                    <span className="font-semibold" style={{ color: "var(--brand-text)" }}>
                      {t("production.archive.withPlan").replace("{n}", String(archWithPlan))}
                    </span>
                  )}
                  {archWaiting.length > 0 && (
                    <span>{t("production.archive.count").replace("{n}", String(archWaiting.length))}</span>
                  )}
                  {archOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </span>
              } />
            </button>
          }
          footer={
            <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-3)" }}>
              {t("production.archive.hint")}
            </p>
          }
        >
          <thead>
            <tr>
              <Th label={t("production.col.sapCode")} />
              <Th label={t("production.col.name")} />
              <Th label={t("production.col.labor")} align="center" />
              <Th label={t("production.col.wc")} align="center" />
              <Th label={t("production.archive.colPlan")} align="center" hint={t("production.archive.planHint")} />
              <Th label={t("production.archive.colWhen")} />
              {canEditCatalog && <Th label="" cls="w-px" />}
            </tr>
          </thead>
          <tbody>
            {archived.map((r) => {
              const c = wcColor(r.work_center);
              const who = r.archived_by ? tl(r.archived_by) : "";
              return (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-mono">{r.sap_code || "—"}</td>
                  <td className="px-3 py-2 max-w-[320px]" title={r.name || undefined}>
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className="truncate">{r.name || "—"}</span>
                      {r.twin_live && (
                        <span className="flex-shrink-0 text-[11px] px-1.5 py-0.5 rounded whitespace-nowrap"
                          style={{ background: "var(--bg-inner)", color: "var(--text-3)", border: "1px solid var(--border)" }}>
                          {t("production.archive.joined")}
                        </span>
                      )}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-center tabular-nums">{fmt(r.labor_time, 2)}</td>
                  <td className="px-3 py-2 text-center">
                    <span className="inline-flex items-center gap-1">
                      <span className="font-mono text-[11px] px-1.5 py-0.5 rounded"
                        style={{ background: hexToRgba(c, 0.14), color: c, border: `1px solid ${hexToRgba(c, 0.28)}` }}>{r.work_center}</span>
                      {r.wc_group && <GroupBadge group={r.wc_group} />}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-center tabular-nums">
                    {r.plan_qty > 0
                      ? <b style={{ color: "var(--brand-text)" }}>{fmt(r.plan_qty, 0)}</b>
                      : <span style={{ color: "var(--text-4)" }}>—</span>}
                  </td>
                  <td className="px-3 py-2" style={{ color: "var(--text-2)" }}
                      title={r.archived_at ? new Date(r.archived_at).toLocaleString() : undefined}>
                    {r.archived_from
                      ? t("production.archive.since").replace("{d}", ddmmyyyy(r.archived_from)) + (who ? ` · ${who}` : "")
                      : "—"}
                  </td>
                  {canEditCatalog && (
                    <td className="px-3 py-1.5 text-right">
                      {!r.twin_live && <Button size="sm" variant="success" tint icon={<ArchiveRestore size={13} />}
                        loading={archiveCatalog.isPending && archiveCatalog.variables?.ids?.includes(r.id)}
                        disabled={archiveCatalog.isPending}
                        onClick={() => archiveCatalog.mutate({ ids: [r.id], archived: false })}>
                        {t("production.archive.restore")}
                      </Button>}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </TableCard>
      )}

      {/* Bulk bar — a LAYER over the page, never a row inside the table: it has
          to stay reachable while the operator scrolls the catalog picking rows. */}
      {canPickRows && catPick.length > 0 && (
        <div
          className="flex items-center gap-2 flex-wrap px-3 py-2.5 rounded-t-2xl"
          style={{
            position: "sticky",
            bottom: 0,
            zIndex: 20,
            background: "var(--bg-card)",
            borderTop: "1px solid var(--border-md)",
            boxShadow: "0 -8px 24px rgba(0,0,0,0.18)",
            paddingBottom: "calc(0.625rem + var(--tg-safe-bottom, 0px))",
          }}
        >
          <span className="text-xs font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>
            {t("production.bulk.selected").replace("{n}", String(catPick.length))}
          </span>
          {pickHidden > 0 && (
            <span className="text-[11px] leading-snug" style={{ color: "#eab308" }}>
              {t("production.bulk.hidden").replace("{n}", String(pickHidden))}
            </span>
          )}
          <div className="flex items-center gap-2 ml-auto flex-wrap">
            {canEditCatalog && (
              <>
                <Button size="lg" icon={<Pencil size={14} />} onClick={openBulk}>
                  {t("production.bulk.edit").replace("{n}", String(catPick.length))}
                </Button>
                <Button size="lg" variant="secondary" icon={<Archive size={14} />}
                        onClick={() => setConfirmArch({ ids: [...catPick], label: null })}>
                  {t("production.bulk.archive").replace("{n}", String(catPick.length))}
                </Button>
              </>
            )}
            {/* The brigadir's half of the bar: the ONE field they keep, set on
                every picked line at once. Not offered beside the full bulk
                editor — that one already carries the measure, and two controls
                writing one field in one bar is a choice nobody has to make.
                A BUTTON and not the picker itself: this bar's job is to name
                the action, and a select with nothing chosen wears placeholder
                ink (`--text-4`), which on the one control in a bar reads as
                disabled. The picker belongs in the form behind it, where an
                unanswered field is exactly what that ink means. */}
            {!canEditCatalog && canEditUom && (
              <Button size="lg" icon={<Scale size={14} />}
                      onClick={() => setUomBulk({ uom: "" })}>
                {t("production.uom.setMany")}
              </Button>
            )}
            <Button size="lg" variant="ghost" onClick={() => setCatPick([])}
                    title={t("filter.clear")} aria-label={t("filter.clear")}
                    icon={<X size={14} />} />
          </div>
        </div>
      )}

      {/* The brigadir's bulk measure — one field, every picked line. The
          admin's own bulk editor already carries it, so this modal exists for
          the audience that has no other way in. */}
      {uomBulk && (
        <Modal
          onClose={() => setUomBulk(null)}
          // The TITLE names the act and the field below names the value — a
          // card headed with the same words as its only label says one thing
          // twice and the act nowhere.
          title={t("production.uom.setMany")}
          subtitle={t("production.bulk.scope").replace("{n}", String(catPick.length))}
          icon={<Scale size={16} style={{ color: "var(--brand-text)" }} />}
          dismissable={!uomCatalog.isPending}
          footer={
            <>
              <Button variant="secondary" onClick={() => setUomBulk(null)}>
                {t("production.cancelEdit")}
              </Button>
              <Button icon={<Save size={14} />} loading={uomCatalog.isPending}
                      // "" is «nothing picked yet», so the Save stays shut
                      // until the reader has answered — a bulk that reaches
                      // 500 lines must not be one mis-tap away.
                      disabled={!uomBulk.uom || catPick.length === 0}
                      onClick={() => uomCatalog.mutate(
                        { ids: [...catPick],
                          uom: uomBulk.uom === UOM_CLEAR ? "" : uomBulk.uom },
                        { onSuccess: () => { setUomBulk(null); setCatPick([]); } })}>
                {t("production.bulk.apply").replace("{n}", String(catPick.length))}
              </Button>
            </>
          }
        >
          <Field label={t("production.uom.label")} hint={t("production.uom.bulkHint")}>
            <StyledSelect
              value={uomBulk.uom}
              onChange={(v) => setUomBulk({ uom: v })}
              placeholder={t("production.uom.setMany")}
              options={[
                { value: UOM_CLEAR, label: t("production.uom.clear") },
                ...uomOpts.map((u) => ({ value: u, label: uomLabel(t, u) })),
              ]}
              ariaLabel={t("production.uom.label")}
            />
          </Field>
          {/* A catalog edit counts from the shift in progress, and this is one. */}
          {catalogFromHint && (
            <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-3)" }}>
              {catalogFromHint}
            </p>
          )}
        </Modal>
      )}

      {/* bulk catalog edit (admin) — one value onto every picked line */}
      {bulkDraft && (
        <Modal
          onClose={() => setBulkDraft(null)}
          title={t("production.bulk.title")}
          subtitle={t("production.bulk.scope").replace("{n}", String(catPick.length))}
          icon={<Layers size={16} style={{ color: "var(--brand-text)" }} />}
          dismissable={!bulkCatalog.isPending}
          footer={
            <>
              <Button variant="secondary" onClick={() => setBulkDraft(null)}>
                {t("production.cancelEdit")}
              </Button>
              <Button icon={<Save size={14} />} loading={bulkCatalog.isPending}
                      disabled={!canSaveBulk} onClick={saveBulk}>
                {t("production.bulk.apply").replace("{n}", String(catPick.length))}
              </Button>
            </>
          }
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("production.col.wc")} hint={t("production.bulk.blankKeeps")}>
              <ModalInput
                value={bulkDraft.work_center}
                onChange={(v) => setBulkDraft((d) => ({ ...d, work_center: v }))}
                placeholder={t("production.bulk.unchanged")}
                className="font-mono"
              />
            </Field>
            <Field
              label={t("production.col.labor")}
              hint={t("production.bulk.blankKeeps")}
              error={bulkLaborBad ? t("production.bulk.laborBad") : undefined}
            >
              <ModalInput
                type="text"
                value={bulkDraft.labor_time}
                onChange={(v) => setBulkDraft((d) => ({ ...d, labor_time: v }))}
                placeholder={t("production.bulk.unchanged")}
                className="tabular-nums"
              />
            </Field>
          </div>
          {!typedOnly && (
          <Field label={t("production.autofill.label")} hint={t("production.bulk.autofillHint")}>
            <SegmentedToggle
              fill
              value={bulkAuto}
              onChange={(v) => setBulkDraft((d) => ({ ...d, auto_fill: v }))}
              options={[["keep", t("production.bulk.unchanged")],
                        ["sap", t("production.autofill.sap")],
                        ["manual", t("production.autofill.manual")]]}
              ariaLabel={t("production.autofill.label")}
            />
          </Field>
          )}
          {/* Reaches every picked line, coded or not: what a position is
              counted in has nothing to do with the SAP file. This is the fast
              way to fill a 99-SKU catalog in — tick the tortes, pick «dona». */}
          {uomOpts.length > 0 && (
            <Field label={t("production.uom.label")} hint={t("production.uom.bulkHint")}>
              <StyledSelect
                value={bulkUom}
                onChange={(v) => setBulkDraft((d) => ({ ...d, uom: v }))}
                options={[
                  { value: "keep", label: t("production.bulk.unchanged") },
                  { value: "", label: t("production.uom.clear") },
                  ...uomOpts.map((u) => ({ value: u, label: uomLabel(t, u) })),
                ]}
              />
            </Field>
          )}
          {/* Offered only on a unit that has groups — elsewhere it would be a
              control whose every answer is «no group». */}
          {hasGroups && (
            <Field label={t("production.col.group")} hint={bulkLetters.length
              ? t("production.group.bulkHint")
              : <>{t("production.group.bulkHint")}<span className="block mt-0.5">{t("production.group.bulkNoCommon")}</span></>}>
              <StyledSelect
                value={bulkGroup}
                onChange={(v) => setBulkDraft((d) => ({ ...d, wc_group: v }))}
                options={[
                  { value: "keep", label: t("production.bulk.unchanged") },
                  { value: "", label: t("production.group.clear") },
                  ...bulkLetters.map((g) => ({
                    value: g,
                    label: <span className="inline-flex items-center gap-1.5"><GroupBadge group={g} /></span>,
                    title: g,
                  })),
                ]}
              />
            </Field>
          )}
          {/* SAP код and Наименование are missing on purpose, and the reader is
              told why rather than left to wonder where they went. */}
          <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-3)" }}>
            {t("production.bulk.hint")}
          </p>
          {catalogFromHint && (
            <p className="text-[11px] leading-relaxed mt-2" style={{ color: "var(--text-3)" }}>{catalogFromHint}</p>
          )}
        </Modal>
      )}

      {/* staffing pin (admin) — O.soni / штатка for ONE work center on ONE date */}
      {wcEdit && (
        <Modal
          onClose={() => setWcEdit(null)}
          title={t("production.wcEditTitle")}
          subtitle={`${wcEdit.work_center} · ${ddmmyyyy(date)}`}
          icon={<Users size={16} style={{ color: "var(--brand-text)" }} />}
          dismissable={!wcOverride.isPending && !wcSaving}
          footer={
            <>
              <Button variant="secondary" onClick={() => setWcEdit(null)} disabled={wcSaving}>{t("production.cancelEdit")}</Button>
              <Button icon={<Save size={14} />} loading={wcOverride.isPending || wcSaving} onClick={saveWcEdit}>{t("production.save")}</Button>
            </>
          }
        >
          {typesPerGroup(wcEdit) ? (<>
            {/* A grouped centre: one «Кол-во» per group (each named by its letter
                and the code of the cell carrying it) and the centre's own штатка.
                There is no centre «Кол-во» box — that number is their sum. */}
            <div className="grid grid-cols-2 gap-3">
              {wcEdit.groups.map((g) => (
                <Field key={g.group} alignTop label={
                  <span className="inline-flex items-center gap-1.5">
                    {t("production.oSoni")}
                    <GroupBadge group={g.group} tone={g.orphan ? "warn" : "neutral"} title={groupTitle(t, g, tl)} />
                    {g.cell?.verifix_code && <span className="font-mono normal-case">{g.cell.verifix_code}</span>}
                  </span>
                }>
                  {g.orphan || isLocked(wcEdit) ? (
                    // No cell carries this letter — nothing to count, and the
                    // backend refuses a new pin — or no plan at this work centre
                    // today. Either way: show what is stored, read-only.
                    <div
                      className="w-full rounded-lg px-3 py-2 text-sm tabular-nums"
                      title={t(g.orphan ? "production.group.orphanLocked" : "production.pinOnlyHint")}
                      style={{
                        background: "var(--bg-inner)", border: "1px solid var(--border)",
                        color: g.people_overridden ? "var(--brand-text)" : "var(--text-3)",
                      }}
                    >
                      {fmt(g.people, 1)}
                    </div>
                  ) : (
                    <ModalInput
                      type="number"
                      value={wcDraft.groups?.[g.group] ?? ""}
                      onChange={(v) => setWcDraft((d) => ({ ...d, groups: { ...(d.groups || {}), [g.group]: v } }))}
                      placeholder={fmt(null, 0)}
                      className="tabular-nums"
                    />
                  )}
                </Field>
              ))}
            </div>
            <Field label={t("production.shtatka")}>
              <ModalInput
                type="number"
                value={wcDraft.shtatka}
                onChange={(v) => setWcDraft((d) => ({ ...d, shtatka: v }))}
                placeholder={fmt(wcEdit.shtatka_cfg, 0)}
                className="tabular-nums"
              />
            </Field>
            {wcEdit.people_whole != null && !wcEdit.groups.some((g) => g.people_overridden) && (
              <p className="text-[11px] leading-relaxed" style={{ color: "#a16207" }}>
                {t("production.group.wholeTyped").replace("{codes}", wcEdit.work_center)}
              </p>
            )}
            <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-3)" }}>
              {t("production.group.wcEditHint")} {t("production.wcEditHint")}
            </p>
          </>) : (<>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("production.oSoni")}>
              {isLocked(wcEdit) ? (
                // No plan at this work centre today: nothing is typed here and
                // nothing is counted. Read-only, the orphan field's own shape —
                // what is stored, struck through, so an admin can see the number
                // the загрузка now ignores. It is cleared from the «Bugungi
                // fakt» tab, where the row carries its own ✕.
                <div
                  className="w-full rounded-lg px-3 py-2 text-sm tabular-nums line-through"
                  title={t("production.pinOnlyHint")}
                  style={{ background: "var(--bg-inner)", border: "1px solid var(--border)",
                           color: "var(--text-3)" }}
                >
                  {fmt(lockedPin(wcEdit), 0)}
                </div>
              ) : (
              <ModalInput
                type="number"
                value={wcDraft.people}
                onChange={(v) => setWcDraft((d) => ({ ...d, people: v }))}
                /* «—», not the formula: an empty box counts as nothing here —
                   see the «Кол-во» placeholder on the «Количество людей» tab */
                placeholder={fmt(null, 0)}
                className="tabular-nums"
              />
              )}
            </Field>
            <Field label={t("production.shtatka")}>
              <ModalInput
                type="number"
                value={wcDraft.shtatka}
                onChange={(v) => setWcDraft((d) => ({ ...d, shtatka: v }))}
                placeholder={fmt(wcEdit.shtatka_cfg, 0)}
                className="tabular-nums"
              />
            </Field>
          </div>
          {/* A centre lettered by ORPHANS alone is typed whole, above; its letters
              stay visible and display-only — no cell carries them, so there is
              nothing to type under them (`typesPerGroup`). */}
          {isGrouped(wcEdit) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {wcEdit.groups.map((g) => (
                <GroupBadge key={g.group} group={g.group} tone={g.orphan ? "warn" : "neutral"} title={groupTitle(t, g, tl)} />
              ))}
            </div>
          )}
          <p className="text-[11px] leading-relaxed" style={{ color: "var(--text-3)" }}>
            {t("production.wcEditHint")}
          </p>
          </>)}
        </Modal>
      )}

      {/* everything about one product — what the nine-column table left out */}
      {posRow && (() => {
        const r = posRow, at = viewRows.indexOf(r);
        const g = r.wc_group ? groupOf[gKey(r.work_center, r.wc_group)] : null;
        const color = wcColor(r.work_center);
        const req = reqShown(r);
        const label = `${r.sap_code || ""}${r.name ? (r.sap_code ? " — " : "") + r.name : ""}`;
        return (
          <PositionModal row={r} seed={posSeed(r)} fmt={fmt} fresh={dayFirst} closed={!dayOpen}
            containers={!containerRole ? []
              : CONTAINERS.map((c) => ({ key: c.field, label: t(`production.cont.${c.id}`) }))}
            countOf={(plan, cap) => containerCount({ plan_qty: plan, cap }, "cap")}
            can={{ plan: dayOpen && !r.sap_locked && !isPlaceholderData, fact: dayOpen && !isPlaceholderData,
                   caps: canEditCaps, catalog: canEditCatalog,
                   sap: canEditCatalog || canEditSap, uom: canEditCatalog || canEditUom }}
            sap={{ reached: sapReached, plan: r.sap_plan_qty, fact: r.sap_actual_qty }}
            source={absentCols.includes("autofill") ? null : sourceToggle(r, "min-w-0")}
            change={planAsk && r.sap_locked && r.line_key && (dayOpen || req)
              ? <PlanRequestButton row={r} req={req} onOpen={openReq} ask={t("production.planReq.title")} /> : null}
            chip={r.work_center && (
              <span className="inline-flex items-center gap-1">
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded" title={wcTitle(r.work_center)}
                  style={{ background: hexToRgba(color, 0.14), color, border: `1px solid ${hexToRgba(color, 0.28)}` }}>{r.work_center}</span>
                {r.wc_group && <GroupBadge group={r.wc_group} tone={g?.orphan ? "warn" : "neutral"} title={g ? groupTitle(t, g, tl) : r.wc_group} />}
              </span>
            )}
            planTitle={r.plan_approved ? t("production.planReq.changed").replace("{sap}", fmt(r.sap_plan_file, 2))
              : r.sap_locked ? t("production.qty.sapLocked") : undefined}
            dayLabel={ddmmyyyy(date)}
            // …said only to somebody who may change one of the line's fields
            catalogNote={!catalogInfo?.from
              || !(canEditCatalogRole || canEditUomRole || containerRole || sapGrant) ? "" : catalogEditable
              ? t("production.catalog.fromDay").replace("{d}", ddmmyyyy(catalogInfo.from))
              : t("production.catalog.pastDay").replace("{d}", ddmmyyyy(catalogInfo.from))}
            moveWc={(d, v) => moveWc(r, d, v)}
            wcOptsFor={wcPickOpts}
            groupOptsFor={(wc) => groupOptsFor(wc, sameWc(wc, r.work_center) ? [r.wc_group] : [])}
            showUom={!absentCols.includes("uom")}
            uomOpts={[{ value: "", label: t("production.uom.none") }, ...uomOpts.map((u) => ({ value: u, label: uomLabel(t, u) }))]}
            uomLabel={(u) => uomLabel(t, u)}
            at={at} count={viewRows.length}
            onStep={(by) => { const next = viewRows[at + by]; if (next?.id != null) setPosId(next.id); }}
            onSave={(d, changed) => savePosition(r, d, changed)}
            onArchive={() => setConfirmArch({ ids: [r.id], label })}
            onDelete={() => setConfirmDel(r)}
            onClose={() => setPosId(null)} />
        );
      })()}

      {/* catalog line edit (admin) — SAP код / Наименование / Труд. / Команда */}
      {editRow && (
        <Modal
          onClose={() => setEditRow(null)}
          title={t(sapGrant ? "production.sapGrant.editTitle" : "production.editTitle")}
          subtitle={editRow.name}
          icon={<Pencil size={16} style={{ color: "var(--brand-text)" }} />}
          dismissable={!catalog.isPending}
          footer={
            <>
              <Button variant="secondary" onClick={() => setEditRow(null)}>{t("production.cancelEdit")}</Button>
              <Button icon={<Save size={14} />} loading={catalog.isPending} onClick={saveCatEdit}>{t("production.save")}</Button>
            </>
          }
        >
          {/* The line's own letter is offered only while the draft's Команда is
              still the line's own — elsewhere it names a group nobody there has. */}
          <CatalogFields draft={catDraft} setDraft={setCatField}
            mode={sapGrant ? "sap" : "full"} line={editRow}
            uomOpts={uomOpts} sapSwitch={!typedOnly}
            wcOpts={wcPickOpts(catDraft.work_center)}
            groupOpts={groupOptsFor(catDraft.work_center,
              sameWc(catDraft.work_center, editRow.work_center) ? [editRow.wc_group] : [])} />
          {catalogFromHint && (
            <p className="text-[11px] leading-relaxed mt-3" style={{ color: "var(--text-3)" }}>{catalogFromHint}</p>
          )}
        </Modal>
      )}

      {/* catalog line create (admin) — new position, same four fields */}
      {createOpen && (
        <Modal
          onClose={() => setCreateOpen(false)}
          title={t("production.createTitle")}
          icon={<Plus size={16} style={{ color: "var(--brand-text)" }} />}
          dismissable={!createCatalog.isPending}
          footer={
            <>
              <Button variant="secondary" onClick={() => setCreateOpen(false)}>{t("production.cancelEdit")}</Button>
              <Button icon={<Save size={14} />} loading={createCatalog.isPending} disabled={!canSubmitCreate} onClick={saveCatCreate}>{t("production.save")}</Button>
            </>
          }
        >
          <CatalogFields draft={catDraft} setDraft={setCatField}
            mode={sapGrant ? "create" : "full"}
            uomOpts={uomOpts} sapSwitch={!typedOnly}
            wcOpts={wcPickOpts(catDraft.work_center)}
            groupOpts={groupOptsFor(catDraft.work_center)} />
          {catalogFromHint && (
            <p className="text-[11px] leading-relaxed mt-3" style={{ color: "var(--text-3)" }}>{catalogFromHint}</p>
          )}
        </Modal>
      )}

      {/* catalog line delete (admin) — «are you sure» before a hard delete */}
      <PriorityOrderModal
        open={orderOpen}
        onClose={() => setOrderOpen(false)}
        rows={rows}
        initialTeam={wcSel.length === 1 ? (String(wcSel[0]).includes("|") ? String(wcSel[0]).trim().toUpperCase() : `${String(wcSel[0]).trim().toUpperCase()}|`) : null}
        teamLabel={(wc, g) => (g ? wcGroupLabel(wc, g) : wcLabel(wc))}
        onSave={(body) => priorityTeam.mutate(body)}
        saving={priorityTeam.isPending}
        t={t} fmt={fmt} tx={tx}
      />
      {reqRow && (
        <PlanRequestModal zIndex={60} row={reqRow} requests={reqsOf.get(reqLineKey(reqRow)) ?? []} open={dayOpen}
          ask={(body) => { setReqErr(null); reqAsk.mutate(body); }} asking={reqAsk.isPending}
          act={reqAction} undo={reqQ.data?.can_undo} judge={reqQ.data?.can_decide} busy={reqBusy} error={reqErr} onClose={() => setReqRow(null)} />
      )}
      <ConfirmDialog
        open={!!sapAsk}
        onCancel={() => { setSapAsk(null); setSapErr(null); }}
        onConfirm={() => {
          if (!sapAsk) return;
          setSapErr(null);
          const r = sapAsk.row;
          sapLineM.mutate({ sap_code: r.qty_key ?? r.sap_code, work_center: r.work_center,
                            line_key: r.line_key, on: sapAsk.on });
        }}
        title={t(sapAsk?.on ? "production.autofill.toSapTitle" : "production.autofill.toManualTitle")}
        message={sapAsk
          ? `${sapAsk.row.sap_code} — ${tx(sapAsk.row.name)}. ${t(data?.sap_line_locks && (!data?.sap_line_lock_wcs
                || data.sap_line_lock_wcs.includes(sapAsk.row.work_center))
              ? (sapAsk.on ? "production.autofill.toSapConfirmLock" : "production.autofill.toManualConfirmLock")
              : (sapAsk.on ? "production.autofill.toSapConfirm" : "production.autofill.toManualConfirm"))}`
          : ""}
        confirmLabel={t(sapAsk?.on ? "production.autofill.toSapGo" : "production.autofill.toManualGo")}
        cancelLabel={t("production.cancelEdit")}
        error={sapErr}
        loading={sapLineM.isPending}
      />
      <ConfirmDialog
        open={copyAsk}
        onCancel={() => { setCopyAsk(false); setCopyErr(null); }}
        onConfirm={() => { setCopyErr(null); priorityCopy.mutate(); }}
        title={t("production.priority.copyTitle")}
        message={t("production.priority.copyConfirm")}
        confirmLabel={t("production.priority.copy")}
        cancelLabel={t("production.cancelEdit")}
        error={copyErr}
        loading={priorityCopy.isPending}
      />
      <ConfirmDialog
        open={!!confirmArch}
        onCancel={() => { setConfirmArch(null); setArchErr(""); }}
        onConfirm={() => {
          if (!confirmArch) return;
          setArchErr("");
          archiveCatalog.mutate({ ids: confirmArch.ids, archived: true },
                                { onError: (e) => setArchErr(writeErr(e)) });
        }}
        title={confirmArch?.label != null
          ? t("production.archive.title")
          : t("production.archive.titleN").replace("{n}", String(confirmArch?.ids?.length ?? 0))}
        message={confirmArch
          ? `${confirmArch.label ? confirmArch.label + ". " : ""}${t("production.archive.confirm")}${catalogFromHint ? " " + catalogFromHint : ""}`
          : ""}
        confirmLabel={t("production.archive.go")}
        cancelLabel={t("production.cancelEdit")}
        error={archErr || null}
        loading={archiveCatalog.isPending}
      />
      <ConfirmDialog
        open={!!confirmDel}
        onCancel={() => { setConfirmDel(null); setDelErr(""); }}
        onConfirm={() => { if (confirmDel) { setDelErr(""); deleteCatalog.mutate(confirmDel.id); } }}
        title={t("production.deleteTitle")}
        message={confirmDel ? `${confirmDel.sap_code}${confirmDel.name ? " — " + confirmDel.name : ""}. ${t("production.deleteConfirm")}${catalogFromHint ? " " + catalogFromHint : ""}` : ""}
        confirmLabel={t("production.deleteRow")}
        cancelLabel={t("production.cancelEdit")}
        tone="danger"
        error={delErr || null}
        loading={deleteCatalog.isPending}
      />

      {/* re-open the day — same wording as /idle-cell, because it is the same act */}
      <ConfirmDialog
        open={reopen}
        title={t("production.reopenTitle")}
        message={t("staff.apprReopenConfirm")}
        confirmLabel={t("production.reopenDay")}
        loading={reopenMut.isPending}
        error={reopenErr || null}
        onCancel={() => { setReopen(false); setReopenErr(""); }}
        onConfirm={() => reopenMut.mutate()}
      />
      </>)}
      </>)}
    </Layout>
  );
}
