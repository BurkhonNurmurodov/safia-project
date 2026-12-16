/**
 * «Sovutish kameralari» (/technologists/rooms, 2026-12-16) — the register of
 * the plant's cooling rooms: each room's door number, its place (department ·
 * block · floor · name), the cell that works it, the RANGE it must hold and
 * its photo, with the last reading taken there. A room's range judges the
 * readings at its place from the moment it is saved; the list does NOT feed
 * the «Yangi o'lchov» form (the operator's call). A manager —
 * `page.admin.technologists` — adds, edits and removes rooms; everybody else
 * holding the page reads. docs/technologists.md.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Camera, Eye, Pencil, Plus, Refrigerator, Trash2 } from "lucide-react";
import Layout from "../../components/layout/Layout";
import ActionMenu from "../../components/ui/ActionMenu";
import Button from "../../components/ui/Button";
import CellLink from "../../components/ui/CellLink";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import FormField from "../../components/ui/FormField";
import Lightbox from "../../components/ui/Lightbox";
import Modal from "../../components/ui/Modal";
import SearchInput from "../../components/ui/SearchInput";
import TableCard, { EmptyRow, Th } from "../../components/ui/DataTable";
import { FilterPanel } from "../../components/ui/ColumnFilter";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import api from "../../utils/api";
import {
  AttachPicker, LoadFailed, PlaceFields, StateChip, StoredFiles, TempField, usePlaceSections,
} from "./techShared";
import {
  API, errorText, fill, fmtDate, fmtRange, fmtStamp, fmtTemp, HUE, inputCls, inputStyle, NO_FILTERS,
  useBlobUrl, usePlace, useStandards, useT, useTechRefresh,
} from "./techUtil";

const ROOMS = `${API}/rooms`;

function useRooms() {
  return useQuery({
    queryKey: ["tech", "rooms"],
    queryFn: () => api.get(ROOMS).then((r) => r.data),
    staleTime: 30_000,
  });
}

/** A room's door number, the way a code is shown: a neutral chip. */
function NumberChip({ n }) {
  if (!n) return <span style={{ color: "var(--text-4)" }}>—</span>;
  return (
    <span className="inline-block font-mono text-xs font-semibold px-1.5 py-0.5 rounded-md tabular-nums"
      style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" }}>{n}</span>
  );
}

/** The room's first photo as a small square in its row (one line high). */
function RowThumb({ file, onOpen }) {
  const url = useBlobUrl(file?.id, !!file?.image);
  if (!file) return <span style={{ color: "var(--text-4)" }}>—</span>;
  return (
    <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(); }} title={file.name}
      className="block w-7 h-7 rounded-md overflow-hidden mx-auto"
      style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
      {url ? <img src={url} alt={file.name} className="w-full h-full object-cover" />
        : <span className="block w-full h-full animate-pulse bg-[var(--skeleton)]" />}
    </button>
  );
}

function LastReading({ last }) {
  const T = useT();
  if (!last) return <span style={{ color: "var(--text-4)" }}>{T.rmNoReading}</span>;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums">
      <span style={{ color: "var(--text-3)" }}>{fmtDate(last.date).slice(0, 5)} {last.slot}</span>
      <span>{fmtTemp(last.sensor)} / {fmtTemp(last.actual)}</span>
      <StateChip state={last.state} />
    </span>
  );
}

// ── one room, read ─────────────────────────────────────────────────────────────

function Hero({ file }) {
  const url = useBlobUrl(file?.id, !!file?.image);
  const [big, setBig] = useState(false);
  if (!file?.image) return null;
  return (
    <>
      <button type="button" onClick={() => url && setBig(true)} title={file.name}
        className="block w-full aspect-video rounded-xl overflow-hidden"
        style={{ background: "var(--bg-inner)", border: "1px solid var(--border)" }}>
        {url ? <img src={url} alt={file.name} className="w-full h-full object-cover" />
          : <span className="block w-full h-full animate-pulse bg-[var(--skeleton)]" />}
      </button>
      {big && url && <Lightbox src={url} alt={file.name} onClose={() => setBig(false)} />}
    </>
  );
}

function Fact({ label, children }) {
  return (
    <div className="rounded-xl px-3 py-2 min-w-0" style={{ background: "var(--bg-inner)" }}>
      <div className="text-[11px] uppercase font-semibold truncate" style={{ color: "var(--text-3)" }}>{label}</div>
      <div className="text-sm font-semibold truncate" style={{ color: "var(--text-1)" }}>{children}</div>
    </div>
  );
}

function RoomView({ room, manager, onEdit, onClose, toast }) {
  const T = useT();
  const P = usePlace();
  const { tl } = useTranslit();
  const photos = room.files || [];
  return (
    <Modal onClose={onClose} icon={<Refrigerator size={16} />} maxWidth="max-w-xl"
      title={[room.number, P.camera(room.camera)].filter(Boolean).join(" · ")}
      subtitle={[P.dept(room.department), P.block(room.block), P.floor(room.floor)].join(" · ")}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{T.cancel}</Button>
        {manager && <Button icon={<Pencil size={14} />} onClick={onEdit}>{T.rmEdit}</Button>}
      </>}>
      <Hero file={photos.find((f) => f.image)} />
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <Fact label={T.rmRange}>{fmtRange(room.low, room.high)}</Fact>
        <Fact label={T.rmCell}>
          {room.cell_code ? <CellLink id={room.cell_id}>{room.cell_code}</CellLink> : "—"}
        </Fact>
        <Fact label={T.rmNumber}>{room.number || "—"}</Fact>
      </div>
      <div className="space-y-1">
        <div className="text-[11px] uppercase font-semibold" style={{ color: "var(--text-3)" }}>{T.rmLast}</div>
        <div className="text-sm"><LastReading last={room.last} /></div>
      </div>
      {photos.length > 1 && (
        <div className="space-y-1">
          <div className="text-[11px] uppercase font-semibold" style={{ color: "var(--text-3)" }}>{T.rmPhotos}</div>
          <StoredFiles files={photos} toast={toast} />
        </div>
      )}
      <p className="text-[11px]" style={{ color: "var(--text-3)" }}>
        {T.rmUpdated}: {tl(room.updated_by) || "—"} · {fmtStamp(room.updated_at)}
      </p>
    </Modal>
  );
}

// ── one room, written (a manager's) ────────────────────────────────────────────

function RoomForm({ room, known, onClose, toast }) {
  const T = useT();
  const refresh = useTechRefresh();
  const [place, setPlace] = useState(() => (room
    ? { department: room.department, block: room.block, floor: room.floor, camera: room.camera }
    : { department: "", block: "A", floor: "0", camera: "" }));
  const [number, setNumber] = useState(room?.number || "");
  const [cell, setCell] = useState(room?.cell_code || "");
  const [low, setLow] = useState(room ? String(room.low) : "");
  const [high, setHigh] = useState(room ? String(room.high) : "");
  const [files, setFiles] = useState([]);
  const [photos, setPhotos] = useState(room?.files || []);
  const [dropPhoto, setDropPhoto] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [dropErr, setDropErr] = useState("");

  const save = async () => {
    const errs = {};
    if (!place.department) errs.department = T.e_bad_place;
    if (!place.camera) errs.camera = T.e_bad_camera;
    if (low === "" || low === "-") errs.low = T.e_bad_temp;
    if (high === "" || high === "-") errs.high = T.e_bad_temp;
    if (!errs.low && !errs.high && Number(low) > Number(high)) errs.high = T.e_bad_range;
    setErrors(errs);
    if (Object.keys(errs).length) return;
    const fd = new FormData();
    Object.entries({ ...place, number, cell_code: cell, low, high }).forEach(([k, v]) => fd.append(k, v));
    if (room) fd.append("version", String(room.version));
    files.forEach((f) => fd.append("files", f, f.name));
    setBusy(true);
    try {
      if (room) await api.put(`${ROOMS}/${room.id}`, fd);
      else await api.post(ROOMS, fd);
      refresh();
      toast.success(T.rmSaved);
      onClose();
    } catch (e) {
      const d = e?.response?.data?.detail;
      if (d?.code === "bad_temp" && d.field) setErrors({ [d.field]: T.e_bad_temp });
      else setErrors({ form: errorText(T, e) });
    } finally {
      setBusy(false);
    }
  };

  const removePhoto = async () => {
    setDropErr("");
    try {
      await api.delete(`${API}/files/${dropPhoto.id}`);
      setPhotos(photos.filter((f) => f.id !== dropPhoto.id));
      setDropPhoto(null);
      refresh();
    } catch (e) {
      setDropErr(errorText(T, e));
    }
  };

  return (
    <Modal onClose={onClose} icon={<Refrigerator size={16} />} maxWidth="max-w-xl"
      title={room ? T.rmEdit : T.rmAdd}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{T.cancel}</Button>
        <Button onClick={save} loading={busy}>{T.saveBtn}</Button>
      </>}>
      <PlaceFields place={place} setPlace={setPlace} known={known} errors={errors} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FormField label={T.rmNumber} alignTop>
          <input value={number} onChange={(e) => setNumber(e.target.value.slice(0, 16))} placeholder={T.rmNumberPh}
            autoComplete="off" className={`${inputCls} tabular-nums`} style={inputStyle} />
        </FormField>
        <FormField label={T.rmCell} hint={T.rmCellHint} alignTop>
          <input value={cell} onChange={(e) => setCell(e.target.value.slice(0, 16))} placeholder={T.rmCellPh}
            autoComplete="off" inputMode="numeric" className={`${inputCls} tabular-nums`} style={inputStyle} />
        </FormField>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <TempField label={T.rmLow} value={low} onChange={setLow} error={errors.low} />
        <TempField label={T.rmHigh} value={high} onChange={setHigh} error={errors.high} />
      </div>
      <p className="text-[11px]" style={{ color: "var(--text-3)" }}>{T.rmRangeHint}</p>
      {photos.length > 0 && (
        <div className="space-y-1">
          <div className="text-[11px] uppercase font-semibold" style={{ color: "var(--text-3)" }}>{T.rmPhotos}</div>
          <StoredFiles files={photos} toast={toast} onRemove={(f) => { setDropErr(""); setDropPhoto(f); }} />
        </div>
      )}
      <AttachPicker files={files} setFiles={setFiles} disabled={busy} />
      {errors.form && <p className="text-sm" role="alert" style={{ color: HUE.red }}>{errors.form}</p>}
      {dropPhoto && (
        <ConfirmDialog tone="danger" title={T.fileDelTitle} message={dropPhoto.name} confirmLabel={T.del}
          error={dropErr} onCancel={() => setDropPhoto(null)} onConfirm={removePhoto} />
      )}
    </Modal>
  );
}

// ── the page ──────────────────────────────────────────────────────────────────

export default function TechRooms() {
  const T = useT();
  const { t } = useLang();
  const P = usePlace();
  const toast = useToast();
  const refresh = useTechRefresh();
  const q = useRooms();
  const std = useStandards();
  const [filters, setFilters] = useState(NO_FILTERS);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);   // {} = new, a room = edit
  const [viewing, setViewing] = useState(null);
  const [gone, setGone] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const manager = !!q.data?.manager;
  const all = q.data?.rooms;
  const sections = usePlaceSections({ filters, setFilters, places: all, withCamera: false });

  const rooms = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (all || []).filter((r) => Object.entries(filters).every(([k, v]) => !v || r[k] === v)
      && (!term || [r.number, r.cell_code, P.camera(r.camera), r.camera, P.dept(r.department)]
        .some((x) => (x || "").toLowerCase().includes(term))));
  }, [all, filters, search, P]);

  const drop = async () => {
    setBusy(true);
    setErr("");
    try {
      await api.delete(`${ROOMS}/${gone.id}`);
      setGone(null);
      refresh();
      toast.success(T.deleted);
    } catch (e) {
      setErr(errorText(T, e));
    } finally {
      setBusy(false);
    }
  };

  const name = (r) => [r.number, P.camera(r.camera)].filter(Boolean).join(" · ");
  const menu = (r) => (
    <ActionMenu label={name(r)} items={[
      { key: "open", label: T.rmOpen, icon: Eye, onSelect: () => setViewing(r) },
      manager && { key: "edit", label: T.rmEdit, icon: Pencil, onSelect: () => setEditing(r) },
      manager && { key: "del", label: T.del, icon: Trash2, tone: "danger", onSelect: () => { setErr(""); setGone(r); } },
    ]} />
  );

  const COLS = 10;
  let tbody;
  if (q.isLoading) {
    tbody = Array.from({ length: 4 }).map((_, i) => (
      <tr key={i}>{Array.from({ length: COLS }).map((__, j) => <td key={j} className="px-3 py-2"><SkeletonBlock className="h-3 w-16" /></td>)}</tr>
    ));
  } else if (!rooms.length) {
    tbody = (
      <EmptyRow colSpan={COLS}>
        <span className="text-sm" style={{ color: "var(--text-3)" }}>{all?.length ? T.rmNoMatch : T.rmNone}</span>
      </EmptyRow>
    );
  } else {
    tbody = rooms.map((r) => (
      <tr key={r.id} className="cursor-pointer" onClick={() => setViewing(r)}>
        <td className="px-3 py-2"><NumberChip n={r.number} /></td>
        <td className="px-3 py-2 max-w-[220px] truncate font-medium" title={P.camera(r.camera)}>{P.camera(r.camera)}</td>
        <td className="px-3 py-2 max-w-[200px] truncate" title={P.dept(r.department)}>{P.dept(r.department)}</td>
        <td className="px-3 py-2 text-center">{P.block(r.block)}</td>
        <td className="px-3 py-2 text-center">{r.floor}</td>
        <td className="px-3 py-2 text-right tabular-nums font-semibold whitespace-nowrap">{fmtRange(r.low, r.high)}</td>
        <td className="px-3 py-2 tabular-nums" onClick={(e) => e.stopPropagation()}>
          {r.cell_code ? <CellLink id={r.cell_id}>{r.cell_code}</CellLink> : <span style={{ color: "var(--text-4)" }}>—</span>}
        </td>
        <td className="px-3 py-2"><LastReading last={r.last} /></td>
        <td className="px-2 py-1 text-center"><RowThumb file={(r.files || []).find((f) => f.image)} onOpen={() => setViewing(r)} /></td>
        <td className="px-1 py-1 w-12" onClick={(e) => e.stopPropagation()}>{menu(r)}</td>
      </tr>
    ));
  }

  const mobile = q.isLoading ? <div className="p-3"><SkeletonBlock className="h-40 rounded-xl" /></div> : rooms.length ? (
    <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
      {rooms.map((r) => (
        <li key={r.id} className="px-4 py-3 flex items-start gap-3" style={{ borderColor: "var(--border)" }}>
          <button type="button" className="min-w-0 flex-1 space-y-1 text-left" onClick={() => setViewing(r)}>
            <div className="flex items-center gap-2 min-w-0">
              <NumberChip n={r.number} />
              <span className="text-sm font-semibold truncate" style={{ color: "var(--text-1)" }}>{P.camera(r.camera)}</span>
            </div>
            <div className="text-xs truncate" style={{ color: "var(--text-3)" }}>
              {[P.dept(r.department), P.block(r.block), P.floor(r.floor)].join(" · ")}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums" style={{ color: "var(--text-2)" }}>
              <span>{T.rmRange}: <b style={{ color: "var(--text-1)" }}>{fmtRange(r.low, r.high)}</b></span>
              {r.cell_code && <span>{T.rmCell}: {r.cell_code}</span>}
            </div>
            <div className="text-xs"><LastReading last={r.last} /></div>
          </button>
          {menu(r)}
        </li>
      ))}
    </ul>
  ) : <p className="px-4 py-8 text-sm text-center" style={{ color: "var(--text-3)" }}>{all?.length ? T.rmNoMatch : T.rmNone}</p>;

  return (
    <Layout title={t("nav.techRooms")}>
      {q.isError ? <LoadFailed onRetry={q.refetch} /> : (
        <TableCard icon={Refrigerator} title={T.rmTitle} subtitle={T.rmHint} headSize="lg"
          right={<span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{rooms.length}</span>}
          mobile={mobile}
          toolbar={<>
            <FilterPanel sections={sections} />
            <SearchInput value={search} onChange={setSearch} placeholder={T.rmSearch} className="w-full sm:w-64" />
            {manager && <Button size="lg" className="ml-auto" icon={<Plus size={15} />} onClick={() => setEditing({})}>{T.rmAdd}</Button>}
          </>}>
          <thead>
            <tr>
              <Th label={T.rmNumber} /><Th label={T.camera} /><Th label={T.dept} /><Th label={T.block} align="center" />
              <Th label={T.floor} align="center" /><Th label={T.rmRange} align="right" /><Th label={T.rmCell} />
              <Th label={T.rmLast} /><Th label={T.rmPhoto} icon={Camera} align="center" /><Th label="" />
            </tr>
          </thead>
          <tbody>{tbody}</tbody>
        </TableCard>
      )}
      {viewing && (
        <RoomView room={viewing} manager={manager} toast={toast} onClose={() => setViewing(null)}
          onEdit={() => { setEditing(viewing); setViewing(null); }} />
      )}
      {editing && (
        <RoomForm room={editing.id ? editing : null} known={std.data?.places} toast={toast}
          onClose={() => setEditing(null)} />
      )}
      {gone && (
        <ConfirmDialog tone="danger" title={T.rmDelTitle} confirmLabel={T.del} loading={busy} error={err}
          message={fill(T.rmDelMsg, { room: name(gone) })} onCancel={() => setGone(null)} onConfirm={drop} />
      )}
      {toast.node}
    </Layout>
  );
}
