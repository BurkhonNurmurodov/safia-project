import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2, Circle, XCircle, Factory, Save, BookOpen, AlertTriangle, Users,
  PencilLine, Layers, History, ArrowRightLeft, Plus, Check, X, Gauge,
} from "lucide-react";
import api from "../../utils/api";
import { uploadReplacesTyped } from "../../utils/typedOnly";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { useFactory, factoryName } from "../../context/FactoryContext";
import { CATEGORY_COLORS, FOLD_COLOR } from "../../utils/chartPalette";
import StyledSelect from "../../components/ui/StyledSelect";
import DayStepper from "../../components/ui/DayStepper";
import FormField from "../../components/ui/FormField";
import Button from "../../components/ui/Button";
import ConfirmDialog from "../../components/ui/ConfirmDialog";
import TableCard, { Th } from "../../components/ui/DataTable";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/Toast";
import UploadDropzone, { FileStateList, useFileStates } from "../../components/ui/UploadDropzone";
import Modal from "../../components/ui/Modal";
import SegmentedToggle from "../../components/ui/SegmentedToggle";
import ActionMenu from "../../components/ui/ActionMenu";
import CountStepper from "../../components/ui/CountStepper";
import { SplitBar } from "../../components/ui/Meter";
import { FileTile } from "../../components/ui/FileIcon";

/**
 * «Ishlab chiqarish» (admin) — the SAP фаза/заголовок files, PER PLANT × SHIFT
 * (2026-12-09: people are assigned to a plant's 1st or 2nd shift).
 *
 * Concept: the page opens on the shifts the viewer answers for — one card each,
 * saying in two marks whether the day's ПЛАН and ФАКТ went in, when and by
 * whom. The cards are also what the next file fills (one plant-wide export, cut
 * to the shifts ticked). Below them the drop zone; below that the brigadirs with
 * their switches, the catalog and the штатка one ⋮ away. Who reaches which
 * shift is the server's (`routers/production._sap_reach`).
 */

// Timezone-safe (toISOString() drops a day east of UTC, e.g. Tashkent +5).
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const CARD = { background: "var(--bg-card)", border: "1px solid var(--border)" };
const inputCls = "rounded-xl px-3 py-2 text-sm outline-none";
const inputStyle = { background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-1)" };
const WARN = { background: "rgba(234,179,8,0.10)", border: "1px solid rgba(234,179,8,0.30)", color: "#a16207" };

const fmtDay = (iso) => {
  if (!iso) return "";
  const [y, m, d] = String(iso).split("-");
  return d ? `${d}.${m}.${y}` : iso;
};
const hhmm = (iso) => (iso ? new Date(iso).toLocaleTimeString("ru-RU", {
  hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tashkent" }) : "");

// A plant × shift, as the server spells it in `slots` and `runs`.
const slotKey = (f, s) => `${f ?? ""}:${s ?? ""}`;
// One hue per plant × shift, the same wherever it is drawn — blue, purple, teal,
// pink, indigo, orange: never a traffic light, never brand gold.
const SLOT_HUES = [2, 5, 6, 7, 8, 4].map((i) => CATEGORY_COLORS[i]);
const slotHue = (f, s) => (f && s ? SLOT_HUES[((f - 1) * 2 + (s - 1)) % SLOT_HUES.length] : FOLD_COLOR);

// A catalog writer refused because its row followed a cell to another brigadir
// while the page was open (production._hold_catalog_rows). The structure lives
// on `detail_raw` — api.js flattens a non-string `detail` to text.
const linesMoved = (e) => e?.response?.data?.detail_raw?.code === "lines_moved";

// A list of positions the catalog import left out or kept because they moved
// with a cell — the first few by name, the rest as a count, one line each.
const MOVED_SHOWN = 8;
function MovedList({ rows, arrow }) {
  const { tl, tx } = useTranslit();
  const shown = rows.slice(0, MOVED_SHOWN);
  return (
    <ul className="mt-1 space-y-0.5">
      {shown.map((r, i) => (
        <li key={i} className="truncate" title={`${r.name} · ${r.work_center}`}>
          {tx(r.name) || "—"} · <span className="font-mono">{r.work_center}</span>
          {r.unit ? ` ${arrow} ${tl(r.unit)}` : ""}
        </li>
      ))}
      {rows.length > shown.length && <li>+{rows.length - shown.length}</li>}
    </ul>
  );
}

// ── one shift's day: ПЛАН and ФАКТ, each in or not ────────────────────────────
function Step({ label, run }) {
  const { t } = useLang();
  const { tl } = useTranslit();
  const done = !!run;
  return (
    <div className="rounded-xl px-3 py-2 min-w-0" style={{ background: "var(--bg-inner)" }}
      title={done ? `${hhmm(run.at)} · ${tl(run.by || "")} · ${run.rows}` : undefined}>
      <div className="flex items-center gap-1.5 text-xs font-semibold"
        style={{ color: done ? "var(--text-2)" : "var(--text-3)" }}>
        {done
          ? <CheckCircle2 size={14} style={{ color: "#22c55e" }} aria-hidden />
          : <Circle size={14} style={{ color: "#94a3b8" }} aria-hidden />}
        {label}
      </div>
      <div className="text-lg font-semibold tabular-nums leading-tight mt-1"
        style={{ color: done ? "var(--text-1)" : "var(--text-4)" }}>
        {done ? hhmm(run.at) : "—"}
      </div>
      <div className="text-[11px] truncate" style={{ color: "var(--text-3)" }}>
        {done ? (tl(run.by || "") || " ") : t("admin.prod.notYet")}
      </div>
    </div>
  );
}

function SlotCard({ label, hue, rows, runs, selectable, selected, onToggle }) {
  const { t } = useLang();
  const plan = runs.find((r) => r.mode !== "actual");
  const fact = runs.find((r) => r.mode !== "plan");
  const auto = rows.filter((r) => r.auto_fill).length;
  const on = selectable && selected;
  const body = (
    <>
      <div className="flex items-start gap-3 min-w-0">
        <span className="w-9 h-9 rounded-xl grid place-items-center flex-shrink-0"
          style={{ background: `${hue}1f`, color: hue }}>
          <Factory size={17} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold truncate" style={{ color: "var(--text-1)" }} title={label}>
            {label}
          </div>
          <div className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>
            {t("admin.prod.nBrig").replace("{n}", rows.length)}
          </div>
        </div>
        {selectable && (
          <span aria-hidden className="w-5 h-5 rounded-md grid place-items-center flex-shrink-0 mt-0.5"
            style={on ? { background: "var(--brand)", color: "var(--on-brand)" }
              : { border: "1.5px solid var(--border-md)" }}>
            {on && <Check size={13} strokeWidth={3} />}
          </span>
        )}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Step label={t("admin.prod.stepPlan")} run={plan} />
        <Step label={t("admin.prod.stepFact")} run={fact} />
      </div>
      <div className="mt-auto">
        <SplitBar parts={[
          { key: "a", label: t("admin.prod.afAuto"), value: auto, color: hue },
          { key: "m", label: t("admin.prod.afManual"), value: rows.length - auto, color: "var(--border-md)" },
        ]} />
        <div className="flex justify-between text-[11px] mt-1.5 tabular-nums" style={{ color: "var(--text-3)" }}>
          <span>{t("admin.prod.nAuto").replace("{n}", auto)}</span>
          <span>{t("admin.prod.nManual").replace("{n}", rows.length - auto)}</span>
        </div>
      </div>
    </>
  );
  const cls = "text-left rounded-2xl p-4 flex flex-col gap-3 min-w-0 h-full";
  const style = { background: "var(--bg-card)",
    border: `1px solid ${on ? "var(--brand)" : "var(--border)"}`,
    boxShadow: on ? "0 0 0 1px var(--brand)" : "none",
    transition: "border-color 150ms, box-shadow 150ms" };
  // A viewer with ONE shift has nothing to pick: the card is a statement.
  return selectable ? (
    <button type="button" onClick={onToggle} aria-pressed={on}
      aria-label={`${t("admin.prod.slotPick")}: ${label}`} className={cls} style={style}>
      {body}
    </button>
  ) : <div className={cls} style={style}>{body}</div>;
}

// ── штатка / capacity, one brigadir ──────────────────────────────────────────
function WorkCentersModal({ unit, onClose }) {
  const { t } = useLang();
  const { tl } = useTranslit();
  const qc = useQueryClient();
  const toast = useToast();
  const managerId = unit?.manager_id;

  const { data = [], isLoading } = useQuery({
    queryKey: ["pp-wc", managerId],
    queryFn: () => api.get("/admin/production/work-centers", { params: { manager_id: managerId } }).then((r) => r.data),
    enabled: managerId != null,
  });

  const [draft, setDraft] = useState({});
  const [savingId, setSavingId] = useState(null);

  const save = useMutation({
    mutationFn: ({ id, body }) => api.put(`/admin/production/work-centers/${id}`, body),
    onMutate: ({ id }) => setSavingId(id),
    onSuccess: (res, { id }) => {
      qc.invalidateQueries({ queryKey: ["pp-wc", managerId] });
      setDraft((p) => { const n = { ...p }; delete n[id]; return n; });
      // A work centre's settings count from the shift in progress
      // (services/pp_catalog.py) — the save says from which day.
      const from = res?.data?.from;
      toast.success(t("admin.prod.wcSaved")
        + (from ? " · " + t("production.catalog.fromDay").replace("{d}", fmtDay(from)) : ""));
    },
    onError: (e, { id }) => {
      if (linesMoved(e)) {
        // The row went with its code to another brigadir: reload the list, and
        // drop the draft that was typed over it.
        qc.invalidateQueries({ queryKey: ["pp-wc", managerId] });
        setDraft((p) => { const n = { ...p }; delete n[id]; return n; });
        toast.error(t("production.linesMoved"));
        return;
      }
      toast.error(e?.response?.data?.detail || t("admin.saveFailed"));
    },
    onSettled: () => setSavingId(null),
  });

  const val = (w, f) => (draft[w.id]?.[f] !== undefined ? draft[w.id][f] : w[f]);
  const set = (id, f, v) => setDraft((d) => ({ ...d, [id]: { ...d[id], [f]: v } }));
  const isDirty = (w) => draft[w.id] != null;

  return (
    <Modal open={!!unit} onClose={onClose} icon={<Gauge size={16} />} maxWidth="max-w-xl"
      title={t("admin.prod.menuWc")} subtitle={unit ? tl(unit.name) : ""}
      dirty={Object.keys(draft).length > 0} bodyClassName="px-0 py-0">
      <table className="w-full text-sm">
        <thead>
          <tr>
            <Th label={t("admin.prod.wcTeam")} />
            <Th label={t("admin.prod.wcShtatka")} align="right" />
            <Th label={t("admin.prod.wcCapacity")} align="right" />
            <Th label="" align="right" />
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            [...Array(4)].map((_, i) => (
              <tr key={i}><td colSpan={4} className="px-3 py-2"><SkeletonBlock className="h-8 rounded" /></td></tr>
            ))
          ) : data.length === 0 ? (
            <tr>
              <td colSpan={4} className="px-3 py-8 text-center text-xs" style={{ color: "var(--text-3)" }}>
                {t("admin.prod.wcEmpty")}
              </td>
            </tr>
          ) : data.map((w) => (
            <tr key={w.id} style={{ borderTop: "1px solid var(--border)" }}>
              <td className="px-3 py-2 font-mono font-semibold whitespace-nowrap" style={{ color: "var(--text-1)" }}>
                {w.code}
              </td>
              <td className="px-3 py-2">
                <div className="flex justify-end">
                  <CountStepper min={0} value={val(w, "shtatka") ?? null}
                    onChange={(v) => set(w.id, "shtatka", v)}
                    aria-label={`${t("admin.prod.wcShtatka")}: ${w.code}`} className="w-[132px]" />
                </div>
              </td>
              <td className="px-3 py-2 text-right">
                <input type="number" inputMode="decimal" value={val(w, "capacity") ?? ""}
                  onChange={(e) => set(w.id, "capacity", e.target.value === "" ? null : Number(e.target.value))}
                  aria-label={`${t("admin.prod.wcCapacity")}: ${w.code}`}
                  className={`${inputCls} w-24 text-right tabular-nums`} style={inputStyle} />
              </td>
              <td className="px-3 py-2 text-right">
                <Button size="md" variant="primary" tint={!isDirty(w)} icon={<Save size={12} />}
                  loading={savingId === w.id} disabled={!isDirty(w)}
                  onClick={() => save.mutate({ id: w.id, body: { shtatka: val(w, "shtatka"), capacity: val(w, "capacity") } })}>
                  {t("common.save")}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {toast.node}
    </Modal>
  );
}

// ── catalog import, one brigadir (or a new one) ──────────────────────────────
function CatalogModal({ open, unit, others, onClose }) {
  const { t } = useLang();
  const { tl } = useTranslit();
  const qc = useQueryClient();
  const [pickId, setPickId] = useState(null);
  const [sheet, setSheet] = useState("Sheet1 Торт");
  const [file, setFile] = useState(null);
  const [state, setState] = useState({ status: "idle" });
  const [confirm, setConfirm] = useState(false);

  const managerId = unit ? unit.manager_id : pickId;
  const managerName = unit ? unit.name : (others.find((o) => o.manager_id === pickId)?.name || "");

  const close = () => { setFile(null); setState({ status: "idle" }); setPickId(null); setConfirm(false); onClose(); };

  async function doImport() {
    if (!file || managerId == null) return;
    setState({ status: "uploading" });
    const form = new FormData();
    form.append("file", file);
    form.append("manager_id", managerId);
    if (sheet.trim()) form.append("sheet_name", sheet.trim());
    try {
      const { data } = await api.post("/admin/production/catalog/import", form);
      setState({ status: "ok", data });
      setConfirm(false);
      qc.invalidateQueries({ queryKey: ["pp-wc", managerId] });
      // A first-ever catalog is what makes a unit "configured", i.e. what puts
      // it in the register and in the upload's target picker.
      qc.invalidateQueries({ queryKey: ["pp-autofill"] });
    } catch (e) {
      setState({ status: "error", detail: e?.response?.data?.detail || t("admin.prod.catalogFailed") });
    }
  }

  const d = state.status === "ok" ? state.data : null;
  return (
    <Modal open={open} onClose={close} icon={<BookOpen size={16} />} maxWidth="max-w-lg"
      title={t("admin.prod.menuCatalog")} subtitle={unit ? tl(unit.name) : t("admin.prod.catalogNew")}
      dirty={!!file && !d}
      footer={
        <>
          <Button variant="secondary" onClick={close}>{d ? t("ui.modal.close") : t("common.cancel")}</Button>
          <Button icon={<BookOpen size={14} />} disabled={!file || managerId == null}
            loading={state.status === "uploading"} onClick={() => setConfirm(true)}>
            {t("admin.prod.catalogBtn")}
          </Button>
        </>
      }>
      {!unit && (
        <FormField label={t("admin.prod.afBrigadir")} required>
          <StyledSelect searchable value={pickId != null ? String(pickId) : ""}
            onChange={(v) => setPickId(Number(v))} placeholder={t("admin.prod.scopePlaceholder")}
            options={others.map((o) => ({ value: String(o.manager_id), label: tl(o.name) }))} />
        </FormField>
      )}
      <FormField label={t("admin.prod.catalogSheet")}>
        <input value={sheet} onChange={(e) => setSheet(e.target.value)} placeholder="Sheet1 Торт"
          className={`${inputCls} w-full`} style={inputStyle} />
      </FormField>
      <FormField label={t("admin.prod.catalogFile")} required>
        {file ? (
          <FileTile name={file.name} bytes={file.size} onRemove={() => { setFile(null); setState({ status: "idle" }); }} />
        ) : (
          <UploadDropzone multiple={false}
            accept={{
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
              "application/vnd.ms-excel.sheet.binary.macroEnabled.12": [".xlsb"],
            }}
            onFiles={(fs) => { setFile(fs[0] || null); setState({ status: "idle" }); }} />
        )}
      </FormField>

      {d && (
        <div className="rounded-xl p-3 space-y-2 text-xs" style={{ background: "var(--bg-inner)" }}>
          <div className="flex items-start gap-2 text-sm font-semibold" style={{ color: "#22c55e" }}>
            <CheckCircle2 size={15} className="flex-shrink-0 mt-0.5" />
            <span>
              {t("admin.prod.catalogOk").replace("{sheet}", d.sheet).replace("{p}", d.products)
                .replace("{a}", d.work_centers_added).replace("{u}", d.work_centers_updated)}
              {d.backfilled_days > 0 && t("admin.prod.catalogBackfill")
                .replace("{d}", d.backfilled_days).replace("{r}", d.backfilled_rows)}
            </span>
          </div>
          {/* Where the lines' work-centre GROUPS came from: a «Группа» column is
              authoritative; without one they were carried over. */}
          {(d.groups_from_sheet || (d.grouped_lines ?? 0) > 0) && (
            <div className="flex items-start gap-2" style={{ color: "var(--text-3)" }}>
              <Layers size={13} className="flex-shrink-0 mt-0.5" />
              <span>{t(d.groups_from_sheet ? "admin.prod.catalogGroupsSheet" : "admin.prod.catalogGroupsCarried")
                .replace("{n}", String(d.grouped_lines ?? 0))}</span>
            </div>
          )}
          {/* From which day the catalog counts (services/pp_catalog.py). */}
          {"applies_from" in d && (
            <div className="flex items-start gap-2" style={{ color: "var(--text-3)" }}>
              <History size={13} className="flex-shrink-0 mt-0.5" />
              <span>{d.applies_from
                ? t("admin.prod.catalogFrom").replace("{d}", fmtDay(d.applies_from))
                : t("admin.prod.catalogFirst")}</span>
            </div>
          )}
          {d.backfill_skipped && (
            <div className="flex items-start gap-2" style={{ color: "#a16207" }}>
              <PencilLine size={13} className="flex-shrink-0 mt-0.5" />
              <span>{t("admin.prod.catalogNoBackfill")}</span>
            </div>
          )}
          {/* Positions that moved with a cell (2026-10-26), both ways, named. */}
          {((d.skipped_moved_out?.length ?? 0) > 0 || (d.skipped_wc?.length ?? 0) > 0) && (
            <div className="flex items-start gap-2" style={{ color: "#a16207" }}>
              <ArrowRightLeft size={13} className="flex-shrink-0 mt-0.5" />
              <div className="min-w-0">
                {t("admin.prod.skippedMovedOut").replace("{n}", String(d.skipped_moved_out?.length ?? 0))}
                <MovedList arrow="→" rows={(d.skipped_moved_out || []).map((r) => ({ ...r, unit: r.to_unit_name }))} />
                {(d.skipped_wc?.length ?? 0) > 0 && (
                  <div className="mt-0.5">
                    {t("admin.prod.wcTeam")}: <span className="font-mono">{d.skipped_wc.join(", ")}</span>
                  </div>
                )}
              </div>
            </div>
          )}
          {(d.kept_moved_in?.length ?? 0) > 0 && (
            <div className="flex items-start gap-2" style={{ color: "var(--text-3)" }}>
              <ArrowRightLeft size={13} className="flex-shrink-0 mt-0.5" />
              <div className="min-w-0">
                {t("admin.prod.keptMovedIn").replace("{n}", String(d.kept_moved_in.length))}
                <MovedList arrow="←" rows={d.kept_moved_in.map((r) => ({ ...r, unit: r.from_unit_name }))} />
              </div>
            </div>
          )}
        </div>
      )}
      {state.status === "error" && !confirm && (
        <div className="flex items-start gap-2 text-sm" style={{ color: "#ef4444" }}>
          <XCircle size={14} className="flex-shrink-0 mt-0.5" />
          <span className="break-words">{state.detail}</span>
        </div>
      )}

      <ConfirmDialog
        open={confirm}
        tone="danger"
        title={t("admin.prod.catalogConfirmTitle")}
        message={t("admin.prod.catalogConfirmMsg").replace("{name}", tl(managerName))}
        confirmLabel={t("admin.prod.catalogBtn")}
        loading={state.status === "uploading"}
        error={state.status === "error" ? state.detail : null}
        onCancel={() => { setConfirm(false); if (state.status === "error") setState({ status: "idle" }); }}
        onConfirm={doImport}
      />
    </Modal>
  );
}

// ── the upload's own target picker (per-file override of the register) ───────
function TargetsModal({ open, rows, value, onCancel, onApply }) {
  const { t } = useLang();
  const { tl } = useTranslit();
  const defaults = rows.filter((r) => r.auto_fill).map((r) => r.manager_id);
  const [sel, setSel] = useState(value ?? defaults);
  // Re-seed each time it opens: the register may have changed underneath, and a
  // stale tick list would name a unit the register no longer offers.
  const [seededFor, setSeededFor] = useState(false);
  if (open && !seededFor) { setSeededFor(true); setSel(value ?? defaults); }
  if (!open && seededFor) setSeededFor(false);

  const toggle = (id) => setSel((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const sameAsDefault = sel.length === defaults.length && defaults.every((d) => sel.includes(d));

  return (
    <Modal
      open={open}
      onClose={onCancel}
      icon={<Users size={16} />}
      title={t("admin.prod.tgTitle")}
      maxWidth="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onCancel}>{t("common.cancel")}</Button>
          {/* null = "follow the register", which is not the same as ticking the
              same names by hand: it keeps tracking the register if it changes. */}
          <Button onClick={() => onApply(sameAsDefault ? null : sel)}>{t("common.save")}</Button>
        </>
      }
    >
      <div className="flex items-center gap-2 pb-1">
        <Button size="sm" variant="ghost" onClick={() => setSel(rows.map((r) => r.manager_id))}>{t("admin.prod.tgAll")}</Button>
        <Button size="sm" variant="ghost" onClick={() => setSel([])}>{t("admin.prod.tgNone")}</Button>
        <Button size="sm" variant="ghost" onClick={() => setSel(defaults)}>{t("admin.prod.tgDefault")}</Button>
      </div>
      <div className="max-h-[46vh] overflow-y-auto rounded-xl" style={{ border: "1px solid var(--border)" }}>
        {rows.length === 0 ? (
          <div className="px-3 py-8 text-center text-xs" style={{ color: "var(--text-3)" }}>{t("admin.prod.afEmpty")}</div>
        ) : rows.map((r) => (
          <label key={r.manager_id} className="flex items-center gap-2.5 px-3 py-2.5 cursor-pointer"
            style={{ borderBottom: "1px solid var(--border)" }}>
            <input type="checkbox" checked={sel.includes(r.manager_id)} onChange={() => toggle(r.manager_id)}
              style={{ accentColor: "var(--brand)" }} />
            <span aria-hidden className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: slotHue(r.factory_id, r.shift) }} />
            <span className="text-sm flex-1 min-w-0 truncate" style={{ color: "var(--text-1)" }}>{tl(r.name)}</span>
            {/* A unit switched off is still pickable — that is the point of the
                override — but it SAYS it is reached against its standing setting. */}
            {!r.auto_fill && (
              <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold flex items-center gap-1 flex-shrink-0"
                style={{ background: "rgba(234,179,8,0.12)", color: "#a16207" }}>
                <PencilLine size={10} /> {t("admin.prod.afManual")}
              </span>
            )}
          </label>
        ))}
      </div>
    </Modal>
  );
}

// ── the page ─────────────────────────────────────────────────────────────────
export default function ProductionUpload() {
  const { t, lang } = useLang();
  const { tl } = useTranslit();
  const { factories } = useFactory();
  const qc = useQueryClient();
  const toast = useToast();

  const [date, setDate] = useState(todayISO());
  const [mode, setMode] = useState("both");
  const [fileType, setFileType] = useState("auto");
  const [state, setState] = useState({ status: "idle" });
  const { states, begin, patch, addRejections, clear } = useFileStates();

  // The register, cut by the server to the viewer's plant × shift.
  const { data: af, isLoading: afLoading } = useQuery({
    queryKey: ["pp-autofill"],
    queryFn: () => api.get("/admin/production/autofill").then((r) => r.data),
  });
  const afRows = af?.managers ?? [];
  const others = af?.others ?? [];
  const slots = af?.slots ?? [];

  const { data: runsData } = useQuery({
    queryKey: ["pp-runs", date],
    queryFn: () => api.get("/admin/production/runs", { params: { date } }).then((r) => r.data.runs),
  });
  const runs = runsData ?? [];

  const plant = (id) => {
    const f = factories.find((x) => x.id === id);
    return f ? factoryName(f, lang) : (id != null ? `#${id}` : "");
  };
  const slotLabel = (s) => [plant(s.factory_id),
    s.shift != null ? t("admin.prod.shiftN").replace("{n}", s.shift) : t("admin.prod.noShift")]
    .filter(Boolean).join(" · ");
  const rowsOf = (s) => afRows.filter((r) => slotKey(r.factory_id, r.shift) === slotKey(s.factory_id, s.shift));

  // ── which shifts this file fills ────────────────────────────────────────
  // `off` holds the shifts un-ticked, so a shift that appears later starts ticked.
  const [off, setOff] = useState(() => new Set());
  const picked = slots.filter((s) => !off.has(slotKey(s.factory_id, s.shift)));
  const pickedKeys = new Set(picked.map((s) => slotKey(s.factory_id, s.shift)));
  const inPicked = afRows.filter((r) => pickedKeys.has(slotKey(r.factory_id, r.shift)));

  // A per-upload override on top of the register: null = follow the register
  // within the ticked shifts (the server resolves it), an array = exactly these.
  const [targets, setTargets] = useState(null);
  const [pickOpen, setPickOpen] = useState(false);
  const toggleSlot = (s) => {
    const k = slotKey(s.factory_id, s.shift);
    setOff((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });
    setTargets(null);
  };

  const resolved = targets === null
    ? inPicked.filter((r) => r.auto_fill).map((r) => r.manager_id)
    : targets.filter((id) => inPicked.some((r) => r.manager_id === id));
  const manualPicked = resolved.filter((id) => afRows.some((r) => r.manager_id === id && !r.auto_fill));

  async function doUpload(files) {
    const entries = begin(files);
    setState({ status: "uploading" });
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    if (targets !== null) resolved.forEach((id) => form.append("manager_ids", id));
    else picked.forEach((s) => form.append("slots", slotKey(s.factory_id, s.shift)));
    form.append("date", date);
    form.append("mode", mode);
    if (fileType !== "auto") form.append("file_type", fileType);
    entries.forEach(({ id }) => patch(id, { status: "uploading", progress: 0 }));
    try {
      const { data } = await api.post("/admin/production/upload", form, {
        // Multi-MB SAP exports over a phone connection: a bar, never a bare spinner.
        onUploadProgress: (e) => {
          const pct = e.total ? Math.round((e.loaded / e.total) * 100) : 50;
          entries.forEach(({ id }) => patch(id, { progress: pct, status: pct >= 100 ? "processing" : "uploading" }));
        },
      });
      entries.forEach(({ id }) => patch(id, { status: "ok", progress: 100 }));
      setState({ status: "ok", data, date });
      qc.invalidateQueries({ queryKey: ["pp-runs", date] });
    } catch (e) {
      const detail = e?.response?.data?.detail || t("admin.prod.uploadFailed");
      entries.forEach(({ id }) => patch(id, { status: "error", progress: 100, detail }));
      setState({ status: "error", detail });
    }
  }

  // ── the register's switches ─────────────────────────────────────────────
  const setAutoFill = useMutation({
    mutationFn: ({ ids, on }) => api.put("/admin/production/autofill", { manager_ids: ids, auto_fill: on }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["pp-autofill"] }); toast.success(t("admin.prod.afSaved")); },
    onError: (e) => toast.error(e?.response?.data?.detail || t("admin.saveFailed")),
  });
  // «ПЛАН/ФАКТ из SAP» (services/sap_qty): the switch asks first — it locks a
  // brigadir's ПЛАН cells from today, or hands them back to typing.
  const [askSap, setAskSap] = useState(null);   // {row, on}
  const setSapQty = useMutation({
    mutationFn: ({ id, on }) => api.put("/admin/production/sap-qty", { manager_id: id, on }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pp-autofill"] });
      qc.invalidateQueries({ queryKey: ["production"] });   // every open Production page re-reads
      toast.success(t("admin.prod.afSaved"));
      setAskSap(null);
    },
  });

  const [catalogFor, setCatalogFor] = useState(null);   // a row, or {} for a new brigadir
  const [wcFor, setWcFor] = useState(null);

  const editIds = afRows.filter((r) => r.edit).map((r) => r.manager_id);
  const autoOn = afRows.filter((r) => r.edit && r.auto_fill).length;
  // An upload-only grant (`production.sap.upload`) edits nothing: no table.
  const showTable = afLoading || editIds.length > 0 || others.length > 0;

  // A brigadir's three controls — the same on the table and on a phone's card.
  const fillToggle = (r, fill) => (
    <SegmentedToggle size="sm" fill={fill} value={r.auto_fill ? "auto" : "manual"}
      onChange={(v) => setAutoFill.mutate({ ids: [r.manager_id], on: v === "auto" })}
      ariaLabel={`${t("admin.prod.afMode")}: ${tl(r.name)}`}
      options={[
        { value: "auto", label: t("admin.prod.afAuto"), disabled: !r.edit },
        { value: "manual", label: t("admin.prod.afManual"), disabled: !r.edit },
      ]} />
  );
  const planToggle = (r, fill) => (
    <SegmentedToggle size="sm" fill={fill} value={r.sap_qty ? "sap" : "typed"}
      onChange={(v) => setAskSap({ row: r, on: v === "sap" })}
      ariaLabel={`${t("admin.prod.sqTitle")}: ${tl(r.name)}`}
      options={[
        { value: "typed", label: t("admin.prod.sqTyped"), disabled: !r.edit },
        { value: "sap", label: t("admin.prod.sqSap"), disabled: !r.edit },
      ]} />
  );
  const sapSince = (r) => (r.sap_qty && r.sap_qty_from
    ? t("admin.prod.sqSince").replace("{d}", fmtDay(r.sap_qty_from)) : null);
  const rowMenu = (r) => (
    <ActionMenu
      label={`${t("ui.modal.more")}: ${tl(r.name)}`}
      items={r.edit ? [
        { key: "catalog", label: t("admin.prod.menuCatalog"), icon: BookOpen, onSelect: () => setCatalogFor(r) },
        { key: "wc", label: t("admin.prod.menuWc"), icon: Gauge, onSelect: () => setWcFor(r) },
      ] : []}
    />
  );
  const slotHead = (s, n) => (
    <>
      <span aria-hidden className="inline-block w-2 h-2 rounded-full mr-2 align-middle" style={{ background: slotHue(s.factory_id, s.shift) }} />
      {slotLabel(s)}
      <span className="ml-2 font-normal tabular-nums" style={{ color: "var(--text-3)" }}>{n}</span>
    </>
  );
  const headCls = "px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide whitespace-nowrap";

  const ok = state.status === "ok" ? state.data : null;
  // An unrecognized file must never sit under a green verdict.
  const unrecognized = ok?.files?.filter((f) => !f.faza && !f.zaga) ?? [];
  const incomplete = !!ok && (unrecognized.length > 0 || !ok.zaga_orders || !ok.faza_operations);
  const nameOf = (id) => tl(afRows.find((r) => r.manager_id === id)?.name || "") || `#${id}`;

  const single = slots.length === 1;
  const COLS = { 2: "xl:grid-cols-2", 3: "xl:grid-cols-3" };
  const gridCls = single ? "grid grid-cols-1"
    : `grid gap-3 grid-cols-1 sm:grid-cols-2 ${COLS[slots.length] || "xl:grid-cols-4"}`;

  const modeOptions = useMemo(() => [
    { value: "both", label: t("admin.prod.modeBoth") },
    { value: "plan", label: t("admin.prod.stepPlan"), title: t("admin.prod.modePlan") },
    { value: "actual", label: t("admin.prod.stepFact"), title: t("admin.prod.modeActual") },
  ], [t]);

  const uploadCard = (
    <div className="rounded-2xl p-4 flex flex-col gap-3 min-w-0" style={CARD}>
      <div className="flex flex-wrap items-center gap-2">
        <SegmentedToggle value={mode} onChange={setMode} options={modeOptions} ariaLabel={t("admin.prod.mode")} />
        <StyledSelect
          value={fileType}
          onChange={setFileType}
          ariaLabel={t("admin.prod.fileType")}
          options={[
            { value: "auto", label: t("admin.prod.ftAuto") },
            { value: "faza", label: t("admin.prod.ftFaza") },
            { value: "zaga", label: t("admin.prod.ftZaga") },
          ]}
        />
        <div className="flex items-center gap-1 ml-auto min-w-0">
          {/* Who THIS file reaches — a count, amber when it reaches nobody or a
              «Qo'lda» brigadir whose typed figures it would replace. */}
          <Button size="lg" variant="secondary" icon={<Users size={14} />} onClick={() => setPickOpen(true)}
            aria-label={t("admin.prod.tgTitle")} title={inPicked.filter((r) => resolved.includes(r.manager_id))
              .map((r) => tl(r.name)).join(" · ")}>
            <span className="tabular-nums" style={resolved.length === 0 ? { color: "#a16207" } : undefined}>
              {resolved.length === 0 ? t("admin.prod.tgNone") : t("admin.prod.nBrig").replace("{n}", resolved.length)}
            </span>
            {targets !== null && <span style={{ color: "var(--text-3)" }}>· {t("admin.prod.tgPicked")}</span>}
            {manualPicked.length > 0 && uploadReplacesTyped(date) && (
              <span className="inline-flex items-center gap-1" style={{ color: "#a16207" }}
                title={t("admin.prod.tgManualWarn").replace("{n}", manualPicked.length)}>
                · <PencilLine size={12} /> {manualPicked.length}
              </span>
            )}
          </Button>
          {targets !== null && (
            <Button size="lg" variant="ghost" icon={<X size={14} />} onClick={() => setTargets(null)}
              aria-label={t("admin.prod.tgReset")} title={t("admin.prod.tgReset")} />
          )}
        </div>
      </div>

      <UploadDropzone
        disabled={resolved.length === 0}
        accept={{ "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"] }}
        // A manual type tags the WHOLE request, so it takes one file.
        multiple={fileType === "auto"}
        busy={state.status === "uploading"}
        onFiles={doUpload}
        onRejected={(r) => addRejections(r, t("admin.upload.onlyXlsx"))}
        hint={t("admin.prod.replaceWarn")}
        className="flex-1"
      />

      <FileStateList states={states} busy={state.status === "uploading"}
        onClear={() => { clear(); setState({ status: "idle" }); }} />

      {ok && (
        <div className="rounded-xl p-3 text-sm" style={incomplete ? WARN : { background: "var(--bg-inner)" }}>
          <div className="flex items-center gap-2 font-semibold" style={{ color: incomplete ? "#a16207" : "#22c55e" }}>
            {incomplete ? <AlertTriangle size={14} /> : <CheckCircle2 size={14} />}
            {/* The date is echoed back: a wrong day replaced must be noticed. */}
            {t("admin.prod.successHead").replace("{date}", fmtDay(state.date))
              .replace("{b}", ok.brigadirs).replace("{r}", ok.rows_written)}
          </div>
          <div className="text-xs mt-1" style={{ color: "var(--text-2)" }}>
            {t("admin.prod.successOps").replace("{n}", ok.faza_operations).replace("{m}", ok.zaga_orders)}
          </div>
          {/* A position belongs to the day its order is due: what of this file
              went to other days, and what this day took from earlier files. */}
          {ok.rows_other_days > 0 && (
            <div className="text-xs mt-2 leading-snug" style={{ color: "#a16207" }}>
              {t("admin.prod.rowsOtherDays").replace("{n}", ok.rows_other_days)
                .replace("{d}", (ok.other_days || []).map(fmtDay).join(", "))}
            </div>
          )}
          {ok.rows_taken_in > 0 && (
            <div className="text-xs mt-1 leading-snug" style={{ color: "var(--text-3)" }}>
              {t("admin.prod.rowsTakenIn").replace("{n}", ok.rows_taken_in)}
            </div>
          )}
          {(ok.empty_targets?.length ?? 0) > 0 && (
            <div className="text-xs mt-1 leading-snug" style={{ color: "#a16207" }}>
              {t("admin.prod.emptyTargets").replace("{n}", ok.empty_targets.length)
                .replace("{list}", ok.empty_targets.map(nameOf).join(", "))}
            </div>
          )}
          {incomplete && (
            <div className="text-xs mt-2 leading-snug" style={{ color: "#a16207" }}>{t("admin.prod.warnIncomplete")}</div>
          )}
          {ok.files?.map((f, i) => (
            <div key={i} className="text-xs mt-1 font-mono truncate" style={{ color: "var(--text-3)" }} title={f.file}>
              {f.file}:{" "}
              {f.faza ? t("admin.prod.fileFaza").replace("{n}", f.faza.operations)
                : f.zaga ? t("admin.prod.fileZaga").replace("{n}", f.zaga.orders)
                : t("admin.prod.fileUnknown")}
            </div>
          ))}
        </div>
      )}
      {state.status === "error" && (
        <div className="flex items-start gap-2 text-sm" style={{ color: "#ef4444" }}>
          <XCircle size={14} className="flex-shrink-0 mt-0.5" />
          <span className="break-words">{state.detail}</span>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <DayStepper value={date} onChange={setDate} max={null} />
      </div>

      {/* ── the shifts, and the file ── */}
      <div className={single ? "grid gap-4 lg:grid-cols-[minmax(260px,320px)_1fr] items-stretch" : "space-y-4"}>
        <section aria-label={t("admin.prod.slots")} className={gridCls}>
          {afLoading
            ? [...Array(2)].map((_, i) => <SkeletonBlock key={i} className="h-[196px] rounded-2xl" />)
            : slots.map((s) => {
              const k = slotKey(s.factory_id, s.shift);
              return (
                <SlotCard key={k} label={slotLabel(s)} hue={slotHue(s.factory_id, s.shift)}
                  rows={rowsOf(s)} runs={runs.filter((r) => slotKey(r.factory_id, r.shift) === k)}
                  selectable={slots.length > 1} selected={pickedKeys.has(k)} onToggle={() => toggleSlot(s)} />
              );
            })}
        </section>
        {uploadCard}
      </div>

      {/* ── the brigadirs: their switches, catalog and штатка ── */}
      {showTable && (
        <TableCard
          icon={Users}
          title={t("admin.prod.brTitle")}
          right={afRows.length > 0 ? (
            <span className="text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>
              {t("admin.prod.afCount").replace("{n}", autoOn).replace("{m}", editIds.length)}
            </span>
          ) : null}
          toolbar={editIds.length > 0 ? (
            <div className="flex items-center gap-2">
              <Button size="md" variant="secondary" disabled={setAutoFill.isPending || autoOn === editIds.length}
                onClick={() => setAutoFill.mutate({ ids: editIds, on: true })}>{t("admin.prod.afAllOn")}</Button>
              <Button size="md" variant="secondary" disabled={setAutoFill.isPending || autoOn === 0}
                onClick={() => setAutoFill.mutate({ ids: editIds, on: false })}>{t("admin.prod.afAllOff")}</Button>
            </div>
          ) : null}
          mobile={afLoading || afRows.length === 0 ? null : (
            <div>
              {slots.map((s) => {
                const rows = rowsOf(s);
                if (!rows.length) return null;
                return (
                  <div key={slotKey(s.factory_id, s.shift)}>
                    {slots.length > 1 && (
                      <div className={headCls} style={{ background: "var(--bg-inner)", color: "var(--text-2)" }}>
                        {slotHead(s, rows.length)}
                      </div>
                    )}
                    {rows.map((r) => (
                      <div key={r.manager_id} className="px-3 py-2.5 border-t" style={{ borderColor: "var(--border)" }}>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 min-w-0 text-sm font-semibold truncate" style={{ color: "var(--text-1)" }}>{tl(r.name)}</div>
                          {rowMenu(r)}
                        </div>
                        <div className="grid grid-cols-2 gap-2 mt-1.5">
                          <div className="min-w-0">
                            <div className="text-[11px] mb-1 truncate" style={{ color: "var(--text-3)" }}>{t("admin.prod.afMode")}</div>
                            {fillToggle(r, true)}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] mb-1 truncate" style={{ color: "var(--text-3)" }}>
                              {[t("admin.prod.sqTitle"), sapSince(r)].filter(Boolean).join(" · ")}
                            </div>
                            {planToggle(r, true)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
          footer={others.length > 0 ? (
            <div className="px-3 py-2">
              <Button size="md" variant="ghost" icon={<Plus size={14} />} onClick={() => setCatalogFor({})}>
                {t("admin.prod.catalogNew")}
              </Button>
            </div>
          ) : null}
        >
          <thead>
            <tr>
              <Th label={t("admin.prod.afBrigadir")} />
              <Th label={t("admin.prod.afMode")} align="right" />
              <Th label={t("admin.prod.sqTitle")} align="right" />
              <Th label="" align="right" />
            </tr>
          </thead>
          <tbody>
            {afLoading ? (
              [...Array(5)].map((_, i) => (
                <tr key={i}><td colSpan={4} className="px-3 py-2"><SkeletonBlock className="h-7 rounded" /></td></tr>
              ))
            ) : afRows.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-3 py-8 text-center text-xs" style={{ color: "var(--text-3)" }}>
                  {t("admin.prod.afEmpty")}
                </td>
              </tr>
            ) : slots.flatMap((s) => {
              const rows = rowsOf(s);
              if (!rows.length) return [];
              return [
                // A shift heads its run of rows only where there are several.
                slots.length > 1 && (
                  <tr key={`h${slotKey(s.factory_id, s.shift)}`}>
                    <td colSpan={4} className={headCls} style={{ background: "var(--bg-inner)", color: "var(--text-2)" }}>
                      {slotHead(s, rows.length)}
                    </td>
                  </tr>
                ),
                ...rows.map((r) => (
                  <tr key={r.manager_id}>
                    <td className="px-3 py-2 font-semibold max-w-[280px] truncate" style={{ color: "var(--text-1)" }} title={tl(r.name)}>
                      {tl(r.name)}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end">{fillToggle(r)}</div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex justify-end items-center gap-2 whitespace-nowrap">
                        {sapSince(r) && (
                          <span className="text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>{sapSince(r)}</span>
                        )}
                        {planToggle(r)}
                      </div>
                    </td>
                    <td className="px-2 py-2 text-right w-12">{rowMenu(r)}</td>
                  </tr>
                )),
              ].filter(Boolean);
            })}
          </tbody>
        </TableCard>
      )}

      <TargetsModal
        open={pickOpen}
        rows={inPicked}
        value={targets}
        onCancel={() => setPickOpen(false)}
        onApply={(v) => { setTargets(v); setPickOpen(false); }}
      />
      <CatalogModal open={catalogFor != null} unit={catalogFor?.manager_id != null ? catalogFor : null}
        others={others} onClose={() => setCatalogFor(null)} />
      <WorkCentersModal unit={wcFor} onClose={() => setWcFor(null)} />
      {askSap && (
        <ConfirmDialog
          title={t(askSap.on ? "admin.prod.sqOnTitle" : "admin.prod.sqOffTitle")}
          message={t(askSap.on ? "admin.prod.sqOnBody" : "admin.prod.sqOffBody").replace("{name}", tl(askSap.row.name))}
          confirmLabel={t(askSap.on ? "admin.prod.sqOnOk" : "admin.prod.sqOffOk")}
          loading={setSapQty.isPending}
          error={setSapQty.error ? (setSapQty.error?.response?.data?.detail || t("admin.saveFailed")) : null}
          onCancel={() => { setAskSap(null); setSapQty.reset(); }}
          onConfirm={() => setSapQty.mutate({ id: askSap.row.manager_id, on: askSap.on })}
        />
      )}
      {toast.node}
    </div>
  );
}
