// The product window of «Zagruzka fayli» · «Pozitsiyalar» (2026-12-23, ADMINS
// ONLY for now): everything about ONE line, so the table keeps the nine columns
// a day is typed and read by. Three parts — the day (ПЛАН / ФАКТ against SAP's
// own numbers, and the workload they make), the containers (a capacity and the
// count the plan needs, five rows for what were ten columns) and the catalog.
//
// It holds no rule of its own: what may be typed, what a save writes and which
// SAP switch or plan change is offered are the table's, handed in as props.
// Only what the user CHANGED is held here (`edits`), over the live row — so a
// refetch underneath never undoes typing, and a saved field reads the row again.
import { useState } from "react";
import { Archive, ChevronLeft, ChevronRight, Lock, Save, Trash2 } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import Field from "../ui/FormField";
import StyledSelect from "../ui/StyledSelect";
import ActionMenu from "../ui/ActionMenu";
import ConfirmDialog from "../ui/ConfirmDialog";
import GroupBadge from "../ui/GroupBadge";
import { Meter } from "../ui/Meter";
import { useLang } from "../../context/LangContext";
import { wcGroupLabel } from "../../utils/wcGroup";
import { vypColor, vypTone } from "../../utils/statusBands";
import { diffOf, pctText } from "./planRequestUtil";

// A typed number: null = blank, undefined = not a number (the field turns red
// and the save stays shut — a value is never guessed).
const read = (v) => {
  const s = String(v ?? "").replace(/\s/g, "").replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};
const NUMERIC = new Set(["plan", "fact", "labor_time"]);
const isNum = (k) => NUMERIC.has(k) || k.startsWith("cap_");
const asText = (v) => (v == null ? "" : String(v));

const box = (bad) => ({
  background: "var(--bg-inner)", color: "var(--text-1)",
  borderWidth: 1, borderStyle: "solid", borderColor: bad ? "var(--status-bad)" : "var(--border-md)",
});
const inputCls = "w-full min-w-0 rounded-xl px-3 py-2 text-sm max-md:text-base max-md:min-h-[44px] outline-none "
  + "focus:!border-[var(--brand)] disabled:opacity-60";

function PartHead({ title, note }) {
  return (
    <div className="flex items-baseline justify-between gap-3 mb-3">
      <h3 className="text-sm font-semibold" style={{ color: "var(--text-1)" }}>{title}</h3>
      {note && <span className="text-xs text-right" style={{ color: "var(--text-3)" }}>{note}</span>}
    </div>
  );
}

// One of the two big figures: typed, or read-only with a lock.
function BigQty({ value, unit, onChange, readOnly, lock, bad, aria, title }) {
  return (
    <label className="flex items-center gap-2 h-12 px-3 rounded-xl focus-within:!border-[var(--brand)]"
      title={title}
      style={{ ...box(bad), ...(readOnly ? { background: "transparent", borderStyle: "dashed" } : null) }}>
      {readOnly
        ? <span className="flex-1 min-w-0 truncate text-[22px] font-semibold tabular-nums">{value === "" ? "—" : value}</span>
        : <input value={value} inputMode="decimal" placeholder="—" aria-label={aria} aria-invalid={bad || undefined}
            onChange={(e) => onChange(e.target.value)}
            className="flex-1 w-full min-w-0 bg-transparent outline-none text-[22px] font-semibold tabular-nums" />}
      {unit && <span className="text-[13px] flex-shrink-0" style={{ color: "var(--text-3)" }}>{unit}</span>}
      {lock && <Lock size={14} aria-hidden="true" className="flex-shrink-0" style={{ color: "var(--text-3)" }} />}
    </label>
  );
}

/**
 * row / seed      the live row, and its fields as this form shows them
 * containers      [{ key: "cap_yellow", label }]
 * countOf(plan, capacity) → containers needed; fmt(value, decimals)
 * can             { plan, fact, caps, catalog } — what this viewer may write
 * sap             { reached, plan, fact } — the file's numbers for this line
 * source, change  nodes: the «SAP · Qo'lda» switch and the plan-change button
 * chip, dayLabel, catalogNote, planTitle
 * moveWc(draft, wc) → draft: the letter rule a Команда change follows
 * wcOptsFor(wc), groupOptsFor(wc), uomOpts [{value,label}], uomLabel(value)
 * at, count, onStep(±1)   the place in the list on screen
 * onSave(draft, changedKeys) → Promise<bool>; onArchive, onDelete, onClose
 */
export default function PositionModal({
  row, seed, containers, countOf, fmt, can, sap, source, change, chip, dayLabel, catalogNote, planTitle,
  moveWc, wcOptsFor, groupOptsFor, uomOpts, uomLabel, at, count, onStep, onSave, onArchive, onDelete, onClose,
}) {
  const { t } = useLang();
  const [edits, setEdits] = useState({});
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");

  // Typing on a field the server has just closed (the plan switched to SAP) is
  // dropped: it can no longer be saved.
  const may = (k) => (k === "plan" ? can.plan : k === "fact" ? can.fact : k.startsWith("cap_") ? can.caps : can.catalog);
  const d = { ...seed, ...Object.fromEntries(Object.entries(edits).filter(([k]) => may(k))) };
  const same = (k) => (isNum(k) ? read(d[k]) === read(seed[k]) : asText(d[k]).trim() === asText(seed[k]).trim());
  const changed = Object.keys(edits).filter((k) => k in seed && may(k) && !same(k));
  const dirty = changed.length > 0;
  // A blank ПЛАН, ФАКТ or capacity is an answer («not stated»); a line that has
  // a Трудоемкость or a name cannot lose it here, and one with neither a code
  // nor a name would be nobody.
  const badKey = (k) => (isNum(k) && read(d[k]) === undefined)
    || (k === "labor_time" && read(d[k]) === null && read(seed[k]) !== null)
    || (k === "name" && !d.name.trim() && (!!seed.name.trim() || !d.sap_code.trim()))
    || (k === "sap_code" && !d.sap_code.trim() && !d.name.trim());
  const bad = changed.some(badKey);

  const set = (k) => (v) => {
    setNote("");
    setEdits((e) => (k === "work_center" ? { ...e, ...moveWc({ ...seed, ...e }, v) }
      : k === "wc_group" ? { ...e, wc_group: v, group_picked: true }
      : { ...e, [k]: v }));
  };
  const close = () => { if (saving) return; if (dirty) setAsking(true); else onClose(); };
  const step = (by) => {
    if (dirty) { setNote(t("production.pos.saveFirst")); return; }
    setEdits({});   // a value typed and put back is no change — it stays behind
    onStep(by);
  };
  const save = async () => {
    setSaving(true);
    setNote("");
    const numbers = Object.fromEntries(changed.filter(isNum).map((k) => [k, read(d[k])]));
    const ok = await onSave({ ...d, ...numbers }, changed);
    setSaving(false);
    // A refusal keeps everything typed; what did land already equals the row.
    if (ok) setEdits({});
  };

  // ── the day's figures, following what is typed ──
  const plan = read(d.plan) ?? null, fact = read(d.fact) ?? null, labor = read(d.labor_time) ?? null;
  const minutes = (q, stored, kept) => (kept ? stored : q == null || !labor ? null : (q * labor) / 60);
  const untouched = same("labor_time");
  const total = minutes(plan, row.total_labor, untouched && same("plan"));
  const actual = minutes(fact, row.actual_labor, untouched && same("fact"));
  // The table's own «Bajarish %» (`rowVyp`), so the two never round apart.
  const vyp = total > 0 ? (actual ?? 0) / total : null;
  const vypText = vyp == null ? "—" : `${(vyp * 100).toFixed(0)}%`;
  // The line's share of the unit: the unit's own total moves with this line.
  const unitTotal = row.pareto > 0 && row.total_labor ? row.total_labor / row.pareto : null;
  const whole = unitTotal == null ? null : unitTotal - (row.total_labor ?? 0) + (total ?? 0);
  const share = whole > 0 && total != null ? total / whole : null;
  const unit = d.uom ? uomLabel(d.uom) : "";
  const min = t("production.pos.min");
  const work = [
    [t("production.pos.people"), row.people, 1, ""],
    [t("production.col.totalLabor"), total, 1, min],
    [t("production.col.actualLabor"), actual, 1, min],
    [t("production.pos.perPerson"), total != null && row.people ? total / row.people : null, 1, min],
    [t("production.col.pareto"), share == null ? null : share * 100, 1, "%"],
  ];

  const sapText = (v) => (v == null ? "—" : `${fmt(v, 2)}${unit ? ` ${unit}` : ""}`);
  // ПЛАН / ФАКТ − SAP's number, a blank side counted as 0 (the table's rule).
  const gapOf = (own, file) => {
    if (!sap.reached || !row.sap_code || (own == null && file == null)) {
      return <span style={{ color: "var(--text-4)" }}>—</span>;
    }
    const gap = (own ?? 0) - (file ?? 0);
    if (Math.abs(gap) < 1e-6) return <span style={{ color: "var(--text-3)" }}>{t("production.pos.same")}</span>;
    const p = diffOf(file, own ?? 0);
    return (
      <span style={{ color: "var(--status-bad)" }}>
        {gap > 0 ? "+" : "−"}{fmt(Math.abs(gap), 2)}{unit ? ` ${unit}` : ""}{p == null ? "" : ` · ${pctText(p)}`}
      </span>
    );
  };

  const text = (k, extra = {}) => (
    <input value={d[k]} disabled={!can.catalog || saving} aria-invalid={badKey(k) || undefined}
      onChange={(e) => set(k)(e.target.value)} className={inputCls} style={box(badKey(k))} {...extra} />
  );
  const letters = groupOptsFor(d.work_center);
  const muted = { color: "var(--text-3)" };

  return (
    <Modal
      onClose={close}
      dirty={false}
      dismissable={!saving}
      maxWidth="max-w-4xl"
      title={<span className="text-base md:text-lg leading-snug">{row.name || row.sap_code || "—"}</span>}
      subtitle={(
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {row.sap_code && <span className="font-mono">{row.sap_code}</span>}
          {row.op && <span>{t("production.col.op")} {row.op}</span>}
          {chip}
        </span>
      )}
      headerRight={(
        <>
          {at >= 0 && count > 1 && (
            <span className="flex items-center text-xs tabular-nums whitespace-nowrap" style={muted}>
              <Button variant="ghost" size="lg" className="!px-2" disabled={at < 1 || saving} aria-label={t("production.pos.prev")}
                title={t("production.pos.prev")} icon={<ChevronLeft size={16} />} onClick={() => step(-1)} />
              {at + 1} / {count}
              <Button variant="ghost" size="lg" className="!px-2" disabled={at > count - 2 || saving} aria-label={t("production.pos.next")}
                title={t("production.pos.next")} icon={<ChevronRight size={16} />} onClick={() => step(1)} />
            </span>
          )}
          {can.catalog && (
            <ActionMenu label={row.name || row.sap_code || ""} zIndex={90} items={[
              { key: "archive", label: t("production.archiveRow"), icon: Archive, onSelect: onArchive },
              { key: "delete", label: t("production.deleteRow"), icon: Trash2, tone: "danger", onSelect: onDelete },
            ]} />
          )}
        </>
      )}
      bodyClassName="px-5 py-5"
      footer={(
        <>
          {note && <p role="alert" className="mr-auto self-center text-[13px]" style={{ color: "var(--status-warn)" }}>{note}</p>}
          <Button variant="secondary" size="lg" disabled={saving} onClick={close}>{t("production.planReq.close")}</Button>
          <Button size="lg" icon={<Save size={14} />} loading={saving} disabled={!dirty || bad} onClick={save}>
            {t("production.save")}
          </Button>
        </>
      )}
    >
      <div className="grid gap-x-7 gap-y-6 md:grid-cols-[minmax(0,1fr)_316px]">
        <section className="min-w-0">
          <PartHead title={t("production.pos.day")} note={dayLabel} />
          <div className="grid grid-cols-[78px_minmax(0,1fr)_minmax(0,1fr)] sm:grid-cols-[104px_minmax(0,1fr)_minmax(0,1fr)] gap-x-3 gap-y-2 items-center text-sm">
            <span />
            <span className="text-xs" style={muted}>{t("production.pos.plan")}</span>
            <span className="text-xs" style={muted}>{t("production.pos.fact")}</span>

            <span style={{ color: "var(--text-2)" }}>{t("production.pos.counted")}</span>
            <BigQty value={can.plan ? d.plan : plan == null ? "" : fmt(plan, 2)} unit={unit} readOnly={!can.plan || saving}
              lock={row.sap_locked} title={planTitle} bad={badKey("plan")} aria={t("production.pos.plan")} onChange={set("plan")} />
            <BigQty value={can.fact ? d.fact : fact == null ? "" : fmt(fact, 2)} unit={unit} readOnly={!can.fact || saving}
              bad={badKey("fact")} aria={t("production.pos.fact")} onChange={set("fact")} />

            <span style={{ color: "var(--text-2)" }}>{t("production.pos.sapFile")}</span>
            <span className="px-3 tabular-nums" style={{ color: "var(--text-2)" }}>{sapText(sap.plan)}</span>
            <span className="px-3 tabular-nums" style={{ color: "var(--text-2)" }}>{sapText(sap.fact)}</span>

            <span style={{ color: "var(--text-2)" }}>{t("production.pos.diff")}</span>
            <span className="px-3 text-[13px] tabular-nums">{gapOf(plan, sap.plan)}</span>
            <span className="px-3 text-[13px] tabular-nums">{gapOf(fact, sap.fact)}</span>
          </div>

          <div className="flex items-center gap-3 mt-3.5 text-sm">
            <span style={{ color: "var(--text-2)" }}>{t("production.pos.done")}</span>
            <div className="flex-1 min-w-0">
              <Meter value={vyp == null ? null : Math.round(vyp * 100)} color={vyp == null ? undefined : vypColor(vyp)} height={8}
                label={`${t("production.pos.done")}: ${vypText}`} />
            </div>
            <b className="text-[15px] tabular-nums min-w-[44px] text-right"
              style={{ color: vyp == null ? "var(--text-4)" : `var(--status-${vypTone(vyp) || "none"}, var(--text-3))` }}>
              {vypText}
            </b>
          </div>

          {(source || change) && (
            <div className="flex flex-wrap items-center gap-2.5 mt-3.5 text-sm">
              {source && <span style={{ color: "var(--text-2)" }}>{t("production.pos.source")}</span>}
              {source}
              {change && <span className="sm:ml-auto">{change}</span>}
            </div>
          )}

          <dl className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 mt-4 pt-3.5" style={{ borderTop: "1px solid var(--border)" }}>
            {work.map(([label, v, dec, u]) => (
              <div key={label} className="min-w-0">
                <dt className="text-xs" style={muted}>{label}</dt>
                <dd className="mt-0.5 text-[15px] font-semibold tabular-nums whitespace-nowrap">
                  {fmt(v, dec)}{v != null && u && <span className="text-xs font-normal" style={muted}> {u}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="min-w-0 max-md:pt-5 max-md:border-t" style={{ borderColor: "var(--border)" }}>
          <PartHead title={t("production.pos.boxes")}
            note={t("production.pos.perBox").replace("{u}", unit || t("production.pos.unit"))} />
          <div className="grid grid-cols-[minmax(0,1fr)_84px_52px] gap-x-2.5 gap-y-1.5 items-center">
            <span className="text-xs" style={muted}>{t("production.pos.boxType")}</span>
            <span className="text-xs text-right" style={muted}>{t("production.pos.boxCap")}</span>
            <span className="text-xs text-right" style={muted}>{t("production.pos.boxNeed")}</span>
            {containers.map((c) => {
              const n = read(d[c.key]) ? countOf(plan, read(d[c.key])) : null;
              return (
                <label key={c.key} className="contents">
                  <span className="text-[13px] leading-tight" style={{ color: "var(--text-2)" }}>{c.label}</span>
                  <input value={d[c.key]} inputMode="decimal" placeholder="—" disabled={!can.caps || saving}
                    aria-invalid={badKey(c.key) || undefined} onChange={(e) => set(c.key)(e.target.value)}
                    className={`${inputCls} text-right tabular-nums`} style={box(badKey(c.key))} />
                  <span className="text-right text-[15px] font-semibold tabular-nums"
                    style={{ color: n == null ? "var(--text-4)" : "var(--text-1)" }}>{n == null ? "—" : fmt(n, 0)}</span>
                </label>
              );
            })}
          </div>
        </section>

        <section className="min-w-0 md:col-span-2 pt-5" style={{ borderTop: "1px solid var(--border)" }}>
          <PartHead title={t("production.pos.catalog")} note={catalogNote} />
          <div className="grid grid-cols-2 md:grid-cols-12 gap-3">
            <div className="col-span-2 md:col-span-8">
              <Field label={t("production.col.name")}>{text("name", { "aria-label": t("production.col.name") })}</Field>
            </div>
            <div className="col-span-2 md:col-span-4">
              <Field label={t("production.col.sapCode")}>
                {text("sap_code", { "aria-label": t("production.col.sapCode"), placeholder: t("production.pos.codeOptional") })}
              </Field>
            </div>
            <div className="md:col-span-3">
              <Field label={t("production.col.wc")}>
                <StyledSelect value={d.work_center} onChange={set("work_center")} searchable disabled={!can.catalog || saving}
                  options={wcOptsFor(d.work_center)} ariaLabel={t("production.col.wc")} />
              </Field>
            </div>
            <div className="md:col-span-3">
              <Field label={t("production.col.group")}>
                <StyledSelect value={d.wc_group} onChange={set("wc_group")} disabled={!can.catalog || saving || !letters.length}
                  ariaLabel={t("production.col.group")}
                  options={[{ value: "", label: "—" }, ...letters.map(({ group, code }) => ({
                    value: group,
                    title: code ? wcGroupLabel(code, group) : group,
                    label: (
                      <span className="inline-flex items-center gap-1.5">
                        <GroupBadge group={group} />
                        {code ? <span className="font-mono">{code}</span>
                          : <span style={{ color: "var(--text-4)" }}>{t("production.group.noCell")}</span>}
                      </span>
                    ),
                  }))]} />
              </Field>
            </div>
            <div className="md:col-span-2">
              <Field label={t("production.col.op")}>{text("op", { "aria-label": t("production.col.op") })}</Field>
            </div>
            <div className="md:col-span-2">
              <Field label={t("production.col.uom")}>
                <StyledSelect value={d.uom} onChange={set("uom")} disabled={!can.catalog || saving}
                  ariaLabel={t("production.uom.label")} options={uomOpts} />
              </Field>
            </div>
            <div className="col-span-2 md:col-span-2">
              <Field label={t("production.pos.laborPer").replace("{u}", unit || t("production.pos.unit"))}>
                {text("labor_time", { inputMode: "decimal", "aria-label": t("production.col.laborHint") })}
              </Field>
            </div>
          </div>
        </section>
      </div>

      <ConfirmDialog open={asking} title={t("ui.modal.discardTitle")} message={t("ui.modal.discardMsg")}
        confirmLabel={t("ui.modal.discardConfirm")} cancelLabel={t("ui.modal.discardKeep")}
        onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); onClose(); }} />
    </Modal>
  );
}
