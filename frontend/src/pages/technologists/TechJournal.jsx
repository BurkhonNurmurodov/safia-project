/**
 * «Jurnal» (/technologists/journal) — one month of readings, newest first, 50
 * a page: the place filters, a search over the camera and the person, and per
 * row its correction, its history, its problem and its files. A non-manager
 * sees only their own readings (the server's cut). docs/technologists.md.
 */
import { useDeferredValue, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { History, NotebookTabs, Paperclip, Pencil, Siren, Trash2 } from "lucide-react";
import Layout from "../../components/layout/Layout";
import Button from "../../components/ui/Button";
import ActionMenu from "../../components/ui/ActionMenu";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import DayStepper from "../../components/ui/DayStepper";
import Modal from "../../components/ui/Modal";
import Pagination from "../../components/ui/Pagination";
import SearchInput from "../../components/ui/SearchInput";
import TableCard, { EmptyRow, Th } from "../../components/ui/DataTable";
import { FilterPanel } from "../../components/ui/ColumnFilter";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import api from "../../utils/api";
import {
  FileCount, LoadFailed, ReadingFields, StandardModal, StateChip, StatusChip, StoredFiles,
  usePlaceSections,
} from "./techShared";
import {
  API, errorText, fill, fmtDate, fmtStamp, fmtStd, fmtTemp, monthOf, NO_FILTERS, placeParams, usePlace, useReadingForm,
  useStandards, useT, useTechMeta, useTechRefresh,
} from "./techUtil";

function EditModal({ reading, meta, standards, toast, onClose }) {
  const T = useT();
  const P = usePlace();
  const [stdFor, setStdFor] = useState(null);
  const f = useReadingForm({ meta, standards, reading, toast, onSaved: onClose });
  return (
    <Modal onClose={onClose} title={T.editTitle} icon={<Pencil size={16} />} maxWidth="max-w-2xl"
      subtitle={`${P.label(reading)} · ${fmtDate(reading.date)} ${reading.slot}`} dirty={f.dirty}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{T.cancel}</Button>
        <Button onClick={f.submit} loading={f.busy}>{T.saveBtn}</Button>
      </>}>
      {reading.files?.length > 0 && <StoredFiles files={reading.files} toast={toast} />}
      <ReadingFields f={f} known={standards?.places} rooms={standards?.ranges} onSetStandard={setStdFor} />
      {stdFor && <StandardModal place={stdFor} known={standards?.places} toast={toast} onClose={() => setStdFor(null)} />}
    </Modal>
  );
}

function SnapLine({ s }) {
  const T = useT();
  const P = usePlace();
  return (
    <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
      <span><span style={{ color: "var(--text-3)" }}>{T.standard}: </span>{fmtStd(s)}</span>
      <span><span style={{ color: "var(--text-3)" }}>{T.sensor}: </span>{fmtTemp(s.sensor)}</span>
      <span><span style={{ color: "var(--text-3)" }}>{T.actual}: </span>{fmtTemp(s.actual)}</span>
      <span className="col-span-3 truncate" style={{ color: "var(--text-2)" }}>{P.label(s)} · {fmtDate(s.date)} {s.slot}</span>
    </div>
  );
}

function HistoryModal({ reading, onClose }) {
  const T = useT();
  const P = usePlace();
  const { tl } = useTranslit();
  const q = useQuery({
    queryKey: ["tech", "history", reading.id],
    queryFn: () => api.get(`${API}/measurements/${reading.id}/history`).then((r) => r.data),
  });
  return (
    <Modal onClose={onClose} title={T.history} icon={<History size={16} />}
      subtitle={`${P.label(reading)} · ${fmtDate(reading.date)} ${reading.slot}`}>
      {q.isLoading ? <SkeletonBlock className="h-32 rounded-xl" /> : q.isError ? (
        <p className="text-sm" style={{ color: "var(--status-bad)" }}>{T.loadFail}</p>
      ) : (
        <ol className="space-y-2">
          <li className="rounded-xl px-3 py-2 space-y-1" style={{ background: "var(--bg-inner)" }}>
            <div className="text-[11px] font-semibold uppercase" style={{ color: "var(--brand-text)" }}>
              {T.histNow} · v{q.data.current.version} · {fmtStamp(q.data.current.saved_at)}
            </div>
            <SnapLine s={q.data.current} />
          </li>
          {[...q.data.revisions].reverse().map((r, i) => (
            <li key={i} className="rounded-xl px-3 py-2 space-y-1" style={{ border: "1px solid var(--border)" }}>
              <div className="text-[11px] font-semibold uppercase" style={{ color: "var(--text-3)" }}>
                v{r.previous.version} · {fill(T.histBy, { by: tl(r.by) })} · {fmtStamp(r.changed_at)}
              </div>
              <SnapLine s={r.previous} />
            </li>
          ))}
          {!q.data.revisions.length && <li className="text-xs" style={{ color: "var(--text-3)" }}>{T.histNone}</li>}
        </ol>
      )}
    </Modal>
  );
}

function FilesModal({ reading, toast, onClose }) {
  const T = useT();
  const P = usePlace();
  const refresh = useTechRefresh();
  const [gone, setGone] = useState(null);
  const [files, setFiles] = useState(reading.files || []);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const drop = async () => {
    setBusy(true);
    setErr("");
    try {
      await api.delete(`${API}/files/${gone.id}`);
      setFiles(files.filter((f) => f.id !== gone.id));
      setGone(null);
      refresh();
    } catch (e) {
      setErr(errorText(T, e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal onClose={onClose} title={T.filesTitle} icon={<Paperclip size={16} />}
      subtitle={`${P.label(reading)} · ${fmtDate(reading.date)} ${reading.slot}`}>
      <StoredFiles files={files} toast={toast} onRemove={reading.can_edit ? setGone : undefined} />
      {gone && (
        <ConfirmDialog tone="danger" title={T.fileDelTitle} message={gone.name} confirmLabel={T.fileDel}
          loading={busy} error={err} onCancel={() => { setGone(null); setErr(""); }} onConfirm={drop} />
      )}
    </Modal>
  );
}

export default function TechJournal() {
  const T = useT();
  const { t } = useLang();
  const P = usePlace();
  const { tl } = useTranslit();
  const navigate = useNavigate();
  const toast = useToast();
  const refresh = useTechRefresh();
  const meta = useTechMeta();
  const std = useStandards();
  const [params, setParams] = useSearchParams();
  const today = meta.data?.now?.date;
  const month = params.get("month") || monthOf(today) || "";
  const setMonth = (m) => { const next = new URLSearchParams(params); next.set("month", m); setParams(next, { replace: true }); setPage(1); };
  const [filters, setFiltersState] = useState(NO_FILTERS);
  const [search, setSearch] = useState("");
  const q = useDeferredValue(search.trim());
  const [page, setPage] = useState(1);
  const setFilters = (f) => { setFiltersState(f); setPage(1); };
  const [editing, setEditing] = useState(null);
  const [hist, setHist] = useState(null);
  const [filesOf, setFilesOf] = useState(null);
  const [gone, setGone] = useState(null);
  const [delErr, setDelErr] = useState("");
  const [delBusy, setDelBusy] = useState(false);

  const list = useQuery({
    queryKey: ["tech", "measurements", { month, ...filters, q, page }],
    queryFn: () => api.get(`${API}/measurements`, { params: { month, ...placeParams(filters), q: q || undefined, page } })
      .then((r) => r.data),
    enabled: !!month,
    placeholderData: keepPreviousData,
  });
  const sections = usePlaceSections({ filters, setFilters, places: list.data?.places });
  const rows = list.data?.rows || [];
  const total = list.data?.total || 0;
  const pageSize = list.data?.page_size || 50;
  const filtered = Object.values(filters).some(Boolean) || !!q;

  const del = async () => {
    setDelBusy(true);
    setDelErr("");
    try {
      await api.delete(`${API}/measurements/${gone.id}`);
      setGone(null);
      refresh();
      toast.success(T.deleted);
    } catch (e) {
      setDelErr(errorText(T, e));
    } finally {
      setDelBusy(false);
    }
  };

  const menu = (r) => (
    <ActionMenu label={`${P.label(r)} · ${fmtDate(r.date)} ${r.slot}`} items={[
      r.can_edit && { key: "edit", label: T.edit, icon: Pencil, onSelect: () => setEditing(r) },
      { key: "hist", label: T.history, icon: History, onSelect: () => setHist(r) },
      r.files?.length > 0 && { key: "files", label: T.files, icon: Paperclip, onSelect: () => setFilesOf(r) },
      r.problem_id && { key: "problem", label: T.problem, icon: Siren,
        onSelect: () => navigate(`/technologists/problems?id=${r.problem_id}`) },
      meta.data?.manager && { key: "del", label: T.del, icon: Trash2, tone: "danger",
        onSelect: () => { setDelErr(""); setGone(r); } },
    ]} />
  );

  const COLS = 13;
  let tbody;
  if (list.isLoading || !month) {
    tbody = Array.from({ length: 8 }).map((_, i) => (
      <tr key={i}>{Array.from({ length: COLS }).map((__, j) => <td key={j} className="px-3 py-2"><SkeletonBlock className="h-3 w-16" /></td>)}</tr>
    ));
  } else if (!rows.length) {
    tbody = (
      <EmptyRow colSpan={COLS}>
        <span className="text-sm" style={{ color: "var(--text-3)" }}>{filtered ? T.noMatch : T.noRows}</span>
        {filtered && (
          <div className="mt-2"><Button size="sm" variant="secondary" onClick={() => { setFilters(NO_FILTERS); setSearch(""); }}>{T.clearFilters}</Button></div>
        )}
      </EmptyRow>
    );
  } else {
    tbody = rows.map((r) => (
      <tr key={r.id}>
        <td className="px-3 py-2 tabular-nums">{fmtDate(r.date)}</td>
        <td className="px-3 py-2 tabular-nums">{r.slot}</td>
        <td className="px-3 py-2">{P.dept(r.department)}</td>
        <td className="px-3 py-2 text-center">{P.block(r.block)}</td>
        <td className="px-3 py-2 text-center">{r.floor}</td>
        <td className="px-3 py-2 max-w-[180px] truncate" title={P.camera(r.camera)}>{P.camera(r.camera)}</td>
        <td className="px-3 py-2 text-right tabular-nums" style={{ color: "var(--text-2)" }}>{fmtStd(r)}</td>
        <td className="px-3 py-2 text-right tabular-nums font-semibold">{fmtTemp(r.sensor)}</td>
        <td className="px-3 py-2 text-right tabular-nums font-semibold">{fmtTemp(r.actual)}</td>
        <td className="px-3 py-2">
          <span className="inline-flex items-center gap-1"><StateChip state={r.state} />{r.problem_status && <StatusChip status={r.problem_status} />}</span>
        </td>
        <td className="px-3 py-2 max-w-[180px] truncate" title={tl(r.person)}>{tl(r.person)}</td>
        <td className="px-3 py-2 text-center">
          {r.files?.length ? (
            <button type="button" className="cell-link" onClick={() => setFilesOf(r)}><FileCount files={r.files} /></button>
          ) : <FileCount files={r.files} />}
        </td>
        <td className="px-1 py-1 w-12">{menu(r)}</td>
      </tr>
    ));
  }

  const mobile = list.isLoading ? <div className="p-3"><SkeletonBlock className="h-40 rounded-xl" /></div> : rows.length ? (
    <ul className="divide-y" style={{ borderColor: "var(--border)" }}>
      {rows.map((r) => (
        <li key={r.id} className="px-4 py-3 flex items-start gap-3" style={{ borderColor: "var(--border)" }}>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-sm font-semibold truncate" style={{ color: "var(--text-1)" }}>{P.label(r)}</div>
            <div className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>
              {fmtDate(r.date)} · {r.slot} · {tl(r.person)}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums" style={{ color: "var(--text-2)" }}>
              <span>{T.sensor}: <b style={{ color: "var(--text-1)" }}>{fmtTemp(r.sensor)}</b></span>
              <span>{T.actual}: <b style={{ color: "var(--text-1)" }}>{fmtTemp(r.actual)}</b></span>
              <span>{T.standard}: {fmtStd(r)}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <StateChip state={r.state} />{r.problem_status && <StatusChip status={r.problem_status} />}
              {r.files?.length > 0 && <FileCount files={r.files} />}
            </div>
          </div>
          {menu(r)}
        </li>
      ))}
    </ul>
  ) : <p className="px-4 py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>{filtered ? T.noMatch : T.noRows}</p>;

  if (meta.isError) return <Layout title={t("nav.techJournal")}><LoadFailed onRetry={meta.refetch} /></Layout>;

  return (
    <Layout title={t("nav.techJournal")}>
      {list.isError ? <LoadFailed onRetry={list.refetch} /> : (
        <>
          <TableCard icon={NotebookTabs} title={meta.data?.manager ? T.allReadings : T.mine}
            right={<span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>{fill(T.rows, { n: total })}</span>}
            maxHeight="68vh" mobile={mobile}
            toolbar={<>
              {month && <DayStepper month value={`${month}-01`} max={today} onChange={(d) => setMonth(d.slice(0, 7))} />}
              <FilterPanel sections={sections} />
              <SearchInput value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder={T.search} className="w-full sm:w-64" />
            </>}>
            <thead>
              <tr>
                <Th label={T.date} /><Th label={T.slot} /><Th label={T.dept} />
                <Th label={T.block} align="center" /><Th label={T.floor} align="center" /><Th label={T.camera} />
                <Th label={T.standard} align="right" /><Th label={T.sensor} align="right" /><Th label={T.actual} align="right" />
                <Th label={T.state} /><Th label={T.person} /><Th label={T.files} align="center" /><Th label="" />
              </tr>
            </thead>
            <tbody>{tbody}</tbody>
          </TableCard>
          <Pagination page={page} pageCount={Math.ceil(total / pageSize)} total={total} pageSize={pageSize} onPage={setPage} />
        </>
      )}
      {editing && meta.data && (
        <EditModal reading={editing} meta={meta.data} standards={std.data} toast={toast} onClose={() => setEditing(null)} />
      )}
      {hist && <HistoryModal reading={hist} onClose={() => setHist(null)} />}
      {filesOf && <FilesModal reading={filesOf} toast={toast} onClose={() => setFilesOf(null)} />}
      {gone && (
        <ConfirmDialog tone="danger" title={T.delTitle} confirmLabel={T.del} loading={delBusy} error={delErr}
          message={fill(T.delMsg, { place: P.label(gone), when: `${fmtDate(gone.date)} ${gone.slot}` })}
          onCancel={() => setGone(null)} onConfirm={del} />
      )}
      {toast.node}
    </Layout>
  );
}
