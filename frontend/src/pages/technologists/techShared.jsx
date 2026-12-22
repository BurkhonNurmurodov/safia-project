/**
 * «Texnologlar» — the components the app's seven screens share
 * (docs/technologists.md): the status chips, the place filters, the
 * temperature and place fields, the reading form's fields, a record's files,
 * the camera standard dialog. Plain helpers live in `techUtil.js`.
 */
import { useMemo, useState } from "react";
import { Building2, Film, Layers, Paperclip, Rows3, Snowflake, Thermometer } from "lucide-react";
import Button from "../../components/ui/Button";
import EmptyState from "../../components/ui/EmptyState";
import FormField from "../../components/ui/FormField";
import Modal from "../../components/ui/Modal";
import SegmentedToggle from "../../components/ui/SegmentedToggle";
import StyledSelect from "../../components/ui/StyledSelect";
import DateRangePicker from "../../components/ui/DateRangePicker";
import Lightbox from "../../components/ui/Lightbox";
import { UploadDropzone } from "../../components/ui/UploadDropzone";
import { FileTile } from "../../components/ui/FileIcon";
import { PickFilter } from "../../components/ui/ColumnFilter";
import { isWebSession } from "../../utils/session";
import { saveBlob } from "../../utils/exportXlsx";
import api from "../../utils/api";
import {
  API, BLOCKS, DEPTS, FLOORS, HUE, KIND_HUE, MAX_BYTES, MAX_FILES, SLOTS, STATE_HUE, STATUS_HUE, asNum,
  errorText, fill, fmtDate, fmtStd, inputCls, inputStyle, placeKey, placeOf, redInk, useBlobUrl, usePlace, useT, useTechRefresh,
} from "./techUtil";

export function Chip({ hue, children, title }) {
  return (
    <span title={title} className="inline-flex items-center gap-1 text-[11px] font-semibold px-1.5 py-0.5 rounded-md whitespace-nowrap"
      style={{ background: `${hue}1f`, border: `1px solid ${hue}55`, color: `color-mix(in srgb, ${hue} 70%, var(--text-1))` }}>
      {children}
    </span>
  );
}

export function StateChip({ state }) {
  const T = useT();
  if (!state) return null;
  return <Chip hue={STATE_HUE[state] || HUE.grey}>{T[`st_${state}`]}</Chip>;
}

export function StatusChip({ status }) {
  const T = useT();
  if (!status) return null;
  return <Chip hue={STATUS_HUE[status] || HUE.grey}>{T[`s_${status}`]}</Chip>;
}

export function KindChip({ kind }) {
  const T = useT();
  if (!kind) return null;
  return <Chip hue={KIND_HUE[kind]}>{T[`k_${kind}`]}</Chip>;
}

/** The server's refusal in the reader's words. */
// ── the place filters (journal, report, problems, analysis) ───────────────────

/** FilterPanel sections for department → block → floor → camera; `places`
 * are the places the page's answer holds, the camera list narrows to the
 * levels above it. */
export function usePlaceSections({ filters, setFilters, places, withCamera = true }) {
  const T = useT();
  const P = usePlace();
  const set = (patch) => setFilters({ ...filters, ...patch });
  const cams = useMemo(() => [...new Set((places || [])
    .filter((p) => (!filters.department || p.department === filters.department)
      && (!filters.block || p.block === filters.block)
      && (!filters.floor || p.floor === filters.floor))
    .map((p) => p.camera))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [places, filters]);
  const sections = [
    {
      key: "dept", icon: Building2, label: T.dept, group: undefined, active: !!filters.department,
      display: filters.department ? P.dept(filters.department) : "",
      onClear: () => set({ department: "", camera: "" }),
      render: ({ close } = {}) => (
        <PickFilter close={close} value={filters.department || ""}
          opts={[{ value: "", label: T.allDepts }, ...DEPTS.map((d) => ({ value: d, label: P.dept(d) }))]}
          onChange={(v) => set({ department: v || "", camera: "" })} />
      ),
    },
    {
      key: "block", icon: Rows3, label: T.block, active: !!filters.block,
      display: filters.block ? P.block(filters.block) : "", onClear: () => set({ block: "", camera: "" }),
      render: ({ close } = {}) => (
        <PickFilter close={close} value={filters.block || ""}
          opts={[{ value: "", label: T.allBlocks }, ...BLOCKS.map((b) => ({ value: b, label: P.block(b) }))]}
          onChange={(v) => set({ block: v || "", camera: "" })} />
      ),
    },
    {
      key: "floor", icon: Layers, label: T.floor, active: !!filters.floor,
      display: filters.floor ? P.floor(filters.floor) : "", onClear: () => set({ floor: "", camera: "" }),
      render: ({ close } = {}) => (
        <PickFilter close={close} value={filters.floor || ""}
          opts={[{ value: "", label: T.allFloors }, ...FLOORS.map((f) => ({ value: f, label: P.floor(f) }))]}
          onChange={(v) => set({ floor: v || "", camera: "" })} />
      ),
    },
  ];
  if (withCamera) {
    const above = [filters.department && P.dept(filters.department), filters.block && P.block(filters.block),
      filters.floor && P.floor(filters.floor)].filter(Boolean).join(" · ");
    sections.push({
      key: "camera", icon: Snowflake, label: T.camera, active: !!filters.camera,
      display: filters.camera ? P.camera(filters.camera) : "", onClear: () => set({ camera: "" }),
      render: ({ close } = {}) => (
        <PickFilter searchable close={close} value={filters.camera || ""}
          note={above ? fill("«{x}» · {n}", { x: above, n: cams.length }) : null}
          opts={[{ value: "", label: T.allCameras }, ...cams.map((c) => ({ value: c, label: P.camera(c) }))]}
          onChange={(v) => set({ camera: v || "" })} />
      ),
    });
  }
  return sections;
}

// ── the temperature field ─────────────────────────────────────────────────────

/** A temperature typed on a phone: iOS's decimal keypad has no minus, so the
 * sign is its own toggle beside the number. `value` is a plain string
 * ("-18.5", "4", ""). While nothing is typed the sign is the field's own
 * (`autoSign` — a camera standard below zero — until the reader flips it). */
export function TempField({ value, onChange, label, error, hint, required = true, autoSign = null }) {
  const T = useT();
  const [blankSign, setBlankSign] = useState(null);
  const neg = String(value || "").startsWith("-");
  const abs = String(value || "").replace(/^[-+]/, "");
  const sign = abs ? (neg ? "-" : "+") : (blankSign || autoSign || "+");
  const emit = (s, a) => {
    if (!a) setBlankSign(s);
    onChange(a ? `${s === "-" ? "-" : ""}${a}` : "");
  };
  const typed = (raw) => {
    let r = raw.replace(/\s/g, "").replace(",", ".");
    let s = sign;
    if (/^[-−]/.test(r)) { s = "-"; r = r.replace(/^[-−]+/, ""); }
    if (/^\+/.test(r)) { s = "+"; r = r.replace(/^\++/, ""); }
    if (!/^\d{0,3}(\.\d?)?$/.test(r)) return;
    emit(s, r);
  };
  return (
    <FormField label={label} required={required} error={error} hint={hint}>
      <div className="flex items-stretch gap-2">
        <SegmentedToggle value={sign} ariaLabel={T.sign} onChange={(s) => emit(s, abs)}
          options={[{ value: "+", label: "+", title: T.plus }, { value: "-", label: "−", title: T.minus }]} />
        <div className="relative flex-1 min-w-0">
          <input inputMode="decimal" autoComplete="off" value={abs} onChange={(e) => typed(e.target.value)}
            aria-label={label} aria-invalid={!!error} placeholder="0.0"
            className={`${inputCls} pr-10 tabular-nums`} style={{ ...inputStyle, ...(error ? { borderColor: HUE.red } : null) }} />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm pointer-events-none" style={{ color: "var(--text-3)" }}>°C</span>
        </div>
      </div>
    </FormField>
  );
}

// ── the place fields ──────────────────────────────────────────────────────────

/** department · block · floor · camera — the camera picked from those known
 * at the place, or a new one typed.
 *
 * `rooms` (the reading form, 2026-12-22) is the «Sovutish kameralari» register:
 * the camera field comes FIRST and offers every room of the plant, and one pick
 * fills the whole place. A department with a single room picks it too. A camera
 * that is not on the register is still typed by hand. */
export function PlaceFields({ place, setPlace, known, rooms, errors = {} }) {
  const T = useT();
  const P = usePlace();
  const register = !!rooms?.length;
  const at = (r, p) => placeKey(r) === placeKey(p);
  const picked = (rooms || []).some((r) => at(r, place));

  const set = (patch) => {
    const next = { ...place, ...patch };
    if (!register || "camera" in patch) { setPlace(next); return; }
    const own = rooms.filter((r) => r.department === next.department);
    if ("department" in patch && own.length === 1) { setPlace(placeOf(own[0])); return; }
    // The room's name belongs to the room: moved off its place, it names nothing.
    if (picked && !rooms.some((r) => at(r, next))) next.camera = "";
    setPlace(next);
  };

  const cams = useMemo(() => {
    const here = (known || []).filter((p) => p.department === place.department && p.block === place.block
      && p.floor === place.floor).map((p) => p.camera);
    if (place.camera && !here.includes(place.camera)) here.push(place.camera);
    return [...new Set(here)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [known, place]);

  // Every option is a whole PLACE: the rooms share names («Морозильная камера»).
  const options = useMemo(() => {
    const room = (r, group) => {
      const name = [r.number, P.camera(r.camera)].filter(Boolean).join(" · ");
      const dept = P.dept(r.department);
      return {
        value: placeKey(r), group, short: name,
        title: [name, dept, r.cell_code].filter(Boolean).join(" · "),
        label: <>
          <span className="block truncate font-medium">{name}</span>
          <span className="block truncate text-xs" style={{ color: "var(--text-3)" }}>{dept}</span>
        </>,
      };
    };
    const list = rooms || [];
    const taken = new Set(list.map(placeKey));
    // A department chosen first brings its own rooms to the top.
    const own = place.department && !place.camera ? list.filter((r) => r.department === place.department) : [];
    return [
      ...own.map((r) => room(r, P.dept(r.department))),
      ...cams.map((c) => ({ ...place, camera: c })).filter((p) => !taken.has(placeKey(p)))
        .map((p) => ({ value: placeKey(p), label: P.camera(p.camera), group: register ? T.typedCams : undefined })),
      ...list.filter((r) => !own.includes(r))
        .map((r) => room(r, `${T.block} ${P.block(r.block)} · ${P.floor(r.floor)}`)),
    ];
  }, [rooms, cams, place, P, T, register]);

  // A search that found a room (its number, department, cell) never offers to
  // write the same text as a new camera.
  const createLabel = (q) => {
    const low = q.toLowerCase();
    if (!low || cams.some((c) => c.toLowerCase() === low)) return null;
    if ((rooms || []).some((r) => [r.number, r.cell_code, P.dept(r.department)]
      .some((v) => v && v.toLowerCase().includes(low)))) return null;
    return `+ «${q}»`;
  };

  const camera = (
    <FormField label={T.camera} required error={errors.camera}>
      <StyledSelect value={place.camera ? placeKey(place) : ""} searchable creatable
        placeholder={register ? T.cameraPick : T.cameraPh}
        searchPlaceholder={register ? T.cameraFind : T.cameraPh}
        options={options} createLabel={createLabel}
        onCreate={(q) => q && set({ camera: q.split(/\s+/).filter(Boolean).join(" ").slice(0, 80) })}
        onChange={(v) => {
          const r = (rooms || []).find((x) => placeKey(x) === v);
          if (r) setPlace(placeOf(r));
          else set({ camera: cams.find((c) => placeKey({ ...place, camera: c }) === v) || "" });
        }} />
    </FormField>
  );
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {register && camera}
      <FormField label={T.dept} required error={errors.department}>
        <StyledSelect value={place.department} placeholder={T.dept}
          options={DEPTS.map((d) => ({ value: d, label: P.dept(d) }))}
          onChange={(v) => set({ department: v })} />
      </FormField>
      {!register && camera}
      <FormField label={T.block} required>
        <SegmentedToggle fill value={place.block} onChange={(v) => set({ block: v })}
          options={BLOCKS.map((b) => [b, P.block(b)])} ariaLabel={T.block} />
      </FormField>
      <FormField label={T.floor} required>
        <SegmentedToggle fill value={place.floor} onChange={(v) => set({ floor: v })}
          options={FLOORS.map((f) => [f, P.floor(f)])} ariaLabel={T.floor} />
      </FormField>
    </div>
  );
}

// ── files: attaching and showing ──────────────────────────────────────────────

export function AttachPicker({ files, setFiles, disabled }) {
  const T = useT();
  const [note, setNote] = useState("");
  const add = (picked) => {
    const next = [...files];
    let refused = "";
    for (const f of picked) {
      if (next.length >= MAX_FILES) { refused = T.tooMany; break; }
      if (f.size > MAX_BYTES) { refused = `${f.name}: ${T.tooBig}`; continue; }
      next.push(f);
    }
    setNote(refused);
    setFiles(next);
  };
  return (
    <div className="space-y-2">
      <UploadDropzone accept={{ "image/*": [], "video/*": [] }} multiple disabled={disabled}
        onFiles={add} label={T.dropLabel} hint={T.dropHint} />
      {note && <p className="text-xs" style={{ color: HUE.red }}>{note}</p>}
      {files.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {files.map((f, i) => (
            <FileTile key={`${f.name}-${i}-${f.size}`} name={f.name} bytes={f.size}
              onRemove={disabled ? undefined : () => setFiles(files.filter((_, j) => j !== i))} />
          ))}
        </div>
      )}
    </div>
  );
}

function Thumb({ file, onOpen }) {
  const url = useBlobUrl(file.id, file.image);
  return (
    <button type="button" onClick={() => onOpen(url)} title={file.name}
      className="w-16 h-16 rounded-xl overflow-hidden flex-shrink-0"
      style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
      {url ? <img src={url} alt={file.name} className="w-full h-full object-cover" />
        : <span className="block w-full h-full animate-pulse bg-[var(--skeleton)]" />}
    </button>
  );
}

/** A record's stored files: photos as thumbnails (the Lightbox opens them),
 * anything else as a file tile that downloads in a browser and is sent to the
 * reader's Telegram chat inside the mini app. */
export function StoredFiles({ files, onRemove, toast }) {
  const T = useT();
  const [big, setBig] = useState(null);
  const [busy, setBusy] = useState(null);
  if (!files?.length) return null;
  const fetchOut = async (f) => {
    setBusy(f.id);
    try {
      if (isWebSession()) {
        const r = await api.get(`${API}/files/${f.id}`, { responseType: "blob" });
        saveBlob(r.data, f.name);
      } else {
        await api.post(`${API}/files/${f.id}/send`);
        toast?.success(T.fileSent);
      }
    } catch (e) {
      toast?.error(errorText(T, e));
    } finally {
      setBusy(null);
    }
  };
  const images = files.filter((f) => f.image);
  const others = files.filter((f) => !f.image);
  return (
    <div className="space-y-2">
      {images.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {images.map((f) => (
            <div key={f.id} className="relative">
              <Thumb file={f} onOpen={(u) => u && setBig(u)} />
              {onRemove && (
                <button type="button" onClick={() => onRemove(f)} aria-label={T.fileDel} title={T.fileDel}
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full text-[11px] leading-none flex items-center justify-center"
                  style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-2)" }}>×</button>
              )}
            </div>
          ))}
        </div>
      )}
      {others.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {others.map((f) => (
            <FileTile key={f.id} name={f.name} bytes={f.size} loading={busy === f.id}
              onClick={() => fetchOut(f)} onRemove={onRemove ? () => onRemove(f) : undefined} />
          ))}
        </div>
      )}
      {big && <Lightbox src={big} onClose={() => setBig(null)} />}
    </div>
  );
}

export const FileCount = ({ files }) => {
  if (!files?.length) return <span style={{ color: "var(--text-4)" }}>—</span>;
  const video = files.some((f) => (f.mime || "").startsWith("video/"));
  const Icon = video ? Film : Paperclip;
  return (
    <span className="inline-flex items-center gap-1 tabular-nums" style={{ color: "var(--text-2)" }}>
      <Icon size={13} style={{ color: "var(--text-3)" }} />{files.length}
    </span>
  );
};

// ── the camera standard dialog ────────────────────────────────────────────────

/** Give a camera its standard, or (a manager) change it. `place` fixed when
 * the dialog was opened for one camera; else the place is picked here. */
export function StandardModal({ place: fixed, existing, known, onClose, onSaved, toast }) {
  const T = useT();
  const P = usePlace();
  const refresh = useTechRefresh();
  const [place, setPlace] = useState(fixed || { department: "", block: "A", floor: "1", camera: "" });
  const [value, setValue] = useState(existing?.value != null ? String(existing.value) : "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!place.department || !place.camera) { setErr(T.e_bad_place); return; }
    if (asNum(value) == null) { setErr(T.e_bad_temp); return; }
    setBusy(true);
    setErr("");
    try {
      const r = await api.post(`${API}/standards`, { ...place, value, version: existing?.version ?? null });
      refresh();
      toast?.success(T.stdSaved);
      onSaved?.(r.data);
      onClose();
    } catch (e) {
      setErr(errorText(T, e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal onClose={onClose} title={existing ? T.stdEdit : T.stdAdd} icon={<Thermometer size={16} />}
      subtitle={fixed ? P.label(fixed) : undefined} zIndex={70}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{T.cancel}</Button>
        <Button onClick={save} loading={busy}>{T.saveBtn}</Button>
      </>}>
      {!fixed && <PlaceFields place={place} setPlace={setPlace} known={known} />}
      <TempField label={T.stdValue} value={value} onChange={setValue}
        autoSign={existing?.value < 0 ? "-" : null} />
      {err && <p className="text-xs" role="alert" style={{ color: HUE.red }}>{err}</p>}
    </Modal>
  );
}

// ── the reading form's fields ────────────────────────────────────────────────

function FormHead({ n, children }) {
  return (
    <h3 className="text-[11px] font-semibold uppercase tracking-wide pt-1" style={{ color: "var(--text-3)" }}>
      <span style={{ color: "var(--brand-text)" }}>{n}</span> · {children}
    </h3>
  );
}

/** The form's fields, laid out — `f` is `useReadingForm`'s answer (techUtil). */
export function ReadingFields({ f, known, rooms, onSetStandard, sections = true }) {
  const T = useT();
  return (
    <div className="space-y-4">
      <div className="space-y-3">
        {sections && <FormHead n="01">{T.secPlace}</FormHead>}
        <PlaceFields place={f.place} setPlace={f.setPlace} known={known} rooms={rooms} errors={f.errors} />
      </div>
      <div className="space-y-3">
        {sections && <FormHead n="02">{T.secTime}</FormHead>}
        {f.manager ? (
          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,200px)_1fr] gap-3">
            <FormField label={T.date} required>
              <DateRangePicker single dateFrom={f.date} dateTo={f.date} max={f.now?.date}
                triggerClassName="px-3 py-2 text-sm" setDateFrom={(d) => d && f.setDate(d)} setDateTo={() => {}} />
            </FormField>
            <FormField label={T.slot} required>
              <SegmentedToggle fill value={f.slot} onChange={f.setSlot} options={SLOTS.map((s) => [s, s])} ariaLabel={T.slot} />
            </FormField>
          </div>
        ) : (
          <FormField label={T.slot} hint={T.fixedTime}>
            <div className={`${inputCls} tabular-nums`} style={{ ...inputStyle, color: "var(--text-2)" }}>
              {fmtDate(f.date)} · {f.slot}
            </div>
          </FormField>
        )}
      </div>
      <div className="space-y-3">
        {sections && <FormHead n="03">{T.secTemps}</FormHead>}
        <div className="flex flex-wrap items-center gap-2 text-xs rounded-xl px-3 py-2"
          style={{ background: "var(--bg-inner)", color: "var(--text-2)" }}>
          <Thermometer size={14} style={{ color: "var(--text-3)" }} />
          {f.bounds != null ? <span>{fill(T.stdIs, { v: fmtStd(f.std) })}</span> : <span>{f.place.camera ? T.stdNone : T.cameraPick}</span>}
          {f.bounds == null && f.place.department && f.place.camera && onSetStandard && (
            <Button size="sm" variant="secondary" className="ml-auto" onClick={() => onSetStandard({ ...f.place })}>{T.stdSet}</Button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <TempField label={T.sensor} value={f.sensor} onChange={f.setSensor} error={f.errors.sensor} autoSign={f.autoSign} />
          <TempField label={T.actual} value={f.actual} onChange={f.setActual} error={f.errors.actual} autoSign={f.autoSign} />
        </div>
        {f.willOpen && (
          <p className="text-xs font-medium" role="status" style={{ color: redInk }}>{T.willOpen}</p>
        )}
      </div>
      <div className="space-y-3">
        {sections && <FormHead n="04">{T.secFiles}</FormHead>}
        <AttachPicker files={f.files} setFiles={f.setFiles} disabled={f.busy} />
      </div>
      {f.errors.form && <p className="text-sm" role="alert" style={{ color: HUE.red }}>{f.errors.form}</p>}
    </div>
  );
}

export function Card({ children, className = "" }) {
  return (
    <div className={`rounded-2xl overflow-hidden ${className}`} style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      {children}
    </div>
  );
}

/** A page's load failed — say so, with the way to try again. */
export function LoadFailed({ onRetry }) {
  const T = useT();
  return (
    <Card>
      <EmptyState tone="danger" title={T.loadFail} message="" showUploadLink={false}
        action={<Button variant="secondary" onClick={onRetry}>{T.retry}</Button>} />
    </Card>
  );
}
