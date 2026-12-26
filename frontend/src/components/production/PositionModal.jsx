// The product window of «Zagruzka fayli» · «Pozitsiyalar» (2026-12-23; the
// admins' first, every role's from 26 December 2026): everything about ONE line, so the table keeps the nine columns
// a day is typed and read by. The PRODUCT stands on the left (the catalog, a
// narrow column), its DAY on the right: ПЛАН − ФАКТ = what is left, each with
// SAP's own number under it, the workload, and a tile per container (capacity
// typed, the count the plan needs worked out). On a phone the day comes first.
// The operator picked this arrangement of three on 2026-12-24.
//
// It holds no rule of its own: what may be typed, what a save writes and which
// SAP switch or plan change is offered are the table's, handed in as props.
// Only what the user CHANGED is held here (`edits`), over the live row — so a
// refetch underneath never undoes typing, and a saved field reads the row again.
import { useEffect, useRef, useState } from "react";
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
function BigQty({ value, unit, onChange, readOnly, lock, bad, aria, title, inputRef }) {
  return (
    <label className="flex items-center gap-2 h-12 px-3 rounded-xl focus-within:!border-[var(--brand)]"
      title={title}
      style={{ ...box(bad), ...(readOnly ? { background: "transparent", borderStyle: "dashed" } : null) }}>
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
}) {
  const { t } = useLang();
  const [edits, setEdits] = useState({});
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
  const saveNext = async () => {
    if (!(await save())) return;
    toFact.current = true;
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
  const work = [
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
          {(note || dirty) && (
            <div className="flex items-center gap-3 min-w-0 text-[13px] max-md:w-full max-md:justify-between md:flex-1">
              {note ? <p role="alert" style={{ color: "var(--status-warn)" }}>{note}</p> : (
                <p className="min-w-0 truncate tabular-nums" title={changeText} style={{ color: "var(--text-2)" }}>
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
          {hasNext && (
            <Button variant="secondary" size="lg" className={`max-md:flex-auto max-md:!px-2.5 max-md:min-h-[44px] whitespace-nowrap ${dirty ? "" : "max-md:hidden"}`}
              disabled={!dirty || bad || saving} onClick={saveNext}>{t("production.pos.saveNext")}</Button>
          )}
          <Button size="lg" className="max-md:flex-auto max-md:!px-2.5 max-md:min-h-[44px]" icon={<Save size={14} />} loading={saving}
            disabled={!dirty || bad} onClick={save}>{t("production.save")}</Button>
        </div>
      )}
    >
      <div className="grid flex-1 md:grid-cols-[256px_minmax(0,1fr)]">
        <section className="min-w-0 px-5 py-5 border-t md:border-t-0 md:border-r max-md:order-2"
          style={{ background: "var(--bg-inner)", borderColor: "var(--border)" }}>
          <PartHead title={t("production.pos.catalog")} />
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
          </div>
          {catalogNote && <p className="mt-3.5 text-xs leading-relaxed" style={muted}>{catalogNote}</p>}
        </section>

        <div className="min-w-0 px-5 md:px-6 pt-4 pb-5">
          <section aria-label={t("production.pos.day")}>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-x-3.5 gap-y-3">
              <DayCol label={t("production.pos.plan")} aside={source} below={(planBelow || change) && <>{planBelow}{change}</>}>
                <BigQty value={can.plan ? shown("plan") : plan == null ? "" : fmt(plan, 2)} unit={unit} readOnly={!can.plan || saving}
                  lock={row.sap_locked} title={planTitle} bad={badKey("plan")} aria={t("production.pos.plan")} onChange={set("plan")} />
              </DayCol>
              <DayCol label={t("production.pos.fact")} below={sapLine(fact, sap.fact, false)}>
                <BigQty inputRef={factRef} value={can.fact ? shown("fact") : fact == null ? "" : fmt(fact, 2)} unit={unit}
                  readOnly={!can.fact || saving} bad={badKey("fact")} aria={t("production.pos.fact")} onChange={set("fact")} />
              </DayCol>
              <DayCol label={t(left < 0 ? "production.pos.over" : "production.pos.left")}
                below={left === 0 && plan > 0 ? t("production.pos.met") : null}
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

            <dl className="grid grid-cols-3 sm:grid-cols-5 gap-2.5 mt-4 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
              {work.map(([label, v, dec, u]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-xs" style={muted}>{label}</dt>
                  <dd className="mt-0.5 text-[15px] font-semibold tabular-nums whitespace-nowrap"
                    style={v == null ? { color: "var(--text-4)" } : undefined}>
                    {fmt(v, dec)}{v != null && u && <span className="text-xs font-normal" style={muted}> {u}</span>}
                  </dd>
                </div>
              ))}
            </dl>
          </section>

          {containers.length > 0 && (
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
        </div>
      </div>

      <ConfirmDialog open={asking} title={t("ui.modal.discardTitle")} message={t("ui.modal.discardMsg")}
        confirmLabel={t("ui.modal.discardConfirm")} cancelLabel={t("ui.modal.discardKeep")}
        onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); onClose(); }} />
    </Modal>
  );
}
