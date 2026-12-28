// «Hub vazifalari» — what the list (HubTasks.jsx) and a task's page
// (HubTaskDetail.jsx) share: the chips, the dates, the error words and the
// ONE task form (create and edit). docs/hub-sync.md, phase 3.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, CloudOff, Flag, Loader2, ShieldCheck, X } from "lucide-react";
import Modal from "../components/ui/Modal";
import Button from "../components/ui/Button";
import FormField from "../components/ui/FormField";
import StyledSelect from "../components/ui/StyledSelect";
import DateRangePicker from "../components/ui/DateRangePicker";
import api from "../utils/api";
import { STATUS_COLOR, PRIORITY_COLOR, fill, inputCls, inputStyle } from "./hubTasksText";

export function Dot({ color }) {
  return <span aria-hidden className="inline-block w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />;
}

export function StatusChip({ T, status }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Dot color={STATUS_COLOR[status] || "#94a3b8"} />{T.status[status] || status || "—"}
    </span>
  );
}

export function PriorityText({ T, priority }) {
  const p = priority || "normal";
  return <span style={{ color: p === "normal" ? "var(--text-3)" : PRIORITY_COLOR[p] }}>{T.priority[p] || p}</span>;
}

// The list's priority: a flag before the title for high and critical, nothing
// for a normal task (a column of «Normal» said nothing).
export function PriorityFlag({ T, priority }) {
  if (priority !== "high" && priority !== "critical") return null;
  return (
    <span className="inline-flex flex-shrink-0" title={T.priority[priority]}>
      <Flag size={13} style={{ color: PRIORITY_COLOR[priority] }} aria-hidden />
      <span className="sr-only">{T.priority[priority]}</span>
    </span>
  );
}

// Marked only on a Kazakhstan task: nearly every task is Uzbekistan's.
export function CountryTag({ T, country }) {
  if (country !== "KZ") return null;
  return (
    <span className="flex-shrink-0 rounded px-1 text-[11px] font-semibold" title={T.country.KZ}
      style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}>
      {T.country.KZ.split(" ")[0]}
    </span>
  );
}

const SYNC = {
  synced: { Icon: CheckCircle2, color: "#22c55e" },
  sending: { Icon: Loader2, color: "#eab308", spin: true },
  failed: { Icon: AlertTriangle, color: "#ef4444" },
  gone_in_hub: { Icon: CloudOff, color: "#94a3b8" },
  deleted_in_hub: { Icon: CloudOff, color: "#94a3b8" },
};

export function SyncChip({ T, sync, iconOnly = false }) {
  const s = SYNC[sync] || SYNC.sending;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap" title={T.sync[sync]}>
      <s.Icon size={14} className={s.spin ? "animate-spin" : ""} style={{ color: s.color }} aria-hidden />
      {iconOnly ? <span className="sr-only">{T.sync[sync]}</span> : <span>{T.sync[sync]}</span>}
    </span>
  );
}

// ── the form ─────────────────────────────────────────────────────────────────

const PEOPLE_KEYS = ["department", "owner", "reviewer"];
const TEXT_KEYS = ["title", "description", "standard", "help"];

function toForm(task) {
  const t = task || {};
  return {
    title: t.title || "", description: t.description || "", standard: t.standard || "", help: t.help || "",
    department: t.department?.name || "", owner: t.owner?.name || "", reviewer: t.reviewer?.name || "",
    coowners: (t.coowners || []).map((p) => p.name),
    due: t.due || "", priority: t.priority || "normal", recurrence: t.recurrence || "none",
    country: t.country || (task ? "" : "UZ"),   // blank = the Hub has not told us yet
  };
}

// The form as the API takes it: a person is {name} or null, a blank date null.
function toBody(f, withCountry) {
  const b = {};
  for (const k of TEXT_KEYS) b[k] = f[k].trim();
  for (const k of PEOPLE_KEYS) b[k] = f[k] ? { name: f[k] } : null;
  b.coowners = f.coowners.map((name) => ({ name }));
  b.due = f.due || null;
  b.priority = f.priority;
  b.recurrence = f.recurrence;
  if (withCountry && f.country) b.country = f.country;
  return b;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// The Hub takes only a task he is an ASSIGNEE of — owner or co-owner, never the
// reviewer alone. The twin of `hub_local.HUB_PERSON` (docs/hub-sync.md).
export const HUB_PERSON = "Маматов Максуджон";
const isHubPerson = (name) =>
  (name || "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 2).join(" ") === HUB_PERSON.toLowerCase();
const sharedWithHub = (b) => [b.owner?.name, ...b.coowners.map((p) => p.name)].some(isHubPerson);

/** Create (`task` null) or edit a task. `onSave(body)` gets only what changed
 *  on an edit, the whole form on a create; it returns a promise. The country is
 *  asked only once the Hub takes it (`hub_sender.takes_country`). */
export function HubTaskForm({ T, task, takesCountry, onClose, onSave, saving }) {
  const [f, setF] = useState(() => toForm(task));
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const dirQ = useQuery({
    queryKey: ["hub-directory"],
    queryFn: () => api.get("/api/hub-tasks/directory").then((r) => r.data),
    staleTime: 5 * 60_000,
  });
  const dir = dirQ.data;

  // The Hub's spelling is the value; a name the list lacks (typed, or held by
  // the task already) stays among the options so it can be seen and kept.
  const [typed, setTyped] = useState([]);
  const nameOpts = (names) => {
    const seen = new Set();
    const out = [{ value: "", label: T.none }];
    for (const n of names) if (n && !seen.has(n)) { seen.add(n); out.push({ value: n, label: n }); }
    return out;
  };
  const initial = toForm(task);
  const people = nameOpts([
    ...(dir?.people || []).map((p) => p.name), ...typed,
    initial.owner, initial.reviewer, ...initial.coowners, f.owner, f.reviewer, ...f.coowners,
  ]);
  const departments = nameOpts([...(dir?.departments || []).map((d) => d.name), ...typed, initial.department, f.department]);
  const create = (k, multi) => (q) => {
    if (!q) return;
    setTyped((t) => [...t, q]);
    setF((x) => ({ ...x, [k]: multi ? [...x[k].filter((n) => n !== q), q] : q }));
  };
  const dirHint = dir && !dir.ok ? T.dirOff : null;

  const body = toBody(f, takesCountry);
  const before = task ? toBody(initial, takesCountry) : null;
  const changes = task
    ? Object.fromEntries(Object.keys(body).filter((k) => !same(body[k], before[k])).map((k) => [k, body[k]]))
    : body;
  const titleMissing = !body.title;
  const nothing = !!task && !Object.keys(changes).length;
  // The Hub's form: department, owner and reviewer named, a due date once it
  // repeats. An edit is held only to the fields it touches (hub_local.update).
  const touched = (k) => !task || k in changes;
  const repeats = body.recurrence !== "none";
  const missing = ["department", "owner", "reviewer"].some((k) => touched(k) && !body[k])
    || (repeats && !body.due && (touched("due") || touched("recurrence")));
  const notShared = !task && !sharedWithHub(body);
  const notSharedShown = notShared && (!!body.owner || body.coowners.length > 0);

  const picker = (k, opts, multi = false) => (
    <StyledSelect value={f[k]} onChange={set(k)} options={multi ? opts.slice(1) : opts} placeholder={T.pick}
      searchable multiple={multi} hideSelectAll={multi} creatable onCreate={create(k, multi)}
      createLabel={(q) => (q ? fill(T.typeName, { q }) : null)} ariaLabel={T[`f${k[0].toUpperCase()}${k.slice(1)}`]} />
  );

  return (
    <Modal
      onClose={onClose}
      title={task ? T.edit : T.newTask}
      subtitle={task ? `${task.number || ""} · ${task.title || ""}` : undefined}
      icon={<ShieldCheck size={18} />}
      maxWidth="max-w-2xl"
      footer={<>
        <Button variant="secondary" onClick={onClose}>{T.cancel}</Button>
        <Button onClick={() => onSave(changes)} loading={saving} disabled={titleMissing || nothing || missing || notShared}>
          {task ? T.save : T.create}
        </Button>
      </>}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <FormField label={T.fTitle} required>
            <input className={inputCls} style={inputStyle} value={f.title} maxLength={300}
              onChange={(e) => set("title")(e.target.value)} />
          </FormField>
        </div>
        <div className="sm:col-span-2">
          <FormField label={T.fDescription}>
            <textarea className={`${inputCls} min-h-[88px]`} style={inputStyle} value={f.description} maxLength={20000}
              onChange={(e) => set("description")(e.target.value)} />
          </FormField>
        </div>
        <FormField label={T.fDepartment} hint={dirHint} required>{picker("department", departments)}</FormField>
        <FormField label={T.fOwner} hint={dirHint} required>{picker("owner", people)}</FormField>
        <FormField label={T.fCoowners} error={notSharedShown ? fill(T.needHubPerson, { name: HUB_PERSON }) : null}>{picker("coowners", people, true)}</FormField>
        <FormField label={T.fReviewer} required>{picker("reviewer", people)}</FormField>
        <FormField label={T.fDue} required={repeats}>
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <DateRangePicker single dateFrom={f.due} dateTo={f.due} setDateFrom={set("due")} setDateTo={() => {}}
                placeholder={T.pick} />
            </div>
            {f.due && (
              <Button variant="ghost" size="lg" onClick={() => set("due")("")} aria-label={T.none} icon={<X size={15} />} />
            )}
          </div>
        </FormField>
        <FormField label={T.fPriority}>
          <StyledSelect value={f.priority} onChange={set("priority")}
            options={["normal", "high", "critical"].map((p) => ({ value: p, label: T.priority[p] }))} />
        </FormField>
        <FormField label={T.fStandard}>
          <input className={inputCls} style={inputStyle} value={f.standard} maxLength={300}
            onChange={(e) => set("standard")(e.target.value)} />
        </FormField>
        <FormField label={T.fRecurrence}>
          <StyledSelect value={f.recurrence} onChange={set("recurrence")}
            options={["none", "daily", "weekly", "monthly"].map((r) => ({ value: r, label: T.recurrence[r] }))} />
        </FormField>
        {takesCountry && (
          <FormField label={T.fCountry}>
            <StyledSelect value={f.country} onChange={set("country")} placeholder={T.pick}
              options={["UZ", "KZ"].map((c) => ({ value: c, label: T.country[c] }))} />
          </FormField>
        )}
        <div className="sm:col-span-2">
          <FormField label={T.fHelp}>
            <textarea className={`${inputCls} min-h-[64px]`} style={inputStyle} value={f.help} maxLength={2000}
              onChange={(e) => set("help")(e.target.value)} />
          </FormField>
        </div>
      </div>
    </Modal>
  );
}
