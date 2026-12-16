// «Uskunalar tozaligi» — what both views share that is not drawn: the state
// hues, the reading order, the Tashkent clock, the AI's words in the reader's
// language, where a machine stands, and a photo made ready to leave the phone.
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AlarmClock, CircleCheck, CircleDashed, CircleHelp, CircleMinus, CirclePause, CircleX, Clock, Loader2, Wrench } from "lucide-react";
import CellLink from "../../components/ui/CellLink";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { bolimLine } from "../../utils/bolim";
import { fmtDate } from "../../utils/targets";
import api from "../../utils/api";
import { fill } from "./ecText";

// One hue per state, everywhere on the page. A FILL takes the raw hue; INK on
// the card a token that holds AA on both themes. Brand gold is never a state.
export const STATUS = {
  dirty:   { fill: "#ef4444", ink: "var(--status-bad)",  Icon: CircleX },
  unclear: { fill: "#eab308", ink: "var(--status-warn)", Icon: CircleHelp },
  late:    { fill: "#f97316", ink: "var(--status-over)", Icon: AlarmClock },
  broken:  { fill: "#8b5cf6", ink: "var(--text-2)",      Icon: Wrench },
  todo:    { fill: "#94a3b8", ink: "var(--text-3)",      Icon: CircleDashed },
  wait:    { fill: "#cbd5e1", ink: "var(--text-3)",      Icon: Clock },
  pending: { fill: "#3b82f6", ink: "var(--kpi-blue)",    Icon: Loader2, spin: true },
  clean:   { fill: "#22c55e", ink: "var(--status-ok)",   Icon: CircleCheck },
  // 2026-12-16: a round the day did not owe (the machine was set up after its
  // window), and a slot that owes nothing until it is set up
  skip:    { fill: "#cbd5e1", ink: "var(--text-3)",      Icon: CircleMinus },
  off:     { fill: "#cbd5e1", ink: "var(--text-3)",      Icon: CirclePause },
};
// The board's reading order — what needs a person first; the server sorts the
// list the same way (`equipment_clean_day._ORDER`). «late» is a round unsent
// past its window, «wait» one whose window has not opened (2026-12-09).
// «broken» is a state of the days before 2026-12-08 only.
export const ORDER = ["dirty", "unclear", "late", "todo", "pending", "wait", "broken", "clean", "off"];

// The day scoring starts (`equipment_clean_rounds.SCORE_FROM`), and how a
// scored round ended — one hue each, the states' hues where they share a meaning.
export const SCORE_FROM = "2026-12-08";
export const RESULT = [
  { key: "pass", color: "#22c55e" },
  { key: "late", color: "#f97316" },
  { key: "unclear", color: "#eab308" },
  { key: "dirty", color: "#ef4444" },
  { key: "missed", color: "#94a3b8" },
];
const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// the period a page opens on: the last 30 days, never before scoring began
export function periodStart(today) {
  const d = new Date(`${today}T00:00:00`);
  d.setDate(d.getDate() - 29);
  const from = isoOf(d);
  return from < SCORE_FROM ? SCORE_FROM : from;
}

// The period a page reads: the last 30 days FOLLOWING today (a page left open
// across midnight moves with it) until the reader picks one, never before
// scoring began. [from, to, setFrom, setTo] — DateRangePicker's setters.
export function usePeriod(today) {
  const [picked, setPicked] = useState(null);
  const from = picked?.from ?? periodStart(today);
  const to = picked?.to ?? today;
  const setFrom = (v) => setPicked((p) => ({
    from: v && v < SCORE_FROM ? SCORE_FROM : v, to: p?.to ?? today,
  }));
  const setTo = (v) => setPicked((p) => ({ from: p?.from ?? periodStart(today), to: v }));
  return [from, to, setFrom, setTo];
}

// How the rounds of a period ended (`GET /api/equipment-clean/analysis`) —
// read again every minute, so today's rounds settle into the page as they end.
export function useAnalysis(params) {
  return useQuery({
    queryKey: ["equipment-clean-analysis", params],
    queryFn: () => api.get("/api/equipment-clean/analysis", { params }).then((r) => r.data),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
}

const TZ_TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent" });
export const hhmm = (iso) => (iso ? TZ_TIME.format(new Date(iso)) : "");
// «16 dek, 10:30» — a moment on another day, on the Tashkent clock
const TZ_DAY = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Tashkent" });
export const dayTime = (iso, t) => (iso ? `${fmtDate(TZ_DAY.format(new Date(iso)), t)}, ${hhmm(iso)}` : "");

// What the AI said, in the reader's language: its one-line reason and the
// residue it saw (the bench's words). `ai_failed` is the platform's own flag.
export function verdictWords(check, T, lang) {
  const v = check?.verdict;
  if (!v) return { reason: "", findings: [], failed: false };
  const failed = (v.flags || []).includes("ai_failed");
  const r = v.reasons || {};
  const reason = failed ? "" : (r[lang] || r.uz || r.ru || r.en || "").trim();
  const findings = (v.findings || []).map((f) => fill(T.finding, {
    part: T.part[f.part] || f.part, residue: T.residue[f.residue] || f.residue, size: T.size[f.size] || f.size,
  }));
  return { reason, findings, failed };
}

// Where the machine stands, in one line: its INV, its cells, its room.
export function useWhere() {
  const { t, lang } = useLang();
  const { tx } = useTranslit();
  return (item, { link = true } = {}) => {
    const place = item.bolims?.length ? bolimLine(t, tx, lang, item.bolims[0]) : tx(item.department || "");
    const parts = [];
    if (item.inv) parts.push(<span key="inv" className="font-mono">INV {item.inv}</span>);
    if (item.cells?.length) {
      parts.push(
        <span key="cells" className="font-mono">
          {item.cells.map((c, i) => (
            <span key={c.code}>{i > 0 && ", "}{link ? <CellLink id={c.id}>{c.code}</CellLink> : c.code}</span>
          ))}
        </span>,
      );
    }
    if (place) parts.push(<span key="place">{place}</span>);
    return parts.map((p, i) => <span key={p.key}>{i > 0 && <span aria-hidden> · </span>}{p}</span>);
  };
}

// ── a photo leaving the phone ────────────────────────────────────────────────
// Scaled to the archive's own ceiling (Telegram keeps 2560 px) and as JPEG —
// a phone's 4000 px photo is 4–8 MB, three of them a long wait on the floor.
const MAX_EDGE = 2560;
export async function shrinkPhoto(file) {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.type === "image/jpeg" && file.size < 2.5e6) return file;
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bmp.width * scale));
    c.height = Math.max(1, Math.round(bmp.height * scale));
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const out = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
    return out ? new File([out], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch {
    // a format the browser cannot decode goes as it is; the server re-encodes
    // what it can and refuses, by photo, what it cannot
    return file;
  }
}
