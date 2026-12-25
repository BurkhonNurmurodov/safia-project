import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { flushSync } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  PhoneCall, PackageX, CalendarX2, Package, Layers, FileText, Lightbulb, MessageCircleQuestion, CircleHelp,
  Loader2, AlertCircle, Camera, X, RotateCw, Quote, PlugZap, Grid3x3, History, ChevronRight, ChevronDown,
  CheckCircle2, XCircle, Pencil, Image as ImageIcon,
} from "lucide-react";
import Layout from "../components/layout/Layout";
import api from "../utils/api";
import Button from "../components/ui/Button";
import FormField from "../components/ui/FormField";
import StyledSelect from "../components/ui/StyledSelect";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import Modal from "../components/ui/Modal";
import Lightbox from "../components/ui/Lightbox";
import EmptyState from "../components/ui/EmptyState";
import { SectionHead } from "../components/ui/DataTable";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import CellLink from "../components/ui/CellLink";
import ProfileAvatar from "../components/ui/ProfileAvatar";
import { CATEGORY_COLORS, FOLD_COLOR } from "../utils/chartPalette";
import { convertFromUz, useTranslit } from "../utils/transliterate";
import { useTechCallText, fill } from "./techCallText";

/**
 * «Texnolog chaqirish» — a cell leader calls a technologist (routers/tech_call.py,
 * services/tech_calls.py, docs/technologists.md).
 *
 * Insight: a leader standing at the line with a product problem wants two
 * things — to say what is wrong in a few taps, and then to KNOW someone is
 * coming. Concept: the call as a live ticket. What happened is one tap, the
 * problem a sentence, and who / where / which shift is one line already filled
 * in. Once sent, the call LEADS the page and the form folds to a button — the
 * technologist the Technologists module picked, how long the leader has been
 * waiting, and a three-step track that moves as their system reports. Each
 * direction wears its own hue everywhere it appears. We never name a
 * technologist before their system assigns one.
 */

const QK = ["tech-call"];
const TZ = "Asia/Tashkent";
const MAX_SIDE = 1600;

// Each direction's identity — a hue (never a status colour) and an icon.
const DIR = {
  expired_finished: { hue: "#3b82f6", Icon: PackageX },
  expired_semi: { hue: "#06b6d4", Icon: CalendarX2 },
  nonstandard_finished: { hue: "#f97316", Icon: Package },
  nonstandard_semi: { hue: "#a855f7", Icon: Layers },
  tech_card: { hue: "#14b8a6", Icon: FileText },
  innovation: { hue: "#ec4899", Icon: Lightbulb },
  other: { hue: FOLD_COLOR, Icon: MessageCircleQuestion },
};
const dirOf = (code) => DIR[code] || {
  hue: CATEGORY_COLORS[8 + ([...String(code)].reduce((a, c) => a + c.charCodeAt(0), 0) % 4)],
  Icon: CircleHelp,
};

const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: TZ }) : "");
const dayHhmm = (iso) => (iso
  ? new Date(iso).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: TZ }).replace(",", "")
  : "");
// On top: what is still moving, and a failure from the last day — a refused call
// only until the leader called again for that cell. The rest is history.
const isLive = (c) => c.send_state === "pending" || (c.send_state === "sent" && c.status !== "done");
const isOpen = (c, all) => isLive(c) || (c.send_state === "failed" && Date.now() - Date.parse(c.created_at) < 864e5
  && !(c.refused && all.some((n) => n.id > c.id && n.cell_id === c.cell_id && n.requester_name === c.requester_name)));
/** Minutes between two moments, in words: «31 daq», «1 soat 4 daq», «2 kun». */
const span = (T, from, to) => {
  const m = Math.max(0, Math.floor((to - Date.parse(from)) / 60000));
  if (m < 60) return fill(T.min, { n: m });
  if (m >= 1440) return fill(T.day, { n: Math.floor(m / 1440) });
  return fill(T.hour, { n: Math.floor(m / 60) }) + (m % 60 ? ` ${fill(T.min, { n: m % 60 })}` : "");
};
const techName = (t) => (t ? `${t.given_name || ""} ${t.family_name || ""}`.trim() : "");
const phoneOk = (p) => {
  const d = String(p || "").replace(/\D/g, "");
  return d.length === 9 || (d.length === 12 && d.startsWith("998"));
};
const errText = (T, e, vars = {}) => {
  const d = e?.response?.data?.detail;
  const code = typeof d === "object" ? d?.code : null;
  return (code && T.e[code] && fill(T.e[code], vars)) || (typeof d === "string" ? d : d?.message) || T.e.other;
};
/** Why the module refused a call, in the reader's words; the field it named, by our label. */
const whyRefused = (T, c) => {
  if (c.refused === "no_key" || c.refused === "forbidden") return T.why.key;
  if (c.refused === "not_found" || c.refused === "urgent") return T.why[c.refused];
  const field = /^invalid: (\w+):/.exec(c.send_error || "")?.[1];
  const label = { cell: T.cell, direction: T.direction, shift_number: T.shift, problem: T.problem, product: T.product, requester_phone: T.phone }[field];
  return label ? fill(T.why.invalid, { f: label.toLowerCase() }) : T.refused;
};

// What was typed and not sent yet, kept on the device: a phone may reload the
// page when it comes back from its camera, and Telegram closes it at will. The
// shift is never kept — an old one calls somebody who is at home.
const DRAFT_MS = 2 * 3600e3;
const draftKey = (me) => `tech-call.draft.${me}`;
const readDraft = (k) => {
  try {
    const d = JSON.parse(localStorage.getItem(k));
    return d && Date.now() - d.at < DRAFT_MS ? d : {};
  } catch { return {}; }
};
const writeDraft = (k, d) => {
  try {
    if (d && (d.direction || d.problem || d.product)) localStorage.setItem(k, JSON.stringify({ ...d, at: Date.now() }));
    else localStorage.removeItem(k);
  } catch { /* private mode: the draft lives only as long as the page */ }
};

/** A phone photo → a JPEG whose longest side is at most 1600 px (HEIC decoded
 *  by the phone's own browser). Anything it cannot draw goes as it is. */
async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
    return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}

function useDirName() {
  const { lang } = useTechCallText();
  return (names) => {
    if (!names) return "";
    if (lang === "ru") return names.name_ru || names.ru || "";
    if (lang === "en") return names.name_en || names.en || names.name_ru || names.ru || "";
    const uz = names.name_uz || names.uz || names.name_ru || names.ru || "";
    return lang === "uz_cyrl" ? convertFromUz(uz, lang) : uz;
  };
}

function DirIcon({ code, size = 18 }) {
  const { hue, Icon } = dirOf(code);
  // Under 360 px the icon gives its room to the name: «Просроченный» must not break.
  return <Icon size={size} className="flex-shrink-0 max-[359px]:hidden" style={{ color: hue }} aria-hidden />;
}

function DirChip({ code, size = 32 }) {
  const { hue, Icon } = dirOf(code);
  return (
    <span className="inline-flex items-center justify-center rounded-xl flex-shrink-0"
      style={{ width: size, height: size, background: `${hue}1f`, color: hue }}>
      <Icon size={Math.round(size * 0.5)} />
    </span>
  );
}

// ── photos ───────────────────────────────────────────────────────────────────

function Thumb({ callId, pid, onOpen, size = 64 }) {
  const { data } = useQuery({
    queryKey: ["tech-call-photo", callId, pid],
    queryFn: () => api.get(`/api/tech-call/${callId}/photos/${encodeURIComponent(pid)}`, { responseType: "blob" }).then((r) => r.data),
    staleTime: Infinity,
  });
  const url = useMemo(() => (data ? URL.createObjectURL(data) : null), [data]);
  useEffect(() => () => url && URL.revokeObjectURL(url), [url]);
  return (
    <button type="button" onClick={() => url && onOpen(url)} className="rounded-xl overflow-hidden flex-shrink-0"
      style={{ width: size, height: size, background: "var(--bg-inner)" }}>
      {url ? <Pic src={url} /> : <SkeletonBlock className="w-full h-full" />}
    </button>
  );
}

/** A photo, or a plain mark where this browser cannot draw its format (an iPhone's HEIC). */
function Pic({ src }) {
  const [bad, setBad] = useState(false);
  return bad
    ? <span className="w-full h-full flex items-center justify-center" style={{ color: "var(--text-3)" }}><ImageIcon size={22} aria-hidden /></span>
    : <img src={src} alt="" onError={() => setBad(true)} className="w-full h-full object-cover" />;
}

function AddPhoto({ onFiles, label, size = 64, disabled, wide }) {
  const ref = useRef(null);
  return (
    <>
      <button type="button" disabled={disabled} onClick={() => ref.current?.click()} aria-label={label} title={label}
        className={`rounded-xl flex items-center justify-center gap-2 text-sm leading-tight font-medium flex-shrink-0 disabled:opacity-50${wide ? " w-full px-2" : ""}`}
        style={{ width: wide ? undefined : size, height: wide ? 46 : size, border: "1.5px dashed var(--border-md)", color: "var(--text-2)" }}>
        {disabled ? <Loader2 size={18} className="animate-spin" /> : <Camera size={20} />}
        {wide && label}
      </button>
      <input ref={ref} type="file" accept="image/*" multiple hidden data-no-draft
        onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ""; if (f.length) onFiles(f); }} />
    </>
  );
}

// ── one call ─────────────────────────────────────────────────────────────────

function Track({ call, T }) {
  const at = { sent: call.created_at, in_progress: call.started_at, done: call.completed_at };
  const reached = call.status === "done" ? 3 : call.status === "in_progress" ? 2 : 1;
  const ink = reached === 3 ? "#22c55e" : reached === 2 ? "#eab308" : "#94a3b8";
  return (
    <div>
      <div className="grid grid-cols-3 gap-1.5" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span key={i} className="h-1.5 rounded-full" style={{ background: i <= reached ? ink : "var(--bg-inner)" }} />
        ))}
      </div>
      <div className="grid grid-cols-3 gap-1.5 mt-1.5 text-xs">
        {["sent", "in_progress", "done"].map((k, i) => (
          <div key={k} className={`min-w-0 ${i === 1 ? "text-center" : i === 2 ? "text-right" : ""}`}
            style={{ color: i < reached ? "var(--text-1)" : "var(--text-3)" }}>
            <span className={i === reached - 1 ? "font-semibold" : ""}>{T.steps[k]}</span>
            {at[k] && i < reached && <span className="tabular-nums" style={{ color: "var(--text-3)" }}> · {hhmm(at[k])}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Technologist({ call, T }) {
  const { tl } = useTranslit();
  const raw = techName(call.technologist);
  if (!raw) {
    // `offered` says how many were told; a module too old to say it sends none.
    const words = call.offered > 0 ? fill(T.waitingOffered, { n: call.offered })
      : call.offered === 0 ? T.waitingNobody : T.waiting;
    return (
      <div className="flex items-center gap-3 min-h-[48px]">
        <span className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0"
          style={{ background: "var(--bg-inner)", color: "var(--text-3)" }}>
          <Loader2 size={18} className="animate-spin" />
        </span>
        <span className="text-sm" style={{ color: "var(--text-2)" }}>{words}</span>
      </div>
    );
  }
  return (
    <div className="flex items-center gap-3 min-h-[48px] min-w-0">
      <ProfileAvatar name={tl(raw)} colorKey={raw} photoVer={null} size={44} />
      <span className="min-w-0 text-lg leading-snug font-semibold break-words" style={{ color: "var(--text-1)" }}>{tl(raw)}</span>
    </div>
  );
}

function UrgentTag({ T }) {
  return (
    <span className="px-1.5 py-0.5 rounded-md text-xs font-semibold flex-shrink-0"
      style={{ background: "#ef44441f", color: "var(--status-bad)" }}>{T.urgentTag}</span>
  );
}

/** One call. `bare` — inside a dialog whose own head already names it. */
function CallCard({ call, T, now, manager, bare, maxPhotos, onRetry, retrying, onRefill, onPhotos, uploading }) {
  const dirName = useDirName();
  const { tl } = useTranslit();
  const { hue } = dirOf(call.direction);
  const [zoom, setZoom] = useState(null);
  const photos = call.photo_ids || [];
  const by = call.note_by || {};
  // A wrong field is fixed in the form; a key an admin has fixed since is only sent again.
  const fixable = ["invalid", "not_found", "urgent"].includes(call.refused);
  const body = (
    <div className="p-4 sm:p-5 flex flex-col gap-4">
      {!bare && (
        <header className="flex items-start gap-3">
          <DirChip code={call.direction} />
          <div className="flex-1 min-w-0">
            <div className="flex items-start gap-2 min-w-0">
              <h3 className="m-0 text-[15px] leading-snug font-semibold break-words min-w-0" style={{ color: "var(--text-1)" }}>
                {dirName(call.direction_names)}</h3>
              {call.urgent && <UrgentTag T={T} />}
            </div>
            <div className="text-xs mt-0.5 flex flex-wrap items-center gap-x-1.5 min-w-0" style={{ color: "var(--text-3)" }}>
              <CellLink id={call.cell_id} className="font-mono">{call.cell_code}</CellLink>
              <span>·</span><span className="tabular-nums">{dayHhmm(call.created_at)}</span>
              {isLive(call) && now - Date.parse(call.created_at) >= 60000 && (
                <><span>·</span><span className="tabular-nums font-semibold" style={{ color: "var(--text-1)" }}>
                  {fill(T.ago, { t: span(T, call.created_at, now) })}</span></>
              )}
              {manager && <><span>·</span><span>{tl(call.requester_name)}</span></>}
            </div>
          </div>
        </header>
      )}
      {bare && call.urgent && <div><UrgentTag T={T} /></div>}

      {call.send_state === "sent" ? (
        <>
          <Technologist call={call} T={T} />
          <Track call={call} T={T} />
        </>
      ) : call.send_state === "pending" ? (
        <div className="flex items-center gap-2.5 h-11 px-3.5 rounded-xl text-sm" role="status"
          style={{ background: "var(--bg-inner)", color: "var(--text-2)" }}>
          <Loader2 size={16} className="animate-spin" />{T.sending}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-2.5 rounded-xl" role="alert"
          style={{ background: "#ef44441a" }}>
          <AlertCircle size={16} className="flex-shrink-0" style={{ color: "var(--status-bad)" }} />
          <span className="flex-1 min-w-[160px] text-sm font-medium" style={{ color: "var(--status-bad)" }}>
            {call.refused ? whyRefused(T, call) : T.failed}
          </span>
          {fixable ? (
            call.mine && (
              <Button size="lg" variant="secondary" className="min-h-[44px] max-sm:w-full" onClick={() => onRefill(call)}>
                <Pencil size={14} />{T.refill}
              </Button>
            )
          ) : (
            <Button size="lg" variant="secondary" className="min-h-[44px] max-sm:w-full" loading={retrying} onClick={() => onRetry(call)}>
              <RotateCw size={14} />{T.retry}
            </Button>
          )}
        </div>
      )}

      {call.note && (
        <figure className="flex gap-2.5 px-3.5 py-3 rounded-xl m-0" style={{ background: "#6366f114" }}>
          <Quote size={16} className="flex-shrink-0 mt-0.5" style={{ color: "#6366f1" }} aria-hidden />
          <div className="min-w-0">
            <blockquote className="m-0 text-sm whitespace-pre-wrap break-words" style={{ color: "var(--text-1)" }}>{call.note}</blockquote>
            <figcaption className="text-xs mt-1" style={{ color: "var(--text-3)" }}>
              <span className="sr-only">{T.noteFrom} </span>
              {[tl(techName(by)), hhmm(by.at)].filter(Boolean).join(" · ")}
            </figcaption>
          </div>
        </figure>
      )}

      <div className="space-y-1">
        {call.product && <div className="chat-ink text-sm font-medium break-words" style={{ "--ink": hue }}>{call.product}</div>}
        <p className={`m-0 text-sm whitespace-pre-wrap break-words${bare ? "" : " line-clamp-4"}`} style={{ color: "var(--text-2)" }}>{call.problem}</p>
      </div>

      {(photos.length > 0 || call.photos_open) && (
        <div className="flex flex-wrap gap-2 items-center">
          {photos.map((p) => <Thumb key={p} callId={call.id} pid={p} onOpen={setZoom} />)}
          {call.photos_open && photos.length < maxPhotos && (
            <AddPhoto label={fill(T.photosTill, { t: hhmm(call.photos_until) })} disabled={uploading} onFiles={(f) => onPhotos(call, f)} />
          )}
        </div>
      )}
    </div>
  );
  return (
    <>
      {bare ? body : (
        <article id={`tc-${call.id}`} tabIndex={-1} className="rounded-2xl overflow-hidden outline-none scroll-mt-4"
          style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <div className="h-1" style={{ background: hue }} aria-hidden />
          {body}
        </article>
      )}
      <Lightbox src={zoom} onClose={() => setZoom(null)} />
    </>
  );
}

// ── the form ─────────────────────────────────────────────────────────────────

const FIELD = "w-full rounded-xl text-base sm:text-sm outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]";
const fieldStyle = (bad) => ({ background: "var(--bg-inner)", border: `1px solid ${bad ? "var(--status-bad)" : "var(--border)"}`, color: "var(--text-1)" });

function CallForm({ data, T, upload, toast, onSent, onClose }) {
  const qc = useQueryClient();
  const dirName = useDirName();
  const root = useRef(null);
  const cells = data.cells;
  // Known directions in pairs (finished beside semi-finished), «other» last; a new one of theirs before it.
  const directions = useMemo(() => {
    const at = (c) => { const i = Object.keys(DIR).indexOf(c); return i < 0 ? 5.5 : i; };
    return [...(data.form?.directions || [])].sort((a, b) => at(a.code) - at(b.code));
  }, [data.form]);
  const key = draftKey(data.me.key);
  const [f, setF] = useState(() => {
    const d = readDraft(key);
    const first = cells.find((c) => c.their_code) || cells[0];
    return {
      cellId: cells.some((c) => c.id === d.cellId && c.their_code) ? d.cellId : first?.id ?? null,
      direction: directions.some((x) => x.code === d.direction) ? d.direction : "",
      product: d.product || "", problem: d.problem || "", urgent: d.urgent === true,
      phone: d.phone || data.me.phone || "",
    };
  });
  const set = (patch) => setF((old) => ({ ...old, ...patch }));
  useEffect(() => writeDraft(key, f), [key, f]);
  const cell = cells.find((c) => c.id === f.cellId) || null;
  const [shiftPick, setShift] = useState(null);
  const shift = shiftPick ?? data.form?.current_shift ?? cell?.shift ?? 1;
  const [files, setFiles] = useState([]);
  const [tried, setTried] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [more, setMore] = useState(() => !phoneOk(f.phone) || readDraft(key).open === true);   // the ready-filled line, opened

  const products = useQuery({
    queryKey: ["tech-call-products", f.cellId],
    queryFn: () => api.get("/api/tech-call/products", { params: { cell_id: f.cellId } }).then((r) => r.data.products),
    enabled: Boolean(cell?.their_code),
    staleTime: 0,
  });

  const previews = useMemo(() => files.map((x) => URL.createObjectURL(x)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const maxPhotos = data.form?.max_photos || 5;
  const errors = {
    cell: !cell?.their_code ? (cell ? T.e.cell_unknown : T.e.cell) : null,
    direction: !f.direction ? T.e.direction : null,
    problem: f.problem.trim().length < 3 ? T.e.problem : null,
    phone: !phoneOk(f.phone) ? T.e.phone : null,
  };
  const show = (k) => (tried || k === "cell") && errors[k];

  const productOptions = (products.data || []).map((p) => {
    const label = dirName(p) || p.name_ru;
    return { value: p.name_ru || p.name_uz, label, title: label };
  });
  const product = productOptions.find((o) => o.value === f.product);   // never one this cell does not make

  const send = useMutation({
    mutationFn: () => api.post("/api/tech-call", {
      cell_id: f.cellId, direction: f.direction, shift_number: shift, problem: f.problem.trim(),
      product: product?.value || null, urgent: f.urgent, phone: f.phone,
    }).then((r) => ({ ...r.data, mine: true })),
    onSuccess: async (call) => {
      writeDraft(key, null);
      setConfirm(false);
      set({ direction: "", problem: "", product: "", urgent: false });
      setFiles([]); setTried(false); setShift(null);
      qc.setQueryData(QK, (old) => (old ? { ...old, calls: [call, ...old.calls.filter((c) => c.id !== call.id)] } : old));
      onSent(call);
      const sent = call.send_state === "sent";
      if (call.send_state === "pending") toast(T.queuedToast, "warning");
      if (files.length) {
        try { if (!sent) throw new Error("not sent"); await upload(call, files); } catch { toast(T.photosLater, "warning"); }
      }
      qc.invalidateQueries({ queryKey: QK });
    },
    // Anything but the form's own refusal: the call may well be written and on
    // its way, so the dialog closes (no second press, no second call) and the
    // list is read again.
    onError: (e) => {
      if (e?.response?.status === 422) return;
      setConfirm(false);
      send.reset();
      toast(errText(T, e), "error");
      qc.invalidateQueries({ queryKey: QK });
    },
  });

  const submit = () => {
    const first = ["cell", "direction", "problem", "phone"].find((k) => errors[k]);
    if (!first) { setConfirm(true); return; }
    // Drawn before it is looked for: the error text, and the phone's folded line.
    flushSync(() => { setTried(true); if (first === "phone") setMore(true); });
    const box = root.current?.querySelector(`[data-f="${first}"]`);
    box?.scrollIntoView({ block: "center" });
    box?.querySelector("textarea, input, button")?.focus({ preventScroll: true });
  };

  const picked = directions.find((d) => d.code === f.direction);
  const pickCell = (id) => { set({ cellId: id, product: "" }); setShift(null); };
  const n = directions.length;

  return (
    <section ref={root} id="tc-new" tabIndex={-1} className="rounded-2xl overflow-hidden outline-none scroll-mt-4" aria-label={T.newCall}
      style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <div className="h-1" style={{ background: picked ? dirOf(picked.code).hue : "var(--border)", transition: "background .2s" }} aria-hidden />
      {onClose && (
        <SectionHead icon={PhoneCall} title={T.newCall}
          right={(
            <button type="button" onClick={onClose} aria-label={T.close}
              className="w-11 h-11 -my-3 -mr-3 rounded-xl flex items-center justify-center" style={{ color: "var(--text-3)" }}><X size={18} /></button>
          )} />
      )}
      <div className="p-4 sm:p-5 flex flex-col gap-3 sm:gap-4">
        {(cells.length > 1 || errors.cell) && (
          <div data-f="cell">
            <FormField label={T.cell} required error={show("cell")}>
              {cells.length <= 4 ? (
                <SegmentedToggle size="lg" fill value={f.cellId} onChange={pickCell} ariaLabel={T.cell}
                  options={cells.map((c) => ({ value: c.id, label: c.code, disabled: !c.their_code, title: c.their_code ? c.code : T.cellUnknown }))} />
              ) : (
                <StyledSelect value={f.cellId != null ? String(f.cellId) : ""} onChange={(v) => pickCell(Number(v))} searchable
                  ariaLabel={T.cell} triggerClassName="px-3 min-h-[44px] text-sm"
                  options={cells.map((c) => ({ value: String(c.id), label: c.code, disabled: !c.their_code, title: c.their_code ? c.code : T.cellUnknown }))} />
              )}
            </FormField>
          </div>
        )}

        <div data-f="direction">
          <FormField label={T.direction} required error={show("direction")}>
            {/* Tiles, not a SegmentedToggle: seven long names never fit one track. */}
            <div role="group" aria-label={T.direction} className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {directions.map((d, i) => {
                const { hue } = dirOf(d.code);
                const on = d.code === f.direction;
                const last = i === n - 1;
                return (
                  <button key={d.code} type="button" aria-pressed={on} onClick={() => set({ direction: d.code })}
                    className={`min-h-[44px] px-2 sm:px-2.5 py-1.5 rounded-xl flex items-center gap-1.5 sm:gap-2 text-left text-[13px] max-[359px]:text-xs leading-tight font-medium${
                      last && n % 2 ? " col-span-2" : ""}${last && n % 4 === 3 ? " sm:col-span-2" : " sm:col-span-1"}`}
                    style={{
                      background: on ? `${hue}26` : "var(--bg-inner)", color: "var(--text-1)",
                      border: `1px solid ${on ? hue : show("direction") ? "var(--status-bad)" : "var(--border)"}`,
                      boxShadow: on ? `inset 0 0 0 1px ${hue}` : "none",
                    }}>
                    <DirIcon code={d.code} />
                    <span className="min-w-0 break-words">{dirName(d).replaceAll("/", "/\u2060")}</span>
                  </button>
                );
              })}
            </div>
          </FormField>
        </div>

        <div data-f="problem">
          <FormField label={T.problem} required error={show("problem")}>
            <textarea value={f.problem} onChange={(e) => set({ problem: e.target.value })} maxLength={2000} rows={2}
              aria-label={T.problem} aria-required aria-invalid={Boolean(show("problem"))}
              className={`${FIELD} px-3 py-2.5 resize-none sm:resize-y`} style={{ ...fieldStyle(show("problem")), minHeight: 68 }} />
          </FormField>
        </div>

        {/* Product and photos share a line until there are photos to show. */}
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          {productOptions.length > 0 && (
            <div className={`min-w-0${files.length ? " col-span-2" : ""}`}>
              <FormField label={T.product}>
                <StyledSelect value={product?.value || ""} onChange={(v) => set({ product: v })} searchable={productOptions.length > 8}
                  searchPlaceholder={T.productSearch} ariaLabel={T.product} placeholder={T.pickProduct} triggerClassName="px-3 min-h-[46px] text-sm"
                  options={product ? [{ value: "", label: T.noProduct }, ...productOptions] : productOptions} />
              </FormField>
            </div>
          )}
          <div className={`min-w-0${files.length || !productOptions.length ? " col-span-2" : ""}`}>
            <FormField label={T.photos}>
              <div className="flex flex-wrap gap-2">
                {previews.map((u, i) => (
                  <div key={u} className="relative w-16 h-16 rounded-xl overflow-hidden" style={{ background: "var(--bg-inner)" }}>
                    <Pic src={u} />
                    <button type="button" aria-label={T.removePhoto} onClick={() => setFiles((x) => x.filter((_, j) => j !== i))}
                      className="absolute top-0 right-0 w-11 h-11 flex items-start justify-end p-1">
                      <span className="w-6 h-6 rounded-full flex items-center justify-center" style={{ background: "rgba(0,0,0,0.55)", color: "#fff" }}><X size={13} /></span>
                    </button>
                  </div>
                ))}
                {files.length < maxPhotos && (
                  <AddPhoto label={T.addPhoto} wide={!files.length} onFiles={async (got) => {
                    const small = await Promise.all(got.slice(0, maxPhotos - files.length).map(shrink));
                    setFiles((x) => [...x, ...small].slice(0, maxPhotos));
                  }} />
                )}
              </div>
            </FormField>
          </div>
        </div>

        <SegmentedToggle size="lg" value={f.urgent ? "urgent" : "normal"} onChange={(v) => set({ urgent: v === "urgent" })} fill ariaLabel={T.urgency}
            options={[
              { value: "normal", label: T.normal },
              { value: "urgent", label: T.urgent, activeBg: "#dc2626", activeFg: "#fff" },
            ]} />

        <div>
          <button type="button" aria-expanded={more} aria-label={`${T.details}: ${cell?.code || ""}, ${fill(T.shiftN, { n: shift })}, ${f.phone}`}
            onClick={() => setMore((x) => !x)}
            className="w-full min-h-[44px] flex items-center gap-2 text-sm text-left" style={{ color: "var(--text-2)" }}>
            <span className="flex-1 min-w-0 tabular-nums break-words">
              {[cells.length === 1 && cell?.code, fill(T.shiftN, { n: shift }), f.phone].filter(Boolean).join(" · ")}
            </span>
            <ChevronDown size={18} className="flex-shrink-0" style={{ color: "var(--text-3)", transform: more ? "rotate(180deg)" : "none", transition: "transform .15s" }} />
          </button>
          {more && (
            <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 pt-2">
              <FormField label={T.shift} alignTop>
                <SegmentedToggle size="lg" fill value={shift} onChange={setShift} ariaLabel={T.shift}
                  options={(data.form?.shifts || [1, 2, 3]).map((x) => [x, fill(T.shiftN, { n: x })])} />
              </FormField>
              <div data-f="phone">
                <FormField label={T.phone} required alignTop error={show("phone")}>
                  <input value={f.phone} onChange={(e) => set({ phone: e.target.value })} type="tel" inputMode="tel" autoComplete="tel"
                    aria-label={T.phone} aria-required aria-invalid={Boolean(show("phone"))}
                    className={`${FIELD} h-[52px] px-3 tabular-nums`} style={fieldStyle(show("phone"))} />
                </FormField>
              </div>
            </div>
          )}
        </div>

        <Button size="lg" variant="primary" className="w-full min-h-[48px]" disabled={Boolean(errors.cell)} onClick={submit}>
          <PhoneCall size={16} />{T.send}
        </Button>
      </div>

      {confirm && (
        <ConfirmDialog
          title={T.confirmTitle}
          message={(
            <>
              <div className="flex flex-col gap-1 mb-3 text-sm" style={{ color: "var(--text-1)" }}>
                <b className="font-semibold">{picked ? dirName(picked) : ""}</b>
                <span>{[cell?.code, fill(T.shiftN, { n: shift }), product?.label].filter(Boolean).join(" · ")}</span>
                {files.length > 0 && <span>{T.photos}: {files.length}</span>}
                {f.urgent && <span className="font-medium" style={{ color: "var(--status-bad)" }}>{T.urgent} · {T.urgentTold}</span>}
              </div>
              {T.confirmMsg}
            </>
          )}
          confirmLabel={T.confirmBtn}
          icon={PhoneCall}
          loading={send.isPending}
          error={send.isError ? errText(T, send.error) : null}
          onCancel={() => { setConfirm(false); send.reset(); }}
          onConfirm={() => send.mutate()}
        />
      )}
    </section>
  );
}

// ── the page ─────────────────────────────────────────────────────────────────

export default function TechCall() {
  const { T } = useTechCallText();
  const dirName = useDirName();
  const { tl } = useTranslit();
  const qc = useQueryClient();
  const { show: toast, node: toastNode } = useToast();
  const [openCall, setOpenCall] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formNo, setFormNo] = useState(0);          // a new number = the form read from its draft again
  const goTo = useRef(null);                        // a node to bring into view once it is drawn
  const [params, setParams] = useSearchParams();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(id); }, []);

  const { data, isLoading, isError } = useQuery({
    queryKey: QK,
    queryFn: () => api.get("/api/tech-call").then((r) => r.data),
    staleTime: 0,      // a call moves while the page is closed: opening it always asks
    refetchInterval: (q) => ((q.state.data?.calls || []).some(isLive) ? 20000 : false),
  });

  const replace = (call) => qc.setQueryData(QK, (old) => (old
    ? { ...old, calls: old.calls.map((c) => (c.id === call.id ? { ...c, ...call } : c)) } : old));
  const retry = useMutation({
    mutationFn: (call) => api.post(`/api/tech-call/${call.id}/retry`).then((r) => r.data),
    onSuccess: replace,
    onError: (e) => toast(errText(T, e), "error"),
  });

  const maxPhotos = data?.form?.max_photos || 5;
  const photos = useMutation({
    mutationFn: async ({ call, files }) => {
      const fd = new FormData();
      for (const f of files) fd.append("files", f, f.name || "photo.jpg");
      return api.post(`/api/tech-call/${call.id}/photos`, fd).then((r) => r.data);
    },
    onSuccess: (call, { files }) => {
      replace(call);
      toast(fill(T.photosToast, { n: files.length }), "success");
    },
    onError: (e) => toast(errText(T, e, { n: maxPhotos }), "error"),
  });
  const upload = (call, files) => photos.mutateAsync({ call, files });
  const addPhotos = async (call, picked) => {
    const room = maxPhotos - (call.photo_ids || []).length;
    const small = await Promise.all(picked.slice(0, room).map(shrink));
    if (small.length) photos.mutate({ call, files: small });
  };
  // A refused call back into the form, ready to be put right and sent as a new one.
  const refill = (c) => {
    writeDraft(draftKey(data.me.key), {
      cellId: c.cell_id, direction: c.direction, product: c.product || "", problem: c.problem,
      phone: c.requester_phone, urgent: c.urgent && c.refused !== "urgent", open: /requester_phone|shift_number|cell/.test(c.send_error || ""),
    });
    closeShown();
    setFormNo((n) => n + 1);
    setFormOpen(true);
    goTo.current = "tc-new";
  };

  const calls = useMemo(() => data?.calls || [], [data]);
  const live = calls.filter((c) => isOpen(c, calls));
  const past = calls.filter((c) => !isOpen(c, calls));
  const canCall = Boolean(data) && !data.problem && data.cells.length > 0;
  const folded = live.length > 0 && !formOpen;

  // ?open=<id> — the bot's button and the bell: that call, wherever it stands.
  const asked = calls.find((c) => c.id === Number(params.get("open")));
  const askedLive = Boolean(asked) && isOpen(asked, calls);
  const shown = calls.find((c) => c.id === openCall) || (asked && !askedLive ? asked : null);
  const dropAsked = useCallback(() => setParams((p) => { p.delete("open"); return p; }, { replace: true }), [setParams]);
  const closeShown = () => { setOpenCall(null); if (asked) dropAsked(); };
  useEffect(() => {
    if (askedLive) { goTo.current = `tc-${asked.id}`; dropAsked(); }
  }, [askedLive, asked, dropAsked]);

  // After every draw: the node somebody asked for may only just have appeared.
  useEffect(() => {
    const el = goTo.current && document.getElementById(goTo.current);
    if (!el) return;
    goTo.current = null;
    el.dispatchEvent(new Event("wheel", { bubbles: true }));   // Layout stops restoring the old scroll place
    el.scrollIntoView({ block: "start" });
    el.focus({ preventScroll: true });
  });

  let body;
  if (isError && !data) {
    body = <EmptyState tone="danger" icon={AlertCircle} title={T.unavailable} message="" showUploadLink={false} />;
  } else if (isLoading || !data) {
    body = (
      <div className="space-y-4">
        <SkeletonBlock className="h-[560px] rounded-2xl" />
        <SkeletonBlock className="h-[180px] rounded-2xl" />
      </div>
    );
  } else if (!data.connected) {
    body = <EmptyState icon={PlugZap} title={T.notConnected} message={T.notConnectedMsg} showUploadLink={false} />;
  } else if (!data.cells.length && !calls.length) {
    body = <EmptyState icon={Grid3x3} title={T.noCells} message={T.noCellsMsg} showUploadLink={false} />;
  } else {
    const form = canCall && !folded && (
      <CallForm key={formNo} data={data} T={T} toast={toast} upload={upload}
        onClose={formOpen ? () => setFormOpen(false) : null}
        onSent={(call) => { goTo.current = `tc-${call.id}`; setFormOpen(false); }} />
    );
    body = (
      <div className="space-y-4">
        {canCall && folded && (
          <Button size="lg" variant="secondary" className="w-full min-h-[44px]" onClick={() => { goTo.current = "tc-new"; setFormOpen(true); }}>
            <PhoneCall size={16} />{T.newCall}
          </Button>
        )}
        {formOpen && form}
        {live.map((c) => (
          <CallCard key={c.id} call={c} T={T} now={now} manager={data.manager} maxPhotos={maxPhotos}
            onRetry={(call) => retry.mutate(call)} retrying={retry.isPending && retry.variables?.id === c.id} onRefill={refill}
            onPhotos={addPhotos} uploading={photos.isPending && photos.variables?.call?.id === c.id} />
        ))}
        {data.problem && <EmptyState tone="danger" icon={AlertCircle} title={T.unavailable} message="" showUploadLink={false} />}
        {!formOpen && form}
        <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <SectionHead icon={History} title={T.history}
            right={<span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{past.length}</span>} />
          {past.length === 0 ? (
            <div className="px-5 py-6 text-sm text-center" style={{ color: "var(--text-3)" }}>{T.historyEmpty}</div>
          ) : (
            <ul className="m-0 p-0 list-none">
              {past.map((c) => {
                const bad = c.send_state === "failed";
                const Mark = bad ? XCircle : CheckCircle2;
                return (
                  <li key={c.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <button type="button" onClick={() => setOpenCall(c.id)}
                      className="w-full flex items-center gap-3 px-4 sm:px-5 py-3 text-left hover:bg-[var(--bg-inner)]">
                      <DirChip code={c.direction} size={36} />
                      <span className="flex-1 min-w-0">
                        <span className="sr-only">{dirName(c.direction_names)}. </span>
                        <span className="line-clamp-2 break-words text-sm font-medium" style={{ color: "var(--text-1)" }}>{c.problem}</span>
                        {(c.technologist || data.manager) && (
                          <span className="block text-xs mt-0.5 break-words" style={{ color: "var(--text-2)" }}>
                            {[tl(techName(c.technologist)), data.manager && tl(c.requester_name)].filter(Boolean).join(" · ")}
                          </span>
                        )}
                        <span className="block text-xs mt-0.5 tabular-nums" style={{ color: "var(--text-3)" }}>
                          <span className="font-mono">{c.cell_code}</span> · {dayHhmm(c.created_at)}
                          {c.completed_at && ` · ${span(T, c.created_at, Date.parse(c.completed_at))}`}
                        </span>
                      </span>
                      <Mark size={18} className="flex-shrink-0" aria-label={bad ? T.failed : T.steps.done}
                        style={{ color: bad ? "var(--status-bad)" : "var(--status-ok)" }} />
                      <ChevronRight size={16} className="flex-shrink-0" style={{ color: "var(--text-4)" }} aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    );
  }

  return (
    <Layout title={T.title}>
      <div className="max-w-3xl mx-auto">{body}</div>
      {shown && (
        <Modal open onClose={closeShown} icon={<DirChip code={shown.direction} />} title={dirName(shown.direction_names)}
          subtitle={[shown.cell_code, dayHhmm(shown.created_at), data?.manager && tl(shown.requester_name)].filter(Boolean).join(" · ")}
          maxWidth="max-w-xl" bodyClassName="p-0">
          <CallCard bare call={shown} T={T} now={now} maxPhotos={maxPhotos} onRefill={refill} onPhotos={addPhotos}
            uploading={photos.isPending && photos.variables?.call?.id === shown.id}
            onRetry={(c) => retry.mutate(c)} retrying={retry.isPending && retry.variables?.id === shown.id} />
        </Modal>
      )}
      {toastNode}
    </Layout>
  );
}
