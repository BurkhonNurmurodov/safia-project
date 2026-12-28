// «Hub vazifalari» /hub-tasks/:id — one task synced with the food-safety Hub:
// its fields, status, files, discussion and history (docs/hub-sync.md, phase 3).
// Every change is saved here and sent to the Hub by the outbox; the sync chip
// says where it stands. Deleting a task and removing a file are the page
// admins' (`page.admin.hub-tasks`). HACCP fields are shown, not edited here.
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle, Archive, ArchiveRestore, ArrowLeft, ClipboardList, CloudOff, History,
  MessageSquare, Paperclip, Pencil, RefreshCw, RotateCw, ShieldAlert, Trash2,
} from "lucide-react";
import Layout from "../components/layout/Layout";
import BackButton from "../components/ui/BackButton";
import { SectionHead } from "../components/ui/DataTable";
import Button from "../components/ui/Button";
import Modal from "../components/ui/Modal";
import FormField from "../components/ui/FormField";
import StyledSelect from "../components/ui/StyledSelect";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import EmptyState from "../components/ui/EmptyState";
import { FileTile } from "../components/ui/FileIcon";
import { UploadDropzone } from "../components/ui/UploadDropzone";
import { CommentsThread } from "../components/ui/CommentsModal";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useToast } from "../components/ui/Toast";
import { saveBlob } from "../utils/exportXlsx";
import api from "../utils/api";
import { useHubTasksText, fill, errText, useFmt, threadKinds, threadChangeNote, inputCls, inputStyle } from "./hubTasksText";
import { HubTaskForm, PriorityText, StatusChip, SyncChip } from "./hubTasksShared";

const STATUSES = ["new", "progress", "review", "revision", "done", "rejected"];
const DECIDED = ["done", "revision", "rejected"];
// A HACCP protocol is decided by its reviewers in the Hub — not authored here yet.
const moveTo = (task) => STATUSES.filter((s) => s !== task.status);   // contract v5: either app sets any status, a HACCP close included
// What the contract lets travel — the server checks the bytes again.
const ACCEPT = {
  "image/png": [".png"], "image/jpeg": [".jpg", ".jpeg"], "image/webp": [".webp"],
  "application/pdf": [".pdf"], "text/plain": [".txt"], "video/mp4": [".mp4"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": [".pptx"],
};
const card = "rounded-2xl p-4";
const cardStyle = { background: "var(--bg-card)", border: "1px solid var(--border)" };

// A web address opens outside the app: Telegram's own browser inside Telegram.
function openOutside(url, pending) {
  const tg = window.Telegram?.WebApp;
  if (tg?.initData && tg.openLink) { pending?.close(); tg.openLink(url); return; }
  if (pending) pending.location.href = url; else window.open(url, "_blank", "noopener");
}

function Fact({ label, children, wide = false }) {
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <div className="text-[11px] uppercase tracking-wide font-semibold" style={{ color: "var(--text-3)" }}>{label}</div>
      <div className="text-sm mt-0.5 whitespace-pre-wrap break-words" style={{ color: "var(--text-1)" }}>{children || "—"}</div>
    </div>
  );
}

const names = (list) => (list || []).map((p) => p.name).join(", ");

// A step no undo reaches, with the reason the Hub is told.
function ReasonModal({ T, title, message, confirmLabel, value, onChange, loading, error, onCancel, onConfirm }) {
  return (
    <Modal onClose={onCancel} title={title} icon={<Trash2 size={18} />} zIndex={70}
      footer={<>
        <Button variant="secondary" onClick={onCancel}>{T.cancel}</Button>
        <Button variant="danger" onClick={onConfirm} loading={loading}>{confirmLabel}</Button>
      </>}>
      <p className="text-sm" style={{ color: "var(--text-2)" }}>{message}</p>
      <div className="mt-3">
        <FormField label={T.reason} error={error}>
          <input className={inputCls} style={inputStyle} value={value} maxLength={2000}
            onChange={(e) => onChange(e.target.value)} />
        </FormField>
      </div>
    </Modal>
  );
}

export default function HubTaskDetail() {
  const { id } = useParams();
  const T = useHubTasksText();
  const F = useFmt();
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const key = ["hub-task", String(id)];

  const q = useQuery({
    queryKey: key,
    queryFn: () => api.get(`/api/hub-tasks/${id}`).then((r) => r.data),
    // Refresh while something is still on its way to the Hub.
    refetchInterval: (query) => {
      const d = query.state.data;
      return d && (d.sync === "sending" || d.uploading.some((u) => u.state === "pending")) ? 5000 : false;
    },
  });
  const d = q.data;
  const task = d?.task;

  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(null);       // {status, note, result}
  const [deleting, setDeleting] = useState(null);   // {reason}
  const [removing, setRemoving] = useState(null);   // {file, reason}
  const [stage, setStage] = useState("document");
  const [opening, setOpening] = useState(null);

  const landed = (data) => {
    qc.setQueryData(key, data);
    qc.invalidateQueries({ queryKey: ["hub-tasks"] });
  };
  const failed = (e) => toast.error(errText(T, e));
  const useChange = (fn, after) => useMutation({
    mutationFn: fn,
    onSuccess: (r) => { landed(r.data); after?.(); },
    onError: failed,
  });
  const edit = useChange((body) => api.patch(`/api/hub-tasks/${id}`, body), () => { setEditing(false); toast.success(T.saved); });
  const move = useChange((m) => api.post(`/api/hub-tasks/${id}/status`, m), () => setMoving(null));
  const archive = useChange((archived) => api.post(`/api/hub-tasks/${id}/archive`, { archived }));
  const remove = useChange((r) => api.post(`/api/hub-tasks/${id}/files/${r.file.id}/remove`, { reason: r.reason }),
    () => setRemoving(null));
  const upload = useMutation({
    mutationFn: async (files) => {
      let last = null;
      for (const file of files) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("stage", stage);
        last = (await api.post(`/api/hub-tasks/${id}/files`, fd)).data;
        landed(last);
      }
      return last;
    },
    onError: (e) => { failed(e); q.refetch(); },
  });
  const drop = useMutation({
    mutationFn: (reason) => api.post(`/api/hub-tasks/${id}/delete`, { reason }),
    onSuccess: () => {
      qc.removeQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ["hub-tasks"] });
      nav("/hub-tasks", { replace: true });
    },
  });

  const openFile = async (f) => {
    if (opening) return;
    setOpening(f.id);
    // A Hub link opens in a tab made inside the tap, so a browser does not
    // block it as a pop-up; cut from this page, as `noopener` would.
    const pending = f.local || window.Telegram?.WebApp?.initData ? null : window.open("about:blank", "_blank");
    if (pending) pending.opener = null;
    try {
      const r = (await api.get(`/api/hub-tasks/${id}/files/${f.id}`)).data;
      if (r.local) {
        pending?.close();
        const blob = (await api.get(`/api/hub-tasks/${id}/files/${f.id}/raw`, { responseType: "blob" })).data;
        saveBlob(blob, r.name || f.name);
      } else {
        openOutside(r.url, pending);
      }
    } catch (e) {
      pending?.close();
      failed(e);
    } finally {
      setOpening(null);
    }
  };

  if (q.isError && !d) {
    const gone = q.error?.response?.status === 404;
    return (
      <Layout title={T.title}>
        <EmptyState tone={gone ? undefined : "danger"} icon={AlertTriangle} title={gone ? T.err.not_found : T.loadFailed}
          showUploadLink={false}
          action={gone
            ? <Button variant="secondary" onClick={() => nav("/hub-tasks")} icon={<ArrowLeft size={14} />}>{T.back}</Button>
            : <Button variant="secondary" onClick={() => q.refetch()} icon={<RotateCw size={14} />}>{T.retry}</Button>} />
      </Layout>
    );
  }

  const editable = !!d?.editable;
  const isAdmin = !!d?.is_admin;
  const haccp = task?.kind === "haccp" ? task.haccp : null;
  const moveNeeds = moving && (DECIDED.includes(moving.status) ? "note" : moving.status === "review" ? "result" : null);

  return (
    <Layout title={T.title} subtitle={task ? `${task.number} · ${task.title}` : undefined}>
      <div className="max-w-5xl space-y-4">
        <BackButton to="/hub-tasks" label={T.back} />

        {/* head */}
        <div className={card} style={cardStyle}>
          {!task ? (
            <><SkeletonBlock className="h-4 w-40" /><SkeletonBlock className="h-6 w-2/3 mt-3" /><SkeletonBlock className="h-4 w-1/2 mt-3" /></>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 text-xs" style={{ color: "var(--text-3)" }}>
                <span className="tabular-nums">{task.number}{d.hub_number ? ` · ${d.hub_number}` : ""} · {T.origin[d.origin]}{task.kind === "haccp" ? ` · ${T.haccp}` : ""}</span>
                <SyncChip T={T} sync={d.sync} />
              </div>
              <h2 className="text-lg font-semibold mt-1.5 break-words" style={{ color: "var(--text-1)" }}>{task.title}</h2>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm mt-2">
                <StatusChip T={T} status={task.status} />
                <PriorityText T={T} priority={task.priority} />
                <span className="tabular-nums" style={{ color: "var(--text-3)" }}>{T.fDue}: {F.due(task.due)}</span>
                {task.archived && <span style={{ color: "var(--text-3)" }}>{T.archive}</span>}
              </div>
              {(d.sync === "deleted_in_hub" || d.sync === "gone_in_hub") && (
                <div className="flex items-start gap-2 rounded-xl px-3 py-2 mt-3 text-sm"
                  style={{ background: "var(--bg-inner)", color: "var(--text-2)" }}>
                  <CloudOff size={16} className="mt-0.5 flex-shrink-0" />
                  {d.sync === "deleted_in_hub" ? T.deletedInHub : T.goneInHub}
                </div>
              )}
              {editable && (
                <div className="flex flex-wrap gap-2 mt-3">
                  <Button variant="secondary" onClick={() => setEditing(true)} icon={<Pencil size={14} />}>{T.edit}</Button>
                  <Button variant="secondary" icon={<RefreshCw size={14} />}
                    onClick={() => setMoving({ status: moveTo(task)[0], note: "", result: "" })}>
                    {T.changeStatus}
                  </Button>
                  <Button variant="secondary" loading={archive.isPending} onClick={() => archive.mutate(!task.archived)}
                    icon={task.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}>
                    {task.archived ? T.unarchiveIt : T.archiveIt}
                  </Button>
                  {isAdmin && (
                    <Button variant="danger" tint onClick={() => setDeleting({ reason: "" })} icon={<Trash2 size={14} />}>
                      {T.deleteIt}
                    </Button>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {task && (
          <div className="grid gap-4 lg:grid-cols-2 items-start">
            <div className="space-y-4 min-w-0">
              {/* facts */}
              <div className={card} style={cardStyle}>
                <SectionHead icon={ClipboardList} title={T.details} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 mt-3">
                  <Fact label={T.fDescription} wide>{task.description}</Fact>
                  <Fact label={T.fDepartment}>{task.department?.name}</Fact>
                  <Fact label={T.fOwner}>{task.owner?.name}</Fact>
                  <Fact label={T.fCoowners}>{names(task.coowners)}</Fact>
                  <Fact label={T.fReviewer}>{task.reviewer?.name}</Fact>
                  <Fact label={T.fStandard}>{task.standard}</Fact>
                  <Fact label={T.fRecurrence}>{T.recurrence[task.recurrence]}</Fact>
                  <Fact label={T.fCountry}>{T.country[task.country]}</Fact>
                  <Fact label={T.fHelp} wide>{task.help}</Fact>
                  {task.decision && (
                    <Fact label={T.decision} wide>
                      {T.status[task.decision.action]}
                      {task.decision.note ? ` — ${task.decision.note}` : ""}
                      <span className="block text-xs mt-0.5" style={{ color: "var(--text-3)" }}>
                        {fill(T.by, { by: [task.decision.by?.name, task.decision.by?.title].filter(Boolean).join(", "), at: F.at(task.decision.at) })}
                      </span>
                    </Fact>
                  )}
                </div>
              </div>

              {haccp && (
                <div className={card} style={cardStyle}>
                  <SectionHead icon={ShieldAlert} title={T.haccp} right={
                    <span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{T.round} {haccp.round}</span>} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 mt-3">
                    <Fact label={T.participants}>{names(haccp.participants)}</Fact>
                    <Fact label={T.reviewers}>{names(haccp.reviewers)}</Fact>
                    <Fact label={T.hResult} wide>{haccp.result}</Fact>
                    <Fact label={T.measures} wide>{haccp.correctiveMeasures}</Fact>
                    <Fact label={T.urgent}>{haccp.urgent ? T.yes : ""}</Fact>
                    {(haccp.decisions || []).map((x) => (
                      <Fact key={x.id} label={`${T.decision} · ${T.round} ${x.round ?? ""}`} wide>
                        {T.status[x.action]}{x.note ? ` — ${x.note}` : ""}
                        <span className="block text-xs mt-0.5" style={{ color: "var(--text-3)" }}>
                          {fill(T.by, { by: x.by?.name || "—", at: F.at(x.at) })}
                        </span>
                      </Fact>
                    ))}
                  </div>
                </div>
              )}

              {/* files */}
              <div className={card} style={cardStyle}>
                <SectionHead icon={Paperclip} title={T.files} right={
                  <span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>{task.files.length}</span>} />
                <div className="space-y-2 mt-3">
                  {task.files.map((f) => (
                    <div key={f.id} className="flex items-center gap-2 min-w-0">
                      <div className="flex-1 min-w-0">
                        <FileTile name={f.name} bytes={f.size} loading={opening === f.id} onClick={() => openFile(f)}
                          title={`${f.name} · ${T.stage[f.stage]} · ${f.uploadedBy?.name || ""} · ${F.at(f.at)}`}
                          onRemove={isAdmin && editable ? () => setRemoving({ file: f, reason: "" }) : undefined}
                          removeLabel={T.removeFile} />
                      </div>
                      <span className="text-xs whitespace-nowrap" style={{ color: "var(--text-3)" }}>{T.stage[f.stage]}</span>
                    </div>
                  ))}
                  {d.uploading.map((u) => (
                    <div key={u.id} className="flex items-center gap-2 min-w-0">
                      <div className="flex-1 min-w-0">
                        <FileTile name={u.name} bytes={u.size} loading={u.state === "pending"}
                          error={u.state === "failed" ? T.uploadFailed : ""}
                          title={`${u.name} · ${u.state === "failed" ? T.uploadFailed : T.uploading}`} />
                      </div>
                      <span className="text-xs whitespace-nowrap" style={{ color: "var(--text-3)" }}>
                        {u.state === "failed" ? T.uploadFailed : T.uploading}
                      </span>
                    </div>
                  ))}
                  {!task.files.length && !d.uploading.length && (
                    <p className="text-sm" style={{ color: "var(--text-3)" }}>{T.noFiles}</p>
                  )}
                </div>
                {editable && (
                  <div className="mt-4 space-y-2">
                    <FormField label={T.stageLabel}>
                      <SegmentedToggle value={stage} onChange={setStage}
                        options={["before", "after", "document"].map((s) => [s, T.stage[s]])} />
                    </FormField>
                    <UploadDropzone accept={ACCEPT} multiple busy={upload.isPending} disabled={upload.isPending}
                      onFiles={(files) => upload.mutate(files)} label={T.upload} />
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-4 min-w-0">
              {/* discussion */}
              <div className={`${card} flex flex-col`} style={{ ...cardStyle, height: 520 }}>
                <SectionHead icon={MessageSquare} title={T.comments} />
                <div className="flex flex-col flex-1 min-h-0 mt-2 -mx-4 -mb-4">
                  <CommentsThread endpoint={`/api/hub-tasks/${id}/comments`} queryKey={["hub-task-comments", String(id)]}
                    refreshKeys={[["hub-tasks"], key]} canComment={editable} emptyText={T.noComments}
                    kinds={threadKinds(T)} changeNote={threadChangeNote(T)} pollMs={60_000} />
                </div>
              </div>

              {/* history */}
              <div className={card} style={cardStyle}>
                <SectionHead icon={History} title={T.history} />
                <ol className="mt-3 space-y-2">
                  {d.history.map((h, i) => (
                    <li key={i} className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate" title={h.actor || ""}>
                        {T.ev[h.type] || h.type}
                        {h.type === "task.status_changed" && h.status ? `: ${T.status[h.status] || h.status}` : ""}
                        <span style={{ color: "var(--text-3)" }}> · {h.actor || T.evOrigin[h.origin] || h.origin}</span>
                      </span>
                      <span className="text-xs tabular-nums whitespace-nowrap" style={{ color: "var(--text-3)" }}>{F.at(h.at)}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        )}
      </div>

      {editing && task && (
        <HubTaskForm T={T} task={task} takesCountry={d.takes_country} onClose={() => setEditing(false)}
          onSave={(body) => edit.mutate(body)} saving={edit.isPending} />
      )}

      {moving && task && (
        <Modal onClose={() => setMoving(null)} title={T.changeStatus} subtitle={`${task.number} · ${task.title}`}
          icon={<RefreshCw size={18} />}
          footer={<>
            <Button variant="secondary" onClick={() => setMoving(null)}>{T.cancel}</Button>
            <Button onClick={() => move.mutate(moving)} loading={move.isPending}>{T.apply}</Button>
          </>}>
          <div className="space-y-3">
            <FormField label={T.newStatus}>
              <StyledSelect value={moving.status} onChange={(v) => setMoving((m) => ({ ...m, status: v }))}
                options={moveTo(task).map((s) => ({ value: s, label: T.status[s] }))} />
            </FormField>
            {moveNeeds === "note" && (
              <FormField label={T.note}>
                <textarea className={`${inputCls} min-h-[88px]`} style={inputStyle} value={moving.note} maxLength={20000}
                  onChange={(e) => setMoving((m) => ({ ...m, note: e.target.value }))} />
              </FormField>
            )}
            {moveNeeds === "result" && (
              <FormField label={T.result}>
                <textarea className={`${inputCls} min-h-[88px]`} style={inputStyle} value={moving.result} maxLength={20000}
                  onChange={(e) => setMoving((m) => ({ ...m, result: e.target.value }))} />
              </FormField>
            )}
          </div>
        </Modal>
      )}

      {deleting && task && (
        <ReasonModal T={T} title={T.deleteQ} message={T.deleteMsg} confirmLabel={T.deleteIt}
          value={deleting.reason} onChange={(reason) => setDeleting({ reason })}
          loading={drop.isPending} error={drop.isError ? errText(T, drop.error) : null}
          onCancel={() => { setDeleting(null); drop.reset(); }} onConfirm={() => drop.mutate(deleting.reason)} />
      )}

      {removing && (
        <ReasonModal T={T} title={T.removeFileQ} message={`${removing.file.name}. ${T.removeFileMsg}`}
          confirmLabel={T.removeFile} value={removing.reason}
          onChange={(reason) => setRemoving((r) => ({ ...r, reason }))} loading={remove.isPending}
          onCancel={() => setRemoving(null)} onConfirm={() => remove.mutate(removing)} />
      )}
      {toast.node}
    </Layout>
  );
}
