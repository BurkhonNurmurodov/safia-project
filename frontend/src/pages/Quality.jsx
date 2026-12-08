import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import ReactApexChart from "react-apexcharts";
import {
  RefreshCw, CalendarClock, AlertTriangle, MessageSquareWarning, ShieldCheck,
  Undo2, Siren, Factory, UserRound, Store, CircleDot, Tag, Layers, Boxes,
  MapPin, Wrench, UserCog, TrendingUp, TrendingDown, ClipboardList, Bug, Hourglass,
  FileSpreadsheet, ChevronRight, CornerDownRight,
} from "lucide-react";
import Layout from "../components/layout/Layout";
import DateRangePicker from "../components/ui/DateRangePicker";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import StyledSelect from "../components/ui/StyledSelect";
import Modal from "../components/ui/Modal";
import Button from "../components/ui/Button";
import Pagination from "../components/ui/Pagination";
import CellLink from "../components/ui/CellLink";
import { useToast } from "../components/ui/Toast";
import TableCard, { Th, SectionHead } from "../components/ui/DataTable";
import { FilterPanel, OptsFilter, PickFilter } from "../components/ui/ColumnFilter";
import SeasonalityHeatmap from "../components/charts/SeasonalityHeatmap";
import { SkeletonBlock, SkeletonChart } from "../components/ui/Skeleton";
import api from "../utils/api";
import { usePersistentState } from "../hooks/usePersistentState";
import { useUrlScope } from "../hooks/useUrlScope";
import { dayParam, listParam } from "../utils/scopeLinks";
import { useLang } from "../context/LangContext";
import { useAuth } from "../context/AuthContext";
import { useCapabilities } from "../hooks/useCapabilities";
import { useTranslit } from "../utils/transliterate";
import { useChartTheme } from "../hooks/useChartTheme";
import { useFactorySection } from "../components/ui/FactorySelect";
import { useFactory, factoryName, inFactory } from "../context/FactoryContext";
import { CATEGORY_COLORS } from "../utils/chartPalette";
import { exportXlsx } from "../utils/exportXlsx";
import { cellLabel } from "../utils/cellName";
import { shortPerson } from "../utils/personName";

// ── palettes ────────────────────────────────────────────────────────────────
// Status keeps the traffic-light encoding used across the platform; the
// identity palettes (source / type / category) follow the shared generic-first
// category order (red, green, blue, yellow, … — see utils/chartPalette).
const C_DONE = "#22c55e", C_OPEN = "#ef4444", C_WAIT = "#eab308", C_REPEAT = "#f97316", C_NA = "#94a3b8";
const C_WAITCOL = "#8b5cf6"; // "waiting" (awaiting payment/delivery) status column — deliberate purple, per request
// Aging ramp for still-open corrective actions: fresh → stale, 0–7 · 8–30 · 31–90 · 90+ days.
const AGE_RAMP = ["#eab308", "#f59e0b", "#f97316", "#ef4444"];
const BRAND = "#C8973F";

const SRC_COLORS = { production: "#ef4444", guest: "#22c55e", store: "#3b82f6" };
const SRC_ICONS  = { production: Factory,   guest: UserRound,  store: Store };

// Supervisor identity palette for the Production-tab trend (stacked by responsible
// supervisor) — the shared generic-first order; the folded tail is slate.
const SUP_PALETTE = CATEGORY_COLORS;
const OTHER_KEY = "__other__";

// «Виновная ячейка»: the registry's verifix code (resolved server-side from
// fault_code, carried in the `cells` map keyed by row.ci), falling back to the
// sheet's own raw code. cellMap comes from the /api/quality payload's `cells`.
// Every place this page names a cell — the register's «Виновная ячейка» column,
// the drill-down rows under an expanded name, the filter, the charts and the
// detail modal — identifies it by its VERIFIX CODE and nothing else. The
// workshop name is never printed (utils/cellName.js): it is what the QA sheet
// and the brigadirs themselves never say, it truncates to nothing in a narrow
// column («Участок приготов. кекс. №2.1»), and two cells routinely carry the
// same one. Where a code alone is thin, the second fact is the cell's LEADER.
const cellCodeOf = (r, cellMap) => {
  const c = r?.ci != null ? cellMap[r.ci] : null;
  return c?.verifix_code || r?.fc || r?.cn || "";
};
// A row's tooltip: code · leader, collapsing to the code when the cell had no
// leader on the record's date (or the code is not a registered cell at all).
// The leader is the server's `ld` — the cell's «Egasi» ON THE RECORD'S DATE
// (services/quality_attribution.py) — never today's owner of the cell.
const cellTitleOf = (r, cellMap, tl) => {
  const c = r?.ci != null ? cellMap[r.ci] : null;
  return cellLabel(cellCodeOf(r, cellMap), tl((r?.ld ?? c?.leader) || ""));
};
// The breakdown kid's tooltip — same rule, off the leader stored on the row.
const brkTitle = (k) => cellLabel(k.label, k.leader);

const TYPE_COLORS = {
  risk: "#ef4444", foreign: "#22c55e", storage: "#3b82f6", sanitation: "#eab308",
  recipe: "#f97316", review: "#a855f7", labeling: "#14b8a6", mold: "#ec4899",
  special_order: "#6366f1", standard: "#84cc16", poisoning: "#06b6d4",
  packing: "#d946ef", damage: "#0ea5e9", documentation: "#b45309", writeoff: "#15803d",
};

const CAT_COLORS = {
  hair: "#ef4444", polyethylene: "#22c55e", metal: "#3b82f6", plastic: "#eab308",
  paper: "#f97316", organic: "#a855f7", dirt: "#14b8a6", wood: "#ec4899",
  raw: "#6366f1", insect: "#84cc16", glass: "#06b6d4", other: "#94a3b8",
};

const STATUS_COLORS = { done: C_DONE, open: C_OPEN, waiting: C_WAIT, repeat: C_REPEAT, not_required: C_NA };

// Statuses that describe work: «не требуется мера» is not a failure to fix, so
// it never enters a resolution rate. Twinned in
// backend/app/services/shift_report.py (ACTIONABLE): the Overview «Smena
// hisoboti» table states this same closure rate per brigadir, so the two lists
// must stay one rule.
const ACTIONABLE = ["done", "open", "waiting", "repeat"];
const OPEN_STATES = ["open", "waiting", "repeat"];

// The breakdown groups by the cell written on the record — nothing else. Almost
// every record carries a code (27 of 4 813 don't), and a code the cells registry
// has never heard of still names itself, so it becomes a row of its own rather
// than being swept into a bucket. Only two things genuinely have no name to show,
// and they trail the list in this fixed order.
const F_NOLEAD = "__nolead__", F_NOCELL = "__nocell__";
const FOLDS = [F_NOLEAD, F_NOCELL];
// A nameless bucket reads as muted italic at every depth of the matrix, so it is
// never mistaken for a person.
const foldStyle = (s) => (s?.fold ? { color: "var(--text-4)", fontStyle: "italic" } : undefined);

// THE place a status becomes a column. Every level of the «status by supervisor»
// table goes through it — the whole-register split, one supervisor's row, and
// each expanded leader/cell underneath — so the four columns cannot come to mean
// different things at different depths of the same table.
const emptySplit = () => ({ resolved: 0, notSolved: 0, waiting: 0, recurring: 0, total: 0 });
const bumpStatus = (m, st) => {
  if (st === "done") m.resolved++;
  else if (st === "repeat") m.recurring++;
  else if (st === "waiting") m.waiting++;
  else m.notSolved++; // open
  m.total++;
};

// The same four buckets as WHOLE percentages, in column order. Two decimals
// across four columns is precision nobody acts on — «71.43%» is read as «71».
// Rounding each cell on its own, though, lets a row come to 99% or 101%, which
// breaks the one thing the columns promise: they are one row's own 100%. So the
// points are handed out by largest remainder — floors first, the leftovers to
// the biggest fractions — and the row still sums to exactly 100.
const pctSplit = (m) => {
  const vals = [m.resolved, m.notSolved, m.recurring, m.waiting];
  if (!m.total) return vals.map(() => 0);
  const raw = vals.map((v) => (v / m.total) * 100);
  const out = raw.map((r) => Math.floor(r));
  let left = Math.round(raw.reduce((a, b) => a + b, 0)) - out.reduce((a, b) => a + b, 0);
  raw
    .map((r, i) => [i, r - Math.floor(r)])
    .sort((a, b) => b[1] - a[1])
    .forEach(([i]) => { if (left > 0) { out[i]++; left--; } });
  return out;
};

// One brigadir's corrective-action split — the four buckets of the «status by
// supervisor» table. Reused for the supervisor closure ribbon (current window)
// and its previous-window twin that the ribbon's deltas are measured against.
const statusSplit = (arr) => {
  const m = emptySplit();
  for (const r of arr) if (ACTIONABLE.includes(r.st)) bumpStatus(m, r.st);
  return m;
};

const hexA = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};

const tipHTML = (label, val, color) => `
  <div style="padding:8px 12px;background:rgba(18,21,31,0.92);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,0.10);border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,0.45);">
    <div style="font-size:10px;letter-spacing:.06em;text-transform:uppercase;color:#9ca3af;margin-bottom:3px;">${label}</div>
    <div style="display:flex;align-items:center;gap:7px;font-size:14px;font-weight:700;color:#f5f6f8;line-height:1;">
      <span style="width:9px;height:9px;border-radius:9px;background:${color};box-shadow:0 0 8px ${color}88;"></span>${val}
    </div>
  </div>`;

// ── the sheet's Russian labels, in the four platform languages ───────────────
// Order: [uz, uz_cyrl, ru, en]. A label the sheet adds later isn't here — it
// falls back to transliteration, so nothing disappears from the UI.
const LI = { uz: 0, uz_cyrl: 1, ru: 2, en: 3 };
const LBL = {
  src: {
    production: ["Ishlab chiqarish", "Ишлаб чиқариш", "Производство", "Production"],
    guest:      ["Mehmon", "Меҳмон", "Гость", "Guest"],
    store:      ["Do‘kon", "Дўкон", "Магазин", "Store"],
  },
  type: {
    risk:          ["Xavf", "Хавф", "Риск", "Risk"],
    foreign:       ["Yot jism", "Ёт жисм", "Инородный предмет", "Foreign object"],
    storage:       ["Saqlash", "Сақлаш", "Хранение", "Storage"],
    sanitation:    ["SanPin", "СанПин", "СанПин", "Sanitation"],
    recipe:        ["Texkarta", "Техкарта", "Техкарта", "Recipe card"],
    review:        ["Sharh", "Шарҳ", "Отзыв", "Review"],
    labeling:      ["Markirovka", "Маркировка", "Маркировка", "Labeling"],
    mold:          ["Mog‘or", "Моғор", "Плесень", "Mold"],
    special_order: ["Maxsus buyurtma", "Махсус буюртма", "Спецзаказ", "Special order"],
    standard:      ["Standart", "Стандарт", "Стандарт", "Standard"],
    poisoning:     ["Zaharlanish", "Заҳарланиш", "Отравление", "Poisoning"],
    packing:       ["Fasovka", "Фасовка", "Фасовка", "Packing"],
    damage:        ["Shikastlanish", "Шикастланиш", "Повреждение", "Damage"],
    documentation: ["Hujjatlar", "Ҳужжатлар", "Документация", "Documentation"],
    writeoff:      ["Hisobdan chiqarish", "Ҳисобдан чиқариш", "Списание", "Write-off"],
  },
  cat: {
    hair:         ["Soch", "Соч", "Волос", "Hair"],
    polyethylene: ["Polietilen", "Полиэтилен", "Полиэтилен", "Polyethylene"],
    metal:        ["Metall", "Металл", "Металл", "Metal"],
    plastic:      ["Plastik", "Пластик", "Пластик", "Plastic"],
    paper:        ["Qog‘oz", "Қоғоз", "Бумага", "Paper"],
    organic:      ["Organika", "Органика", "Органика", "Organic"],
    dirt:         ["Ifloslik", "Ифлослик", "Грязь и мусор", "Dirt & litter"],
    wood:         ["Yog‘och", "Ёғоч", "Дерево", "Wood"],
    raw:          ["Xomashyo", "Хомашё", "Сырьё", "Raw material"],
    insect:       ["Hasharot", "Ҳашарот", "Насекомое", "Insect"],
    glass:        ["Shisha", "Шиша", "Стекло", "Glass"],
    other:        ["Boshqa", "Бошқа", "Другое", "Other"],
  },
  st: {
    done:         ["Bartaraf etilgan", "Бартараф этилган", "Устранено", "Resolved"],
    open:         ["Ochiq", "Очиқ", "Не устранено", "Open"],
    waiting:      ["Kutilmoqda", "Кутилмоқда", "В ожидании", "Waiting"],
    repeat:       ["Takrorlanuvchi", "Такрорланувчи", "Повторяющееся", "Recurring"],
    not_required: ["Chora talab etilmaydi", "Чора талаб этилмайди", "Мера не требуется", "No action needed"],
  },
};

const TXT = {
  uz: {
    title: "Sifat va shikoyatlar", sub: "Nomuvofiqliklar reyestri tahlili",
    refresh: "Yangilash", refreshing: "Yangilanmoqda…", lastSynced: "Oxirgi sinxron", never: "hech qachon",
    emptyTitle: "Ma’lumot yo‘q", emptyNote: "Reyestrni Google Sheets’dan tortib olish uchun «Yangilash» tugmasini bosing.",
    noMatch: "Filtrlarga mos yozuv yo‘q", vOverall: "Umumiy", vSup: "Brigadirlar", hairWith: "Soch bilan", hairWithout: "Sochsiz",
    kTotal: "Jami nomuvofiqlik", kGuest: "Mehmon shikoyatlari", kResolved: "Bartaraf etilgan",
    kOpen: "Ochiq", kReturn: "Qaytarishlar", kCritical: "Kritik",
    kResolvedHint: "chora talab etilganlardan", kCriticalHint: "zaharlanish · mog‘or · mehmondagi yot jism",
    kOpenHint: "ochiq · kutilmoqda · takrorlanuvchi",
    kForeign: "Yot jismlar", kCriticalHintProd: "zaharlanish · mog‘or · yot jism",
    trendSubProd: "brigadirlar kesimida",
    secProducts: "Muammoli mahsulotlar", prodSub: "nomuvofiqliklar soni bo‘yicha",
    secTrend: "Nomuvofiqliklar dinamikasi", trendSub: "manba kesimida",
    byMonth: "Oy", byWeek: "Hafta", byYear: "Yil",
    secTypes: "Nomuvofiqlik turlari", secForeign: "Yot jismlar", foreignSub: "toifalar bo‘yicha",
    secTop: "Shikoyat markazlari", topProducts: "Mahsulotlar", topPlaces: "Savdo nuqtalari",
    topSub: "mehmon shikoyatlari bo‘yicha eng ko‘pi",
    secCells: "Aybdor yacheykalar", cellsSub: "ishlab chiqarish nomuvofiqliklari",
    secAcc: "Mas’uliyat va bartaraf etish", accBrig: "Brigadirlar/TM", accMgr: "Rahbarlar",
    accSub: "chora talab etilgan yozuvlar; % — bartaraf etilgan ulushi",
    secSupStatus: "Brigadirlar bo‘yicha holat", secLeadStatus: "Liderlar bo‘yicha holat",
    tglBrig: "Brigadir", tglLead: "Lider",
    supStatusSub: "korrektiv choralarning yopilish foizi",
    secMyClosure: "Korrektiv choralarning yopilishi", myClosureSub: "sizning yozuvlaringiz bo‘yicha",
    secAging: "Yopilmagan choralar yoshi", agingSub: "ochiq yozuvlar qancha vaqtdan beri turibdi",
    agB1: "0–7 kun", agB2: "8–30 kun", agB3: "31–90 kun", agB4: "90+ kun",
    agOldest: "eng eskisi", agAllClear: "Yopilmagan yozuv yo‘q",
    trendSubOwn: "o‘z yozuvlaringiz", stWaitShort: "Kutilmoqda",
    stResolved: "Bartaraf etilgan", stNotSolved: "Bartaraf etilmagan", stRecurring: "Takrorlanuvchi",
    stWaiting: "To‘lov, yetkazish va h.k. kutilmoqda",
    stTotal: "Jami", tglCount: "Soni", tglPct: "%",
    secSeason: "Mavsumiylik", seasonSub: "tur ulushi, oy ichidagi % hisobida",
    seasonSubWeek: "tur ulushi, hafta ichidagi % hisobida",
    secTable: "Nomuvofiqliklar reyestri", searchPh: "Nuqta, mahsulot, brigadir, № …",
    colDate: "Sana", colSrc: "Manba", colPlace: "Nuqta / sex", colProduct: "Mahsulot",
    colType: "Turi", colCat: "Toifa", colCell: "Aybdor yacheyka", colBrig: "Mas’ul brigadir",
    colRet: "Qaytarish", colStatus: "Holat", colMgr: "Mas’ul rahbar", colNo: "№",
    fSrc: "Manba", fType: "Turi", fCat: "Toifa", fStatus: "Holat", fRet: "Qaytarish",
    fBrig: "Brigadir", fMgr: "Rahbar",
    yes: "Ha", no: "Yo‘q", rows: "yozuv", vsPrev: "oldingi davrga nisbatan",
    mDesc: "Shikoyat tavsifi", mAction: "Tuzatuvchi choralar", mComment: "Izohlar",
    mFault: "Sex/do‘kon aybi", mCell: "Aybdor yacheyka", mReturn: "Qaytarish keldi", mNo: "Nomuvofiqlik №",
    close: "Yopish", detail: "Nomuvofiqlik", otherWord: "Boshqalar",
    fShift: "Smena", shift: "Smena", shiftAll: "Barchasi", allBrig: "Barcha brigadirlar", mSheetName: "Jadvaldagi ism",
    fLead: "Lider", fCell: "Yacheyka", allLead: "Barcha liderlar", allCell: "Barcha yacheykalar",
    grpWho: "Kim va qayerda", grpWhat: "Nima bo‘ldi",
    narrowedBy: "«{x}» bo‘yicha toraytirildi", noneInScope: "Bu tanlovda variant yo‘q",
    brkByLead: "Liderlar bo‘yicha", brkByCell: "Yacheykalar bo‘yicha",
    brkNoCell: "Yacheyka kodi yo‘q", brkNoLead: "Lider noma’lum",
    brkOpen: "Taqsimotni ochish", brkClose: "Taqsimotni yopish",
    loadFailed: "Ma’lumotni yuklab bo‘lmadi", retry: "Qayta urinish",
    textFailed: "Matnli maydonlarni yuklab bo‘lmadi",
    xBtn: "Excel", xFailed: "Eksport qilib bo‘lmadi",
    xShOverview: "Umumiy", xShTrend: "Dinamika", xShAnalytics: "Tahlil",
    xShSeason: "Mavsumiylik", xShRegister: "Reyestr",
    xKpi: "Asosiy ko‘rsatkichlar", xShare: "Ulush", xPeriod: "Davr",
    xGenerated: "Shakllantirildi", xView: "Ko‘rinish", xHair: "Soch",
    xFilters: "Filtrlar", xNone: "berilmagan", xAge: "Yosh", xRecords: "Yozuvlar",
  },
  uz_cyrl: {
    title: "Сифат ва шикоятлар", sub: "Номувофиқликлар реестри таҳлили",
    refresh: "Янгилаш", refreshing: "Янгиланмоқда…", lastSynced: "Охирги синхрон", never: "ҳеч қачон",
    emptyTitle: "Маълумот йўқ", emptyNote: "Реестрни Google Sheets’дан тортиб олиш учун «Янгилаш» тугмасини босинг.",
    noMatch: "Филтрларга мос ёзув йўқ", vOverall: "Умумий", vSup: "Бригадирлар", hairWith: "Соч билан", hairWithout: "Сочсиз",
    kTotal: "Жами номувофиқлик", kGuest: "Меҳмон шикоятлари", kResolved: "Бартараф этилган",
    kOpen: "Очиқ", kReturn: "Қайтаришлар", kCritical: "Критик",
    kResolvedHint: "чора талаб этилганлардан", kCriticalHint: "заҳарланиш · моғор · меҳмондаги ёт жисм",
    kOpenHint: "очиқ · кутилмоқда · такрорланувчи",
    kForeign: "Ёт жисмлар", kCriticalHintProd: "заҳарланиш · моғор · ёт жисм",
    trendSubProd: "бригадирлар кесимида",
    secProducts: "Муаммоли маҳсулотлар", prodSub: "номувофиқликлар сони бўйича",
    secTrend: "Номувофиқликлар динамикаси", trendSub: "манба кесимида",
    byMonth: "Ой", byWeek: "Ҳафта", byYear: "Йил",
    secTypes: "Номувофиқлик турлари", secForeign: "Ёт жисмлар", foreignSub: "тоифалар бўйича",
    secTop: "Шикоят марказлари", topProducts: "Маҳсулотлар", topPlaces: "Савдо нуқталари",
    topSub: "меҳмон шикоятлари бўйича энг кўпи",
    secCells: "Айбдор ячейкалар", cellsSub: "ишлаб чиқариш номувофиқликлари",
    secAcc: "Масъулият ва бартараф этиш", accBrig: "Бригадирлар/ТМ", accMgr: "Раҳбарлар",
    accSub: "чора талаб этилган ёзувлар; % — бартараф этилган улуши",
    secSupStatus: "Бригадирлар бўйича ҳолат", secLeadStatus: "Лидерлар бўйича ҳолат",
    tglBrig: "Бригадир", tglLead: "Лидер",
    supStatusSub: "корректив чораларнинг ёпилиш фоизи",
    secMyClosure: "Корректив чораларнинг ёпилиши", myClosureSub: "сизнинг ёзувларингиз бўйича",
    secAging: "Ёпилмаган чоралар ёши", agingSub: "очиқ ёзувлар қанча вақтдан бери турибди",
    agB1: "0–7 кун", agB2: "8–30 кун", agB3: "31–90 кун", agB4: "90+ кун",
    agOldest: "энг эскиси", agAllClear: "Ёпилмаган ёзув йўқ",
    trendSubOwn: "ўз ёзувларингиз", stWaitShort: "Кутилмоқда",
    stResolved: "Бартараф этилган", stNotSolved: "Бартараф этилмаган", stRecurring: "Такрорланувчи",
    stWaiting: "Тўлов, етказиш ва ҳ.к. кутилмоқда",
    stTotal: "Жами", tglCount: "Сони", tglPct: "%",
    secSeason: "Мавсумийлик", seasonSub: "тур улуши, ой ичидаги % ҳисобида",
    seasonSubWeek: "тур улуши, ҳафта ичидаги % ҳисобида",
    secTable: "Номувофиқликлар реестри", searchPh: "Нуқта, маҳсулот, бригадир, № …",
    colDate: "Сана", colSrc: "Манба", colPlace: "Нуқта / сех", colProduct: "Маҳсулот",
    colType: "Тури", colCat: "Тоифа", colCell: "Айбдор ячейка", colBrig: "Масъул бригадир",
    colRet: "Қайтариш", colStatus: "Ҳолат", colMgr: "Масъул раҳбар", colNo: "№",
    fSrc: "Манба", fType: "Тури", fCat: "Тоифа", fStatus: "Ҳолат", fRet: "Қайтариш",
    fBrig: "Бригадир", fMgr: "Раҳбар",
    yes: "Ҳа", no: "Йўқ", rows: "ёзув", vsPrev: "олдинги даврга нисбатан",
    mDesc: "Шикоят тавсифи", mAction: "Тузатувчи чоралар", mComment: "Изоҳлар",
    mFault: "Сех/дўкон айби", mCell: "Айбдор ячейка", mReturn: "Қайтариш келди", mNo: "Номувофиқлик №",
    close: "Ёпиш", detail: "Номувофиқлик", otherWord: "Бошқалар",
    fShift: "Смена", shift: "Смена", shiftAll: "Барчаси", allBrig: "Барча бригадирлар", mSheetName: "Жадвалдаги исм",
    fLead: "Лидер", fCell: "Ячейка", allLead: "Барча лидерлар", allCell: "Барча ячейкалар",
    grpWho: "Ким ва қаерда", grpWhat: "Нима бўлди",
    narrowedBy: "«{x}» бўйича торайтирилди", noneInScope: "Бу танловда вариант йўқ",
    brkByLead: "Лидерлар бўйича", brkByCell: "Ячейкалар бўйича",
    brkNoCell: "Ячейка коди йўқ", brkNoLead: "Лидер номаълум",
    brkOpen: "Тақсимотни очиш", brkClose: "Тақсимотни ёпиш",
    loadFailed: "Маълумотни юклаб бўлмади", retry: "Қайта уриниш",
    textFailed: "Матнли майдонларни юклаб бўлмади",
    xBtn: "Excel", xFailed: "Экспорт қилиб бўлмади",
    xShOverview: "Умумий", xShTrend: "Динамика", xShAnalytics: "Таҳлил",
    xShSeason: "Мавсумийлик", xShRegister: "Реестр",
    xKpi: "Асосий кўрсаткичлар", xShare: "Улуш", xPeriod: "Давр",
    xGenerated: "Шакллантирилди", xView: "Кўриниш", xHair: "Соч",
    xFilters: "Филтрлар", xNone: "берилмаган", xAge: "Ёш", xRecords: "Ёзувлар",
  },
  ru: {
    title: "Качество и жалобы", sub: "Аналитика реестра несоответствий",
    refresh: "Обновить", refreshing: "Обновление…", lastSynced: "Последняя синхронизация", never: "никогда",
    emptyTitle: "Данных пока нет", emptyNote: "Нажмите «Обновить», чтобы загрузить реестр из Google Sheets.",
    noMatch: "Нет записей по фильтрам", vOverall: "Общий", vSup: "Бригадиры", hairWith: "С волосами", hairWithout: "Без волос",
    kTotal: "Всего несоответствий", kGuest: "Жалобы гостей", kResolved: "Устранено",
    kOpen: "Открытые", kReturn: "Возвраты", kCritical: "Критичные",
    kResolvedHint: "от требующих меры", kCriticalHint: "отравление · плесень · инородный предмет у гостя",
    kOpenHint: "не устранено · в ожидании · повторяющиеся",
    kForeign: "Инородные предметы", kCriticalHintProd: "отравление · плесень · инородный предмет",
    trendSubProd: "в разрезе бригадиров",
    secProducts: "Проблемные изделия", prodSub: "по числу несоответствий",
    secTrend: "Динамика несоответствий", trendSub: "в разрезе источника",
    byMonth: "Месяц", byWeek: "Неделя", byYear: "Год",
    secTypes: "Типы несоответствий", secForeign: "Инородные предметы", foreignSub: "по категориям",
    secTop: "Очаги жалоб", topProducts: "Изделия", topPlaces: "Точки продаж",
    topSub: "лидеры по жалобам гостей",
    secCells: "Виновные ячейки", cellsSub: "несоответствия производства",
    secAcc: "Ответственность и устранение", accBrig: "Бригадиры/ТМ", accMgr: "Руководители",
    accSub: "записи, требующие меры; % — доля устранённых",
    secSupStatus: "Статусы по бригадирам", secLeadStatus: "Статусы по лидерам",
    tglBrig: "Бригадир", tglLead: "Лидер",
    supStatusSub: "процент закрытия корректирующих мер",
    secMyClosure: "Закрытие корректирующих мер", myClosureSub: "по вашим записям",
    secAging: "Возраст незакрытых мер", agingSub: "сколько времени записи остаются открытыми",
    agB1: "0–7 дн.", agB2: "8–30 дн.", agB3: "31–90 дн.", agB4: "90+ дн.",
    agOldest: "самая старая", agAllClear: "Незакрытых записей нет",
    trendSubOwn: "ваши записи", stWaitShort: "В ожидании",
    stResolved: "Устранено", stNotSolved: "Не устранено", stRecurring: "Повторяющееся",
    stWaiting: "В ожидании оплаты, доставки и т.п.",
    stTotal: "Всего", tglCount: "Кол-во", tglPct: "%",
    secSeason: "Сезонность", seasonSub: "доля типа, % от несоответствий месяца",
    seasonSubWeek: "доля типа, % от несоответствий недели",
    secTable: "Реестр несоответствий", searchPh: "Точка, изделие, бригадир, № …",
    colDate: "Дата", colSrc: "Источник", colPlace: "Точка / цех", colProduct: "Изделие",
    colType: "Тип", colCat: "Категория", colCell: "Виновная ячейка", colBrig: "Отв. бригадир",
    colRet: "Возврат", colStatus: "Статус", colMgr: "Отв. руководитель", colNo: "№",
    fSrc: "Источник", fType: "Тип", fCat: "Категория", fStatus: "Статус", fRet: "Возврат",
    fBrig: "Бригадир", fMgr: "Руководитель",
    yes: "Да", no: "Нет", rows: "записей", vsPrev: "к прошлому периоду",
    mDesc: "Описание жалобы", mAction: "Корректирующие действия", mComment: "Комментарии",
    mFault: "Вина цеха/магазина", mCell: "Виновная ячейка", mReturn: "Поступил возврат", mNo: "№ несоответствия",
    close: "Закрыть", detail: "Несоответствие", otherWord: "Прочие",
    fShift: "Смена", shift: "Смена", shiftAll: "Все", allBrig: "Все бригадиры", mSheetName: "Имя в таблице",
    fLead: "Лидер", fCell: "Ячейка", allLead: "Все лидеры", allCell: "Все ячейки",
    grpWho: "Кто и где", grpWhat: "Что произошло",
    narrowedBy: "Сужено по «{x}»", noneInScope: "В этом выборе вариантов нет",
    brkByLead: "По лидерам", brkByCell: "По ячейкам",
    brkNoCell: "Код ячейки не указан", brkNoLead: "Лидер неизвестен",
    brkOpen: "Показать разбивку", brkClose: "Скрыть разбивку",
    loadFailed: "Не удалось загрузить данные", retry: "Повторить",
    textFailed: "Не удалось загрузить текстовые поля",
    xBtn: "Excel", xFailed: "Не удалось выгрузить",
    xShOverview: "Обзор", xShTrend: "Динамика", xShAnalytics: "Аналитика",
    xShSeason: "Сезонность", xShRegister: "Реестр",
    xKpi: "Ключевые показатели", xShare: "Доля", xPeriod: "Период",
    xGenerated: "Сформирован", xView: "Вид", xHair: "Волосы",
    xFilters: "Фильтры", xNone: "не заданы", xAge: "Возраст", xRecords: "Записей",
  },
  en: {
    title: "Quality & complaints", sub: "Non-conformance register analytics",
    refresh: "Refresh", refreshing: "Refreshing…", lastSynced: "Last synced", never: "never",
    emptyTitle: "No data yet", emptyNote: "Hit “Refresh” to pull the register from Google Sheets.",
    noMatch: "No records match the filters", vOverall: "Overall", vSup: "Brigadirs", hairWith: "With hair", hairWithout: "Without hair",
    kTotal: "Total findings", kGuest: "Guest complaints", kResolved: "Resolved",
    kOpen: "Open", kReturn: "Returns", kCritical: "Critical",
    kResolvedHint: "of those needing action", kCriticalHint: "poisoning · mold · foreign object at guest",
    kOpenHint: "open · waiting · recurring",
    kForeign: "Foreign objects", kCriticalHintProd: "poisoning · mold · foreign object",
    trendSubProd: "by brigadir",
    secProducts: "Problem products", prodSub: "by non-conformance count",
    secTrend: "Findings over time", trendSub: "by source",
    byMonth: "Month", byWeek: "Week", byYear: "Year",
    secTypes: "Finding types", secForeign: "Foreign objects", foreignSub: "by category",
    secTop: "Complaint hotspots", topProducts: "Products", topPlaces: "Stores",
    topSub: "most complained about by guests",
    secCells: "Cells at fault", cellsSub: "production non-conformances",
    secAcc: "Accountability & resolution", accBrig: "Brigadirs/TM", accMgr: "Managers",
    accSub: "records needing action; % = share resolved",
    secSupStatus: "Status by supervisor", secLeadStatus: "Status by leader",
    tglBrig: "Brigadir", tglLead: "Leader",
    supStatusSub: "corrective action closure rate",
    secMyClosure: "Corrective action closure", myClosureSub: "across your own findings",
    secAging: "Age of unresolved actions", agingSub: "how long open findings have been sitting",
    agB1: "0–7 days", agB2: "8–30 days", agB3: "31–90 days", agB4: "90+ days",
    agOldest: "oldest", agAllClear: "Nothing left unresolved",
    trendSubOwn: "your own findings", stWaitShort: "Waiting",
    stResolved: "Resolved", stNotSolved: "Not solved", stRecurring: "Recurring",
    stWaiting: "Awaiting payment, delivery, etc.",
    stTotal: "Total", tglCount: "Count", tglPct: "%",
    secSeason: "Seasonality", seasonSub: "type share, % of that month’s findings",
    seasonSubWeek: "type share, % of that week’s findings",
    secTable: "Non-conformance register", searchPh: "Store, product, brigadir, no. …",
    colDate: "Date", colSrc: "Source", colPlace: "Store / shop", colProduct: "Product",
    colType: "Type", colCat: "Category", colCell: "Cell at fault", colBrig: "Brigadir",
    colRet: "Return", colStatus: "Status", colMgr: "Manager", colNo: "No.",
    fSrc: "Source", fType: "Type", fCat: "Category", fStatus: "Status", fRet: "Return",
    fBrig: "Brigadir", fMgr: "Manager",
    yes: "Yes", no: "No", rows: "records", vsPrev: "vs previous period",
    mDesc: "Complaint description", mAction: "Corrective actions", mComment: "Comments",
    mFault: "Shop/store at fault", mCell: "Cell at fault", mReturn: "Return received", mNo: "Non-conformance no.",
    close: "Close", detail: "Non-conformance", otherWord: "Other",
    fShift: "Shift", shift: "Shift", shiftAll: "All", allBrig: "All brigadirs", mSheetName: "Name in the sheet",
    fLead: "Leader", fCell: "Cell", allLead: "All leaders", allCell: "All cells",
    grpWho: "Who & where", grpWhat: "What happened",
    narrowedBy: "Narrowed by “{x}”", noneInScope: "Nothing in this scope",
    brkByLead: "By leader", brkByCell: "By cell",
    brkNoCell: "No cell code", brkNoLead: "Leader unknown",
    brkOpen: "Show breakdown", brkClose: "Hide breakdown",
    loadFailed: "Could not load the register", retry: "Retry",
    textFailed: "Could not load the text fields",
    xBtn: "Excel", xFailed: "Export failed",
    xShOverview: "Overview", xShTrend: "Trend", xShAnalytics: "Breakdowns",
    xShSeason: "Seasonality", xShRegister: "Register",
    xKpi: "Key figures", xShare: "Share", xPeriod: "Period",
    xGenerated: "Generated", xView: "View", xHair: "Hair",
    xFilters: "Filters", xNone: "none", xAge: "Age", xRecords: "Records",
  },
};

const PAGE_SIZE = 50;

const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => { const d = new Date(s + "T00:00:00"); d.setDate(d.getDate() + n); return iso(d); };
const daysBetween = (a, b) => Math.round((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000);
const fmtDate = (s) => (s ? s.split("-").reverse().join(".") : "—");

// Monday of the ISO week the date falls in — the bucket key of the weekly trend.
const weekStart = (s) => {
  const d = new Date(s + "T00:00:00");
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return iso(d);
};
// "2026-06-09" → "09.06" (day.month) for compact week-column labels.
const ddmm = (s) => `${s.slice(8, 10)}.${s.slice(5, 7)}`;

const fmtDateTime = (iso8601) => {
  if (!iso8601) return "";
  const d = new Date(iso8601);
  return `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")}.${d.getFullYear()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

// A link that opens this page on one brigadir over a span (utils/scopeLinks.js
// `qualityLink` — the «Smena hisoboti» board's «Sifat nazorati %» cell, which
// opens the unresolved records of the month it counted). It lands on the
// «Brigadirlar» tab «Sochsiz» — the board's first lane — or «Soch bilan» when
// the link says `hair=with` (its second lane, 2026-11-13), and
// clears every record filter it does not name, so the list is exactly the
// linked scope. Read by `useUrlScope`.
//
// «Hisobotlar»'s figures open it too (2026-11-20): with no brigadir, `from` +
// `to` alone — the whole register over a month — and one `shift`.
const readLinkScope = (q) => {
  const brig = (q.get("brigadir") || "").trim();
  const span = dayParam(q, "from") && dayParam(q, "to");
  if (!brig && !span) return null;
  const shift = q.get("shift");
  return {
    quality_view: "production",
    quality_brig_sel: brig ? [brig] : null,
    quality_date_from: dayParam(q, "from"),            // none → the page's default
    quality_date_to: dayParam(q, "to"),
    quality_status_sel: listParam(q, "status", Object.keys(STATUS_COLORS)),
    quality_hair_mode: q.get("hair") === "with" ? "with" : "without",
    quality_src_sel: null,
    quality_type_sel: null,
    quality_cat_sel: null,
    quality_ret_sel: null,
    quality_shift_sel: shift === "1" || shift === "2" ? [shift] : null,
    quality_mgr_sel: null,
    quality_lead_sel: null,
    quality_cell_sel: null,
    quality_page: null,
  };
};

export default function Quality() {
  const { lang, t } = useLang();
  const { auth } = useAuth();
  const { seesAllOn } = useCapabilities();
  const { tl, tx } = useTranslit();
  const qc = useQueryClient();
  const { chartTheme, cardBg, gridColor, labelColor, legendColor } = useChartTheme();
  const { factory, current: currentFactory, enabled: factoryEnabled } = useFactory();
  // Plant switcher as a FilterPanel section (null on single-plant installs,
  // an inert chip for locked viewers).
  const factorySection = useFactorySection();
  const T = TXT[lang] || TXT.ru;
  // The detail modal describes a Russian-language register, so its field labels
  // stay Russian in every UI language — the translated/transliterated variants
  // (e.g. Uzbek Cyrillic) read badly next to the Russian data they sit above.
  const RU = TXT.ru;
  const li = LI[lang] ?? LI.ru;

  // A sheet label the dictionary doesn't know (a new type the QA team typed
  // yesterday) still has to render — transliterate it instead of dropping it.
  const L = (group, key) => (key ? (LBL[group]?.[key]?.[li] || tx(key)) : "—");

  const MONTHS = useMemo(() => {
    const f = new Intl.DateTimeFormat(lang === "en" ? "en" : "ru", { month: "short" });
    return Array.from({ length: 12 }, (_, m) => f.format(new Date(2025, m, 1)).replace(".", ""));
  }, [lang]);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["quality"],
    queryFn: () => api.get("/api/quality").then((r) => r.data),
    staleTime: 5 * 60 * 1000,
  });

  const refresh = useMutation({
    mutationFn: () => api.post("/api/quality/refresh").then((r) => r.data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["quality"] }),
  });

  // The register is one payload the page charts client-side, so the factory tab
  // narrows it HERE — at the source, before any KPI, chart, filter-option list,
  // table or export is derived. Filtering downstream instead would leave some
  // card somewhere still totalling the whole company, and there is no way to
  // spot that by looking at it.
  //
  // `fi` is the row's factory, resolved on the server from the responsible
  // supervisor (falling back to the faulting cell's owner). Rows that resolve to
  // NEITHER keep fi=null and appear only on «All factories» — visible, never
  // silently discarded, and never added to a plant they may not belong to.
  const allRows = data?.rows || [];
  const rows = useMemo(
    () => (factory == null ? allRows : allRows.filter((r) => inFactory(factory, r.fi))),
    [allRows, factory]
  );
  // id → cell name-set for every fault code that resolved to a known cell.
  const cellMap = data?.cells || {};

  // Default window: year-to-date — from Jan 1 of the current year through today.
  const today = iso(new Date());
  // Before every persisted filter below: a scope link writes them first.
  useUrlScope(readLinkScope);
  const [dateFrom, setDateFrom] = usePersistentState("quality_date_from", today.slice(0, 4) + "-01-01");
  const [dateTo, setDateTo] = usePersistentState("quality_date_to", today);

  const [srcSel, setSrcSel] = usePersistentState("quality_src_sel", []);
  const [typeSel, setTypeSel] = usePersistentState("quality_type_sel", []);
  const [catSel, setCatSel] = usePersistentState("quality_cat_sel", []);
  const [statusSel, setStatusSel] = usePersistentState("quality_status_sel", []);
  const [retSel, setRetSel] = usePersistentState("quality_ret_sel", []);
  const [brigSel, setBrigSel] = usePersistentState("quality_brig_sel", []);
  const [shiftSel, setShiftSel] = usePersistentState("quality_shift_sel", []);
  const [mgrSel, setMgrSel] = usePersistentState("quality_mgr_sel", []);
  // The «виновная ячейка» dimension: the cell itself and the leader who owns it.
  // Both ride the cells registry the backend resolved every fault code against
  // (payload `cells`), so they're independent of the supervisor matching and work
  // on BOTH tabs. Single-pick toolbar dropdowns, stored as arrays like the rest.
  const [leadSel, setLeadSel] = usePersistentState("quality_lead_sel", []);
  const [cellSel, setCellSel] = usePersistentState("quality_cell_sel", []);

  // Page-level view switch: "overall" = the whole register; "production" (the
  // «Brigadirs» tab) narrows every KPI/chart/table row to the ones the QA team
  // pinned on a matched supervisor unit (r.sup set) — regardless of source, so
  // производство, торговые точки and guest complaints all count. Brigadirs is
  // the default landing tab.
  const [view, setView] = usePersistentState("quality_view", "production");
  const isProd = view === "production";

  // Top-level «Soch bilan / Sochsiz» switch: "without" drops every hair-category
  // (соч/волос) foreign-object record from the WHOLE page — KPIs, charts, tables
  // and the previous-period deltas alike — so the register reads as if hair
  // complaints don't exist. It is the DEFAULT, and the shift report's «Bartaraf
  // etilgan %» leaves hair out for that reason; "with" keeps them.
  const [hairMode, setHairMode] = usePersistentState("quality_hair_mode", "without");

  // Brigadir (supervisor) profile: the page is locked to this one supervisor's
  // own data — no view / shift / brigadir switching, only the date range stays.
  // Their JWT role_id is their Manager.id, so resolve it to the canonical
  // platform name every matched row carries in r.sup.
  // A personal «Sahifalar ▸ Sifat» grant at "all" is exactly the exception the
  // lock exists for: that supervisor was given the whole register, so drop it.
  const lockOwn = auth?.role === "supervisor" && !seesAllOn("quality");
  const myName = useMemo(
    () => (lockOwn ? (data?.supervisors?.find((s) => s.id === auth.role_id)?.name || "") : ""),
    [lockOwn, data, auth?.role_id]
  );
  const [gran, setGran] = usePersistentState("quality_gran", "month");
  const [topMode, setTopMode] = usePersistentState("quality_top_mode", "product");
  const [accMode, setAccMode] = usePersistentState("quality_acc_mode", "brig");
  const [supStatMode, setSupStatMode] = usePersistentState("quality_sup_stat_mode", "count");
  // Whose table it is: the responsible brigadir (default, today's behaviour) or
  // the leader who owns the faulting cell. The SAME records either way — same
  // four columns, same grand total — so the switch changes who is named on the
  // left and nothing else. It can never be read as a different number of
  // problems, which is the one thing a dimension switch must never do.
  const [supStatDim, setSupStatDim] = usePersistentState("quality_sup_stat_dim", "brigadir");
  const isLeadDim = supStatDim === "leader";
  // Which brigadir rows are expanded, and what their children are grouped by.
  // Both persist with the rest of the page's view state: coming back to a page
  // that forgot what you had open is the same as never having opened it.
  const [brkDim, setBrkDim] = usePersistentState("quality_brk_dim", "leader");
  const [openSup, setOpenSup] = usePersistentState("quality_sup_open", []);
  const toggleSup = (name) =>
    setOpenSup((o) => (o.includes(name) ? o.filter((x) => x !== name) : [...o, name]));
  const [sort, setSort] = usePersistentState("quality_sort", { key: "date", dir: "desc" });
  const [page, setPage] = usePersistentState("quality_page", 1);
  const [openId, setOpenId] = useState(null);

  // Mount the charts one frame after the layout settles (same trick as Kaizen —
  // Apex measures its container on mount and would otherwise draw at the wrong width).
  const [chartsReady, setChartsReady] = useState(false);
  useEffect(() => {
    if (isLoading) return undefined;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => { raf2 = requestAnimationFrame(() => setChartsReady(true)); });
    return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); };
  }, [isLoading]);

  // Filter options come from the data itself, so a label the QA team adds
  // tomorrow shows up in the filters without a code change.
  // The responsible person, under the name the platform uses. The backend matched
  // the sheet's passport-style names against the supervisor units, so a matched
  // row reads "Хакимов Руслан" like every other page; everyone else in the
  // register (technologists, IT, logistics, individual leaders) keeps their sheet
  // name — they are genuinely not supervisors, not a failed match.
  const who = (r) => r.sup || r.b || "";

  // Stable identity of a row's cell: the registry id when the fault code resolved,
  // else the raw code — never the display name, which changes with the viewer's
  // language and would strand a saved pick the moment they switch it.
  const cellKey = (r) => (r.ci != null ? `c${r.ci}` : (r.fc ? `x${String(r.fc).trim().toUpperCase()}` : ""));
  // The record's leader: the faulting cell's «Egasi» ON THE RECORD'S DATE, as the
  // server attributed it (`ld`, services/quality_attribution.py). Empty for a
  // code that isn't a registered cell (store / warehouse codes) or a cell that
  // had no owner that day. A payload from before `ld` existed falls back to the
  // registry's current owner.
  const leaderOf = (r) => (r.ld != null ? r.ld : (r.ci != null ? (cellMap[r.ci]?.leader || "") : ""));

  // Surname + initials — full passport names ("SULTONOV ABROR ALISHEROVICH")
  // overflow chart axes and legends, so responsible people collapse to this.
  const shortName = (n) => {
    const parts = tl(n).trim().split(/\s+/);
    return parts.length < 2 ? parts[0] : `${parts[0]} ${parts.slice(1).map((p) => p[0] + ".").join("")}`;
  };

  // Brigadirs view: the responsible «Отв. бригадир/ТМ» matched a real supervisor
  // unit on our system (r.sup is set only on a match; technologists / IT /
  // individual leaders keep their sheet name in r.b and are excluded here). Source
  // is NOT restricted — a matched supervisor's rows count whether they came from
  // производство, a торговая точка or a guest complaint.
  const inView = (r) => {
    if (lockOwn) return who(r) === myName; // brigadir profile: own rows only
    return isProd ? !!r.sup : true;
  };

  // Selectable filter options are scoped to the rows the active tab can actually
  // show — so the Production tab's Brigadir list holds only matched supervisors,
  // not «Torgovaya tochka» / «IT oldel» / unmatched people that live only in Overall.
  const opts = useMemo(() => {
    const scope = rows.filter(inView);
    const uniq = (key) => [...new Set(scope.map((r) => r[key]).filter(Boolean))];
    const byCount = (fn) => {
      const c = {};
      for (const r of scope) { const k = fn(r); if (k) c[k] = (c[k] || 0) + 1; }
      return Object.keys(c).sort((a, b) => c[b] - c[a]);
    };
    // Brigadir and shift are NOT here: they are levels of the org chain below,
    // built under the levels above them. One source per dimension, or the two
    // lists drift apart.
    return {
      src: uniq("s"), type: byCount((r) => r.t), cat: byCount((r) => r.c), status: uniq("st"),
      mgr: byCount((r) => r.m),
    };
  }, [rows, view]);

  const matchesFilters = useMemo(() => {
    return (r) => {
      if (srcSel.length && !srcSel.includes(r.s)) return false;
      if (typeSel.length && !typeSel.includes(r.t)) return false;
      if (catSel.length && !catSel.includes(r.c)) return false;
      if (statusSel.length && !statusSel.includes(r.st)) return false;
      if (retSel.length && !retSel.includes(r.r ? "yes" : "no")) return false;
      if (brigSel.length && !brigSel.includes(who(r))) return false;
      if (shiftSel.length && !shiftSel.includes(String(r.sh || ""))) return false;
      if (mgrSel.length && !mgrSel.includes(r.m)) return false;
      if (leadSel.length && !leadSel.includes(leaderOf(r))) return false;
      if (cellSel.length && !cellSel.includes(cellKey(r))) return false;
      if (hairMode === "without" && r.c === "hair") return false;
      return true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [srcSel, typeSel, catSel, statusSel, retSel, brigSel, shiftSel, mgrSel, leadSel, cellSel, cellMap, hairMode]);

  const filtered = useMemo(
    () => rows.filter((r) => r.d >= dateFrom && r.d <= dateTo && inView(r) && matchesFilters(r)),
    [rows, dateFrom, dateTo, view, matchesFilters]
  );

  // Same filters, the equally long window immediately before — the KPI deltas.
  // If that window reaches back past the register's first record, the register
  // simply didn't exist yet: comparing against it would invent a +138% "rise"
  // out of missing history, so the deltas are suppressed instead.
  const { prev, prevComparable } = useMemo(() => {
    const span = daysBetween(dateFrom, dateTo) + 1;
    const pTo = addDays(dateFrom, -1);
    const pFrom = addDays(pTo, -(span - 1));
    const earliest = rows.length ? rows.reduce((m, r) => (r.d < m ? r.d : m), rows[0].d) : null;
    return {
      prev: rows.filter((r) => r.d >= pFrom && r.d <= pTo && inView(r) && matchesFilters(r)),
      prevComparable: !!earliest && pFrom >= earliest,
    };
  }, [rows, dateFrom, dateTo, view, matchesFilters]);

  const pageResetMounted = useRef(false);
  useEffect(() => {
    if (!pageResetMounted.current) { pageResetMounted.current = true; return; }
    setPage(1);
  }, [view, dateFrom, dateTo, srcSel, typeSel, catSel, statusSel, retSel, brigSel, shiftSel, mgrSel, leadSel, cellSel, hairMode]);
  // The Production tab hides the Source filter; drop any leftover source selection
  // so a "guest"-only pick carried over from Overall doesn't zero the whole page.
  useEffect(() => { if (isProd) setSrcSel([]); }, [isProd]);

  // ── analytics ─────────────────────────────────────────────────────────────
  // A foreign object is critical when it reached a guest — or, on the Production
  // tab (guest rows are excluded there), whenever it's found in a produced item.
  const isCritical = (r) =>
    r.t === "poisoning" || r.t === "mold" || (r.t === "foreign" && (r.s === "guest" || isProd));

  const kpi = useMemo(() => {
    const sum = (arr) => {
      const actionable = arr.filter((r) => ACTIONABLE.includes(r.st));
      const done = actionable.filter((r) => r.st === "done").length;
      return {
        total: arr.length,
        guest: arr.filter((r) => r.s === "guest").length,
        done,
        actionable: actionable.length,
        resolved: actionable.length ? Math.round((done / actionable.length) * 100) : 0,
        open: arr.filter((r) => OPEN_STATES.includes(r.st)).length,
        returns: arr.filter((r) => r.r).length,
        foreign: arr.filter((r) => r.t === "foreign").length,
        critical: arr.filter(isCritical).length,
      };
    };
    const cur = sum(filtered);
    const old = sum(prev);
    const delta = (a, b) => (prevComparable && b ? Math.round(((a - b) / b) * 100) : null);
    return {
      ...cur,
      dTotal: delta(cur.total, old.total),
      dGuest: delta(cur.guest, old.guest),
      dResolved: prevComparable && old.actionable ? cur.resolved - old.resolved : null,
      dOpen: delta(cur.open, old.open),
      dReturns: delta(cur.returns, old.returns),
      dCritical: delta(cur.critical, old.critical),
      dForeign: delta(cur.foreign, old.foreign),
      guestPct: cur.total ? Math.round((cur.guest / cur.total) * 100) : 0,
      returnPct: cur.total ? Math.round((cur.returns / cur.total) * 100) : 0,
      foreignPct: cur.total ? Math.round((cur.foreign / cur.total) * 100) : 0,
    };
  }, [filtered, prev, prevComparable]);

  const A = useMemo(() => {
    // Trend — one bucket per month or per ISO week. Overall stacks by source;
    // the Production tab stacks by responsible supervisor (top-6 by volume, the
    // rest folded into a single «Прочие» band).
    const trendKeyOf = isProd ? who : (r) => r.s;
    let trendKeys;
    if (isProd) {
      const totals = {};
      for (const r of filtered) { const k = who(r); if (k) totals[k] = (totals[k] || 0) + 1; }
      const ranked = Object.keys(totals).sort((a, b) => totals[b] - totals[a]);
      const top = ranked.slice(0, 6);
      trendKeys = ranked.length > top.length ? [...top, OTHER_KEY] : top;
    } else {
      trendKeys = ["production", "guest", "store"];
    }
    const trendTop = new Set(trendKeys);
    const buckets = {};
    for (const r of filtered) {
      const key = gran === "month" ? r.d.slice(0, 7) : weekStart(r.d);
      const b = buckets[key] || (buckets[key] = { key });
      let k = trendKeyOf(r);
      if (isProd) { if (!k) continue; if (!trendTop.has(k)) k = OTHER_KEY; }
      if (k && trendTop.has(k)) b[k] = (b[k] || 0) + 1;
    }
    const trend = Object.values(buckets).sort((a, b) => a.key.localeCompare(b.key));

    const count = (arr, key) => {
      const c = {};
      for (const r of arr) { const k = r[key]; if (k) c[k] = (c[k] || 0) + 1; }
      return Object.entries(c).map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n);
    };

    const types = count(filtered, "t");
    const cats = count(filtered.filter((r) => r.c), "c");

    // Hotspots: guest complaints on Overall; on Production it's the most
    // defect-prone produced items (all production rows, stores don't apply).
    const hotBase = isProd ? filtered : filtered.filter((r) => r.s === "guest");
    const topProducts = count(hotBase, "pr").slice(0, 10);
    const topPlaces = count(hotBase, "pl").slice(0, 10);

    // Cells at fault: only rows the QA team actually pinned on a production
    // cell. Counted per CODE — the axis names the code and the cell's leader,
    // never the workshop (utils/cellName.js).
    const cellRows = filtered.filter((r) => r.f && (r.cn || r.fc));
    const cellCounts = {};
    for (const r of cellRows) {
      const k = cellCodeOf(r, cellMap) || r.fc;
      if (!k) continue;
      const leader = r.ci != null ? tl(cellMap[r.ci]?.leader || "") : "";
      const c = cellCounts[k] || (cellCounts[k] = { k, n: 0, leader });
      c.n++;
    }
    const topCells = Object.values(cellCounts).sort((a, b) => b.n - a.n).slice(0, 10);

    // Accountability — resolution split per responsible person. Brigadir mode
    // keys on the matched supervisor unit, so the sheet's spelling variants of
    // one person collapse into the single unit the platform knows.
    const accOf = (nameOf) => {
      const map = {};
      for (const r of filtered) {
        const k = nameOf(r);
        if (!k || !ACTIONABLE.includes(r.st)) continue;
        const m = map[k] || (map[k] = { name: k, done: 0, open: 0, waiting: 0, repeat: 0, total: 0 });
        m[r.st]++; m.total++;
      }
      return Object.values(map).sort((a, b) => b.total - a.total).slice(0, 12);
    };
    const acc = accOf(accMode === "brig" ? who : (r) => r.m);

    return { trend, trendKeys, types, cats, topProducts, topPlaces, topCells, acc };
  }, [filtered, gran, accMode, isProd, cellMap, lang]);

  // ── Seasonality card, its own time axis (independent of the page filters that
  // still narrow every row): yearly = 12 calendar months of a chosen year;
  // weekly = one column per ISO week across the page date range. 12 VISIBLE data
  // columns — scroll past 12, blank-pad under 12 (see SeasonalityHeatmap).
  const [seasonMode, setSeasonMode] = usePersistentState("quality_season_mode", "year");
  const [seasonYear, setSeasonYear] = usePersistentState("quality_season_year", null);

  const seasonYears = useMemo(() => {
    const ys = new Set();
    for (const r of rows) if (r.d) ys.add(r.d.slice(0, 4));
    return [...ys].sort((a, b) => b.localeCompare(a));
  }, [rows]);

  useEffect(() => {
    if (seasonYear == null && seasonYears.length) {
      const cur = String(new Date().getFullYear());
      setSeasonYear(seasonYears.includes(cur) ? cur : seasonYears[0]);
    }
  }, [seasonYears, seasonYear]);

  const season = useMemo(() => {
    const base = rows.filter((r) => inView(r) && matchesFilters(r));
    let labels, indexOf, scoped;
    if (seasonMode === "week") {
      // Every ISO week (Mon-start) in the page range gets a column — including
      // weeks with zero findings, so the axis reads as a continuous timeline.
      scoped = base.filter((r) => r.d >= dateFrom && r.d <= dateTo);
      const keys = [];
      const endW = weekStart(dateTo);
      for (let w = weekStart(dateFrom); w <= endW; w = addDays(w, 7)) keys.push(w);
      const pos = new Map(keys.map((k, i) => [k, i]));
      labels = keys.map((k) => `${ddmm(k)}–${ddmm(addDays(k, 6))}`);
      indexOf = (r) => pos.get(weekStart(r.d)) ?? -1;
    } else {
      scoped = seasonYear ? base.filter((r) => r.d.slice(0, 4) === seasonYear) : base;
      labels = MONTHS;
      indexOf = (r) => parseInt(r.d.slice(5, 7), 10) - 1;
    }
    const n = labels.length;
    const colTotals = Array(n).fill(0);
    const typeCol = {};
    const typeCount = {};
    for (const r of scoped) {
      const c = indexOf(r);
      if (c < 0 || c >= n) continue;
      colTotals[c]++;
      if (!r.t) continue;
      typeCount[r.t] = (typeCount[r.t] || 0) + 1;
      (typeCol[r.t] || (typeCol[r.t] = Array(n).fill(0)))[c]++;
    }
    // Rows = the seven most common types within this card's own scope.
    const rowTypes = Object.keys(typeCount).sort((a, b) => typeCount[b] - typeCount[a]).slice(0, 7);
    const matrix = rowTypes.map((k) => ({
      k,
      data: (typeCol[k] || Array(n).fill(0)).map((cnt, c) =>
        colTotals[c] ? Math.round((cnt / colTotals[c]) * 1000) / 10 : 0
      ),
    }));
    return { labels, colTotals, matrix };
  }, [rows, view, matchesFilters, seasonMode, seasonYear, dateFrom, dateTo, MONTHS]);

  // ── the leader roster ─────────────────────────────────────────────────────
  // Leader rows are seeded from the CELLS REGISTRY, never from the records: a
  // leader whose window is clean has no record to be derived from, and a table
  // built only out of complaints quietly answers «who had a problem» while
  // looking like it answers «how is each leader doing». So every leader who owns
  // a cell gets a row, zeros included.
  //
  // ORG-level filters — plant, shift, brigadir, leader, cell — narrow the roster,
  // because a leader outside them was never in scope: listing them at 0/0/0/0
  // would read as a clean record when it actually means «not this shift». RECORD
  // filters (period, status, type, category, source…) deliberately do NOT narrow
  // it — a leader with nothing in the window is exactly the zero row worth
  // seeing. `mid/sup/sh/fi` ride each cell in the payload for precisely this.
  const leadRoster = useMemo(() => {
    if (!isProd || !isLeadDim) return null;
    const out = {};
    for (const c of Object.values(cellMap)) {
      if (!c?.leader) continue;
      if (!inFactory(factory, c.fi)) continue;
      if (shiftSel.length && !shiftSel.includes(String(c.sh || ""))) continue;
      if (brigSel.length && !brigSel.includes(c.sup)) continue;
      if (leadSel.length && !leadSel.includes(c.leader)) continue;
      if (cellSel.length && !cellSel.includes(`c${c.id}`)) continue;
      (out[c.leader] || (out[c.leader] = [])).push(c);
    }
    return out;
  }, [cellMap, isProd, isLeadDim, factory, shiftSel, brigSel, leadSel, cellSel]);

  // Brigadirs tab — per-supervisor resolution matrix for the status table that
  // sits under the KPI strip. The four actionable statuses map one-to-one onto
  // the four columns the table shows (done → resolved, open → not solved,
  // waiting → waiting, repeat → recurring); «мера не требуется» rows are
  // excluded, as everywhere resolution is measured. The four status columns are
  // non-overlapping and sum to Total. Rows are alphabetical by the platform
  // (transliterated) name.
  //
  // In Leader mode the same records are re-cut by the leader who owns the
  // FAULTING CELL — the only leader link a record has. Nothing is re-scoped and
  // nothing is added: the four columns and the grand total are identical in both
  // modes, only the name on the left changes. Records whose cell resolves to no
  // leader (store / warehouse codes, cells nobody holds) collect in one trailing
  // «leader unknown» row rather than vanishing, so the columns still sum to the
  // KPI strip above.
  const supStatus = useMemo(() => {
    if (!isProd) return [];
    const map = {};
    // Roster first: a leader with a clean window holds their place in the
    // alphabet instead of appearing only on the days something went wrong.
    if (leadRoster) for (const name of Object.keys(leadRoster))
      map[name] = { name, label: tl(name), fold: false, ...emptySplit() };
    for (const r of filtered) {
      if (!who(r) || !ACTIONABLE.includes(r.st)) continue;
      const ld = isLeadDim ? leaderOf(r) : who(r);
      const k = isLeadDim && !ld ? F_NOLEAD : ld;
      const m = map[k] || (map[k] = {
        name: k, fold: k === F_NOLEAD,
        label: k === F_NOLEAD ? T.brkNoLead : tl(k),
        ...emptySplit(),
      });
      bumpStatus(m, r.st);
    }
    // Alphabetical, so the table doubles as a register you can look a name up
    // in; the nameless bucket trails.
    return Object.values(map).sort((a, b) =>
      (a.fold ? 1 : 0) - (b.fold ? 1 : 0) || a.label.localeCompare(b.label));
  }, [filtered, isProd, isLeadDim, leadRoster, cellMap, tl, T]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── what sits UNDER an expanded brigadir row ──────────────────────────────
  // The record's own «Aybdor yacheyka» code IS the grouping — who owns that cell
  // is not consulted. The register names a responsible brigadir in one column and
  // a cell in another, and they disagree on a small slice of the rows; filing the
  // disagreement into a bucket meant a reader had to be told what the bucket was
  // before the table made sense, which is a table that failed.
  //
  // A code the cells registry has never heard of still names itself — cellCodeOf
  // falls back to the sheet's raw code — so it becomes its own row rather than a
  // third of the tab disappearing into «unresolved».
  //
  // Only two things have no name to show: a blank code (27 rows in the whole
  // register), and, in leader mode, a cell no leader is registered against. They
  // trail the list so the children still sum to the «Jami» directly above.
  //
  // Under a LEADER row the children are always that leader's cells — a leader
  // owns cells, so there is no second dimension to offer and the header's
  // leader/cell toggle steps aside. Every cell they own is seeded at zero first,
  // so an expanded leader shows their whole workshop rather than only the corner
  // of it that generated a complaint.
  const breakdown = useMemo(() => {
    if (!isProd) return {};
    const out = {};
    const bucket = (k) => out[k] || (out[k] = { kids: {}, rows: [] });

    if (isLeadDim && leadRoster) {
      for (const [name, cells] of Object.entries(leadRoster)) {
        const b = bucket(name);
        for (const c of cells) {
          const key = `c${c.id}`;
          b.kids[key] = { key, fold: false, ...emptySplit(),
            label: c.verifix_code || "", leader: tl(c.leader || "") };
        }
      }
    }

    for (const r of filtered) {
      if (!who(r) || !ACTIONABLE.includes(r.st)) continue;
      const nm = isLeadDim ? (leaderOf(r) || F_NOLEAD) : who(r);
      const b = bucket(nm);
      const c = r.ci != null ? cellMap[r.ci] : null;

      let key, label, leader = "";
      if (isLeadDim || brkDim === "cell") {
        // Shown as the code, hovered as code · leader.
        label = cellCodeOf(r, cellMap);
        leader = tl(leaderOf(r));
        // Registry hit → key by cell id, so two spellings of one cell merge.
        // Otherwise the code stands on its own.
        key = c ? `c${c.id}` : `raw:${label}`;
        if (!label) { key = F_NOCELL; label = T.brkNoCell; leader = ""; }
      } else if (leaderOf(r)) {
        key = `l${leaderOf(r)}`; label = tl(leaderOf(r));
      } else {
        key = F_NOLEAD; label = T.brkNoLead;
      }

      const kid = b.kids[key] || (b.kids[key] = { key, label, leader, fold: FOLDS.includes(key), ...emptySplit() });
      bumpStatus(kid, r.st);
    }
    for (const b of Object.values(out)) {
      // By volume — the biggest contributor is the one to act on. The two
      // nameless buckets trail in a fixed order so they never jump around.
      b.rows = Object.values(b.kids).sort((x, y) =>
        (x.fold ? 1 : 0) - (y.fold ? 1 : 0) ||
        (x.fold ? FOLDS.indexOf(x.key) - FOLDS.indexOf(y.key) : 0) ||
        y.total - x.total ||
        x.label.localeCompare(y.label));
      delete b.kids;
    }
    return out;
  }, [filtered, isProd, isLeadDim, leadRoster, brkDim, cellMap, lang, tl, T]); // eslint-disable-line react-hooks/exhaustive-deps

  // Anything with records has a breakdown now, so the chevron simply follows the
  // row's total — it can't appear and vanish as the reader flips leader ⇄ cell.
  const canOpen = (name) => (breakdown[name]?.rows.length || 0) > 0;
  // Is anything actually expanded — the signal the header's leader/cell toggle
  // and the export's dimension caption both hang off.
  const anyOpen = supStatus.some((s) => openSup.includes(s.name) && canOpen(s.name));

  // ── table ─────────────────────────────────────────────────────────────────
  const sorted = useMemo(() => {
    const val = (r) => {
      switch (sort.key) {
        case "no":      return r.no || "";
        case "date":    return r.d || "";
        case "src":     return L("src", r.s);
        case "place":   return r.pl || "";
        case "product": return r.pr || "";
        case "type":    return L("type", r.t);
        case "cat":     return L("cat", r.c);
        case "cell":    return cellCodeOf(r, cellMap);
        case "brig":    return tl(who(r));
        case "ret":     return r.r ? "1" : "0";
        case "status":  return L("st", r.st);
        default:        return "";
      }
    };
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => String(val(a)).localeCompare(String(val(b)), undefined, { numeric: true }) * dir);
  }, [filtered, sort, tl, tx, li, cellMap, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const pageRows = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const onSort = (key) => setSort((s) => ({ key, dir: s.key === key && s.dir === "desc" ? "asc" : "desc" }));

  const { data: detail, isFetching: detailLoading, error: detailError } = useQuery({
    queryKey: ["quality-row", openId],
    queryFn: () => api.get(`/api/quality/${openId}`).then((r) => r.data),
    enabled: openId != null,
  });

  // The clicked row, straight from the list payload — the modal paints from it
  // without waiting on the network.
  const openRow = useMemo(() => rows.find((r) => r.id === openId) || null, [rows, openId]);

  // ── filter panel ──────────────────────────────────────────────────────────
  const optFilter = (o, sel, set, group, icon) => ({
    key: group, icon, label: o.label, active: sel.length > 0,
    display: `${sel.length} ${t("filter.selected2")}`,
    onClear: () => set([]),
    render: () => (
      <OptsFilter opts={o.opts} sel={sel} onChange={set}
        render={(k) => (
          <span className="inline-flex items-center gap-1.5 min-w-0">
            {o.dot && <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: o.dot(k) }} />}
            <span className="truncate">{o.render ? o.render(k) : k}</span>
          </span>
        )} />
    ),
  });

  const filterSections = [
    // Source is a single constant on the Production tab (always «Производство») —
    // drop the filter there.
    ...(!isProd ? [optFilter({ label: T.fSrc, opts: opts.src, render: (k) => L("src", k), dot: (k) => SRC_COLORS[k] || C_NA }, srcSel, setSrcSel, "src", Layers)] : []),
    optFilter({ label: T.fType, opts: opts.type, render: (k) => L("type", k), dot: (k) => TYPE_COLORS[k] || C_NA }, typeSel, setTypeSel, "type", Tag),
    optFilter({ label: T.fCat, opts: opts.cat, render: (k) => L("cat", k), dot: (k) => CAT_COLORS[k] || C_NA }, catSel, setCatSel, "cat", Bug),
    optFilter({ label: T.fStatus, opts: opts.status, render: (k) => L("st", k), dot: (k) => STATUS_COLORS[k] || C_NA }, statusSel, setStatusSel, "status", CircleDot),
    optFilter({ label: T.fRet, opts: ["yes", "no"], render: (k) => (k === "yes" ? T.yes : T.no) }, retSel, setRetSel, "ret", Undo2),
  ];
  // «Руководитель» is a person the sheet names on the record, not a level of the
  // org chain — it narrows nothing below it and nothing above narrows it. It
  // still belongs among the people: somebody hunting for a name looks there.
  const mgrSection = optFilter({ label: T.fMgr, opts: opts.mgr, render: (k) => tl(k) }, mgrSel, setMgrSel, "mgr", UserCog);

  // ── the org chain: plant → shift → brigadir → leader → cell ─────────────────
  // ONE chain, identical on both tabs (Overall used to carry its own checkbox
  // copies of shift + brigadir, so the same dimension looked like two different
  // filters depending on which tab you were on). Each level is built UNDER the
  // levels above it and nothing below, so a pick can never name a combination
  // the plant does not have — the Lider list under a brigadir holds that
  // brigadir's leaders, not all ninety of them.
  //
  // Levels are single-pick: with more than one parent selected there is no
  // honest way to say what the child list is scoped to, and the whole point of
  // the chain is that the note above each list can name its parent.
  const shiftTab = shiftSel.length === 1 && ["1", "2"].includes(shiftSel[0]) ? shiftSel[0] : "all";
  const brigPick = brigSel[0] || "";
  const leadPick = leadSel[0] || "";
  // A multi-pick left over from the old checkbox controls can't be expressed by
  // the pickers — they'd show the first value while the page filtered by all of
  // them. Collapse it once at mount to what the control actually displays.
  useEffect(() => {
    if (shiftSel.length > 1) setShiftSel([]);
    if (brigSel.length > 1) setBrigSel(brigSel.slice(0, 1));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Does a row sit under the chain levels ABOVE the one being built? (The plant
  // is already gone from `rows`, so it never appears here.)
  const inShift = (r) => shiftTab === "all" || String(r.sh ?? "") === shiftTab;
  const inBrig = (r) => !brigPick || who(r) === brigPick;
  const inLead = (r) => !leadPick || leaderOf(r) === leadPick;

  // BRIGADIR — everyone the active tab holds responsible, inside the picked
  // shift, most-affected first. On Production `inView` keeps this to matched
  // supervisor units; on Overall it also carries the register's non-supervisor
  // responsibles (торговая точка, IT, technologists), who exist there and must
  // stay pickable.
  const brigOpts = useMemo(() => {
    const c = {};
    for (const r of rows) {
      if (!inView(r) || !inShift(r)) continue;
      const k = who(r);
      if (k) c[k] = (c[k] || 0) + 1;
    }
    const out = Object.keys(c).sort((a, b) => c[b] - c[a]);
    // The reader's own pick stays offered, last, while it names a unit that
    // owns a cell in scope — even with no record at all. A unit nobody ever
    // filed against (one that exists to measure a single cell's load) is a real
    // answer, «nothing here», and the «Smena hisoboti» board links to exactly
    // that; dropping the pick instead would widen the page to every brigadir.
    if (brigPick && !c[brigPick] && Object.values(cellMap).some((cell) =>
      cell?.sup === brigPick
      && inFactory(factory, cell.fi)
      && (shiftTab === "all" || String(cell.sh ?? "") === shiftTab))) {
      out.push(brigPick);
    }
    return out;
  }, [rows, view, shiftTab, brigPick, cellMap, factory]); // eslint-disable-line react-hooks/exhaustive-deps

  // LEADER — every leader the in-scope RECORDS blame, and, once a brigadir is
  // picked, that brigadir's whole team from the CELLS REGISTRY. Both halves are
  // needed and neither is right alone:
  //  · records only would drop a leader whose window is clean — the register's
  //    own leader roster lists them at zero for exactly that reason, and a
  //    filter that cannot reach a row the page shows is broken;
  //  · registry only would drop a leader whose cell was blamed by a record
  //    filed against a DIFFERENT brigadir's unit — the faulting cell and the
  //    responsible person need not belong together.
  // The registry half joins only under a brigadir, so narrowing can never make
  // this list longer than the unnarrowed one. Ordered by what each leader
  // carries in the current scope, zero-record leaders last, alphabetically.
  const leadOpts = useMemo(() => {
    const inScope = new Set();
    if (brigPick) {
      for (const c of Object.values(cellMap)) {
        if (!c?.leader || c.sup !== brigPick) continue;
        if (!inFactory(factory, c.fi)) continue;
        if (shiftTab !== "all" && String(c.sh ?? "") !== shiftTab) continue;
        inScope.add(c.leader);
      }
    }
    const n = {};
    for (const r of rows) {
      if (!inView(r) || !inShift(r) || !inBrig(r)) continue;
      const k = leaderOf(r);
      if (!k) continue;
      n[k] = (n[k] || 0) + 1;
      inScope.add(k);
    }
    return [...inScope].sort(
      (a, b) => (n[b] || 0) - (n[a] || 0) || tl(a).localeCompare(tl(b))
    );
  }, [rows, view, cellMap, factory, shiftTab, brigPick, tl]); // eslint-disable-line react-hooks/exhaustive-deps

  // CELL — the same shape one level down: every code the in-scope records blame
  // (including the ones the registry never heard of — store and warehouse codes,
  // which have no owner and so drop out the moment a person is picked), plus,
  // under a picked person, the cells that person owns even where nothing was
  // filed against them. Labelled «code · workshop name» — the form the «Виновные
  // ячейки» chart uses — so searching the bare code from the QA sheet finds it.
  const cellOpts = useMemo(() => {
    const acc = {};
    const put = (key, label) => acc[key] || (acc[key] = { value: key, label, n: 0 });
    if (brigPick || leadPick) {
      for (const c of Object.values(cellMap)) {
        if (!c?.id) continue;
        if (!inFactory(factory, c.fi)) continue;
        if (shiftTab !== "all" && String(c.sh ?? "") !== shiftTab) continue;
        if (brigPick && c.sup !== brigPick) continue;
        if (leadPick && c.leader !== leadPick) continue;
        put(`c${c.id}`, cellLabel(c.verifix_code, tl(c.leader || "")));
      }
    }
    for (const r of rows) {
      if (!inView(r) || !inShift(r) || !inBrig(r) || !inLead(r)) continue;
      const k = cellKey(r);
      if (!k) continue;
      const c = r.ci != null ? cellMap[r.ci] : null;
      put(k, cellLabel(cellCodeOf(r, cellMap) || r.fc, tl(c?.leader || ""))).n++;
    }
    return Object.values(acc).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  }, [rows, view, cellMap, lang, factory, shiftTab, brigPick, leadPick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Narrowing a level strands the picks below it — a brigadir from the other
  // shift, a leader from the other brigadir, a cell from the other leader. Each
  // one would leave the page blank while its own control still displayed a
  // perfectly reasonable-looking name, so a pick that its own list no longer
  // offers is dropped as the level above it changes. Nothing runs before the
  // register has loaded: with `rows` still empty every list is empty, and a
  // remembered pick would be wiped on the way in.
  const chainReady = !!data && !isLoading;
  useEffect(() => {
    if (!chainReady || !brigSel.length) return;
    const ok = new Set(brigOpts);
    const kept = brigSel.filter((b) => ok.has(b));
    if (kept.length !== brigSel.length) setBrigSel(kept);
  }, [brigOpts, chainReady]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!chainReady || !leadSel.length) return;
    const ok = new Set(leadOpts);
    const kept = leadSel.filter((l) => ok.has(l));
    if (kept.length !== leadSel.length) setLeadSel(kept);
  }, [leadOpts, chainReady]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!chainReady || !cellSel.length) return;
    const ok = new Set(cellOpts.map((o) => o.value));
    const kept = cellSel.filter((k) => ok.has(k));
    if (kept.length !== cellSel.length) setCellSel(kept);
  }, [cellOpts, chainReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const clearAllFilters = () => {
    setSrcSel([]); setTypeSel([]); setCatSel([]); setStatusSel([]); setRetSel([]); setBrigSel([]); setShiftSel([]); setMgrSel([]);
    setLeadSel([]); setCellSel([]);
  };

  // ── one consolidated filter zone ───────────────────────────────────────────
  // Two groups, in the order a person actually narrows a register: «who and
  // where» — the org chain, plant → shift → brigadir → leader → cell, each level
  // scoping the next — then «what happened», the record filters. Ten anonymous
  // rows in one stack was the thing that made this panel hard to hold: nothing
  // said which controls were related, so the chain read as ten independent
  // dropdowns and the Lider list looked broken when it listed the whole plant.
  //
  // Every list a level above it narrowed says so above itself (`note`), and a
  // level narrowed down to nothing offers the way back out instead of an empty
  // box (`empty`) — a short list must never be mistaken for missing data.
  //
  // A list is scoped by the WHOLE chain above it, but the note names only the
  // NEAREST narrowing level: that is the control the user has to touch to get a
  // missing name back, and one short line beats a recital of the chain.
  const shiftLabel = shiftTab === "all" ? null : `${T.shift} ${shiftTab}`;
  const chainNote = (parents, n) => {
    const p = parents.filter(Boolean).pop();
    return p ? `${T.narrowedBy.replace("{x}", p)} · ${n}` : null;
  };
  const widenTo = (label, onClick) => (
    <div className="text-center py-1">
      <p className="text-xs mb-2" style={{ color: "var(--text-3)" }}>{T.noneInScope}</p>
      <Button size="sm" variant="secondary" onClick={onClick}>{label}</Button>
    </div>
  );
  const clearShift = () => widenTo(T.shiftAll, () => setShiftSel([]));
  const clearBrig = () => widenTo(T.allBrig, () => setBrigSel([]));
  const clearLead = () => widenTo(T.allLead, () => setLeadSel([]));

  const pageSections = [
    ...(factorySection ? [{ ...factorySection, group: T.grpWho }] : []),
    // Shift and brigadir are the same two controls on both tabs — the register
    // they narrow is the same register, and a dimension that changes shape when
    // you switch view has to be re-learned every time.
    ...(!lockOwn ? [{
      key: "shiftTab", icon: Layers, label: T.fShift, group: T.grpWho,
      active: shiftTab !== "all",
      display: shiftTab !== "all" ? `${T.shift} ${shiftTab}` : "",
      onClear: () => setShiftSel([]),
      render: () => (
        <SegmentedToggle fill value={shiftTab}
          onChange={(v) => setShiftSel(v === "all" ? [] : [v])}
          options={[["all", T.shiftAll], ["1", `${T.shift} 1`], ["2", `${T.shift} 2`]]} />
      ),
    }, {
      key: "brigPick", icon: Wrench, label: T.fBrig, group: T.grpWho,
      active: !!brigPick,
      display: brigPick ? shortName(brigPick) : "",
      onClear: () => setBrigSel([]),
      render: ({ close } = {}) => (
        <PickFilter searchable close={close}
          note={chainNote([shiftLabel], brigOpts.length)}
          empty={shiftLabel ? clearShift() : null}
          // Surname + initials: three-word passport names truncate to nothing
          // useful in a 300px panel, and the full name still rides the tooltip.
          opts={[{ value: "", label: T.allBrig }, ...brigOpts.map((s) => ({ value: s, label: shortName(s), title: tl(s) }))]}
          value={brigPick}
          onChange={(v) => setBrigSel(v ? [v] : [])} />
      ),
    }, {
      key: "leadPick", icon: UserRound, label: T.fLead, group: T.grpWho,
      active: !!leadPick,
      display: leadPick ? shortName(leadPick) : "",
      onClear: () => setLeadSel([]),
      render: ({ close } = {}) => (
        <PickFilter searchable close={close}
          note={chainNote([shiftLabel, brigPick && shortName(brigPick)], leadOpts.length)}
          empty={brigPick ? clearBrig() : shiftLabel ? clearShift() : null}
          opts={[{ value: "", label: T.allLead }, ...leadOpts.map((s) => ({ value: s, label: shortName(s), title: tl(s) }))]}
          value={leadPick}
          onChange={(v) => setLeadSel(v ? [v] : [])} />
      ),
    }, {
      key: "cellPick", icon: Boxes, label: T.fCell, group: T.grpWho,
      active: cellSel.length > 0,
      display: cellSel.length
        ? (cellOpts.find((o) => o.value === cellSel[0])?.label || cellSel[0])
        : "",
      onClear: () => setCellSel([]),
      render: ({ close } = {}) => (
        <PickFilter searchable close={close}
          note={chainNote([shiftLabel, brigPick && shortName(brigPick), leadPick && shortName(leadPick)], cellOpts.length)}
          empty={leadPick ? clearLead() : brigPick ? clearBrig() : null}
          opts={[{ value: "", label: T.allCell }, ...cellOpts.map((o) => ({ value: o.value, label: o.label, title: o.label }))]}
          value={cellSel[0] || ""}
          onChange={(v) => setCellSel(v ? [v] : [])} />
      ),
    }] : []),
    { ...mgrSection, group: T.grpWho },
    ...filterSections.map((s) => ({ ...s, group: T.grpWhat })),
  ];

  // ── charts ────────────────────────────────────────────────────────────────
  const cardStyle = { background: "var(--bg-card)", border: "1px solid var(--border)" };

  // zoom/selection off: Apex turns a drag on an area chart into a zoom-selection
  // box, which does nothing useful here (the date range is the toolbar's job) and
  // just leaves the chart stuck in a zoomed state with no toolbar to reset it.
  const baseChart = {
    fontFamily: "inherit",
    toolbar: { show: false },
    background: "transparent",
    animations: { enabled: false },
    zoom: { enabled: false },
    selection: { enabled: false },
  };

  // Stacked area — solid fills with a 2px card-coloured seam between bands
  // (translucent fills multiply into mud where they overlap). Overall stacks by
  // source; Production stacks by responsible supervisor, «Прочие» pinned last.
  const trendOrder = A.trendKeys
    .map((k) => ({ k, n: A.trend.reduce((s, b) => s + (b[k] || 0), 0) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => (a.k === OTHER_KEY ? 1 : b.k === OTHER_KEY ? -1 : b.n - a.n));

  const trendColorAt = (k, i) =>
    !isProd ? (SRC_COLORS[k] || C_NA) : (k === OTHER_KEY ? C_NA : SUP_PALETTE[i % SUP_PALETTE.length]);
  const trendName = (k) =>
    !isProd ? L("src", k) : (k === OTHER_KEY ? T.otherWord : shortName(k));

  const trendLabels = A.trend.map((b) =>
    gran === "month"
      ? `${MONTHS[parseInt(b.key.slice(5, 7), 10) - 1]} ${b.key.slice(2, 4)}`
      : fmtDate(b.key).slice(0, 5)
  );
  const areaOpts = {
    chart: { ...baseChart, type: "area", stacked: true, theme: chartTheme },
    theme: chartTheme,
    colors: trendOrder.map((x, i) => trendColorAt(x.k, i)),
    fill: { type: "solid", opacity: 1 },
    stroke: { curve: "smooth", width: 2, colors: trendOrder.map(() => cardBg) },
    dataLabels: { enabled: false },
    xaxis: {
      categories: trendLabels,
      labels: { style: { colors: labelColor, fontSize: "10px" }, rotate: 0, hideOverlappingLabels: true },
      axisBorder: { show: false }, axisTicks: { show: false },
    },
    yaxis: { labels: { style: { colors: labelColor, fontSize: "10px" } } },
    grid: { borderColor: gridColor, strokeDashArray: 3, padding: { left: 4, right: 8 } },
    legend: { show: !lockOwn, position: "top", horizontalAlign: "right", markers: { radius: 4 }, labels: { colors: legendColor }, fontSize: "11px" },
    tooltip: { theme: chartTheme.mode, shared: true, intersect: false },
  };
  const areaSeries = trendOrder.map((x) => ({
    name: trendName(x.k),
    data: A.trend.map((b) => b[x.k] || 0),
  }));

  const topTypes = A.types.slice(0, 8);
  const otherTypes = A.types.slice(8).reduce((s, x) => s + x.n, 0);
  const donutLabels = [...topTypes.map((x) => L("type", x.k)), ...(otherTypes ? [T.otherWord] : [])];
  const donutSeries = [...topTypes.map((x) => x.n), ...(otherTypes ? [otherTypes] : [])];
  const donutOpts = {
    chart: { ...baseChart, type: "donut" },
    theme: chartTheme,
    labels: donutLabels,
    colors: [...topTypes.map((x) => TYPE_COLORS[x.k] || C_NA), ...(otherTypes ? [C_NA] : [])],
    stroke: { width: 2, colors: [cardBg] },
    dataLabels: {
      enabled: true,
      formatter: (v) => (v >= 6 ? `${Math.round(v)}%` : ""),
      style: { fontSize: "10px", fontWeight: 700, colors: ["#fff"] },
      dropShadow: { enabled: false },
    },
    plotOptions: {
      pie: {
        donut: {
          size: "68%",
          labels: {
            show: true,
            total: {
              show: true, showAlways: true, label: T.kTotal, fontSize: "11px", color: labelColor,
              formatter: () => filtered.length.toLocaleString("ru-RU"),
            },
            value: { fontSize: "20px", fontWeight: 700, color: legendColor },
            name: { fontSize: "11px", color: labelColor },
          },
        },
      },
    },
    legend: { show: false },
    tooltip: { theme: chartTheme.mode, y: { formatter: (v) => `${v} ${T.rows}` } },
  };

  // Supervisor view: the per-supervisor status matrix collapses to a single row,
  // so it is rendered as a full-width closure ribbon instead — the same four
  // buckets as one 100% band, plus per-bucket movement against the previous
  // window (which the table never carried).
  const myClosure = useMemo(() => {
    if (!lockOwn) return null;
    const cur = statusSplit(filtered), old = statusSplit(prev);
    const rate = (m) => (m.total ? (m.resolved / m.total) * 100 : 0);
    const d = (a, b) => (prevComparable ? a - b : null);
    return {
      ...cur,
      rate: rate(cur),
      // percentage points, one decimal — a share can't move in whole units here
      dRate: prevComparable && old.total ? Math.round((rate(cur) - rate(old)) * 10) / 10 : null,
      dResolved: d(cur.resolved, old.resolved),
      dNotSolved: d(cur.notSolved, old.notSolved),
      dRecurring: d(cur.recurring, old.recurring),
      dWaiting: d(cur.waiting, old.waiting),
    };
  }, [lockOwn, filtered, prev, prevComparable]);

  // …and what is still open, aged by days since the record's date — the ribbon
  // says how much is closed, this says which of the rest is going stale.
  const aging = useMemo(() => {
    if (!lockOwn) return null;
    const buckets = [7, 30, 90, Infinity].map((max, i) => ({ max, c: AGE_RAMP[i], n: 0 }));
    let oldest = null;
    for (const r of filtered) {
      if (!OPEN_STATES.includes(r.st) || !r.d) continue;
      const age = Math.max(0, daysBetween(r.d, today));
      (buckets.find((b) => age <= b.max) || buckets[3]).n++;
      if (!oldest || r.d < oldest) oldest = r.d;
    }
    return {
      buckets, oldest,
      total: buckets.reduce((s, b) => s + b.n, 0),
      max: Math.max(1, ...buckets.map((b) => b.n)),
    };
  }, [lockOwn, filtered, today]);

  // Ribbon segments / legs — status traffic-light + the waiting purple. `invert`
  // is the direction that counts as good: only «resolved» wants to grow.
  // The brigadir's own half of the drill-down. They ARE the parent row, so there
  // is nothing to expand — the breakdown is simply always there under the hero,
  // one compact ribbon per leader (or per cell). Same org-truthful rule and the
  // same fold buckets as the table, so a brigadir and the office are reading the
  // same numbers cut the same way, never two versions of "their" leaders.
  const myBreakdown = useMemo(
    () => (lockOwn && myName ? breakdown[myName]?.rows || [] : []),
    [lockOwn, myName, breakdown]
  );

  const closureLegs = myClosure ? [
    { k: "resolved",  v: myClosure.resolved,  d: myClosure.dResolved,  c: C_DONE,    label: T.stResolved,  invert: false },
    { k: "notSolved", v: myClosure.notSolved, d: myClosure.dNotSolved, c: C_OPEN,    label: T.stNotSolved, invert: true },
    { k: "recurring", v: myClosure.recurring, d: myClosure.dRecurring, c: C_REPEAT,  label: T.stRecurring, invert: true },
    { k: "waiting",   v: myClosure.waiting,   d: myClosure.dWaiting,   c: C_WAITCOL, label: T.stWaitShort, invert: true },
  ] : [];

  const treeSeries = [{
    data: A.cats.map((x) => ({ x: L("cat", x.k), y: x.n, fillColor: CAT_COLORS[x.k] || C_NA })),
  }];
  const treeOpts = {
    chart: { ...baseChart, type: "treemap" },
    theme: chartTheme,
    legend: { show: false },
    dataLabels: {
      enabled: true, style: { fontSize: "11px", fontWeight: 700, colors: ["#fff"] },
      dropShadow: { enabled: false },
      formatter: (text, op) => [text, op.value],
      offsetY: -3,
    },
    plotOptions: { treemap: { distributed: true, enableShades: false, borderRadius: 6 } },
    stroke: { width: 2, colors: [cardBg] },
    tooltip: { theme: chartTheme.mode, y: { formatter: (v) => `${v} ${T.rows}` } },
  };

  const topData = (isProd || topMode === "product") ? A.topProducts : A.topPlaces;
  const barOpts = (cats, color, horizontal = true) => ({
    chart: { ...baseChart, type: "bar" },
    theme: chartTheme,
    colors: [color],
    plotOptions: { bar: { horizontal, borderRadius: 5, barHeight: "68%", columnWidth: "55%", distributed: false } },
    dataLabels: {
      enabled: true, offsetX: 18, style: { fontSize: "10px", fontWeight: 700, colors: ["#fff"] },
      dropShadow: { enabled: false },
    },
    xaxis: {
      categories: cats,
      labels: { style: { colors: labelColor, fontSize: "10px" } },
      axisBorder: { show: false }, axisTicks: { show: false },
    },
    yaxis: { labels: { style: { colors: labelColor, fontSize: "11px" }, maxWidth: 190 } },
    grid: { borderColor: gridColor, strokeDashArray: 3 },
    tooltip: { custom: ({ dataPointIndex, series, seriesIndex }) => tipHTML(cats[dataPointIndex] ?? "", `${series[seriesIndex][dataPointIndex]} ${T.rows}`, color) },
  });

  // The resolution rate rides in the axis label (shortName, defined up top, keeps
  // full passport names from overflowing and truncating the % away).
  const accCats = A.acc.map((x) => `${shortName(x.name)} · ${x.total ? Math.round((x.done / x.total) * 100) : 0}%`);
  const accSeries = ACTIONABLE.map((st) => ({
    name: L("st", st),
    data: A.acc.map((x) => x[st]),
  }));
  const accOpts = {
    chart: { ...baseChart, type: "bar", stacked: true, stackType: "normal" },
    theme: chartTheme,
    colors: ACTIONABLE.map((st) => STATUS_COLORS[st]),
    plotOptions: { bar: { horizontal: true, borderRadius: 4, barHeight: "70%" } },
    dataLabels: { enabled: false },
    xaxis: {
      categories: accCats,
      labels: { style: { colors: labelColor, fontSize: "10px" } },
      axisBorder: { show: false }, axisTicks: { show: false },
    },
    yaxis: { labels: { style: { colors: labelColor, fontSize: "11px" }, maxWidth: 200 } },
    grid: { borderColor: gridColor, strokeDashArray: 3 },
    legend: { position: "top", horizontalAlign: "right", markers: { radius: 4 }, labels: { colors: legendColor }, fontSize: "11px" },
    tooltip: { theme: chartTheme.mode, shared: true, intersect: false },
  };

  // ── chips ─────────────────────────────────────────────────────────────────
  const Chip = ({ color, children, icon: Icon }) => (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium whitespace-nowrap"
      style={{ background: hexA(color, 0.13), color }}>
      {Icon && <Icon size={11} />}{children}
    </span>
  );

  const Delta = ({ v, invert = true, suffix = "%" }) => {
    if (v == null || v === 0) return null;
    const good = invert ? v < 0 : v > 0;
    const color = good ? C_DONE : C_OPEN;
    const Icon = v > 0 ? TrendingUp : TrendingDown;
    return (
      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold" style={{ color }} title={T.vsPrev}>
        <Icon size={11} />{v > 0 ? "+" : ""}{v}{suffix}
      </span>
    );
  };

  const Kpi = ({ icon: Icon, color, label, value, hint, delta }) => (
    <div className="rounded-2xl px-4 py-3.5" style={cardStyle}>
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="grid place-items-center w-7 h-7 rounded-lg flex-shrink-0" style={{ background: hexA(color, 0.13), color }}>
          <Icon size={14} strokeWidth={2.4} />
        </span>
        {delta}
      </div>
      <div className="text-xl font-bold tabular-nums leading-none" style={{ color: "var(--text-1)" }}>{value}</div>
      <div className="text-[11px] mt-1 font-medium truncate" style={{ color: "var(--text-3)" }} title={label}>{label}</div>
      {hint && <div className="text-[10px] mt-0.5 truncate" style={{ color: "var(--text-4)" }} title={hint}>{hint}</div>}
    </div>
  );

  const lastSynced = fmtDateTime(data?.last_synced);

  // ── Excel export ──────────────────────────────────────────────────────────
  // A snapshot of the dashboard exactly as it stands: the same six KPI cards,
  // the same tables and charts, the same register rows in the same sort order —
  // with every section the current tab/profile does NOT render simply absent, so
  // the workbook can never show a figure the operator wasn't looking at. Labels
  // are resolved here, in the viewer's language; the backend only lays out and
  // styles what it is handed (see services/quality_export.py).
  const regCols = [
    { label: T.colNo, get: (r) => r.no || "" },
    { label: T.colDate, get: (r) => r.d, date: true },
    ...(!isProd ? [{ label: T.colSrc, get: (r) => L("src", r.s) }] : []),
    { label: T.colPlace, get: (r) => r.pl || "" },
    { label: T.colProduct, get: (r) => r.pr || "" },
    { label: T.colType, get: (r) => L("type", r.t) },
    { label: T.colCat, get: (r) => (r.c ? L("cat", r.c) : "") },
    { label: T.colCell, get: (r) => cellCodeOf(r, cellMap) },
    ...(!lockOwn ? [{ label: T.colBrig, get: (r) => tl(who(r)) }] : []),
    { label: T.colRet, get: (r) => (r.r ? T.yes : ""), ret: true },
    { label: T.colStatus, get: (r) => L("st", r.st), status: true },
  ];

  const buildExportPayload = () => {
    const period = `${fmtDate(dateFrom)} – ${fmtDate(dateTo)}`;
    const pick = (sel, render) => (sel.length ? sel.map(render).join(", ") : null);
    // Everything narrowing the numbers, spelled out — a report nobody can date
    // or scope is a report nobody can trust.
    const meta = [
      { label: T.xPeriod, value: period },
      // Which plant these numbers are from — omitted entirely on a
      // single-factory install so the sheet gains no meaningless row.
      ...(factoryEnabled
        ? [{ label: t("factory.label"),
             value: currentFactory
               ? (factoryName(currentFactory, lang) || currentFactory.code)
               : factory != null ? (factorySection?.display || t("factory.all"))
               : t("factory.all") }]
        : []),
      { label: T.xView, value: lockOwn ? tl(myName) : isProd ? T.vSup : T.vOverall },
      { label: T.xHair, value: hairMode === "without" ? T.hairWithout : T.hairWith },
      ...(!lockOwn
        ? [{ label: T.fShift, value: shiftTab === "all" ? T.shiftAll : `${T.shift} ${shiftTab}` }]
        : []),
      ...(!lockOwn ? [{ label: T.fBrig, value: pick(brigSel, tl) || T.allBrig }] : []),
      ...(!lockOwn ? [{ label: T.fLead, value: pick(leadSel, tl) || T.allLead }] : []),
      ...(!lockOwn
        ? [{
            label: T.fCell,
            value: pick(cellSel, (k) => cellOpts.find((o) => o.value === k)?.label || k) || T.allCell,
          }]
        : []),
      {
        label: T.xFilters,
        value: [
          pick(srcSel, (k) => L("src", k)),
          pick(typeSel, (k) => L("type", k)),
          pick(catSel, (k) => L("cat", k)),
          pick(statusSel, (k) => L("st", k)),
          pick(retSel, (k) => `${T.fRet}: ${k === "yes" ? T.yes : T.no}`),
          pick(mgrSel, tl),
        ].filter(Boolean).join(" · ") || T.xNone,
      },
      { label: T.xRecords, value: sorted.length.toLocaleString("ru-RU") },
      { label: T.lastSynced, value: lastSynced || T.never },
      { label: T.xGenerated, value: fmtDateTime(new Date().toISOString()) },
    ];

    // Deltas carry their own direction: only «resolved» is good when it grows.
    const good = (v, invert = true) => (v == null || v === 0 ? null : invert ? v < 0 : v > 0);
    const kpis = [
      { label: T.kTotal, value: kpi.total, color: BRAND, delta: kpi.dTotal, deltaGood: good(kpi.dTotal) },
      isProd
        ? { label: T.kForeign, value: kpi.foreign, hint: `${kpi.foreignPct}% ${T.kTotal.toLowerCase()}`,
            color: TYPE_COLORS.foreign, delta: kpi.dForeign, deltaGood: good(kpi.dForeign) }
        : { label: T.kGuest, value: kpi.guest, hint: `${kpi.guestPct}% ${T.kTotal.toLowerCase()}`,
            color: SRC_COLORS.guest, delta: kpi.dGuest, deltaGood: good(kpi.dGuest) },
      { label: T.kResolved, value: kpi.resolved, fmt: '0"%"', hint: T.kResolvedHint, color: C_DONE,
        delta: kpi.dResolved, deltaSuffix: lang === "en" ? " pp" : " п.п.", deltaGood: good(kpi.dResolved, false) },
      { label: T.kOpen, value: kpi.open, hint: T.kOpenHint, color: C_OPEN, delta: kpi.dOpen, deltaGood: good(kpi.dOpen) },
      { label: T.kReturn, value: kpi.returns, hint: `${kpi.returnPct}% ${T.kTotal.toLowerCase()}`,
        color: C_WAIT, delta: kpi.dReturns, deltaGood: good(kpi.dReturns) },
      { label: T.kCritical, value: kpi.critical, hint: isProd ? T.kCriticalHintProd : T.kCriticalHint,
        color: "#dc2626", delta: kpi.dCritical, deltaGood: good(kpi.dCritical) },
    ];

    // The status matrix honours the card's Кол-во/% toggle, exactly as displayed.
    const asPct = supStatMode === "pct";
    const grand = supStatus.reduce(
      (a, s) => ({
        resolved: a.resolved + s.resolved, notSolved: a.notSolved + s.notSolved,
        recurring: a.recurring + s.recurring, waiting: a.waiting + s.waiting, total: a.total + s.total,
      }),
      { resolved: 0, notSolved: 0, recurring: 0, waiting: 0, total: 0 }
    );
    // Same whole-percent split the cells use — a workbook that carried two
    // decimals would disagree with the table it was exported from.
    const statRow = (s) => (asPct
      ? [...pctSplit(s), s.total]
      : [s.resolved, s.notSolved, s.recurring, s.waiting, s.total]);

    return {
      filename: `${T.title} ${fmtDate(dateFrom)}-${fmtDate(dateTo)}`,
      title: T.title,
      subtitle: `${T.sub} · ${period}`,
      caption: `📊 ${T.title} · ${period} · ${sorted.length.toLocaleString("ru-RU")} ${T.rows}`,
      sheets: {
        overview: T.xShOverview, trend: T.xShTrend, analytics: T.xShAnalytics,
        season: T.xShSeason, register: T.xShRegister,
      },
      labels: { total: T.stTotal, count: T.tglCount, share: T.xShare, kpi: T.xKpi, vsPrev: T.vsPrev },
      meta,
      kpis,

      sup_status: isProd && !lockOwn && supStatus.length ? {
        title: isLeadDim ? T.secLeadStatus : T.secSupStatus, subtitle: T.supStatusSub, mode: supStatMode,
        columns: [isLeadDim ? T.fLead : T.colBrig,
                  T.stResolved, T.stNotSolved, T.stRecurring, T.stWaiting, T.stTotal],
        // The export mirrors the screen: whichever dimension is on display, and a
        // row that is expanded brings its children along, indented. A workbook
        // that silently flattened them — or that ignored the switch and always
        // shipped brigadirs — would disagree with the table it came from.
        rows: supStatus.flatMap((s) => [
          { name: s.label, values: statRow(s) },
          ...(openSup.includes(s.name) && canOpen(s.name)
            ? (breakdown[s.name]?.rows || []).map((k) => ({ name: k.label, values: statRow(k), child: true }))
            : []),
        ]),
        total: { name: T.stTotal, values: statRow(grand) },
        dim: anyOpen ? (isLeadDim || brkDim === "cell" ? T.brkByCell : T.brkByLead) : null,
      } : null,

      closure: lockOwn && myClosure ? {
        title: T.secMyClosure, subtitle: T.myClosureSub,
        rate: Math.round(myClosure.rate * 10) / 10, rateLabel: T.stResolved,
        total: myClosure.total, totalLabel: T.stTotal,
        legs: closureLegs.map((x) => ({
          label: x.label, value: x.v, color: x.c,
          share: myClosure.total ? Math.round((x.v / myClosure.total) * 1000) / 10 : 0,
          delta: x.d, deltaGood: good(x.d, x.invert),
        })),
        // The per-leader ribbons come across as the table shape they'd have had
        // in the office's copy — a spreadsheet is where a stack of 100% bands is
        // worth less than six columns you can sort. Counts, not percentages:
        // the brigadir's card has no count/% switch to mirror.
        breakdown: myBreakdown.length ? {
          title: brkDim === "cell" ? T.brkByCell : T.brkByLead,
          columns: [brkDim === "cell" ? T.fCell : T.fLead,
                    T.stResolved, T.stNotSolved, T.stRecurring, T.stWaiting, T.stTotal],
          rows: myBreakdown.map((k) => ({
            name: k.label, fold: k.fold,
            values: [k.resolved, k.notSolved, k.recurring, k.waiting, k.total],
          })),
        } : null,
      } : null,

      aging: lockOwn && aging ? {
        title: T.secAging, subtitle: T.agingSub, colBucket: T.xAge, colCount: T.tglCount,
        buckets: aging.buckets.map((b, i) => ({ label: T[`agB${i + 1}`], n: b.n, color: b.c })),
        oldest: aging.oldest ? fmtDate(aging.oldest) : null, oldestLabel: T.agOldest,
      } : null,

      trend: A.trend.length ? {
        title: T.secTrend,
        subtitle: lockOwn ? T.trendSubOwn : isProd ? T.trendSubProd : T.trendSub,
        granLabel: gran === "month" ? T.byMonth : T.byWeek,
        colPeriod: gran === "month" ? T.byMonth : T.byWeek,
        labels: trendLabels,
        series: trendOrder.map((x, i) => ({
          name: trendName(x.k), color: trendColorAt(x.k, i), data: A.trend.map((b) => b[x.k] || 0),
        })),
      } : null,

      // the donut's own slices — top 8 plus the folded «Прочие», not all types
      types: A.types.length ? {
        title: T.secTypes, colLabel: T.colType,
        rows: [
          ...topTypes.map((x) => ({ label: L("type", x.k), n: x.n, color: TYPE_COLORS[x.k] || C_NA })),
          ...(otherTypes ? [{ label: T.otherWord, n: otherTypes, color: C_NA }] : []),
        ],
      } : null,

      cats: A.cats.length ? {
        title: T.secForeign, subtitle: T.foreignSub, colLabel: T.colCat,
        rows: A.cats.map((x) => ({ label: L("cat", x.k), n: x.n, color: CAT_COLORS[x.k] || C_NA })),
      } : null,

      hotspots: topData.length ? {
        title: isProd ? T.secProducts : T.secTop,
        subtitle: isProd ? T.prodSub : T.topSub,
        colLabel: isProd || topMode === "product" ? T.topProducts : T.topPlaces,
        rows: topData.map((x) => ({ label: x.k, n: x.n })),
      } : null,

      cells: A.topCells.length ? {
        title: T.secCells, subtitle: T.cellsSub, colLabel: T.colCell,
        rows: A.topCells.map((x) => ({ label: cellLabel(x.k, x.leader), n: x.n })),
      } : null,

      acc: !lockOwn && A.acc.length ? {
        title: T.secAcc, subtitle: T.accSub,
        colName: accMode === "brig" ? T.accBrig : T.accMgr, colRate: T.tglPct,
        statuses: ACTIONABLE.map((st) => L("st", st)),
        rows: A.acc.map((x) => ({
          name: shortName(x.name), values: ACTIONABLE.map((st) => x[st]),
          rate: x.total ? Math.round((x.done / x.total) * 100) : 0,
        })),
      } : null,

      season: season.matrix.length ? {
        title: T.secSeason,
        subtitle: seasonMode === "week" ? T.seasonSubWeek : T.seasonSub,
        scopeLabel: seasonMode === "year" ? String(seasonYear || "") : period,
        firstColLabel: T.colType,
        labels: season.labels, colTotals: season.colTotals,
        rows: season.matrix.map((s) => ({ label: L("type", s.k), data: s.data })),
      } : null,

      // the whole filtered register in the on-screen sort order — paging is a
      // screen affordance, not a narrowing of what the operator is looking at
      register: {
        title: T.secTable,
        subtitle: `${T.sub} · ${period}`,
        countLabel: `${sorted.length.toLocaleString("ru-RU")} ${T.rows}`,
        columns: regCols.map((c) => c.label),
        dateIdx: regCols.findIndex((c) => c.date),
        statusIdx: regCols.findIndex((c) => c.status),
        returnIdx: regCols.findIndex((c) => c.ret),
        rows: sorted.map((r) => ({ c: regCols.map((c) => c.get(r)), st: r.st })),
      },
    };
  };

  const [exporting, setExporting] = useState(false);
  const toast = useToast();
  const exportExcel = async () => {
    setExporting(true);
    try {
      const via = await exportXlsx("/api/quality/export.xlsx", {
        body: buildExportPayload(),
        fallbackName: "quality.xlsx",
      });
      toast.success(t(via === "download" ? "staff.exportDownloaded" : "staff.exportToast"));
    } catch (e) {
      toast.error(`${T.xFailed}: ${e?.response?.data?.detail || e?.message || ""}`);
    } finally {
      setExporting(false);
    }
  };

  // Refresh is shown to every profile that can open this page. Fall back to
  // showing it when the GET fails (no payload) so nobody is stranded on a broken
  // page with no way to re-sync; the server gates /refresh by page access anyway.
  const canRefresh = data?.can_refresh ?? true;
  const refreshBtn = canRefresh && (
    <Button size="lg" variant="secondary" loading={refresh.isPending}
      icon={!refresh.isPending ? <RefreshCw size={14} /> : null}
      onClick={() => refresh.mutate()}>
      {/* icon-only on phones — the label returns at sm+ where the toolbar has room */}
      <span className="hidden sm:inline">{refresh.isPending ? T.refreshing : T.refresh}</span>
    </Button>
  );

  const ChartCard = ({ icon, title, subtitle, right, height = 300, empty, children }) => (
    <div className="rounded-2xl overflow-hidden flex flex-col" style={cardStyle}>
      <div className="flex items-center justify-between gap-3 px-4 py-3" style={{ borderBottom: "1px solid var(--border)" }}>
        <div className="flex items-center gap-2 min-w-0">
          {icon && <span className="grid place-items-center w-6 h-6 rounded-md flex-shrink-0" style={{ background: "var(--brand-bg)", color: "var(--brand-text)" }}>{icon}</span>}
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate" style={{ color: "var(--text-1)" }}>{title}</div>
            {subtitle && <div className="text-[11px] truncate" style={{ color: "var(--text-4)" }}>{subtitle}</div>}
          </div>
        </div>
        {right}
      </div>
      <div className="px-1 py-2 flex-1">
        {empty
          ? <div className="grid place-items-center text-xs" style={{ height, color: "var(--text-4)" }}>{T.noMatch}</div>
          : chartsReady ? children : <div style={{ height }} />}
      </div>
    </div>
  );

  return (
    <Layout title={T.title}>
      {/* header: title + last-synced + refresh */}
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-bold leading-tight" style={{ color: "var(--text-1)" }}>{T.title}</h2>
          <p className="text-xs sm:text-sm mt-0.5" style={{ color: "var(--text-3)" }}>{T.sub}</p>
          {/* phones can't spare a whole pill row — synced time rides under the subtitle */}
          <p className="sm:hidden text-[11px] mt-1 inline-flex items-center gap-1" style={{ color: "var(--text-4)" }} title={lastSynced}>
            <CalendarClock size={12} style={{ color: "var(--brand-text)" }} />
            {T.lastSynced}: <span style={{ color: "var(--text-3)" }}>{lastSynced || T.never}</span>
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs" style={{ ...cardStyle, color: "var(--text-2)" }}>
            <CalendarClock size={14} style={{ color: "var(--brand-text)" }} />
            {T.lastSynced}: <span style={{ color: "var(--text-3)" }}>{lastSynced || T.never}</span>
          </span>
          {/* the dashboard as it stands → the caller's private Telegram chat */}
          <Button size="lg" variant="secondary" loading={exporting}
            disabled={isLoading || rows.length === 0}
            icon={!exporting ? <FileSpreadsheet size={14} /> : null}
            onClick={exportExcel}>
            <span className="hidden sm:inline">{T.xBtn}</span>
          </Button>
          {refreshBtn}
        </div>
      </div>

      {/* one scope row under the title — page-level view switch first (Production
          narrows everything to источник = «Производство»), then the page-wide
          «Soch bilan / Sochsiz» hair-category filter beside it. Both shrink-wrap
          to their labels instead of stretching to a fixed width, so they read as
          two separate switches; on narrow phones the row wraps. The view switch
          is hidden for a brigadir profile (pinned to their own production rows);
          the hair filter shows for EVERY profile. */}
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {!lockOwn && (
          <SegmentedToggle value={view} onChange={setView}
            options={[["production", T.vSup], ["overall", T.vOverall]]} />
        )}
        <SegmentedToggle value={hairMode} onChange={setHairMode}
          options={[["with", T.hairWith], ["without", T.hairWithout]]} />
      </div>

      {(refresh.isError || isError) && (
        <div className="rounded-2xl px-4 py-3 text-xs mb-4 flex items-center justify-between gap-3 flex-wrap"
          style={{ background: hexA(C_OPEN, 0.1), color: C_OPEN, border: `1px solid ${hexA(C_OPEN, 0.33)}` }}>
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <AlertTriangle size={14} className="flex-shrink-0" />
            <span className="min-w-0">
              {refresh.isError
                ? (refresh.error?.response?.data?.detail || String(refresh.error))
                : (error?.response?.data?.detail || T.loadFailed)}
            </span>
          </span>
          {isError && !refresh.isError && (
            <Button size="sm" variant="secondary" onClick={() => refetch()}>{T.retry}</Button>
          )}
        </div>
      )}

      {/* ONE-ROW filter zone for the whole page — charts and table read the same
          state. The period stays inline (the control people touch every visit);
          plant / shift / people / cell and the register filters all live in the
          consolidated panel and surface as chips whenever they narrow the page. */}
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <DateRangePicker dateFrom={dateFrom} dateTo={dateTo} setDateFrom={setDateFrom} setDateTo={setDateTo}
          max={today} compactLabel triggerClassName="px-3 py-2 text-sm" />
        <FilterPanel sections={pageSections} onClearAll={clearAllFilters} />
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="rounded-2xl px-4 py-3.5" style={cardStyle}>
                <SkeletonBlock className="h-7 w-7 mb-3" /><SkeletonBlock className="h-5 w-12 mb-2" /><SkeletonBlock className="h-3 w-16" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 rounded-2xl p-4" style={cardStyle}><SkeletonBlock className="h-3 w-28 mb-4" /><SkeletonChart className="h-64" /></div>
            <div className="rounded-2xl p-4" style={cardStyle}><SkeletonBlock className="h-3 w-24 mb-4" /><SkeletonChart className="h-64" /></div>
          </div>
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl p-10 text-center" style={cardStyle}>
          <span className="grid place-items-center w-12 h-12 rounded-2xl mx-auto mb-3" style={{ background: "var(--brand-bg)", color: "var(--brand-text)" }}>
            <ClipboardList size={22} />
          </span>
          <div className="font-semibold mb-1" style={{ color: "var(--text-1)" }}>{T.emptyTitle}</div>
          <p className="text-xs mb-4" style={{ color: "var(--text-4)" }}>{T.emptyNote}</p>
          <div className="flex justify-center">{refreshBtn}</div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* ── KPI strip ── */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
            <Kpi icon={ClipboardList} color={BRAND} label={T.kTotal}
              value={kpi.total.toLocaleString("ru-RU")} delta={<Delta v={kpi.dTotal} />} />
            {isProd ? (
              <Kpi icon={Bug} color={TYPE_COLORS.foreign} label={T.kForeign}
                value={kpi.foreign.toLocaleString("ru-RU")} hint={`${kpi.foreignPct}% ${T.kTotal.toLowerCase()}`}
                delta={<Delta v={kpi.dForeign} />} />
            ) : (
              <Kpi icon={MessageSquareWarning} color={SRC_COLORS.guest} label={T.kGuest}
                value={kpi.guest.toLocaleString("ru-RU")} hint={`${kpi.guestPct}% ${T.kTotal.toLowerCase()}`}
                delta={<Delta v={kpi.dGuest} />} />
            )}
            <Kpi icon={ShieldCheck} color={C_DONE} label={T.kResolved}
              value={`${kpi.resolved}%`} hint={T.kResolvedHint}
              delta={<Delta v={kpi.dResolved} invert={false} suffix=" п.п." />} />
            <Kpi icon={AlertTriangle} color={C_OPEN} label={T.kOpen}
              value={kpi.open.toLocaleString("ru-RU")} hint={T.kOpenHint} delta={<Delta v={kpi.dOpen} />} />
            <Kpi icon={Undo2} color={C_WAIT} label={T.kReturn}
              value={kpi.returns.toLocaleString("ru-RU")} hint={`${kpi.returnPct}% ${T.kTotal.toLowerCase()}`}
              delta={<Delta v={kpi.dReturns} />} />
            <Kpi icon={Siren} color="#dc2626" label={T.kCritical}
              value={kpi.critical.toLocaleString("ru-RU")} hint={isProd ? T.kCriticalHintProd : T.kCriticalHint} delta={<Delta v={kpi.dCritical} />} />
          </div>

          {/* ── per-supervisor status matrix (Brigadirs tab only) ──
                 done → resolved · open → not solved · waiting → waiting · repeat →
                 recurring. Numbers/percent toggle: percentages are row-wise, so each
                 supervisor's four status columns sum to 100% and «Resolved» reads
                 as that supervisor's own resolution rate; the Total column stays a
                 raw actionable count to anchor the percentages.

                 A brigadir row with work of its own opens into that same shape one
                 level down — per leader, or per cell via the header toggle, which
                 appears only once something is open because that is the only time
                 it governs anything. Child percentages stay row-wise too, so a
                 leader's «Resolved» is that leader's own closure rate and means
                 exactly what it means on the row above. ── */}
          {isProd && !lockOwn && (
            <TableCard
              icon={ShieldCheck}
              title={isLeadDim ? T.secLeadStatus : T.secSupStatus}
              subtitle={T.supStatusSub}
              right={
                <div className="flex items-center justify-end gap-2 flex-wrap">
                  {anyOpen && !isLeadDim && (
                    <div className="brk-in">
                      <SegmentedToggle size="sm" value={brkDim} onChange={setBrkDim}
                        options={[["leader", T.fLead], ["cell", T.fCell]]} />
                    </div>
                  )}
                  <SegmentedToggle size="sm" value={supStatDim} onChange={setSupStatDim}
                    options={[["brigadir", T.tglBrig], ["leader", T.tglLead]]} />
                  <SegmentedToggle size="sm" value={supStatMode} onChange={setSupStatMode}
                    options={[["count", T.tglCount], ["pct", T.tglPct]]} />
                </div>
              }
            >
              <thead className="sticky top-0 z-10" style={{ background: "var(--bg-inner)" }}>
                <tr>
                  <Th label={isLeadDim ? T.fLead : T.colBrig} k="sup" />
                  <Th label={T.stResolved} align="right" />
                  <Th label={T.stNotSolved} align="right" />
                  <Th label={T.stRecurring} align="right" />
                  <Th label={T.stWaiting} align="right" />
                  <Th label={T.stTotal} align="right" />
                </tr>
              </thead>
              <tbody>
                {supStatus.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-10 text-center" style={{ color: "var(--text-4)" }}>{T.noMatch}</td>
                  </tr>
                ) : supStatus.map((s) => {
                  const open = openSup.includes(s.name) && canOpen(s.name);
                  const kids = open ? (breakdown[s.name]?.rows || []) : [];
                  // Sibling <tr>s have no wrapper to point at, so aria-controls
                  // names every child row it actually reveals.
                  const rowId = `sup-brk-${s.name.replace(/\W+/g, "-")}`;
                  const kidId = (i) => `${rowId}-${i}`;
                  // One cell renderer for both depths: `m` is whichever split owns
                  // the row, so percentages are always that row's own 100%.
                  // `p` is the row's whole-percent split (null in count mode), so
                  // the four cells share ONE allocation and cannot disagree.
                  const cell = (p, i, v, color, child) => {
                    const text = p ? `${p[i]}%` : v.toLocaleString("ru-RU");
                    return (
                      <td className={`px-3 py-2 text-right tabular-nums font-semibold ${child ? "text-[12px]" : ""}`}
                        style={{ color: v === 0 ? "var(--text-4)" : color, opacity: child ? 0.92 : 1 }}>{text}</td>
                    );
                  };
                  const statCells = (m, child) => {
                    const p = supStatMode === "pct" ? pctSplit(m) : null;
                    return (
                      <>
                        {cell(p, 0, m.resolved, C_DONE, child)}
                        {cell(p, 1, m.notSolved, C_OPEN, child)}
                        {cell(p, 2, m.recurring, C_REPEAT, child)}
                        {cell(p, 3, m.waiting, C_WAITCOL, child)}
                        <td className={`px-3 py-2 text-right tabular-nums font-semibold ${child ? "text-[12px]" : ""}`}
                          style={{ color: child ? "var(--text-2)" : "var(--text-1)" }}>
                          {m.total.toLocaleString("ru-RU")}
                        </td>
                      </>
                    );
                  };
                  return (
                    <Fragment key={s.name}>
                      <tr style={open ? { background: "var(--bg-inner)" } : undefined}>
                        <td className="px-3 py-2 max-w-[240px]"
                          style={{ color: "var(--text-2)" }}>
                          {canOpen(s.name) ? (
                            <button
                              type="button"
                              onClick={() => toggleSup(s.name)}
                              aria-expanded={open}
                              aria-controls={kids.length ? kids.map((_, i) => kidId(i)).join(" ") : undefined}
                              title={open ? T.brkClose : T.brkOpen}
                              className="flex items-center gap-1.5 w-full text-left -my-2 py-2 pr-1 rounded-md min-w-0
                                         transition-colors hover:text-[var(--text-1)]
                                         focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-ring)]"
                            >
                              <ChevronRight size={13} className="flex-shrink-0 transition-transform duration-150"
                                style={{ color: "var(--brand-text)", transform: open ? "rotate(90deg)" : "none" }} />
                              <span className="truncate" style={foldStyle(s)} title={s.label}>{s.label}</span>
                            </button>
                          ) : (
                            // No own workshop behind this name (a technologist, a
                            // store, an unmatched spelling) — nothing to open, so
                            // no chevron promising otherwise.
                            <span className="block truncate pl-[19px]" style={foldStyle(s)} title={s.label}>{s.label}</span>
                          )}
                        </td>
                        {statCells(s, false)}
                      </tr>

                      {kids.map((k, i) => (
                        <tr key={k.key} id={kidId(i)} className="brk-in"
                          style={{ background: "var(--bg-inner)" }}>
                          <td className="px-3 py-2 max-w-[240px]">
                            <span className="flex items-center gap-1.5 min-w-0 pl-[19px]">
                              <CornerDownRight size={11} className="flex-shrink-0"
                                style={{ color: "var(--text-4)" }} />
                              <span className="truncate text-[12px]"
                                style={{ color: k.fold ? "var(--text-4)" : "var(--text-3)",
                                         fontStyle: k.fold ? "italic" : "normal" }}
                                title={brkTitle(k)}>{k.label}</span>
                            </span>
                          </td>
                          {statCells(k, true)}
                        </tr>
                      ))}
                    </Fragment>
                  );
                })}
              </tbody>
            </TableCard>
          )}

          {/* ── the same matrix for a brigadir profile, where it is one row ──
                 a single-row table is not a table: the four buckets become a
                 full-width closure ribbon — hero closure rate, one 100% band
                 (2px card-coloured seams, tiny buckets held to a visible
                 minimum width), then one leg per bucket with count · share ·
                 movement vs the previous window. ── */}
          {isProd && lockOwn && myClosure && (
            <div className="rounded-2xl overflow-hidden" style={cardStyle}>
              <SectionHead icon={ShieldCheck} title={T.secMyClosure} subtitle={T.myClosureSub}
                right={myBreakdown.length > 0 && (
                  <SegmentedToggle size="sm" value={brkDim} onChange={setBrkDim}
                    options={[["leader", T.fLead], ["cell", T.fCell]]} />
                )} />
              <div className="px-4 py-4">
                <div className="flex items-end justify-between gap-4 mb-3">
                  <div className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wider mb-1.5 truncate" style={{ color: "var(--text-4)" }}>
                      {T.stResolved}
                    </div>
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span className="text-3xl font-bold leading-none tabular-nums" style={{ color: "var(--text-1)" }}>
                        {myClosure.rate.toFixed(1)}<span className="text-lg">%</span>
                      </span>
                      <Delta v={myClosure.dRate} invert={false} suffix=" п.п." />
                    </div>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <div className="text-[10px] uppercase tracking-wider mb-1.5" style={{ color: "var(--text-4)" }}>{T.stTotal}</div>
                    <div className="text-xl font-bold leading-none tabular-nums" style={{ color: "var(--text-1)" }}>
                      {myClosure.total.toLocaleString("ru-RU")}
                    </div>
                  </div>
                </div>

                {myClosure.total === 0 ? (
                  <div className="h-[30px] rounded-xl grid place-items-center text-xs mb-3"
                    style={{ background: "var(--bg-inner)", color: "var(--text-4)" }}>{T.noMatch}</div>
                ) : (
                  <div className="flex h-[30px] rounded-xl overflow-hidden gap-[2px] mb-3">
                    {closureLegs.filter((x) => x.v > 0).map((x) => {
                      const share = (x.v / myClosure.total) * 100;
                      return (
                        <div key={x.k} className="grid place-items-center overflow-hidden text-[11px] font-bold"
                          style={{ flex: `${x.v} 1 0%`, minWidth: 10, background: x.c, color: "#fff" }}
                          title={`${x.label} — ${x.v.toLocaleString("ru-RU")} (${share.toFixed(1)}%)`}>
                          {share >= 8 ? x.v.toLocaleString("ru-RU") : ""}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-px rounded-xl overflow-hidden"
                  style={{ background: "var(--border)", border: "1px solid var(--border)" }}>
                  {closureLegs.map((x) => (
                    <div key={x.k} className="px-3 py-2.5" style={{ background: "var(--bg-card)" }}>
                      <div className="flex items-center gap-1.5 mb-1.5 min-w-0">
                        <span className="w-[7px] h-[7px] rounded-sm flex-shrink-0" style={{ background: x.c }} />
                        <span className="text-[10.5px] truncate" style={{ color: "var(--text-3)" }} title={x.label}>{x.label}</span>
                      </div>
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-lg font-bold leading-none tabular-nums"
                          style={{ color: x.v ? "var(--text-1)" : "var(--text-4)" }}>
                          {x.v.toLocaleString("ru-RU")}
                        </span>
                        <Delta v={x.d} invert={x.invert} suffix="" />
                      </div>
                      <div className="text-[10px] mt-1 tabular-nums" style={{ color: "var(--text-4)" }}>
                        {myClosure.total ? ((x.v / myClosure.total) * 100).toFixed(1) : "0.0"}%
                      </div>
                    </div>
                  ))}
                </div>

                {/* ── the same split, one level down ──
                       the office expands a brigadir row to get here; the brigadir
                       is that row, so their breakdown is simply always open. Each
                       entry repeats the hero's shape at a glance — closure rate,
                       volume, and one 100% band — because a table of eight leaders
                       × four statuses is unreadable on the phone this is used on.
                       Rows that aren't their workshop stay visible and folded, so
                       the parts still add up to the total above. ── */}
                {myBreakdown.length > 0 && (
                  <div className="mt-4 pt-3.5" style={{ borderTop: "1px solid var(--border)" }}>
                    <div className="text-[10px] uppercase tracking-wider mb-2.5" style={{ color: "var(--text-4)" }}>
                      {brkDim === "cell" ? T.brkByCell : T.brkByLead}
                    </div>
                    <div className="flex flex-col gap-3">
                      {myBreakdown.map((k) => {
                        const rate = k.total ? (k.resolved / k.total) * 100 : 0;
                        const legs = [
                          { v: k.resolved,  c: C_DONE,    l: T.stResolved },
                          { v: k.notSolved, c: C_OPEN,    l: T.stNotSolved },
                          { v: k.recurring, c: C_REPEAT,  l: T.stRecurring },
                          { v: k.waiting,   c: C_WAITCOL, l: T.stWaitShort },
                        ];
                        return (
                          <div key={k.key}>
                            <div className="flex items-baseline justify-between gap-3 mb-1.5">
                              <span className="text-[12px] truncate min-w-0" title={brkTitle(k)}
                                style={{ color: k.fold ? "var(--text-4)" : "var(--text-2)",
                                         fontStyle: k.fold ? "italic" : "normal" }}>
                                {k.label}
                              </span>
                              <span className="flex items-baseline gap-2 flex-shrink-0 tabular-nums">
                                <span className="text-[13px] font-bold" style={{ color: C_DONE }}>
                                  {rate.toFixed(1)}%
                                </span>
                                <span className="text-[11px]" style={{ color: "var(--text-4)" }}>
                                  {k.total.toLocaleString("ru-RU")}
                                </span>
                              </span>
                            </div>
                            <div className="flex h-[14px] rounded-md overflow-hidden gap-[2px]">
                              {legs.filter((x) => x.v > 0).map((x) => (
                                <div key={x.l} style={{ flex: `${x.v} 1 0%`, minWidth: 6, background: x.c }}
                                  title={`${x.l} — ${x.v.toLocaleString("ru-RU")} (${((x.v / k.total) * 100).toFixed(1)}%)`} />
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ── trend + type mix ── */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2">
              <ChartCard icon={<TrendingUp size={13} />} title={T.secTrend} subtitle={lockOwn ? T.trendSubOwn : isProd ? T.trendSubProd : T.trendSub}
                empty={A.trend.length === 0} height={286}
                right={<SegmentedToggle size="sm" value={gran} onChange={setGran}
                  options={[["month", T.byMonth], ["week", T.byWeek]]} />}>
                <ReactApexChart options={areaOpts} series={areaSeries} type="area" height={286} />
              </ChartCard>
            </div>
            <ChartCard icon={<Tag size={13} />} title={T.secTypes} empty={A.types.length === 0} height={286}>
              <div className="px-3">
                <ReactApexChart options={donutOpts} series={donutSeries} type="donut" height={210} />
                <div className="flex flex-wrap gap-x-3 gap-y-1 justify-center pb-2">
                  {topTypes.slice(0, 6).map((x) => (
                    <span key={x.k} className="inline-flex items-center gap-1.5 text-[10px]" style={{ color: "var(--text-3)" }}>
                      <span className="w-2 h-2 rounded-full" style={{ background: TYPE_COLORS[x.k] || C_NA }} />
                      {L("type", x.k)} <span className="tabular-nums font-semibold" style={{ color: "var(--text-2)" }}>{x.n}</span>
                    </span>
                  ))}
                </div>
              </div>
            </ChartCard>
          </div>

          {/* ── hotspots + foreign objects ── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartCard icon={(!isProd && topMode === "place") ? <MapPin size={13} /> : <Boxes size={13} />}
              title={isProd ? T.secProducts : T.secTop} subtitle={isProd ? T.prodSub : T.topSub}
              empty={topData.length === 0} height={320}
              right={isProd ? null : <SegmentedToggle size="sm" value={topMode} onChange={setTopMode}
                options={[["product", T.topProducts], ["place", T.topPlaces]]} />}>
              <ReactApexChart
                className="apx-bare-tip"
                options={barOpts(topData.map((x) => x.k), isProd ? SRC_COLORS.production : SRC_COLORS.guest)}
                series={[{ name: T.rows, data: topData.map((x) => x.n) }]}
                type="bar" height={320} />
            </ChartCard>

            <ChartCard icon={<Bug size={13} />} title={T.secForeign} subtitle={T.foreignSub}
              empty={A.cats.length === 0} height={320}>
              <ReactApexChart options={treeOpts} series={treeSeries} type="treemap" height={320} />
            </ChartCard>
          </div>

          {/* ── cells at fault + accountability ── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ChartCard icon={<Factory size={13} />} title={T.secCells} subtitle={T.cellsSub}
              empty={A.topCells.length === 0} height={330}>
              <ReactApexChart
                className="apx-bare-tip"
                options={barOpts(A.topCells.map((x) => cellLabel(x.k, shortPerson(x.leader))), SRC_COLORS.production)}
                series={[{ name: T.rows, data: A.topCells.map((x) => x.n) }]}
                type="bar" height={330} />
            </ChartCard>

            {lockOwn ? (
              /* the ribbon above says how much is closed; this says which of the
                 rest is going stale — open rows aged from their record date. */
              <ChartCard icon={<Hourglass size={13} />} title={T.secAging} subtitle={T.agingSub}
                empty={!aging || myClosure?.total === 0} height={330}>
                <div className="px-4 flex flex-col justify-center" style={{ minHeight: 300 }}>
                  {aging?.total === 0 ? (
                    <div className="text-center text-xs" style={{ color: C_DONE }}>{T.agAllClear}</div>
                  ) : (
                    <>
                      <div className="mb-4">
                        <div className="text-[10px] uppercase tracking-wider mb-1.5" style={{ color: "var(--text-4)" }}>{T.kOpen}</div>
                        <div className="text-2xl font-bold leading-none tabular-nums" style={{ color: "var(--text-1)" }}>
                          {(aging?.total || 0).toLocaleString("ru-RU")}
                        </div>
                      </div>
                      {aging.buckets.map((b, i) => (
                        <div key={i} className="grid items-center gap-3 mb-3" style={{ gridTemplateColumns: "76px 1fr 34px" }}>
                          <span className="text-[11px]" style={{ color: "var(--text-3)" }}>{T[`agB${i + 1}`]}</span>
                          <span className="block h-5 rounded-md overflow-hidden" style={{ background: "var(--bg-inner)" }}>
                            <span className="block h-full rounded-md" style={{ width: `${(b.n / aging.max) * 100}%`, background: b.c }} />
                          </span>
                          <span className="text-xs font-bold text-right tabular-nums"
                            style={{ color: b.n ? "var(--text-1)" : "var(--text-4)" }}>{b.n}</span>
                        </div>
                      ))}
                      {aging.oldest && (
                        <div className="text-[10px] mt-1" style={{ color: "var(--text-4)" }}>
                          {T.agOldest}: <span style={{ color: "var(--text-3)" }}>{fmtDate(aging.oldest)}</span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </ChartCard>
            ) : (
              <ChartCard icon={<UserCog size={13} />} title={T.secAcc} subtitle={T.accSub}
                empty={A.acc.length === 0} height={330}
                right={<SegmentedToggle size="sm" value={accMode} onChange={setAccMode}
                  options={[["brig", T.accBrig], ["mgr", T.accMgr]]} />}>
                <ReactApexChart options={accOpts} series={accSeries} type="bar" height={330} />
              </ChartCard>
            )}
          </div>

          {/* ── seasonality — the shared SeasonalityHeatmap grid. Yearly = 12 month
                 columns of the chosen year; weekly = one column per ISO week over
                 the page date range. ── */}
          <ChartCard icon={<CalendarClock size={13} />} title={T.secSeason}
            subtitle={seasonMode === "week" ? T.seasonSubWeek : T.seasonSub}
            empty={season.matrix.length === 0} height={280}
            right={
              <div className="flex items-center gap-2 flex-shrink-0">
                {seasonMode === "year" && (
                  <StyledSelect value={seasonYear || ""} onChange={setSeasonYear}
                    options={seasonYears.map((y) => ({ value: y, label: y }))}
                    triggerClassName="px-2.5 py-1.5 text-xs" />
                )}
                <SegmentedToggle size="sm" value={seasonMode} onChange={setSeasonMode}
                  options={[["year", T.byYear], ["week", T.byWeek]]} />
              </div>
            }>
            <div className="px-3">
              <SeasonalityHeatmap
                scrollToEnd={seasonMode === "week"}
                labels={season.labels}
                colTotals={season.colTotals}
                firstColLabel={T.colType}
                rows={season.matrix.map((s) => ({ key: s.k, label: L("type", s.k), data: s.data }))}
              />
            </div>
          </ChartCard>

          {/* ── register ── */}
          <div>
            <TableCard
              icon={ClipboardList}
              title={T.secTable}
              right={<span className="text-[11px] tabular-nums" style={{ color: "var(--text-4)" }}>
                {sorted.length.toLocaleString("ru-RU")} {T.rows}
              </span>}
              maxHeight="none"
            >
              <thead className="sticky top-0 z-10" style={{ background: "var(--bg-inner)" }}>
                <tr>
                  <Th label={T.colNo} k="no" sort={sort} onSort={onSort} />
                  <Th label={T.colDate} k="date" sort={sort} onSort={onSort} />
                  {!isProd && <Th label={T.colSrc} k="src" sort={sort} onSort={onSort} />}
                  <Th label={T.colPlace} k="place" sort={sort} onSort={onSort} />
                  <Th label={T.colProduct} k="product" sort={sort} onSort={onSort} />
                  <Th label={T.colType} k="type" sort={sort} onSort={onSort} />
                  <Th label={T.colCat} k="cat" sort={sort} onSort={onSort} />
                  <Th label={T.colCell} k="cell" sort={sort} onSort={onSort} />
                  {!lockOwn && <Th label={T.colBrig} k="brig" sort={sort} onSort={onSort} />}
                  <Th label={T.colRet} k="ret" align="center" sort={sort} onSort={onSort} />
                  <Th label={T.colStatus} k="status" sort={sort} onSort={onSort} />
                </tr>
              </thead>
              <tbody>
                {pageRows.length === 0 ? (
                  <tr>
                    <td colSpan={lockOwn ? 9 : isProd ? 10 : 11} className="px-3 py-10 text-center" style={{ color: "var(--text-4)" }}>{T.noMatch}</td>
                  </tr>
                ) : pageRows.map((r) => {
                  const SrcIcon = SRC_ICONS[r.s] || CircleDot;
                  return (
                    <tr key={r.id} className="cursor-pointer" onClick={() => setOpenId(r.id)}>
                      <td className="px-3 py-2 tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>{r.no || "—"}</td>
                      <td className="px-3 py-2 tabular-nums" style={{ color: "var(--text-2)" }}>{fmtDate(r.d)}</td>
                      {!isProd && (
                        <td className="px-3 py-2">
                          <Chip color={SRC_COLORS[r.s] || C_NA} icon={SrcIcon}>{L("src", r.s)}</Chip>
                        </td>
                      )}
                      <td className="px-3 py-2 max-w-[190px] truncate" title={r.pl || ""} style={{ color: "var(--text-2)" }}>{r.pl || "—"}</td>
                      <td className="px-3 py-2 max-w-[190px] truncate" title={r.pr || ""} style={{ color: "var(--text-2)" }}>{r.pr || "—"}</td>
                      <td className="px-3 py-2"><Chip color={TYPE_COLORS[r.t] || C_NA}>{L("type", r.t)}</Chip></td>
                      <td className="px-3 py-2" style={{ color: "var(--text-3)" }}>
                        {r.c ? <Chip color={CAT_COLORS[r.c] || C_NA}>{L("cat", r.c)}</Chip> : "—"}
                      </td>
                      <td className="px-3 py-2 max-w-[150px] truncate" title={cellTitleOf(r, cellMap, tl)} style={{ color: "var(--text-3)" }}>
                        {/* The verifix code, hovered as the workshop name — see
                            cellCodeOf. r.ci = cells.id when the fault code
                            matched the registry; the link stops propagation so
                            the row's own click (detail modal) doesn't also
                            fire. */}
                        {cellCodeOf(r, cellMap)
                          ? <CellLink id={r.ci}>{cellCodeOf(r, cellMap)}</CellLink>
                          : "—"}
                      </td>
                      {!lockOwn && <td className="px-3 py-2 max-w-[190px] truncate" title={tl(r.b || "")} style={{ color: "var(--text-2)" }}>{tl(who(r)) || "—"}</td>}
                      <td className="px-3 py-2 text-center" style={{ color: r.r ? C_WAIT : "var(--text-4)" }}>{r.r ? T.yes : "—"}</td>
                      <td className="px-3 py-2"><Chip color={STATUS_COLORS[r.st] || C_NA}>{L("st", r.st)}</Chip></td>
                    </tr>
                  );
                })}
              </tbody>
            </TableCard>
            <Pagination page={page} pageCount={pageCount} total={sorted.length} pageSize={PAGE_SIZE} onPage={setPage} />
          </div>
        </div>
      )}

      {/* ── row detail ──
          Everything except the three long free-text columns is already in the
          table row, so the modal paints from that immediately. Only the text
          block waits on /api/quality/{id} — a failure there costs the notes,
          not the whole card. */}
      {openRow && (
        <Modal
          open
          onClose={() => setOpenId(null)}
          title={T.detail}
          subtitle={`${fmtDate(openRow.d)}${openRow.no ? ` · № ${openRow.no}` : ""}`}
          icon={<ClipboardList size={16} />}
          maxWidth="max-w-2xl"
          footer={<Button variant="secondary" onClick={() => setOpenId(null)}>{T.close}</Button>}
        >
          <>
            <div className="flex flex-wrap gap-1.5">
              <Chip color={SRC_COLORS[openRow.s] || C_NA} icon={SRC_ICONS[openRow.s] || CircleDot}>{L("src", openRow.s)}</Chip>
              <Chip color={TYPE_COLORS[openRow.t] || C_NA}>{L("type", openRow.t)}</Chip>
              {openRow.c && <Chip color={CAT_COLORS[openRow.c] || C_NA}>{L("cat", openRow.c)}</Chip>}
              <Chip color={STATUS_COLORS[openRow.st] || C_NA}>{L("st", openRow.st)}</Chip>
              {openRow.r && <Chip color={C_WAIT} icon={Undo2}>{T.mReturn}</Chip>}
            </div>

            {/* The register is Russian. Descriptive fields (store, product, cell)
                are words — transliterating them to Latin just mangles them, so
                they render verbatim (their original Russian). People's names
                (brigadir, manager, sheet name) still go through tl: a name reads
                fine transliterated. The table cells and word-charts follow the
                same split. */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                [RU.mNo, openRow.no || ""],
                [RU.colPlace, openRow.pl || ""],
                [RU.colProduct, openRow.pr || ""],
                [RU.mCell, (() => {
                  const c = openRow.ci != null ? cellMap[openRow.ci] : null;
                  const label = cellLabel(cellCodeOf(openRow, cellMap), tl(c?.leader || ""));
                  return label ? <CellLink id={openRow.ci}>{label}</CellLink> : "";
                })()],
                [RU.mFault, openRow.f == null ? "—" : openRow.f ? T.yes : T.no],
                [RU.colBrig, tl(who(openRow))],
                ...(openRow.sup ? [[RU.mSheetName, tl(openRow.b || "")]] : []),
                [RU.colMgr, tl(openRow.m || "")],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl px-3 py-2" style={{ background: "var(--bg-inner)" }}>
                  <div className="text-[10px] uppercase tracking-wider font-semibold mb-0.5" style={{ color: "var(--text-4)" }}>{k}</div>
                  <div style={{ color: "var(--text-1)" }}>{v || "—"}</div>
                </div>
              ))}
            </div>

            {detailLoading && !detail ? (
              <div className="space-y-2">
                <SkeletonBlock className="h-3 w-28" /><SkeletonBlock className="h-14 w-full" />
              </div>
            ) : detailError ? (
              <div className="rounded-xl px-3 py-2 text-[11px]" style={{ background: hexA(C_OPEN, 0.1), color: C_OPEN }}>
                {T.textFailed}: {detailError?.response?.status || ""} {detailError?.response?.data?.detail || detailError?.message || ""}
              </div>
            ) : (
              [[RU.mDesc, detail?.description], [RU.mAction, detail?.action], [RU.mComment, detail?.comment]]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k}>
                    <div className="text-[10px] uppercase tracking-wider font-semibold mb-1" style={{ color: "var(--text-4)" }}>{k}</div>
                    {/* Free-text the QA team typed by hand — show it verbatim, as
                        entered. Transliterating a whole comment/description/action
                        paragraph (tl) just garbles what a person actually wrote. */}
                    <p className="text-xs leading-relaxed whitespace-pre-line" style={{ color: "var(--text-2)" }}>{v}</p>
                  </div>
                ))
            )}
          </>
        </Modal>
      )}

      {toast.node}
    </Layout>
  );
}
