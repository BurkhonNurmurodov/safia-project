import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  PhoneCall, PackageX, CalendarX2, Package, Layers, FileText, Lightbulb, MessageCircleQuestion, CircleHelp,
  Loader2, AlertCircle, Camera, X, RotateCw, Quote, PlugZap, Grid3x3, History, ChevronRight,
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
import { CATEGORY_COLORS, FOLD_COLOR } from "../utils/chartPalette";
import { useTranslit } from "../utils/transliterate";
import { useTechCallText, fill } from "./techCallText";

/**
 * «Texnolog chaqirish» — a cell leader calls a technologist (routers/tech_call.py,
 * services/tech_calls.py, docs/technologists.md).
 *
 * Insight: a leader standing at the line with a product problem wants two
 * things — to say what is wrong in a few taps, and then to KNOW someone is
 * coming. Concept: the call as a live ticket. The form is short (what happened,
 * the problem, a photo); once sent, the call leads the page — the technologist
 * the Technologists module picked, drawn large, and a three-step track that
 * moves as their system reports (sent → in progress → done), with their note.
 * Each direction wears its own hue everywhere it appears. We never name a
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
// On top: what is still moving, and a failure from the last day; the rest is history.
const isLive = (c) => c.send_state === "pending" || (c.send_state === "sent" && c.status !== "done");
const isOpen = (c) => isLive(c) || (c.send_state === "failed" && Date.now() - Date.parse(c.created_at) < 864e5);
const phoneOk = (p) => {
  const d = String(p || "").replace(/\D/g, "");
  return d.length === 9 || (d.length === 12 && d.startsWith("998"));
};
const errText = (T, e) => {
  const d = e?.response?.data?.detail;
  const code = typeof d === "object" ? d?.code : null;
  return (code && T.e[code]) || (typeof d === "string" ? d : d?.message) || T.e.other;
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
  const { tx } = useTranslit();
  return (names) => {
    if (!names) return "";
    if (lang === "ru") return names.name_ru || names.ru || "";
    if (lang === "en") return names.name_en || names.en || names.name_ru || names.ru || "";
    const uz = names.name_uz || names.uz || names.name_ru || names.ru || "";
    return lang === "uz_cyrl" ? tx(uz) : uz;
  };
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
      {url ? <img src={url} alt="" className="w-full h-full object-cover" /> : <SkeletonBlock className="w-full h-full" />}
    </button>
  );
}

function AddPhoto({ onFiles, label, size = 64, disabled }) {
  const ref = useRef(null);
  return (
    <>
      <button type="button" disabled={disabled} onClick={() => ref.current?.click()} aria-label={label} title={label}
        className="rounded-xl flex items-center justify-center flex-shrink-0 disabled:opacity-50"
        style={{ width: size, height: size, border: "1.5px dashed var(--border)", color: "var(--text-3)" }}>
        {disabled ? <Loader2 size={18} className="animate-spin" /> : <Camera size={20} />}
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
      <div className="grid grid-cols-3 gap-1.5 mt-1.5 text-[11px]">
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
  const t = call.technologist;
  if (!t) {
    return (
      <div className="flex items-center gap-3 min-h-[48px]">
        <span className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0"
          style={{ background: "var(--bg-inner)", color: "var(--text-3)" }}>
          <Loader2 size={18} className="animate-spin" />
        </span>
        <span className="text-sm" style={{ color: "var(--text-2)" }}>{T.waiting}</span>
      </div>
    );
  }
  const name = `${t.given_name || ""} ${t.family_name || ""}`.trim();
  const initials = name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  return (
    <div className="flex items-center gap-3 min-h-[48px] min-w-0">
      <span className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 text-sm font-semibold"
        style={{ background: "#6366f11f", color: "#6366f1" }}>{initials}</span>
      <span className="text-lg font-semibold truncate" style={{ color: "var(--text-1)" }} title={name}>{name}</span>
    </div>
  );
}

function CallCard({ call, T, manager, onRetry, retrying, onPhotos, uploading }) {
  const dirName = useDirName();
  const { tl } = useTranslit();
  const { hue } = dirOf(call.direction);
  const [zoom, setZoom] = useState(null);
  const photos = call.photo_ids || [];
  const tillT = call.created_at ? hhmm(new Date(new Date(call.created_at).getTime() + 3600e3).toISOString()) : "";
  return (
    <article className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <div className="h-1" style={{ background: hue }} aria-hidden />
      <div className="p-4 sm:p-5 space-y-4">
        <header className="flex items-start gap-3">
          <DirChip code={call.direction} />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h3 className="text-[15px] font-semibold truncate" style={{ color: "var(--text-1)" }}
                title={dirName(call.direction_names)}>{dirName(call.direction_names)}</h3>
              {call.urgent && (
                <span className="px-1.5 py-0.5 rounded-md text-[11px] font-semibold flex-shrink-0"
                  style={{ background: "#ef44441f", color: "#dc2626" }}>{T.urgentTag}</span>
              )}
            </div>
            <div className="text-xs mt-0.5 flex items-center gap-1.5 min-w-0" style={{ color: "var(--text-3)" }}>
              <CellLink id={call.cell_id} className="font-mono">{call.cell_code}</CellLink>
              <span>·</span><span className="tabular-nums">{dayHhmm(call.created_at)}</span>
              {manager && <><span>·</span><span className="truncate">{tl(call.requester_name)}</span></>}
            </div>
          </div>
        </header>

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
          <div className="flex items-center gap-3 px-3.5 py-2 rounded-xl" role="alert"
            style={{ background: "#ef44441a" }}>
            <AlertCircle size={16} className="flex-shrink-0" style={{ color: "#dc2626" }} />
            <span className="flex-1 min-w-0 text-sm font-medium" style={{ color: "#dc2626" }}>
              {call.refused ? T.refused : T.failed}
            </span>
            {!call.refused && (
              <Button size="md" variant="danger" tint loading={retrying} onClick={() => onRetry(call)}>
                <RotateCw size={14} />{T.retry}
              </Button>
            )}
          </div>
        )}

        {call.note && (
          <figure className="flex gap-2.5 px-3.5 py-3 rounded-xl m-0" style={{ background: "#6366f114" }}>
            <Quote size={16} className="flex-shrink-0 mt-0.5" style={{ color: "#6366f1" }} />
            <figcaption className="sr-only">{T.noteFrom}</figcaption>
            <blockquote className="m-0 text-sm whitespace-pre-wrap break-words" style={{ color: "var(--text-1)" }}>{call.note}</blockquote>
          </figure>
        )}

        <div className="space-y-1">
          {call.product && <div className="text-xs font-medium truncate" style={{ color: hue }} title={call.product}>{call.product}</div>}
          <p className="m-0 text-sm whitespace-pre-wrap break-words line-clamp-4" style={{ color: "var(--text-2)" }}>{call.problem}</p>
        </div>

        {(photos.length > 0 || call.photos_open) && (
          <div className="flex flex-wrap gap-2 items-center">
            {photos.map((p) => <Thumb key={p} callId={call.id} pid={p} onOpen={setZoom} />)}
            {call.photos_open && photos.length < 5 && (
              <AddPhoto label={fill(T.photosTill, { t: tillT })} disabled={uploading} onFiles={(f) => onPhotos(call, f)} />
            )}
          </div>
        )}
      </div>
      <Lightbox src={zoom} onClose={() => setZoom(null)} />
    </article>
  );
}

// ── the form ─────────────────────────────────────────────────────────────────

function CallForm({ data, T, onSent, toast }) {
  const qc = useQueryClient();
  const dirName = useDirName();
  const { tl } = useTranslit();
  const cells = data.cells;
  const callable = cells.filter((c) => c.their_code);
  const [cellId, setCellId] = useState(() => (callable[0] || cells[0])?.id ?? null);
  const cell = cells.find((c) => c.id === cellId) || null;
  const [direction, setDirection] = useState("");
  const [shiftPick, setShift] = useState(null);
  const shift = shiftPick ?? cell?.shift ?? data.form?.current_shift ?? 1;
  const [product, setProduct] = useState("");
  const [problem, setProblem] = useState("");
  const [phone, setPhone] = useState(data.me?.phone || "");
  const [urgent, setUrgent] = useState("normal");
  const [files, setFiles] = useState([]);
  const [tried, setTried] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const products = useQuery({
    queryKey: ["tech-call-products", cellId],
    queryFn: () => api.get("/api/tech-call/products", { params: { cell_id: cellId } }).then((r) => r.data.products),
    enabled: Boolean(cell?.their_code),
    staleTime: 0,
  });

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const directions = data.form?.directions || [];
  const maxPhotos = data.form?.max_photos || 5;
  const errors = {
    cell: !cell?.their_code ? (cell ? T.e.cell_unknown : T.e.cell) : null,
    direction: !direction ? T.e.direction : null,
    problem: problem.trim().length < 3 ? T.e.problem : null,
    phone: !phoneOk(phone) ? T.e.phone : null,
  };
  const valid = !Object.values(errors).some(Boolean);
  const show = (k) => (tried || k === "cell") && errors[k];

  const send = useMutation({
    mutationFn: () => api.post("/api/tech-call", {
      cell_id: cellId, direction, shift_number: shift, problem: problem.trim(),
      product: product || null, urgent: urgent === "urgent", phone,
    }).then((r) => r.data),
    onSuccess: async (call) => {
      setConfirm(false);
      qc.setQueryData(QK, (old) => (old ? { ...old, calls: [call, ...old.calls.filter((c) => c.id !== call.id)] } : old));
      toast(call.send_state === "sent" ? T.sentToast : T.queuedToast, call.send_state === "sent" ? "success" : "warning");
      if (files.length && call.send_state === "sent") {
        try { await onSent.upload(call, files); } catch { toast(T.photosLater, "warning"); }
      } else if (files.length) toast(T.photosLater, "warning");
      setDirection(""); setProblem(""); setProduct(""); setUrgent("normal"); setFiles([]); setTried(false); setShift(null);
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

  const productOptions = (products.data || []).map((p) => {
    const label = dirName(p) || p.name_ru;
    return { value: p.name_ru || p.name_uz, label, title: label };
  });
  const cellOptions = cells.map((c) => ({
    value: String(c.id), label: c.code, disabled: !c.their_code, title: c.their_code ? c.code : T.cellUnknown,
  }));
  const dirOptions = directions.map((d) => ({
    value: d.code, title: dirName(d),
    label: (
      <span className="flex items-center gap-2.5 min-w-0">
        <DirChip code={d.code} size={24} />
        <span className="truncate">{dirName(d)}</span>
      </span>
    ),
  }));
  const picked = directions.find((d) => d.code === direction);

  return (
    <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <div className="h-1" style={{ background: picked ? dirOf(picked.code).hue : "var(--border)", transition: "background .2s" }} aria-hidden />
      <SectionHead icon={PhoneCall} title={T.newCall} />
      <div className="p-4 sm:p-5 space-y-4">
        <div className="grid gap-4 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto]">
          <FormField label={T.cell} required error={show("cell")}>
            {cells.length > 1 ? (
              <StyledSelect value={cellId != null ? String(cellId) : ""} options={cellOptions}
                onChange={(v) => { setCellId(Number(v)); setShift(null); setProduct(""); }} searchable={cells.length > 8} />
            ) : (
              <div className="h-[38px] px-3 flex items-center gap-2 rounded-xl text-sm font-mono"
                style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" }}>
                <Grid3x3 size={14} style={{ color: "var(--text-3)" }} />{cell?.code}
              </div>
            )}
          </FormField>
          <FormField label={T.shift}>
            <SegmentedToggle value={shift} onChange={setShift} ariaLabel={T.shift}
              options={(data.form?.shifts || [1, 2, 3]).map((n) => [n, fill(T.shiftN, { n })])} />
          </FormField>
        </div>

        <FormField label={T.direction} required error={show("direction")}>
          <StyledSelect value={direction} onChange={setDirection} options={dirOptions}
            placeholder={T.pickDirection} triggerClassName="px-3 py-2.5 text-sm" />
        </FormField>

        {productOptions.length > 0 && (
          <FormField label={T.product}>
            <StyledSelect value={product} onChange={setProduct} searchable searchPlaceholder={T.productSearch}
              placeholder={T.pickProduct} options={[{ value: "", label: T.noProduct }, ...productOptions]} />
          </FormField>
        )}

        <FormField label={T.problem} required error={show("problem")}>
          <textarea value={problem} onChange={(e) => setProblem(e.target.value)} maxLength={2000} rows={4}
            className="w-full px-3 py-2.5 rounded-xl text-base sm:text-sm outline-none resize-y focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
            style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)", minHeight: 104 }} />
        </FormField>

        <FormField label={`${T.photos} · ${files.length}/${maxPhotos}`}>
          <div className="flex flex-wrap gap-2">
            {previews.map((u, i) => (
              <div key={u} className="relative w-16 h-16 rounded-xl overflow-hidden" style={{ background: "var(--bg-inner)" }}>
                <img src={u} alt="" className="w-full h-full object-cover" />
                <button type="button" aria-label={T.removePhoto} onClick={() => setFiles((f) => f.filter((_, j) => j !== i))}
                  className="absolute top-0.5 right-0.5 w-6 h-6 rounded-full flex items-center justify-center"
                  style={{ background: "rgba(0,0,0,0.55)", color: "#fff" }}><X size={13} /></button>
              </div>
            ))}
            {files.length < maxPhotos && (
              <AddPhoto label={T.addPhoto} onFiles={async (picked) => {
                const room = maxPhotos - files.length;
                const small = await Promise.all(picked.slice(0, room).map(shrink));
                setFiles((f) => [...f, ...small].slice(0, maxPhotos));
              }} />
            )}
          </div>
        </FormField>

        <div className="grid gap-4 grid-cols-1 sm:grid-cols-2">
          <FormField label={`${T.phone} · ${tl(data.me?.name || "")}`} required error={show("phone")}>
            <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel"
              className="w-full h-[38px] px-3 rounded-xl text-base sm:text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
              style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" }} />
          </FormField>
          <FormField label={T.urgency}>
            <SegmentedToggle value={urgent} onChange={setUrgent} fill ariaLabel={T.urgency}
              options={[
                { value: "normal", label: T.normal },
                { value: "urgent", label: T.urgent, activeBg: "#dc2626", activeFg: "#fff" },
              ]} />
          </FormField>
        </div>

        <Button size="lg" variant="primary" className="w-full" disabled={Boolean(errors.cell)}
          onClick={() => { setTried(true); if (valid) setConfirm(true); }}>
          <PhoneCall size={16} />{T.send}
        </Button>
      </div>

      {confirm && (
        <ConfirmDialog
          title={T.confirmTitle}
          message={fill(T.confirmMsg, { cell: cell?.code || "", direction: picked ? dirName(picked) : "" })}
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
  const qc = useQueryClient();
  const { show: toast, node: toastNode } = useToast();
  const [openCall, setOpenCall] = useState(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: QK,
    queryFn: () => api.get("/api/tech-call").then((r) => r.data),
    refetchInterval: (q) => ((q.state.data?.calls || []).some(isLive) ? 20000 : false),
  });

  const retry = useMutation({
    mutationFn: (call) => api.post(`/api/tech-call/${call.id}/retry`).then((r) => r.data),
    onSuccess: (call) => {
      qc.setQueryData(QK, (old) => (old ? { ...old, calls: old.calls.map((c) => (c.id === call.id ? call : c)) } : old));
      if (call.send_state === "sent") toast(T.sentToast, "success");
    },
    onError: (e) => toast(errText(T, e), "error"),
  });

  const photos = useMutation({
    mutationFn: async ({ call, files }) => {
      const fd = new FormData();
      for (const f of files) fd.append("files", f, f.name || "photo.jpg");
      return api.post(`/api/tech-call/${call.id}/photos`, fd).then((r) => r.data);
    },
    onSuccess: (call, { files }) => {
      qc.setQueryData(QK, (old) => (old ? { ...old, calls: old.calls.map((c) => (c.id === call.id ? call : c)) } : old));
      toast(fill(T.photosToast, { n: files.length }), "success");
    },
    onError: (e) => toast(errText(T, e), "error"),
  });
  const upload = (call, files) => photos.mutateAsync({ call, files });
  const addPhotos = async (call, picked) => {
    const room = 5 - (call.photo_ids || []).length;
    const small = await Promise.all(picked.slice(0, room).map(shrink));
    if (small.length) photos.mutate({ call, files: small });
  };

  const calls = data?.calls || [];
  const live = calls.filter(isOpen);
  const past = calls.filter((c) => !isOpen(c));
  const shown = openCall ? calls.find((c) => c.id === openCall) : null;

  let body;
  if (isError) {
    body = <EmptyState tone="danger" icon={AlertCircle} title={T.e.other} message="" showUploadLink={false} />;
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
    body = (
      <div className="space-y-4">
        {live.map((c) => (
          <CallCard key={c.id} call={c} T={T} manager={data.manager}
            onRetry={(call) => retry.mutate(call)} retrying={retry.isPending && retry.variables?.id === c.id}
            onPhotos={addPhotos} uploading={photos.isPending && photos.variables?.call?.id === c.id} />
        ))}
        {data.problem ? (
          <EmptyState tone="danger" icon={AlertCircle} title={T.unavailable} message="" showUploadLink={false} />
        ) : data.cells.length > 0 && (
          <CallForm data={data} T={T} toast={toast} onSent={{ upload }} />
        )}
        <section className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
          <SectionHead icon={History} title={T.history}
            right={<span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{past.length}</span>} />
          {past.length === 0 ? (
            <div className="px-5 py-6 text-sm text-center" style={{ color: "var(--text-3)" }}>{T.historyEmpty}</div>
          ) : (
            <ul className="m-0 p-0 list-none">
              {past.map((c) => {
                const t = c.technologist;
                return (
                  <li key={c.id} style={{ borderTop: "1px solid var(--border)" }}>
                    <button type="button" onClick={() => setOpenCall(c.id)}
                      className="w-full flex items-center gap-3 px-4 sm:px-5 h-14 text-left hover:bg-[var(--bg-inner)]">
                      <DirChip code={c.direction} size={30} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-medium truncate" style={{ color: "var(--text-1)" }}>{dirName(c.direction_names)}</span>
                        <span className="block text-xs truncate" style={{ color: "var(--text-3)" }}>
                          <span className="font-mono">{c.cell_code}</span>
                          {t && ` · ${`${t.given_name || ""} ${t.family_name || ""}`.trim()}`}
                        </span>
                      </span>
                      <span className="text-xs tabular-nums flex-shrink-0" style={{ color: "var(--text-3)" }}>{dayHhmm(c.completed_at || c.created_at)}</span>
                      <span aria-hidden className="w-2 h-2 rounded-full flex-shrink-0"
                        style={{ background: c.send_state === "failed" ? "#ef4444" : "#22c55e" }} />
                      <ChevronRight size={16} className="flex-shrink-0" style={{ color: "var(--text-4)" }} />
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
        <Modal open onClose={() => setOpenCall(null)} title={dirName(shown.direction_names)} subtitle={shown.cell_code}
          maxWidth="max-w-xl" bodyClassName="p-0">
          <div className="p-3 sm:p-4">
            <CallCard call={shown} T={T} manager={data?.manager} onRetry={(c) => retry.mutate(c)} onPhotos={addPhotos} />
          </div>
        </Modal>
      )}
      {toastNode}
    </Layout>
  );
}
