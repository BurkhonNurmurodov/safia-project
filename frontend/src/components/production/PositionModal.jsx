// The product window of «Zagruzka fayli» · «Pozitsiyalar» (2026-12-23; the
// admins' first, every role's from 26 December 2026): everything about ONE line, so the table keeps the nine columns
// a day is typed and read by. The PRODUCT stands on the left (the catalog, a
// narrow column), its DAY on the right: ПЛАН − ФАКТ = what is left, each with
// SAP's own number under it, the workload, and a tile per container (capacity
// typed, the count the plan needs worked out). On a phone the day comes first.
// The operator picked this arrangement of three on 2026-12-24.
//
// «Today first» (`fresh`, 2026-12-28 — the admins' alone for now) reads the same
// window calmer: the catalog is a SUMMARY until «Tahrirlash» opens its fields
// (the capacities with them), the SAP switch sits under the plan it answers
// for, the containers the plan needs are one sentence, a figure that cannot be
// typed is plain text instead of an empty box, a closed day with nothing on the
// line says so in words, and «Saqlash va keyingisi» is the main button.
//
// It holds no rule of its own: what may be typed, what a save writes and which
// SAP switch or plan change is offered are the table's, handed in as props.
// Only what the user CHANGED is held here (`edits`), over the live row — so a
// refetch underneath never undoes typing, and a saved field reads the row again.
import { useEffect, useRef, useState } from "react";
import { Archive, Check, ChevronLeft, ChevronRight, Lock, Pencil, Save, Trash2 } from "lucide-react";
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

// A typed number: null = blank, undefined = not a number (the field turns red
// and the save stays shut — a value is never guessed).
const read = (v) => {
  const s = String(v ?? "").replace(/\s/g, "").replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};
const CARD = "var(--bg-card)";
const NUMERIC = new Set(["plan", "fact", "labor_time"]);
const isNum = (k) => NUMERIC.has(k) || k.startsWith("cap_");
const asText = (v) => (v == null ? "" : String(v));
// A stored number is written the way every figure here is printed — «0,5».
const comma = (v) => asText(v).replace(".", ",");

const box = (bad, bg = "var(--bg-inner)") => ({
  background: bg, color: "var(--text-1)",
  borderWidth: 1, borderStyle: "solid", borderColor: bad ? "var(--status-bad)" : "var(--border-md)",
});
const inputCls = "w-full min-w-0 rounded-xl px-3 py-2 text-sm max-md:text-base max-md:min-h-[44px] outline-none "
  + "focus:!border-[var(--brand)] disabled:opacity-60";

const pickCls = "!bg-[var(--bg-card)] !rounded-xl px-2.5 py-2 text-sm max-md:text-base max-md:min-h-[44px]";

function PartHead({ title, note }) {
  return (
    <div className="flex items-baseline justify-between gap-3 mb-3">
      <h3 className="text-sm font-semibold" style={{ color: "var(--text-1)" }}>{title}</h3>
      {note && <span className="text-xs text-right" style={{ color: "var(--text-3)" }}>{note}</span>}
    </div>
  );
}

// One of the two typed figures of the day; read-only with a lock where the plan
// is SAP's.
function BigQty({ value, unit, onChange, readOnly, lock, bad, aria, title, inputRef, plain }) {
  return (
    <label className={`flex items-center gap-2 h-12 rounded-xl focus-within:!border-[var(--brand)] ${readOnly && plain ? "" : "px-3"}`}
      title={title}
      style={{ ...box(bad), ...(!readOnly ? null : plain
        // «today first»: a figure nobody can type here is read, not boxed
        ? { background: "transparent", borderColor: "transparent", color: value === "" ? "var(--text-4)" : "var(--text-1)" }
        : { background: "transparent", borderStyle: "dashed" }) }}>
      {readOnly
        ? <span className="flex-1 min-w-0 truncate text-[22px] font-semibold tabular-nums">{value === "" ? "—" : value}</span>
        : <input ref={inputRef} value={value} inputMode="decimal" placeholder="—" aria-label={aria} aria-invalid={bad || undefined}
            onChange={(e) => onChange(e.target.value)}
            className="flex-1 w-full min-w-0 bg-transparent outline-none text-[22px] font-semibold tabular-nums" />}
      {unit && <span className="text-[13px] flex-shrink-0" style={{ color: "var(--text-3)" }}>{unit}</span>}
      {lock && <Lock size={14} aria-hidden="true" className="flex-shrink-0" style={{ color: "var(--text-3)" }} />}
    </label>
  );
}

// A figure of the day under its label; the label's line is as tall as the
// source switch that sits on one of them, so the three figures share a line.
function DayCol({ label, aside, children, below, className = "" }) {
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="flex items-center justify-between gap-2 min-h-[30px] mb-1.5">
        <span className="text-[13px]" style={{ color: "var(--text-2)" }}>{label}</span>
        {aside}
      </div>
      {children}
      {below && <div className="mt-1.5 text-[13px] tabular-nums space-y-1.5" style={{ color: "var(--text-3)" }}>{below}</div>}
    </div>
  );
}

/**
 * row / seed      the live row, and its fields as this form shows them
 * containers      [{ key: "cap_yellow", label }]
 * countOf(plan, capacity) → containers needed; fmt(value, decimals)
 * can             { plan, fact, caps, catalog, sap, uom } — what this viewer may
 *                 write; `sap` the SAP code and `uom` the unit are given to
 *                 people who hold nothing else of the catalog
 * showUom         false hides the unit from a role that is not shown it
 *                 (containers: [] does the same for the containers)
 * sap             { reached, plan, fact } — the file's numbers for this line
 * source, change  nodes: the «SAP · Qo'lda» switch and the plan-change button
 * chip, dayLabel, catalogNote, planTitle
 * moveWc(draft, wc) → draft: the letter rule a Команда change follows
 * wcOptsFor(wc), groupOptsFor(wc), uomOpts [{value,label}], uomLabel(value)
 * at, count, onStep(±1)   the place in the list on screen
 * onSave(draft, changedKeys) → Promise<bool>; onArchive, onDelete, onClose
 *
 * «Saqlash va keyingisi» saves, steps to the next row and puts the cursor in its
 * ФАКТ — a list of facts is typed without leaving the window.
 */
export default function PositionModal({
  row, seed, containers, countOf, fmt, can, sap, source, change, chip, dayLabel, catalogNote, planTitle,
  moveWc, wcOptsFor, groupOptsFor, uomOpts, uomLabel, showUom = true, at, count, onStep, onSave, onArchive, onDelete, onClose,
  fresh = false, closed = false,
}) {
  const { t } = useLang();
  const [edits, setEdits] = useState({});
  const [editing, setEditing] = useState(false);   // «today first»: the catalog's fields are open
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const factRef = useRef(null);
  const toFact = useRef(false);
  useEffect(() => {
    if (!toFact.current) return;
    toFact.current = false;
    factRef.current?.focus();
    factRef.current?.select();
  }, [row.id]);

  // Typing on a field the server has just closed (the plan switched to SAP) is
  // dropped: it can no longer be saved.
  const may = (k) => (k === "plan" ? can.plan : k === "fact" ? can.fact : k.startsWith("cap_") ? can.caps
    : k === "sap_code" ? can.sap : k === "uom" ? can.uom : can.catalog);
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
    setEditing(false);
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
    return ok;
  };
  const hasNext = at >= 0 && at < count - 1;
  const [nexting, setNexting] = useState(false);
  const saveNext = async () => {
    setNexting(true);
    const ok = await save();
    setNexting(false);
    if (!ok) return;
    toFact.current = true;
    setEditing(false);
    onStep(1);
  };

  // ── the day's figures, following what is typed ──
  const plan = read(d.plan) ?? null, fact = read(d.fact) ?? null, labor = read(d.labor_time) ?? null;
  const minutes = (q, stored, kept) => (kept ? stored : q == null || !labor ? null : (q * labor) / 60);
  const untouched = same("labor_time");
  const total = plan == null ? null : minutes(plan, row.total_labor, untouched && same("plan"));
  const actual = fact == null ? null : minutes(fact, row.actual_labor, untouched && same("fact"));
  // The table's own «Bajarish %» (`rowVyp`), so the two never round apart — but
  // a fact nobody has typed yet is said in words, never judged as a red 0%.
  const vyp = fact != null && total > 0 ? (actual ?? 0) / total : null;
  const vypText = vyp != null ? `${(vyp * 100).toFixed(0)}%`
    : plan == null ? t("production.pos.noPlan")
    : fact == null ? t("production.pos.noFact")
    : !labor ? t("production.pos.noLabor") : "—";
  const left = plan == null ? null : Math.round((plan - (fact ?? 0)) * 1000) / 1000;
  // The line's share of the unit: the unit's own total moves with this line.
  const unitTotal = row.pareto > 0 && row.total_labor ? row.total_labor / row.pareto : null;
  const whole = unitTotal == null ? null : unitTotal - (row.total_labor ?? 0) + (total ?? 0);
  const share = whole > 0 && total != null ? total / whole : null;
  const unit = showUom && d.uom ? uomLabel(d.uom) : "";
  const min = t("production.pos.min");
  // «today first» names each figure in full and drops the per-person one.
  const work = fresh ? [
    [t("production.pos.f.people"), row.people, 1, ""],
    [t("production.pos.f.planned"), total, 1, min],
    [t("production.pos.f.done"), actual, 1, min],
    [t("production.pos.f.share"), share == null ? null : share * 100, 1, "%"],
  ] : [
    [t("production.pos.people"), row.people, 1, ""],
    [t("production.col.totalLabor"), total, 1, min],
    [t("production.col.actualLabor"), actual, 1, min],
    [t("production.pos.perPerson"), total != null && row.people ? total / row.people : null, 1, min],
    [t("production.col.pareto"), share == null ? null : share * 100, 1, "%"],
  ];

  // SAP's own number under ours, with the difference when there is one — SAP −
  // ours, the sign the table and the phone cards print (`sapGap`); a blank
  // side counts as 0 (the table's rule), and a fact not typed yet is no
  // difference — it is not there to compare.
  const sapLine = (own, file, typed = true) => {
    if (!sap.reached || !row.sap_code || (own == null && file == null)) return null;
    const gap = Math.round(((file ?? 0) - (own ?? 0)) * 1000) / 1000;
    if (own != null && file != null && gap === 0) return <div>{t("production.pos.same")}</div>;
    return (
      <div>
        SAP: {fmt(file, 2)}
        {gap !== 0 && (own != null || typed) && (
          <span style={{ color: "var(--status-bad)" }}> ({gap > 0 ? "+" : "−"}{fmt(Math.abs(gap), 2)})</span>
        )}
      </div>
    );
  };
  const planSap = sapLine(plan, sap.plan);
  // A plan that IS the file's says so by its lock and its switch.
  const planBelow = (!row.sap_locked || plan !== sap.plan) ? planSap : null;

  // What a save would write, in words: the first change whole, the rest counted.
  const names = {
    plan: t("production.pos.plan"), fact: t("production.pos.fact"), name: t("production.col.name"),
    sap_code: t("production.col.sapCode"), work_center: t("production.col.wc"), wc_group: t("production.col.group"),
    op: t("production.col.op"), uom: t("production.col.uom"), labor_time: t("production.col.labor"),
    ...Object.fromEntries(containers.map((c) => [c.key, c.label])),
  };
  const said = (k, v) => (asText(v).trim() === "" ? "—" : k === "uom" ? uomLabel(v)
    : isNum(k) && read(v) !== undefined ? fmt(read(v), 3) : asText(v).trim());
  const first = changed[0];
  const changeText = first ? `${names[first]}: ${said(first, seed[first])} → ${said(first, d[first])}` : "";
  // A stored number until it is typed over.
  const shown = (k) => (edits[k] == null || !may(k) ? comma(seed[k]) : edits[k]);

  const text = (k, extra = {}) => (
    <input value={isNum(k) ? shown(k) : d[k]} disabled={!may(k) || saving} aria-invalid={badKey(k) || undefined}
      onChange={(e) => set(k)(e.target.value)} className={inputCls} style={box(badKey(k), CARD)} {...extra} />
  );
  const letters = groupOptsFor(d.work_center);
  const muted = { color: "var(--text-3)" };

  // ── «today first» ──
  // The catalog reads as a summary until its fields are asked for; a field
  // holding something that cannot be saved keeps them open.
  const canCat = can.catalog || can.sap || can.uom || can.caps;
  const catKeys = changed.filter((k) => k !== "plan" && k !== "fact");
  const catOpen = !fresh || editing || catKeys.some(badKey);
  const perUnit = unit || t("production.pos.unit");
  const caps = containers.map((c) => ({ ...c, cap: read(d[c.key]) })).filter((c) => c.cap > 0);
  // A closed day with nothing on the line — no plan, no fact, no number of SAP's.
  const emptyClosed = fresh && closed && plan == null && fact == null && sap.plan == null && sap.fact == null;
  const catLine = (label, value) => (
    <div className="flex items-baseline justify-between gap-3 min-w-0">
      <dt className="flex-shrink-0" style={muted}>{label}</dt>
      <dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere]" style={{ color: "var(--text-1)" }}>{value}</dd>
    </div>
  );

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
          {row.op && <span className="max-md:hidden">{t("production.col.op")} {row.op}</span>}
          {chip}
          <span className="tabular-nums">{dayLabel}</span>
          {fresh && closed && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-medium"
              style={{ background: "var(--bg-inner)", color: "var(--text-2)", border: "1px solid var(--border)" }}>
              <Lock size={11} aria-hidden="true" />{t("production.pos.closedDay")}
            </span>
          )}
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
      bodyClassName="flex flex-col"
      footer={(
        <div className="flex flex-wrap items-center justify-end gap-2 w-full min-w-0">
          {/* «today first»: a closed day with nothing on the line says why Save is shut */}
          {emptyClosed && !note && !dirty && (
            <p className="min-w-0 text-[13px] max-md:w-full md:flex-1" style={muted}>{t("production.pos.nothingToSave")}</p>
          )}
          {(note || dirty) && (
            <div className="flex items-center gap-3 min-w-0 text-[13px] max-md:w-full max-md:justify-between md:flex-1">
              {note ? <p role="alert" style={{ color: "var(--status-warn)" }}>{note}</p> : (
                <p className="min-w-0 truncate tabular-nums" title={changeText} style={{ color: "var(--text-2)" }}>
                  {fresh && <span style={muted}>{t("production.pos.willSave")}: </span>}
                  {changeText}{changed.length > 1 ? ` ${t("production.pos.more").replace("{n}", changed.length - 1)}` : ""}
                </p>
              )}
              <button type="button" disabled={saving} onClick={() => { setEdits({}); setNote(""); }}
                className="relative flex-shrink-0 font-medium hover:underline underline-offset-4 after:absolute after:-inset-3 after:content-['']"
                style={{ color: "var(--brand-text)" }}>{t("production.pos.undo")}</button>
            </div>
          )}
          {/* below md two buttons fit: with something to save, closing is the ✕'s */}
          <Button variant="secondary" size="lg" className={`max-md:flex-1 max-md:min-h-[44px] ${dirty && hasNext ? "max-md:hidden" : ""}`}
            disabled={saving} onClick={close}>{t("production.planReq.close")}</Button>
          {hasNext && !fresh && (
            <Button variant="secondary" size="lg" className={`max-md:flex-auto max-md:!px-2.5 max-md:min-h-[44px] whitespace-nowrap ${dirty ? "" : "max-md:hidden"}`}
              disabled={!dirty || bad || saving} onClick={saveNext}>{t("production.pos.saveNext")}</Button>
          )}
          {/* «today first»: with a next line, saving and moving on is the main
              button — a list of facts is typed in one run; Save alone stays beside it */}
          <Button size="lg" variant={fresh && hasNext ? "secondary" : undefined}
            className="max-md:flex-auto max-md:!px-2.5 max-md:min-h-[44px]"
            icon={fresh && hasNext ? undefined : <Save size={14} />} loading={fresh ? saving && !nexting : saving}
            disabled={!dirty || bad || (fresh && saving && nexting)} onClick={save}>{t("production.save")}</Button>
          {hasNext && fresh && (
            <Button size="lg" className={`max-md:flex-auto max-md:!px-2.5 max-md:min-h-[44px] whitespace-nowrap ${dirty ? "" : "max-md:hidden"}`}
              icon={<Save size={14} />} loading={saving && nexting}
              disabled={!dirty || bad || (saving && !nexting)} onClick={saveNext}>{t("production.pos.saveNext")}</Button>
          )}
        </div>
      )}
    >
      <div className="grid flex-1 md:grid-cols-[256px_minmax(0,1fr)]">
        <section className="min-w-0 px-5 py-5 border-t md:border-t-0 md:border-r max-md:order-2"
          style={{ background: "var(--bg-inner)", borderColor: "var(--border)" }}>
          <PartHead title={t("production.pos.catalog")} note={fresh && canCat && !catKeys.some(badKey) && (
            <Button variant="ghost" size="sm" disabled={saving} onClick={() => setEditing((v) => !v)}
              icon={editing ? <Check size={12} /> : <Pencil size={12} />}>
              {t(editing ? "production.pos.editDone" : "production.pos.edit")}
            </Button>
          )} />
          {!catOpen ? (
            <dl className="space-y-2.5 text-[13px]">
              {catLine(t("production.col.wc"), d.work_center
                ? <span className="inline-flex items-center gap-1.5"><span className="font-mono">{d.work_center}</span>{d.wc_group && <GroupBadge group={d.wc_group} />}</span>
                : "—")}
              {catLine(t("production.col.op"), asText(d.op).trim() || "—")}
              {showUom && catLine(t("production.col.uom"), d.uom ? uomLabel(d.uom) : "—")}
              {catLine(t("production.pos.laborPer").replace("{u}", perUnit), labor == null ? "—" : fmt(labor, 2))}
              {containers.length > 0 && (caps.length === 0
                ? catLine(t("production.pos.boxes"), "—")
                : caps.map((c) => <div key={c.key}>{catLine(c.label, `${fmt(c.cap, 2)}${unit ? ` ${unit}` : ""}`)}</div>))}
            </dl>
          ) : (
          <div className="grid grid-cols-2 gap-x-2.5 gap-y-3">
            <div className="col-span-2">
              <Field label={t("production.col.name")}>
                {/* a name is one line of text on two rows: Enter would put a break in it */}
                <textarea rows={2} value={d.name} disabled={!can.catalog || saving} aria-label={t("production.col.name")}
                  aria-invalid={badKey("name") || undefined} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
                  onChange={(e) => set("name")(e.target.value.replace(/\s*\n\s*/g, " "))}
                  className={`${inputCls} block resize-none leading-snug`} style={box(badKey("name"), CARD)} />
              </Field>
            </div>
            <div className="col-span-2">
              <Field label={t("production.col.sapCode")}>
                {text("sap_code", { "aria-label": t("production.col.sapCode"), placeholder: t("production.pos.codeOptional") })}
              </Field>
            </div>
            <Field label={t("production.col.wc")}>
              <StyledSelect value={d.work_center} onChange={set("work_center")} searchable disabled={!can.catalog || saving}
                triggerClassName={pickCls}
                options={wcOptsFor(d.work_center)} ariaLabel={t("production.col.wc")} />
            </Field>
            <Field label={t("production.col.group")}>
              <StyledSelect value={d.wc_group} onChange={set("wc_group")} disabled={!can.catalog || saving || !letters.length}
                triggerClassName={pickCls} ariaLabel={t("production.col.group")}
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
            <Field label={t("production.col.op")}>{text("op", { "aria-label": t("production.col.op") })}</Field>
            {showUom && (
              <Field label={t("production.col.uom")}>
                <StyledSelect value={d.uom} onChange={set("uom")} disabled={!can.uom || saving}
                  triggerClassName={pickCls}
                  ariaLabel={t("production.uom.label")} options={uomOpts} />
              </Field>
            )}
            <div className="col-span-2">
              <Field label={t("production.pos.laborPer").replace("{u}", unit || t("production.pos.unit"))}>
                {text("labor_time", { inputMode: "decimal", "aria-label": t("production.col.laborHint") })}
              </Field>
            </div>
            {/* «today first»: a container's capacity is the catalog's, so it is
                typed here — the day's column only says how many the plan needs */}
            {fresh && containers.length > 0 && (
              <div className="col-span-2 pt-3 space-y-2" style={{ borderTop: "1px solid var(--border)" }}>
                <p className="text-xs" style={muted}>{t("production.pos.boxes")} · {t("production.pos.perBox").replace("{u}", perUnit)}</p>
                {containers.map((c) => (
                  <label key={c.key} className="flex items-center gap-2.5">
                    <span className="flex-1 min-w-0 text-[13px] leading-tight [overflow-wrap:anywhere]" style={{ color: "var(--text-2)" }}>{c.label}</span>
                    <input value={shown(c.key)} inputMode="decimal" placeholder="—" disabled={!can.caps || saving}
                      aria-label={`${c.label} — ${t("production.pos.boxCap")}`} aria-invalid={badKey(c.key) || undefined}
                      onChange={(e) => set(c.key)(e.target.value)}
                      className={`${inputCls} !w-24 text-right tabular-nums`} style={box(badKey(c.key), CARD)} />
                  </label>
                ))}
              </div>
            )}
          </div>
          )}
          {catalogNote && <p className="mt-3.5 text-xs leading-relaxed" style={muted}>{catalogNote}</p>}
        </section>

        <div className="min-w-0 px-5 md:px-6 pt-4 pb-5">
          {emptyClosed ? (
          // «today first»: nothing was recorded and nothing can be — one
          // sentence instead of three empty boxes and a row of dashes
          <section aria-label={t("production.pos.day")} className="max-w-md py-4 md:py-8">
            <h3 className="text-base font-semibold leading-snug" style={{ color: "var(--text-1)" }}>
              {t("production.pos.emptyDay.title").replace("{d}", dayLabel)}
            </h3>
            <p className="mt-2 text-sm leading-relaxed" style={{ color: "var(--text-2)" }}>{t("production.pos.emptyDay.text")}</p>
            {row.people != null && row.work_center && (
              <p className="mt-2 text-sm leading-relaxed" style={muted}>
                {t("production.pos.emptyDay.people").replace("{n}", fmt(row.people, 1)).replace("{wc}", row.work_center)}
              </p>
            )}
          </section>
          ) : (<>
          <section aria-label={t("production.pos.day")}>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-x-3.5 gap-y-3">
              {/* «today first»: the switch stands UNDER the plan it answers for */}
              <DayCol label={t("production.pos.plan")} aside={fresh ? null : source}
                below={(planBelow || change || (fresh && source)) && <>{planBelow}{fresh && source && <div>{source}</div>}{change}</>}>
                <BigQty value={can.plan ? shown("plan") : plan == null ? "" : fmt(plan, 2)} unit={unit} readOnly={!can.plan || saving}
                  plain={fresh && !can.plan}
                  lock={row.sap_locked} title={planTitle} bad={badKey("plan")} aria={t("production.pos.plan")} onChange={set("plan")} />
              </DayCol>
              <DayCol label={t("production.pos.fact")} below={sapLine(fact, sap.fact, false)}>
                <BigQty inputRef={factRef} value={can.fact ? shown("fact") : fact == null ? "" : fmt(fact, 2)} unit={unit}
                  plain={fresh && !can.fact}
                  readOnly={!can.fact || saving} bad={badKey("fact")} aria={t("production.pos.fact")} onChange={set("fact")} />
              </DayCol>
              <DayCol label={t(left < 0 ? "production.pos.over" : "production.pos.left")}
                below={left === 0 && plan > 0 ? t("production.pos.met")
                  : fresh && plan != null ? t("production.pos.ofPlan").replace("{n}", fmt(plan, 2)) : null}
                className="max-md:col-span-2 max-md:flex max-md:items-baseline max-md:gap-3">
                <div className="md:h-12 md:pt-2.5 flex items-baseline gap-1.5 whitespace-nowrap" aria-live="polite">
                  <span className="text-[30px] leading-none font-semibold tracking-tight tabular-nums"
                    style={{ color: left == null ? "var(--text-4)" : "var(--text-1)" }}>
                    {left == null ? "—" : fmt(Math.abs(left), 2)}
                  </span>
                  {left != null && unit && <span className="text-sm" style={muted}>{unit}</span>}
                </div>
              </DayCol>
            </div>

            <div className="flex items-center gap-3 mt-3 text-sm">
              <span style={{ color: "var(--text-2)" }}>{t("production.pos.done")}</span>
              <div className="flex-1 min-w-0">
                <Meter value={vyp == null ? null : Math.round(vyp * 100)} color={vyp == null ? undefined : vypColor(vyp)} height={8}
                  label={`${t("production.pos.done")}: ${vypText}`} />
              </div>
              {vyp == null ? <span className="text-[13px]" style={muted}>{vypText}</span> : (
                <b className="text-[15px] tabular-nums min-w-[44px] text-right"
                  style={{ color: `var(--status-${vypTone(vyp) || "none"}, var(--text-3))` }}>{vypText}</b>
              )}
            </div>

            <dl className={`grid ${fresh ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3 sm:grid-cols-5"} gap-2.5 mt-4 pt-4`} style={{ borderTop: "1px solid var(--border)" }}>
              {work.map(([label, v, dec, u]) => (
                // «today first»: a full label on two lines must not push its figure below the others
                <div key={label} className={`min-w-0 ${fresh ? "flex flex-col" : ""}`}>
                  <dt className="text-xs" style={muted}>{label}</dt>
                  <dd className={`${fresh ? "mt-auto pt-0.5" : "mt-0.5"} text-[15px] font-semibold tabular-nums whitespace-nowrap`}
                    style={v == null ? { color: "var(--text-4)" } : undefined}>
                    {fmt(v, dec)}{v != null && u && <span className="text-xs font-normal" style={muted}> {u}</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {/* «today first»: what the plan needs, as one sentence */}
          {fresh && containers.length > 0 && (
            <p className="mt-4 pt-4 text-[13px] leading-relaxed" style={{ borderTop: "1px solid var(--border)", color: "var(--text-2)" }}>
              <span style={muted}>{t("production.pos.boxesFor")}: </span>
              {caps.length === 0 ? <span style={muted}>{t("production.pos.boxesNone")}</span>
                : plan == null ? <span style={muted}>—</span>
                : caps.map((c, i) => (
                  <span key={c.key}>
                    {i > 0 && <span style={muted}> · </span>}
                    <b className="tabular-nums" style={{ color: "var(--text-1)" }}>{fmt(countOf(plan, c.cap), 0)} {t("production.pos.pcs")}</b>
                    {" "}{c.label}
                    <span style={muted}> ({t("production.pos.boxEach").replace("{n}", fmt(c.cap, 2)).replace("{u}", perUnit)})</span>
                  </span>
                ))}
            </p>
          )}
          {!fresh && containers.length > 0 && (
          <section className="mt-4 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
            <PartHead title={t("production.pos.boxes")}
              note={t("production.pos.perBox").replace("{u}", unit || t("production.pos.unit"))} />
            {/* a tile per container; the ones this product uses are lit */}
            <div className="grid md:grid-cols-5 gap-2 md:gap-1.5">
              {containers.map((c) => {
                const cap = read(d[c.key]);
                const used = cap > 0 || badKey(c.key);
                const n = cap ? countOf(plan, cap) : null;
                return (
                  <label key={c.key}
                    className="min-w-0 rounded-xl border p-2.5 md:px-2 flex items-center md:items-stretch md:flex-col gap-2.5"
                    style={{ background: used ? "var(--bg-inner)" : "transparent", borderColor: used ? "var(--border-md)" : "var(--border)" }}>
                    <span className="flex-1 min-w-0 text-[13px] md:text-[11.5px] md:tracking-tight md:min-h-[3rem] leading-tight [overflow-wrap:anywhere]"
                      style={{ color: used ? "var(--text-1)" : "var(--text-3)" }}>{c.label}</span>
                    <input value={shown(c.key)} inputMode="decimal" placeholder="—" disabled={!can.caps || saving}
                      aria-label={`${c.label} — ${t("production.pos.boxCap")}`} title={t("production.pos.boxCap")}
                      aria-invalid={badKey(c.key) || undefined} onChange={(e) => set(c.key)(e.target.value)}
                      className={`${inputCls} max-md:!w-24 md:!px-2.5 md:!py-1.5 text-right tabular-nums`}
                      style={box(badKey(c.key), used ? CARD : "var(--bg-inner)")} />
                    <span className="max-md:w-14 max-md:text-right md:text-left text-lg leading-tight font-semibold tabular-nums whitespace-nowrap"
                      title={t("production.pos.boxNeed")} style={{ color: n == null ? "var(--text-4)" : "var(--text-1)" }}>
                      {n == null ? "—" : <>{fmt(n, 0)} <span className="text-xs font-normal" style={muted}>{t("production.pos.pcs")}</span></>}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>
          )}
          </>)}
        </div>
      </div>

      <ConfirmDialog open={asking} title={t("ui.modal.discardTitle")} message={t("ui.modal.discardMsg")}
        confirmLabel={t("ui.modal.discardConfirm")} cancelLabel={t("ui.modal.discardKeep")}
        onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); onClose(); }} />
    </Modal>
  );
}
