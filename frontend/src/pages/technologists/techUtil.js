/**
 * «Texnologlar» — the app's plain helpers (no components; those are in
 * `techShared.jsx`): its constants, how a place / temperature / date is
 * printed, the server's clock and standards, and the reading form's state
 * (`useReadingForm` — the entry page and the journal's edit dialog are ONE
 * form). docs/technologists.md.
 */
import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import api from "../../utils/api";
import { TXT, fill } from "./techText";

export { fill };

export const API = "/api/technologists";
export const DEPTS = ["dkk", "biscuit", "hot", "cold", "cake", "warehouse"];
export const BLOCKS = ["A", "B"];
export const FLOORS = ["0", "1", "2"];
export const SLOTS = ["00:00", "04:00", "08:00", "12:00", "16:00", "20:00"];
export const MAX_FILES = 10;
export const MAX_BYTES = 20 * 1024 * 1024;
export const NO_FILTERS = { department: "", block: "", floor: "", camera: "" };

// Traffic-light status colours (CLAUDE.md: red / yellow / green, grey = none).
export const HUE = { red: "#ef4444", yellow: "#eab308", green: "#22c55e", grey: "#94a3b8" };
export const STATUS_HUE = { open: HUE.red, submitted: HUE.yellow, closed: HUE.green };
export const STATE_HUE = { ok: HUE.green, off: HUE.red, none: HUE.grey };
// The kinds of deviation are categories (chartPalette order), never a verdict.
export const KIND_HUE = { warmer: "#f97316", colder: "#3b82f6", mixed: "#a855f7" };
/** A red figure's ink — the hue pulled toward the text colour, readable on both themes. */
export const redInk = `color-mix(in srgb, ${HUE.red} 75%, var(--text-1))`;

export const inputCls = "w-full rounded-xl px-3 py-2 text-base md:text-sm outline-none";
export const inputStyle = { background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" };

export function useT() {
  const { lang } = useLang();
  return TXT[lang] || TXT.uz;
}

// ── printing ──────────────────────────────────────────────────────────────────

export function fmtTemp(v) {
  if (v == null || v === "") return "—";
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  const s = Math.abs(n).toFixed(1);
  return n < 0 ? `−${s}` : n > 0 ? `+${s}` : s;
}

export const fmtDate = (iso) => (iso ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : "—");
export const fmtStamp = (iso) => (iso ? `${fmtDate(iso.slice(0, 10))} ${iso.slice(11, 16)}` : "—");
export const monthLabel = (t, month) => (month ? `${t(`cal.m${Number(month.slice(5, 7)) - 1}`)} ${month.slice(0, 4)}` : "");
export const monthOf = (iso) => (iso || "").slice(0, 7);
export const placeKey = (p) => (p ? [p.department, p.block, p.floor, p.camera].join("|") : "");

/** The place a reading or a standard is at, as one line. */
export function usePlace() {
  const T = useT();
  const { lang } = useLang();
  const { tx } = useTranslit();
  return useMemo(() => {
    const dept = (d) => T[`d_${d}`] || d;
    const block = (b) => (b === "B" && (lang === "ru" || lang === "uz_cyrl") ? "Б" : b);
    const floor = (f) => fill(T.floorN, { n: f });
    const label = (p) => (p ? [dept(p.department), block(p.block), floor(p.floor), tx(p.camera)].join(" · ") : "");
    return { dept, block, floor, label, camera: (c) => tx(c) };
  }, [T, lang, tx]);
}

/** The server's refusal in the reader's words. */
export function errorText(T, e) {
  const d = e?.response?.data?.detail;
  const code = typeof d === "object" && d ? d.code : null;
  if (code && T[`e_${code}`]) return fill(T[`e_${code}`], { slot: d.slot || "" });
  return T.e_generic;
}

export const placeParams = (f) => Object.fromEntries(
  ["department", "block", "floor", "camera"].filter((k) => f[k]).map((k) => [k, f[k]]));

// ── the server's clock, standards and places ──────────────────────────────────

export function useTechMeta() {
  return useQuery({
    queryKey: ["tech", "meta"],
    queryFn: () => api.get(`${API}/meta`).then((r) => r.data),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}

export function useStandards() {
  return useQuery({
    queryKey: ["tech", "standards"],
    queryFn: () => api.get(`${API}/standards`).then((r) => r.data),
    staleTime: 30_000,
  });
}

export function findStandard(standards, place) {
  const k = placeKey(place);
  return (standards || []).find((s) => placeKey(s) === k) || null;
}

/** After any write: every Texnologlar answer is read again. */
export function useTechRefresh() {
  const qc = useQueryClient();
  return useCallback(() => qc.invalidateQueries({ queryKey: ["tech"] }), [qc]);
}

export const asNum = (s) => (s === "" || s == null || s === "-" ? null : Number(s));

// ── the reading form's state ──────────────────────────────────────────────────

/**
 * The reading form — the entry page renders its fields with its own button,
 * the journal's edit dialog inside a Modal. `reading` = the row being
 * corrected (with its `version`); absent = a new reading. A non-manager writes
 * only at the control time it is now, so their date and time FOLLOW the
 * server's clock instead of being state.
 */
export function useReadingForm({ meta, standards, reading, lastPlace, setLastPlace, onSaved, toast }) {
  const T = useT();
  const refresh = useTechRefresh();
  const now = meta?.now;
  const manager = !!meta?.manager;
  const [place, setPlaceState] = useState(() => (reading
    ? { department: reading.department, block: reading.block, floor: reading.floor, camera: reading.camera }
    : (lastPlace || { department: "", block: "A", floor: "1", camera: "" })));
  const [pickedDate, setPickedDate] = useState(reading?.date || null);
  const [pickedSlot, setPickedSlot] = useState(reading?.slot || null);
  const followsClock = !reading && !manager;
  const date = (followsClock ? now?.date : pickedDate || now?.date) || "";
  const slot = (followsClock ? now?.slot : pickedSlot || now?.slot) || "";
  const [sensor, setSensor] = useState(reading ? String(reading.sensor) : "");
  const [actual, setActual] = useState(reading ? String(reading.actual) : "");
  const [files, setFiles] = useState([]);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  const setPlace = (p) => { setPlaceState(p); setDirty(true); if (!reading) setLastPlace?.({ ...p }); };
  const touched = (fn) => (v) => { fn(v); setDirty(true); };

  const sameAsReading = reading && placeKey(reading) === placeKey(place);
  const current = findStandard(standards?.standards, place);
  const standard = sameAsReading ? reading.standard : current?.value ?? null;
  const s = asNum(sensor);
  const a = asNum(actual);
  const willOpen = standard != null && s != null && a != null && (s !== standard || a !== standard);
  const autoSign = standard != null && standard < 0 ? "-" : null;

  const submit = async () => {
    const errs = {};
    if (!place.department) errs.department = T.e_bad_place;
    if (!place.camera) errs.camera = T.e_bad_camera;
    if (s == null) errs.sensor = T.e_bad_temp;
    if (a == null) errs.actual = T.e_bad_temp;
    setErrors(errs);
    if (Object.keys(errs).length) return null;
    const fd = new FormData();
    Object.entries({ ...place, date, slot, sensor, actual }).forEach(([k, v]) => fd.append(k, v));
    if (reading) fd.append("version", String(reading.version));
    files.forEach((f) => fd.append("files", f, f.name));
    setBusy(true);
    try {
      const r = reading
        ? await api.put(`${API}/measurements/${reading.id}`, fd)
        : await api.post(`${API}/measurements`, fd);
      refresh();
      if (r.data.state === "off") toast?.warning(T.savedOff);
      else toast?.success(T.savedOk);
      if (!reading) { setSensor(""); setActual(""); setFiles([]); setDirty(false); }
      onSaved?.(r.data);
      return r.data;
    } catch (e) {
      const d = e?.response?.data?.detail;
      if (d?.code === "bad_temp" && d.field) setErrors({ [d.field]: T.e_bad_temp });
      else setErrors({ form: errorText(T, e) });
      return null;
    } finally {
      setBusy(false);
    }
  };

  return {
    place, setPlace, date, setDate: touched(setPickedDate), slot, setSlot: touched(setPickedSlot),
    sensor, setSensor: touched(setSensor), actual, setActual: touched(setActual),
    files, setFiles: touched(setFiles), errors, busy, dirty, submit,
    standard, current, willOpen, autoSign, manager, now,
  };
}
