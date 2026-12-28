// «Uskunalar» (/equipment) — the plant's equipment register, an app of
// «Avtomatizatsiya». Page key `equipment` (admins + personal grants; the API is
// require_page("equipment") on every route). A plain table kept by hand: add,
// edit, delete. Every row is one line; search, a department and a condition
// filter, sorting and paging all run on the rows the server returned (a few
// hundred). Columns are shown / hidden / reordered with `ColumnsPicker`, saved
// per profile (/api/ui-prefs/equipment_cols). «Mas'ul shaxs» is PICKED from the
// Verifix directory (`ResponsibleField`), never typed. A row whose «Mas'ul
// yacheyka» names a platform cell is LINKED (2026-12-02): its brigadir and
// leader are that cell's today, as the server reads them (`cells`,
// `cell_brigadir`, `cell_leader`), and the typed ones step aside. Both columns
// print a person SHORT — «A. Masuda» (`shortPerson`), whole on hover — behind
// their avatar (2026-12-03): the initials paint with the table, the photo
// follows once `/api/profiles/photo-versions` answers (one small read, the
// one every avatar shares — `usePhotoVersions`), and only for the rows on screen. A name
// opens the person's «Xodim kartasi» (`PersonLink`). «Bo'lim» (department) is
// the linked cell's BO'LIM on the platform where it has one (2026-12-03 —
// `cell_bolims`, printed the /cells way by `bolimLine`), else the typed text;
// the filter, the search and the sort read what the column prints.
//
// Four cards head the page (2026-12-05, `Cards`): the total with the three
// biggest departments, the condition letters as ONE split bar, then the two
// gaps — no one responsible (no brigadir, leader, cell or «Mas'ul shaxs», the
// linked cell's people counted) and no INV code or serial. Counted over the
// whole register, never the filtered rows (the /cells cards' rule). A gap card
// is ONE button opening exactly its rows (`showOnly`: every other filter and
// the search cleared), and a letter in the condition legend does the same; the
// pick stands as a chip of the «Kamchilik» / «Holati» filter. The letters wear
// one neutral ramp, never a traffic light — what A · B · C mean is not stated.
//
// «Excel» (2026-12-19) exports the table as it stands: the picker's columns in
// their order, every row the search and the filters leave in the sort's order
// (all pages, not one), each cell as the screen prints it (`exportCell`) — a
// brigadir or leader whole where the screen shortens it. The server only lays
// it out (`services/table_mirror.py`); the active filters head the file.
//
// «Ro'yxat · Tarix» (2026-12-21): the page's second view is the register's
// history (`EquipmentHistory`), kept in the URL (`?v=history`, `&m=<id>` for
// one machine — a row's ⋮ «Tarix» opens it there). On «Ro'yxat» the same `m`
// narrows the table to that one machine — where the header search opens a
// machine (2026-12-23): a chip that clears it, the other filters let go.
//
// A click on a row opens the machine's WINDOW (2026-12-28, `EquipmentDetails`
// — the product window of «Zagruzka fayli», for a machine): every field
// whatever the columns picker hides, its cell's people, each shift's person
// and round windows, ‹ n / N › over the rows listed. It reads; «Tahrirlash»
// opens the ONE form over it. A name is the row's button for the keyboard,
// and a drag that selected text (an INV code being copied) opens nothing.
import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Hammer, Plus, Pencil, Trash2, AlertTriangle, RotateCw, Building2, Gauge, Boxes, UserX, ScanBarcode, ListX, Camera, Clock, FileSpreadsheet, History } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import EquipmentHistory from "./EquipmentHistory";
import EquipmentDetails from "./EquipmentDetails";
import { CAP, useCapabilities } from "../hooks/useCapabilities";
import Layout from "../components/layout/Layout";
import TableCard, { Th } from "../components/ui/DataTable";
import Pagination from "../components/ui/Pagination";
import SearchInput from "../components/ui/SearchInput";
import { FilterPanel, PickFilter } from "../components/ui/ColumnFilter";
import ActionMenu from "../components/ui/ActionMenu";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import EmptyState from "../components/ui/EmptyState";
import FormField from "../components/ui/FormField";
import Modal from "../components/ui/Modal";
import Button from "../components/ui/Button";
import StyledSelect from "../components/ui/StyledSelect";
import ColumnsPicker from "../components/ui/ColumnsPicker";
import { PersonLink } from "../components/people/peopleUtil";
import ProfileAvatar, { usePhotoVersions } from "../components/ui/ProfileAvatar";
import { shortPerson } from "../utils/personName";
import CellLink from "../components/ui/CellLink";
import { useLang } from "../context/LangContext";
import { bolimLine } from "../utils/bolim";
import { useTranslit } from "../utils/transliterate";
import { SkeletonBlock } from "../components/ui/Skeleton";
import KPICard from "../components/ui/KPICard";
import { Meter, SplitBar, SplitLegend, FigureList } from "../components/ui/Meter";
import { FOLD_COLOR } from "../utils/chartPalette";
import { useToast } from "../components/ui/Toast";
import api from "../utils/api";
import { exportXlsx } from "../utils/exportXlsx";
import { useET, fill } from "./equipmentText";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import { useEcT } from "./equipmentClean/ecText";
import { RoundTimesFields } from "./equipmentClean/RoundTimes";
import { joinTimes, splitTimes } from "./equipmentClean/roundWindows";

const PAGE_SIZE = 50;
const NUM = new Intl.NumberFormat("ru-RU");
// the file's «exported at» line — the plant's wall clock, whatever the device's
const STAMP = new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
// a column's alignment in the Excel file — the screen's own
const EXPORT_ALIGN = { no: "right", status: "center" };
// «Mas'ul shaxs» is the 1-smena person; the 2-smena one and each shift's
// round windows came with «Uskunalar tozaligi»'s shifts (2026-12-09).
const EMPTY = { name_real: "", name_doc: "", serial: "", status: "", inv_code: "", department: "", brigadir: "", leader: "", cell_code: "", responsible: "", responsible_id: "", responsible2: "", responsible2_id: "", times1: "", times2: "" };
const FIELD_KEYS = Object.keys(EMPTY);
// What the search box reads — never a Verifix id or a clock.
const SEARCH_KEYS = FIELD_KEYS.filter((k) => !["responsible_id", "responsible2_id", "times1", "times2"].includes(k));
// The table's columns in their default order (the ⋮ is always last and not
// among them). «Uskuna nomi (Doc)» is the locked identity column: 4 seeded rows
// lack it against 103 without the Real name.
const COL_KEYS = ["no", "name_real", "name_doc", "serial", "status", "inv_code", "department", "brigadir", "leader", "cell_code", "responsible", "responsible2"];
const LOCKED = new Set(["name_doc"]);
const COL_LABEL = { no: "colNo", name_real: "colReal", name_doc: "colDoc", serial: "colSerial", status: "colStatus", inv_code: "colInv", department: "colDept", brigadir: "colBrig", leader: "colLeader", cell_code: "colCell", responsible: "colResp1", responsible2: "colResp2" };
const COL_PREF_KEY = "equipment_cols";
const MORE = "__more__";       // the «more matches» line of the person picker
const TYPED = "__typed__";     // a «Mas'ul shaxs» typed by hand before the picker
const workPlace = (w) => [w?.job, w?.code || w?.unit].filter(Boolean).join(" · ");
const GRADES = ["a", "b", "c"];
const inputCls = "w-full rounded-xl px-3 py-2 text-sm outline-none";
const inputStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };

const fold = (s) => String(s ?? "").toLowerCase();
const nameOf = (r) => r.name_real || r.name_doc || `#${r.id}`;
// What the row's brigadir / leader columns print: the linked cell's, else the typed text.
const isLinked = (r) => !!r.cells?.length;
const shownOf = (r, k) => (isLinked(r) ? (k === "brigadir" ? r.cell_brigadir : r.cell_leader) || "" : r[k]);
// The people a row's brigadir / leader column draws: the linked cell's, each
// with a profile key (its face) and a Verifix id (their card), else the typed
// text, name by name — no key, no id (the card is then found by the name).
const peopleOf = (r, k) => (isLinked(r)
  ? (k === "brigadir" ? r.cell_brigadirs : r.cell_leaders) || []
  : String(r[k] || "").split(",").map((n) => n.trim()).filter(Boolean).map((name) => ({ name, key: null })));
const CODE_SPLIT = /[\s,;/]+/;

// The register's gaps — the two gap cards and the «Kamchilik» filter read
// these, so a card's number and the rows it opens are one predicate.
const blank = (v) => !String(v ?? "").trim();
const hasOwner = (r) => !blank(shownOf(r, "brigadir")) || !blank(shownOf(r, "leader")) || !blank(r.cell_code) || !blank(r.responsible);
const GAPS = {
  noOwner: (r) => !hasOwner(r),
  noId: (r) => blank(r.inv_code) || blank(r.serial),
  noInv: (r) => blank(r.inv_code),
  noSerial: (r) => blank(r.serial),
};
const GAP_LABEL = { noOwner: "kpiNoOwner", noId: "kpiNoId", noInv: "gapNoInv", noSerial: "gapNoSerial" };
// «Holati» without a letter — the condition filter's and the legend's fourth pick.
const NO_GRADE = "none";
const gradeOf = (r) => (GRADES.includes(r.status) ? r.status : NO_GRADE);
// The letters' colours: ONE neutral ramp, darkest first — an order, never a
// verdict (what A · B · C mean was never stated); no letter is the slate fold.
const GRADE_COLOR = { a: "#4338ca", b: "#6366f1", c: "#a5b4fc", [NO_GRADE]: FOLD_COLOR };

export default function Equipment() {
  const T = useET();
  const ET = useEcT();   // «Uskunalar tozaligi»'s words for the round times
  const navigate = useNavigate();
  // a machine's setup photos are taken on «Uskunalar tozaligi» · «Sozlash» (2026-12-16)
  const canSetup = useCapabilities().can(CAP.EQUIPMENT_SETUP);
  const { tl, tx } = useTranslit();
  const { t, lang } = useLang();
  const toast = useToast();
  const qc = useQueryClient();

  // ── the view: «Ro'yxat» or «Tarix» (one machine's with `m`) — in the URL ──
  const [params, setParams] = useSearchParams();
  const view = params.get("v") === "history" ? "history" : "list";
  const machine = Number(params.get("m")) || null;
  const dropMachine = () => setParams((p) => { const n = new URLSearchParams(p); n.delete("m"); return n; }, { replace: true });
  const setView = (v, m = null) => setParams((p) => {
    const n = new URLSearchParams(p);
    if (v === "history") n.set("v", "history"); else n.delete("v");
    if (v === "history" && m) n.set("m", String(m)); else n.delete("m");
    return n;
  });

  const listQ = useQuery({
    queryKey: ["equipment"],
    queryFn: () => api.get("/api/admin/equipment").then((r) => r.data),
    placeholderData: keepPreviousData,
  });
  const rows = useMemo(() => listQ.data?.rows || [], [listQ.data]);
  // an Automation Specialist opens the register through «Sozlash» alone and
  // changes a machine's round times, nothing else (2026-12-16, evening)
  const timesOnly = listQ.data?.edit === "times";
  // Whose face is on file — asked beside the list, never before it, so the
  // table paints at once with initials and a photo replaces them as it lands.
  const { data: photoVers } = usePhotoVersions();

  // ── filters, sort, page ────────────────────────────────────────────────────
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("");
  const [grade, setGrade] = useState("");
  const [gap, setGap] = useState("");       // a key of GAPS — what a gap card opened
  const [sort, setSort] = useState({ key: "id", dir: "asc" });
  const [page, setPage] = useState(1);
  const reset = (fn) => (v) => { fn(v); setPage(1); };

  // A machine opened from the header search stands alone: a filter left from
  // before must not hide it.
  useEffect(() => {
    if (!machine) return;
    setQ(""); setDept(""); setGrade(""); setGap(""); setPage(1);
  }, [machine]);

  // ── column visibility / order (per profile, /api/ui-prefs) ────────────────
  const prefQ = useQuery({
    queryKey: ["ui-pref", COL_PREF_KEY],
    queryFn: () => api.get(`/api/ui-prefs/${COL_PREF_KEY}`).then((r) => r.data?.value),
    staleTime: Infinity,
  });
  const [colsLocal, setColsLocal] = useState(null);
  const colCfg = useMemo(() => {
    const saved = colsLocal ?? prefQ.data;
    const savedOrder = Array.isArray(saved?.order) ? saved.order.filter((k) => COL_KEYS.includes(k)) : [];
    const order = [...savedOrder, ...COL_KEYS.filter((k) => !savedOrder.includes(k))];
    const hidden = Array.isArray(saved?.hidden) ? saved.hidden.filter((k) => COL_KEYS.includes(k) && !LOCKED.has(k)) : [];
    return { order, hidden };
  }, [colsLocal, prefQ.data]);
  const saveCols = useMutation({ mutationFn: (value) => api.put(`/api/ui-prefs/${COL_PREF_KEY}`, { value }) });
  const onColsChange = (value) => {
    setColsLocal(value);
    qc.setQueryData(["ui-pref", COL_PREF_KEY], value);
    saveCols.mutate(value);
  };
  const visible = useMemo(() => {
    const hidden = new Set(colCfg.hidden);
    return colCfg.order.filter((k) => !hidden.has(k));
  }, [colCfg]);
  const pickerCols = useMemo(() => COL_KEYS.map((k) => ({ key: k, label: T[COL_LABEL[k]], locked: LOCKED.has(k) })), [T]);
  const nCols = visible.length + 1;   // + the ⋮
  // A sort on a column the reader has just hidden falls back to the list's own order.
  const sortNow = sort.key === "id" || visible.includes(sort.key) ? sort : { key: "id", dir: "asc" };

  // The department each row prints: its linked cell's bo'lim(s) on the platform,
  // else the typed text. `key` is what the filter picks (a bo'lim by id, so a
  // language switch keeps the pick); `label` is the column's text.
  const deptOf = useMemo(() => {
    const m = new Map();
    for (const r of rows) {
      const bs = isLinked(r) ? r.cell_bolims || [] : [];
      m.set(r.id, bs.length
        ? { key: `b:${bs.map((b) => b.id).join(",")}`, label: bs.map((b) => bolimLine(t, tx, lang, b)).join("; ") }
        : { key: r.department ? `t:${r.department}` : "", label: r.department ? tx(r.department) : "" });
    }
    return m;
  }, [rows, t, tx, lang]);
  const deptLabel = (r) => deptOf.get(r.id)?.label || "";
  const depts = useMemo(() => {
    const m = new Map();
    for (const r of rows) { const d = deptOf.get(r.id); if (d?.key && !m.has(d.key)) m.set(d.key, d.label); }
    return [...m].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  }, [rows, deptOf]);
  // The typed departments — the form's suggestions for a row with no bo'lim.
  const typedDepts = useMemo(() => [...new Set(rows.map((r) => r.department).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [rows]);

  const shown = useMemo(() => {
    const deptLabel = (r) => deptOf.get(r.id)?.label || "";
    const n = fold(q).trim();
    const list = rows.filter((r) => (!machine || r.id === machine) &&
      (!dept || deptOf.get(r.id)?.key === dept) && (!grade || gradeOf(r) === grade) && (!gap || GAPS[gap]?.(r)) &&
      (!n || SEARCH_KEYS.some((k) => fold(r[k]).includes(n)) || fold(deptLabel(r)).includes(n) ||
        [r.responsible, shownOf(r, "brigadir"), shownOf(r, "leader")].some((v) => v && (fold(v).includes(n) || fold(tl(v)).includes(n)))));
    const dir = sortNow.dir === "asc" ? 1 : -1;
    const key = sortNow.key;
    const val = (r) => (key === "id" ? r.id
      : fold(key === "brigadir" || key === "leader" ? shownOf(r, key) : key === "department" ? deptLabel(r) : r[key]));
    return list.slice().sort((a, b) => {
      const x = val(a), y = val(b);
      // blanks always last, whichever way the column runs
      if (x === "" && y !== "") return 1;
      if (y === "" && x !== "") return -1;
      return (typeof x === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * dir;
    });
  }, [rows, machine, q, dept, grade, gap, sortNow, tl, deptOf]);

  // The cards' figures — over the WHOLE register, never the filtered rows.
  const stats = useMemo(() => {
    const byDept = new Map();
    const grades = { a: 0, b: 0, c: 0, [NO_GRADE]: 0 };
    const gaps = Object.fromEntries(Object.keys(GAPS).map((k) => [k, 0]));
    let picked = 0;
    for (const r of rows) {
      const d = deptOf.get(r.id);
      if (d?.key) {
        const e = byDept.get(d.key) || { key: d.key, label: d.label, n: 0 };
        e.n += 1;
        byDept.set(d.key, e);
      }
      grades[gradeOf(r)] += 1;
      for (const k in GAPS) if (GAPS[k](r)) gaps[k] += 1;
      if (r.responsible_id) picked += 1;
    }
    const top = [...byDept.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).slice(0, 3);
    return { total: rows.length, depts: byDept.size, top, grades, gaps, picked };
  }, [rows, deptOf]);

  const pageCount = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const at = Math.min(page, pageCount);
  const pageRows = shown.slice((at - 1) * PAGE_SIZE, at * PAGE_SIZE);
  const onSort = (k) => setSort((s) => (s.key === k ? { key: k, dir: s.dir === "asc" ? "desc" : "asc" } : { key: k, dir: "asc" }));
  const filtered = !!machine || !!q || !!dept || !!grade || !!gap;
  const clearAll = () => { if (machine) dropMachine(); setQ(""); setDept(""); setGrade(""); setGap(""); setPage(1); };
  // A card opens exactly the rows it counted: everything else cleared, then its own pick.
  const showOnly = (apply) => { clearAll(); apply(); };
  const gradeLabel = (g) => (g === NO_GRADE ? T.noGrade : fill(T.grade, { g: g.toUpperCase() }));

  const machineRow = machine ? rows.find((r) => r.id === machine) : null;
  const machineName = machineRow ? [nameOf(machineRow), machineRow.inv_code].filter(Boolean).join(" · ") : listQ.isPending ? "…" : `#${machine}`;
  const sections = [
    machine && {
      key: "machine", icon: Hammer, label: T.hMachine, active: true, display: machineName,
      onClear: dropMachine,
      render: ({ close }) => <PickFilter opts={[{ value: "", label: T.hAllMachines }, { value: String(machine), label: machineName }]}
        value={String(machine)} onChange={(v) => { if (!v) dropMachine(); }} close={close} />,
    },
    {
      key: "dept", icon: Building2, label: T.fDept, active: !!dept, display: depts.find((d) => d.value === dept)?.label || "",
      onClear: () => reset(setDept)(""),
      render: ({ close }) => <PickFilter searchable opts={depts} value={dept} onChange={reset(setDept)} close={close} />,
    },
    {
      key: "status", icon: Gauge, label: T.fStatus, active: !!grade, display: grade ? gradeLabel(grade) : "",
      onClear: () => reset(setGrade)(""),
      render: ({ close }) => <PickFilter opts={[...GRADES, NO_GRADE].map((g) => ({ value: g, label: gradeLabel(g) }))} value={grade} onChange={reset(setGrade)} close={close} />,
    },
    {
      key: "gap", icon: ListX, label: T.fGap, active: !!gap, display: gap ? T[GAP_LABEL[gap]] : "",
      onClear: () => reset(setGap)(""),
      render: ({ close }) => <PickFilter opts={Object.keys(GAPS).map((k) => ({ value: k, label: T[GAP_LABEL[k]] }))} value={gap} onChange={reset(setGap)} close={close} />,
    },
  ].filter(Boolean);

  // ── Excel: the table as it stands — the picker's columns, every filtered row ──
  // One cell of the file, by column key: the text the screen prints (a person
  // whole where the screen shortens them), «—» greyed where the screen has one.
  const exportCell = (k, r, i) => {
    const text = (v, extra) => (String(v ?? "").trim() ? { t: String(v), ...extra } : { t: "—", m: true });
    switch (k) {
      case "no": return { v: i + 1, d: 0 };
      case "name_real": return text(r.name_real, { b: true });
      case "status": return text(r.status ? r.status.toUpperCase() : "");
      case "department": return text(deptLabel(r));
      case "brigadir":
      case "leader": return text(peopleOf(r, k).map((p) => tl(p.name)).join(", "));
      case "cell_code": return text(isLinked(r) ? r.cell_code.split(CODE_SPLIT).filter(Boolean).join(", ") : r.cell_code);
      case "responsible":
      case "responsible2": return text(r[k] && r[`${k}_id`] ? tl(r[k]) : r[k]);
      default: return text(r[k]);
    }
  };
  const exportMut = useMutation({
    mutationFn: () => {
      const scope = [q.trim() && fill(T.exportSearch, { q: q.trim() }),
        ...sections.filter((x) => x.active).map((x) => `${x.label}: ${x.display}`)].filter(Boolean);
      return exportXlsx("/api/admin/equipment/export.xlsx", {
        body: {
          title: T.title,
          lines: [
            scope.length ? scope.join(" · ") : T.exportAll,
            `${fill(T.rowsN, { n: NUM.format(shown.length) })} · ${fill(T.exportAt, { d: STAMP.format(new Date()) })}`,
          ],
          cols: visible.map((k) => ({ key: k, label: T[COL_LABEL[k]], align: EXPORT_ALIGN[k] || "left" })),
          rows: shown.map((r, i) => visible.map((k) => exportCell(k, r, i))),
        },
        fallbackName: "uskunalar.xlsx",
      });
    },
    onSuccess: (via) => toast.success(via === "download" ? T.excelSaved : T.excelSent),
    onError: () => toast.error(T.excelFail),
  });

  // ── add / edit / delete ────────────────────────────────────────────────────
  const [form, setForm] = useState(null);   // {id|null, ...fields}
  const [gone, setGone] = useState(null);   // the row asked to be deleted
  const [detail, setDetail] = useState(null);   // the id of the machine whose window is open
  const after = (msg) => { qc.invalidateQueries({ queryKey: ["equipment"] }); qc.invalidateQueries({ queryKey: ["search-index"] }); toast.success(msg); };

  // a shift's windows half filled never leaves the form; the server judges the rest
  const [timesErr, setTimesErr] = useState(null);   // { shift, code }
  const [timesShift, setTimesShift] = useState(1);
  const save = useMutation({
    mutationFn: (f) => {
      const body = Object.fromEntries(FIELD_KEYS.map((k) => [k, f[k]]));   // never the form's own `_live`
      for (const s of [1, 2]) {
        const v = joinTimes(f[`_t${s}`] || splitTimes(f[`times${s}`]));
        if (v == null) return Promise.reject({ times: { shift: s, code: "times_count" } });
        body[`times${s}`] = v;
      }
      return f.id ? api.put(`/api/admin/equipment/${f.id}`, body) : api.post("/api/admin/equipment", body);
    },
    onSuccess: (_, v) => { setForm(null); setTimesErr(null); after(v.id ? T.saved : T.created); },
    onError: (e) => {
      const raw = e?.times || e?.response?.data?.detail_raw;
      if (raw && typeof raw === "object" && String(raw.code || "").startsWith("times_")) setTimesErr({ shift: raw.shift || 1, code: raw.code });
      else toast.error(T.failed);
    },
  });
  const drop = useMutation({
    mutationFn: (r) => api.delete(`/api/admin/equipment/${r.id}`),
    onSuccess: (_, r) => { setGone(null); setDetail((id) => (id === r.id ? null : id)); after(T.deleted); },
  });

  const openNew = () => { setTimesErr(null); setTimesShift(1); setForm({ id: null, ...EMPTY, department: dept.startsWith("t:") ? dept.slice(2) : "" }); };
  const openEdit = (r) => { setTimesErr(null); setTimesShift(1); setForm({
    id: r.id, ...Object.fromEntries(FIELD_KEYS.map((k) => [k, r[k] ?? ""])),
    _live: isLinked(r) ? {
      cell: r.cell_code, brigadir: r.cell_brigadir || "", leader: r.cell_leader || "",
      department: r.cell_bolims?.length ? deptLabel(r) : "",   // the bo'lim; none → the typed field stays editable
    } : null,
  }); };
  // The linked cell's names stand in the form while its «Mas'ul yacheyka» is unchanged.
  const live = form?._live && form.cell_code === form._live.cell ? form._live : null;
  const nameMissing = form && !form.name_real.trim() && !form.name_doc.trim();
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // ── the machine's window: a row click opens it (`EquipmentDetails`) ───────
  // Held by id, so a save under it shows at once and a deleted row closes it.
  const detailRow = detail == null ? null : rows.find((r) => r.id === detail) ?? null;
  const detailAt = detailRow ? shown.indexOf(detailRow) : -1;
  const showDetail = (r) => {
    // a drag that selected text — an INV code or a serial being copied — is not a press
    if (window.getSelection?.()?.toString()) return;
    setDetail(r.id);
  };
  // ‹ › walk the rows the table lists, across its pages; the table follows, so
  // closing the window leaves the reader on the machine they stopped at.
  const stepDetail = (by) => {
    const next = shown[detailAt + by];
    if (!next) return;
    setDetail(next.id);
    setPage(Math.floor((detailAt + by) / PAGE_SIZE) + 1);
  };

  const dash = <span style={{ color: "var(--text-4)" }}>—</span>;
  // The row's click for the keyboard: ONE of its names is a button — the Doc
  // name (the locked column), or the Real one where the row has no Doc name.
  const doorKey = (r) => (r.name_doc || !r.name_real || !visible.includes("name_real") ? "name_doc" : "name_real");
  const door = (r, v, w) => (
    <button type="button" className="press-none block truncate text-left" style={{ maxWidth: w }}
      title={v && v.length > 28 ? v : undefined} aria-haspopup="dialog" aria-label={v ? undefined : nameOf(r)}
      onClick={(e) => { e.stopPropagation(); setDetail(r.id); }}>{v || dash}</button>
  );
  const txt = (v, w = 220) => (v
    ? <span className="block truncate" style={{ maxWidth: w }} title={v.length > 28 ? v : undefined}>{v}</span>
    : dash);

  // One cell of a row, by column key — so hiding and reordering cost nothing.
  const cell = (k, r, i) => {
    switch (k) {
      case "no": return <td key={k} className="px-3 py-2 tabular-nums text-right w-12" style={{ color: "var(--text-3)" }}>{(at - 1) * PAGE_SIZE + i + 1}</td>;
      case "name_real": return <td key={k} className="px-3 py-2 font-medium">{doorKey(r) === k ? door(r, r.name_real, 240) : txt(r.name_real, 240)}</td>;
      case "name_doc": return <td key={k} className="px-3 py-2">{doorKey(r) === k ? door(r, r.name_doc, 240) : txt(r.name_doc, 240)}</td>;
      case "serial": return <td key={k} className="px-3 py-2 tabular-nums">{txt(r.serial, 160)}</td>;
      case "status": return (
        <td key={k} className="px-3 py-2">
          {r.status
            ? <span className="inline-block rounded-md px-2 py-0.5 text-xs font-semibold uppercase" style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>{r.status}</span>
            : dash}
        </td>
      );
      case "inv_code": return <td key={k} className="px-3 py-2 tabular-nums">{txt(r.inv_code, 120)}</td>;
      case "department": return <td key={k} className="px-3 py-2">{txt(deptLabel(r), 240)}</td>;
      case "brigadir":
      case "leader": return <td key={k} className="px-3 py-2"><People list={peopleOf(r, k)} code={(r.cells?.[0]?.code) || r.cell_code?.split(CODE_SPLIT).find(Boolean)} vers={photoVers} tl={tl} dash={dash} /></td>;
      case "cell_code": return (
        <td key={k} className="px-3 py-2 tabular-nums">
          {isLinked(r)
            ? <span className="block truncate" style={{ maxWidth: 100 }}>
                {r.cell_code.split(CODE_SPLIT).filter(Boolean).map((c, j) => (
                  <span key={j}>{j > 0 && ", "}<CellLink id={r.cells.find((x) => x.code === c)?.id}>{c}</CellLink></span>
                ))}
              </span>
            : txt(r.cell_code, 100)}
        </td>
      );
      case "responsible":
      case "responsible2": {
        const name = r[k], id = r[`${k}_id`];
        return (
          <td key={k} className="px-3 py-2">
            {name && id
              ? <span className="block truncate" style={{ maxWidth: 200 }} title={tl(name)}>
                  <PersonLink employeeId={id}>{tl(name)}</PersonLink>
                </span>
              : txt(name, 200)}
          </td>
        );
      }
      default: return null;
    }
  };

  let tbody;
  if (listQ.isPending || prefQ.isPending) {
    tbody = Array.from({ length: 10 }).map((_, i) => (
      <tr key={i}>{Array.from({ length: nCols }).map((__, j) => <td key={j} className="px-3 py-2"><SkeletonBlock className="h-3 w-20" /></td>)}</tr>
    ));
  } else if (!pageRows.length) {
    tbody = <tr><td colSpan={nCols} className="px-3 py-8 text-center" style={{ color: "var(--text-3)" }}>
      {filtered ? <span className="inline-flex items-center gap-2">{T.none}
        <button type="button" className="underline" style={{ color: "var(--brand-text)" }} onClick={clearAll}>{T.clearAll}</button>
      </span> : T.empty}
    </td></tr>;
  } else {
    tbody = pageRows.map((r, i) => (
      <tr key={r.id} onClick={() => showDetail(r)} style={{ cursor: "pointer" }}>
        {visible.map((k) => cell(k, r, i))}
        <td className="px-1 py-1 w-12">
          <ActionMenu label={fill(T.actions, { name: nameOf(r) })} items={[
            { key: "edit", label: timesOnly ? T.colTimes : T.edit, icon: timesOnly ? Clock : Pencil, onSelect: () => openEdit(r) },
            { key: "history", label: T.history, icon: History, onSelect: () => setView("history", r.id) },
            canSetup && { key: "setup", label: ET.st.photos, icon: Camera, onSelect: () => navigate(`/equipment-clean?tab=setup&m=${r.id}`) },
            !timesOnly && { key: "del", label: T.del, icon: Trash2, tone: "danger", onSelect: () => { drop.reset(); setGone(r); } },
          ]} />
        </td>
      </tr>
    ));
  }

  return (
    <Layout title={T.title}>
      <div className="mb-3">
        <SegmentedToggle asTabs value={view} onChange={(v) => setView(v)}
          options={[["list", T.vList], ["history", T.vHistory]]} />
      </div>
      {view === "history" ? (
        <EquipmentHistory T={T} machine={machine} onMachine={(m) => setView("history", m)} />
      ) : listQ.isError && !listQ.data ? (
        <EmptyState tone="danger" icon={AlertTriangle} title={T.errTitle} message={T.errMsg} showUploadLink={false}
          action={<Button variant="secondary" onClick={() => listQ.refetch()} icon={<RotateCw size={14} />}>{T.retry}</Button>} />
      ) : (
        <>
          <Cards T={T} stats={stats} loading={listQ.isPending} filtered={filtered} grade={grade}
            onClear={clearAll}
            onGap={(k) => showOnly(() => setGap(k))}
            onGrade={(g) => (g === grade ? reset(setGrade)("") : showOnly(() => setGrade(g)))}
            gradeLabel={gradeLabel} />
          <TableCard
            icon={Hammer}
            title={T.title}
            headSize="lg"
            subtitle={T.sub}
            right={<span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>
              {fill(T.rowsN, { n: NUM.format(shown.length) })}
            </span>}
            toolbar={<>
              <SearchInput value={q} onChange={reset(setQ)} placeholder={T.search} clearLabel={T.clear} className="w-full sm:w-72" />
              <FilterPanel sections={sections} onClearAll={() => { if (machine) dropMachine(); setDept(""); setGrade(""); setGap(""); setPage(1); }} />
              <Button size="lg" variant="secondary" className="ml-auto" onClick={() => exportMut.mutate()} loading={exportMut.isPending}
                disabled={listQ.isPending || prefQ.isPending || !shown.length} aria-label={T.excel} title={T.excelTip}
                icon={<FileSpreadsheet size={15} />}>
                {/* the word only where the row has room — the filters stay unfolded on a laptop */}
                <span className="max-2xl:hidden">{T.excel}</span>
              </Button>
              {!timesOnly && <Button size="lg" onClick={openNew} icon={<Plus size={15} />}>{T.add}</Button>}
              <ColumnsPicker columns={pickerCols} order={colCfg.order} hidden={colCfg.hidden} onChange={onColsChange} />
            </>}
          >
            <thead>
              <tr>
                {visible.map((k) => (k === "no"
                  ? <Th key={k} label={T.colNo} align="right" cls="w-12" />
                  : <Th key={k} label={T[COL_LABEL[k]]} k={k} sort={sortNow} onSort={onSort} />))}
                <Th label="" />
              </tr>
            </thead>
            <tbody>{tbody}</tbody>
          </TableCard>
          <Pagination page={at} pageCount={pageCount} total={shown.length} pageSize={PAGE_SIZE} onPage={setPage} />
        </>
      )}

      {detailRow && view === "list" && (
        <EquipmentDetails row={detailRow} T={T} ET={ET} dept={deptLabel(detailRow)}
          brigadirs={peopleOf(detailRow, "brigadir")} leaders={peopleOf(detailRow, "leader")} vers={photoVers}
          roundDefaults={listQ.data?.round_defaults} timesOnly={timesOnly} canSetup={canSetup}
          at={detailAt} count={shown.length} onStep={stepDetail}
          onEdit={() => openEdit(detailRow)}
          onHistory={() => { setDetail(null); setView("history", detailRow.id); }}
          onSetup={() => navigate(`/equipment-clean?tab=setup&m=${detailRow.id}`)}
          onDelete={() => { drop.reset(); setGone(detailRow); }}
          onClose={() => setDetail(null)} />
      )}

      {form && (
        <Modal
          zIndex={60}   // over the machine's window, which «Tahrirlash» opens it from
          onClose={() => setForm(null)}
          title={timesOnly ? T.colTimes : form.id ? T.editTitle : T.newTitle}
          subtitle={timesOnly ? tx(nameOf(form)) : undefined}
          icon={timesOnly ? <Clock size={18} /> : <Hammer size={18} />}
          maxWidth="max-w-2xl"
          footer={<>
            <Button variant="secondary" onClick={() => setForm(null)}>{T.cancel}</Button>
            <Button onClick={() => save.mutate(form)} loading={save.isPending} disabled={nameMissing}>{T.save}</Button>
          </>}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {!timesOnly && <>
            <FormField label={T.colReal} required error={nameMissing ? T.nameReq : null}>
              <input className={inputCls} style={inputStyle} value={form.name_real} onChange={set("name_real")} maxLength={200} />
            </FormField>
            <FormField label={T.colDoc} required>
              <input className={inputCls} style={inputStyle} value={form.name_doc} onChange={set("name_doc")} maxLength={200} />
            </FormField>
            <FormField label={T.colSerial}>
              <input className={inputCls} style={inputStyle} value={form.serial} onChange={set("serial")} maxLength={100} />
            </FormField>
            <FormField label={T.colStatus}>
              <StyledSelect value={form.status} onChange={(v) => setForm((f) => ({ ...f, status: v }))}
                options={[{ value: "", label: "—" }, ...GRADES.map((g) => ({ value: g, label: g.toUpperCase() }))]} />
            </FormField>
            <FormField label={T.colInv}>
              <input className={inputCls} style={inputStyle} value={form.inv_code} onChange={set("inv_code")} maxLength={50} />
            </FormField>
            <FormField label={T.colDept} hint={live?.department ? fill(T.fromCell, { code: live.cell }) : null}>
              <input className={inputCls} style={live?.department ? { ...inputStyle, color: "var(--text-3)" } : inputStyle}
                value={live?.department || form.department} onChange={set("department")} maxLength={120} list="equipment-depts"
                disabled={!!live?.department} />
              <datalist id="equipment-depts">{typedDepts.map((d) => <option key={d} value={d} />)}</datalist>
            </FormField>
            <FormField label={T.colBrig} hint={live ? fill(T.fromCell, { code: live.cell }) : null}>
              <input className={inputCls} style={live ? { ...inputStyle, color: "var(--text-3)" } : inputStyle} maxLength={120}
                value={live ? tl(live.brigadir) : form.brigadir} onChange={set("brigadir")} disabled={!!live} />
            </FormField>
            <FormField label={T.colLeader} hint={live ? fill(T.fromCell, { code: live.cell }) : null}>
              <input className={inputCls} style={live ? { ...inputStyle, color: "var(--text-3)" } : inputStyle} maxLength={120}
                value={live ? tl(live.leader) : form.leader} onChange={set("leader")} disabled={!!live} />
            </FormField>
            <FormField label={T.colCell}>
              {/* Picked, never typed; two codes = 1-smena, then 2-smena. A stored code no active cell has stays pickable so an edit keeps it. */}
              <StyledSelect multiple hideSelectAll searchable placeholder="—"
                value={form.cell_code.split(CODE_SPLIT).filter(Boolean)}
                onChange={(v) => setForm((f) => ({ ...f, cell_code: v.join(", ") }))}
                countLabel={() => form.cell_code}
                options={[...new Set([...form.cell_code.split(CODE_SPLIT).filter(Boolean), ...(listQ.data?.cells || [])])]
                  .map((c) => ({ value: c, label: c }))} />
            </FormField>
            <ResponsibleField T={T} label={T.colResp1} id={form.responsible_id} name={form.responsible}
              onPick={(p) => setForm((f) => ({ ...f, ...p }))} />
            <ResponsibleField T={T} label={T.colResp2} keys={["responsible2_id", "responsible2"]}
              id={form.responsible2_id} name={form.responsible2}
              onPick={(p) => setForm((f) => ({ ...f, ...p }))} />
            </>}
            <div className="sm:col-span-2">
              <FormField label={T.colTimes}
                error={timesErr ? fill(T.timesErr, { s: timesErr.shift, e: ET.tm.err[timesErr.code] || ET.tm.err.other }) : null}>
                <SegmentedToggle fill value={timesShift} onChange={setTimesShift}
                  options={[[1, ET.tm.s1], [2, ET.tm.s2]]} />
                <div className="mt-2.5">
                  <RoundTimesFields T={ET} idPrefix={`eq-t${timesShift}`}
                    inherit={listQ.data?.round_defaults?.[timesShift] || ""}
                    value={form[`_t${timesShift}`] || splitTimes(form[`times${timesShift}`])}
                    onChange={(v) => { setTimesErr(null); setForm((f) => ({ ...f, [`_t${timesShift}`]: v })); }} />
                </div>
              </FormField>
            </div>
          </div>
        </Modal>
      )}

      {gone && (
        <ConfirmDialog
          tone="danger"
          title={T.delTitle}
          message={fill(T.delMsg, { name: nameOf(gone) })}
          confirmLabel={T.del}
          loading={drop.isPending}
          error={drop.isError ? T.failed : null}
          onCancel={() => setGone(null)}
          onConfirm={() => drop.mutate(gone)}
        />
      )}
      {toast.node}
    </Layout>
  );
}

/** The four cards over the register (2026-12-05). Figures load as skeletons of
 *  their final size and every bar, legend and sub-line is always drawn, so the
 *  table under them never moves. A gap card is ONE button (KPICard
 *  `pressable`) opening exactly its rows; with nothing missing it reads «all
 *  set» in green and opens nothing. */
function Cards({ T, stats, loading, filtered, grade, onClear, onGap, onGrade, gradeLabel }) {
  const loadingVal = <SkeletonBlock className="h-8 max-sm:h-7 w-14" />;
  const gapColor = (n) => (n > 0 ? "#eab308" : "#22c55e");
  const gapText = (n) => (n > 0 ? "var(--status-warn)" : "var(--text-1)");
  const pct = (n) => (stats.total ? Math.round((n * 100) / stats.total) : 0);
  const share = (n) => fill(T.kpiShare, { p: pct(n) });

  const split = [...GRADES, NO_GRADE].map((g) => ({
    key: g, label: g === NO_GRADE ? T.noGrade : g.toUpperCase(),
    value: stats.grades[g], text: NUM.format(stats.grades[g]), color: GRADE_COLOR[g],
  }));
  const graded = stats.total - stats.grades[NO_GRADE];

  const { noOwner, noId, noInv, noSerial } = stats.gaps;
  const gaps = [
    {
      key: "noOwner", label: T.kpiNoOwner, tip: T.kpiNoOwnerTip, icon: UserX, n: noOwner,
      sub: `${noOwner ? share(noOwner) : T.allSet} · ${fill(T.kpiPicked, { n: NUM.format(stats.picked) })}`,
    },
    {
      key: "noId", label: T.kpiNoId, tip: T.kpiNoIdTip, icon: ScanBarcode, n: noId,
      sub: noId ? fill(T.kpiNoIdSub, { inv: NUM.format(noInv), ser: NUM.format(noSerial) }) : T.allSet,
    },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
      <KPICard
        label={T.kpiTotal}
        icon={Boxes}
        color={loading ? FOLD_COLOR : "#6366f1"}
        valueColor="var(--text-1)"
        value={loading ? loadingVal : NUM.format(stats.total)}
        sub={loading ? " " : fill(T.kpiDepts, { n: NUM.format(stats.depts) })}
        // While a filter narrows the table, the total is the way back to all of it.
        pressable
        onValueClick={!loading && filtered ? onClear : undefined}
      >
        <FigureList
          rows={loading
            ? [0, 1, 2].map((i) => ({ key: i, label: <SkeletonBlock className="inline-block align-middle h-2.5 w-24" />, value: "—" }))
            : stats.top.map((d) => ({ key: d.key, label: d.label, title: d.label, value: NUM.format(d.n) }))}
          empty={T.kpiNoDepts}
        />
      </KPICard>

      <KPICard
        label={T.kpiGrade}
        tooltip={T.kpiGradeTip}
        icon={Gauge}
        color={FOLD_COLOR}
        valueColor="var(--text-1)"
        value={loading ? loadingVal : NUM.format(graded)}
        unit={loading ? undefined : T.kpiGradedUnit}
      >
        <SplitBar parts={loading ? [] : split} height={8} />
        <SplitLegend className="mt-2"
          parts={loading ? split.map((p) => ({ ...p, text: "—" })) : split}
          onPick={loading ? undefined : onGrade}
          picked={grade}
          pickTitle={(p) => (grade === p.key ? T.clear : fill(T.showOnly, { x: gradeLabel(p.key) }))} />
      </KPICard>

      {gaps.map((k) => (
        <KPICard
          key={k.key}
          label={k.label}
          tooltip={k.tip}
          icon={k.icon}
          color={loading ? FOLD_COLOR : gapColor(k.n)}
          valueColor={loading ? undefined : gapText(k.n)}
          value={loading ? loadingVal : NUM.format(k.n)}
          sub={loading ? " " : k.sub}
          // The whole card opens its rows, at every width.
          pressable
          onValueClick={!loading && k.n > 0 ? () => onGap(k.key) : undefined}
        >
          <Meter value={loading ? 0 : pct(k.n)} color={gapColor(k.n)} height={8}
            label={loading ? undefined : `${k.label}: ${share(k.n)}`} />
        </KPICard>
      ))}
    </div>
  );
}

/** A brigadir / leader cell: each person's avatar and their name SHORT
 *  («A. Masuda»), the full names on hover. The name is a `PersonLink` to their
 *  «Xodim kartasi» — by their Verifix id where the linked cell names one,
 *  otherwise by name (+ the row's cell code, which only narrows namesakes):
 *  one person opens the card, namesakes are listed, never guessed. One line whatever it holds — a
 *  second person (an item answering to both shifts) follows on the same line
 *  and the last name is cut with «…». The avatar is 20 px, the text line's own
 *  height, so a row with faces is exactly as tall as one with «—». */
function People({ list, code, vers, tl, dash }) {
  if (!list.length) return dash;
  const full = list.map((p) => tl(p.name)).join(", ");
  return (
    <span className="flex items-center gap-2 overflow-hidden whitespace-nowrap" style={{ maxWidth: 220 }} title={full}>
      {list.map((p, i) => {
        const nm = tl(p.name);
        const short = shortPerson(nm);
        const last = i === list.length - 1;
        return (
          <span key={`${i}:${p.key || p.name}`} className={`inline-flex items-center gap-1.5 ${last ? "min-w-0" : "shrink-0"}`}>
            <ProfileAvatar name={short} colorKey={p.name} profileKey={p.key || undefined}
              photoVer={p.key ? vers?.[p.key] : undefined} size={20} />
            <span className={last ? "truncate" : undefined}>
              <PersonLink employeeId={p.vid || undefined} name={p.name} code={code} title={nm}>{short}</PersonLink>{last ? "" : ","}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/** «Mas'ul shaxs» — one of the plant's CURRENT workers, picked from the Verifix
 *  directory with a server-side search (the /assessment candidate picker's
 *  pattern), never typed. A name typed by hand before the picker stays as an
 *  option of its own until somebody is picked over it; «—» clears the field. */
function ResponsibleField({ T, id, name, onPick, label, keys = ["responsible_id", "responsible"] }) {
  const [idKey, nameKey] = keys;
  const { tl } = useTranslit();
  const [query, setQuery] = useState("");
  const [dq, setDq] = useState("");            // the query, once typing pauses
  const [picked, setPicked] = useState(id ? { employee_id: id, name } : null);

  useEffect(() => {
    const t = setTimeout(() => setDq(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);

  const search = useQuery({
    queryKey: ["equipment-people", dq],
    queryFn: () => api.get("/api/admin/equipment/people", { params: { q: dq } }).then((r) => r.data),
    placeholderData: keepPreviousData,
  });
  const typed = query.trim().length >= 2;
  const rows = useMemo(() => (typed ? search.data?.rows || [] : []), [typed, search.data]);
  const dir = search.data?.directory;
  const handTyped = !id && name ? name : "";

  const options = useMemo(() => {
    const opts = [];
    if (!typed && (id || handTyped)) opts.push({ value: "", label: "—", title: T.respNone });
    if (handTyped) opts.push({ value: TYPED, label: tl(handTyped), short: tl(handTyped), title: T.respTyped });
    const list = picked && id && !rows.some((w) => w.employee_id === picked.employee_id) ? [picked, ...rows] : rows;
    for (const w of list) {
      const place = workPlace(w);
      opts.push({
        value: w.employee_id,
        title: [tl(w.name), place].filter(Boolean).join(" · "),
        short: tl(w.name),
        label: (
          <>
            <span className="block truncate">{tl(w.name)}</span>
            {place && <span className="block truncate text-[11px]" style={{ color: "var(--text-3)" }}>{place}</span>}
          </>
        ),
      });
    }
    if (typed && search.data?.more) opts.push({ value: MORE, label: T.respMore, title: T.respMore, disabled: true });
    return opts;
  }, [rows, picked, id, handTyped, typed, search.data, tl, T]);

  const searchEmpty = dir && dir.count === 0 ? T.respDirEmpty
    : !typed ? T.respTypeMore
    : search.isFetching || dq !== query.trim() ? T.respSearching
    : T.respNotFound;

  const hint = handTyped ? T.respTypedHint : (picked && id && workPlace(picked)) || null;

  return (
    <FormField label={label || T.colResp} hint={hint}>
      <StyledSelect value={id || (handTyped ? TYPED : null)} ariaLabel={label || T.colResp}
        onChange={(v) => {
          if (v === "") { setPicked(null); onPick({ [idKey]: "", [nameKey]: "" }); return; }
          const w = rows.find((r) => r.employee_id === v);
          if (w) { setPicked(w); onPick({ [idKey]: w.employee_id, [nameKey]: w.name }); }
        }}
        options={options} placeholder={T.respPick}
        searchable onQuery={setQuery} searchPlaceholder={T.respSearch} searchEmpty={searchEmpty} />
    </FormField>
  );
}
