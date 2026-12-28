// «Uskunalar» — the machine's window (2026-12-28): a click on a row of the
// register opens everything about ONE machine, laid out like the product window
// of «Zagruzka fayli» (`PositionModal`) — the machine itself on the left (a
// narrow column: both names, serial, INV code, condition, department), who
// answers for it on the right (its cell with today's brigadir and leader, then
// each shift's responsible person and round windows), ‹ n / N › over the rows
// the table lists and a ⋮ of the row's own actions.
//
// It is also THE form (the same day, the operator's «Edit in place»): there is
// no other dialog a machine is added or changed in. «Tahrirlash» turns each
// value into its field where it stands — a value that cannot be typed (a linked
// cell's brigadir, leader and bo'lim) stays as it reads — and the footer saves:
// «Saqlash», or «Saqlash va keyingisi» to go down a list of machines without
// leaving the form. An Automation Specialist's edit opens the round times
// alone; a NEW machine is this window with no row behind it.
//
// Three TABS since the same day (the operator: «History and Accepted Photos
// should be also visible and editable in there. Make it tabs»): «Ma'lumotlar»
// is everything above; «Tarix» is what was changed on this machine
// (EquipmentMachineHistory — a record, read); «Qabul qilingan rasmlar» is its
// two setup sets, replaced where they stand (EquipmentPhotos — for whoever sets
// machines up). The strip sits under the title and never scrolls; the body is
// ONE height on every tab, so a switch moves nothing; ‹ › keep the tab. A NEW
// machine has no tabs.
//
// Every field is shown whatever the columns picker hides, each as the table
// prints it. Only what the user CHANGED is held (`draft`, tied to its machine),
// over the live row — so a refetch underneath never undoes typing. Leaving with
// a draft asks first; ‹ ›, the tabs and the ⋮ wait for it to be saved or cancelled.
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Clock, Pencil, Save, Trash2 } from "lucide-react";
import Modal from "../components/ui/Modal";
import Button from "../components/ui/Button";
import ActionMenu from "../components/ui/ActionMenu";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import FormField from "../components/ui/FormField";
import StyledSelect from "../components/ui/StyledSelect";
import SegmentedToggle from "../components/ui/SegmentedToggle";
import { SkeletonBlock } from "../components/ui/Skeleton";
import CellLink from "../components/ui/CellLink";
import ProfileAvatar from "../components/ui/ProfileAvatar";
import { PersonLink } from "../components/people/peopleUtil";
import { useLang } from "../context/LangContext";
import { useTranslit } from "../utils/transliterate";
import { nameCase } from "../utils/personName";
import api from "../utils/api";
import { lazyWithReload } from "../utils/lazyPage";
import { fill } from "./equipmentText";
import { EMPTY, FIELD_KEYS, GRADES, CODE_SPLIT } from "./equipmentFields";
import { RoundTimesFields } from "./equipmentClean/RoundTimes";
import { joinTimes, splitTimes } from "./equipmentClean/roundWindows";
import EquipmentMachineHistory from "./EquipmentMachineHistory";

// the photos tab brings the camera and the photo tiles: its own chunk, fetched when first opened
const EquipmentPhotos = lazyWithReload(() => import("./EquipmentPhotos"));

const muted = { color: "var(--text-3)" };
const faint = { color: "var(--text-4)" };
const CARD = "var(--bg-card)";
const NONE = {};
const MORE = "__more__";       // the «more matches» line of the person picker
const TYPED = "__typed__";     // a «Mas'ul shaxs» typed by hand before the picker
const MAX = { name_real: 200, name_doc: 200, serial: 100, inv_code: 50, department: 120, brigadir: 120, leader: 120 };
const workPlace = (w) => [w?.job, w?.code || w?.unit].filter(Boolean).join(" · ");
// The server folds whitespace the same way, so a space added and nothing else is no change.
const norm = (v) => String(v ?? "").trim().replace(/\s+/g, " ");
// The product window's field skin: the tinted column's fields sit on the card's colour.
const box = (bg = "var(--bg-inner)") => ({ background: bg, color: "var(--text-1)", borderWidth: 1, borderStyle: "solid", borderColor: "var(--border-md)" });
const inputCls = "w-full min-w-0 rounded-xl px-3 py-2 text-sm max-md:text-base max-md:min-h-[44px] outline-none "
  + "focus:!border-[var(--brand)] disabled:opacity-60";
const pickCls = "px-3 py-2 text-sm max-md:text-base max-md:min-h-[44px]";

// A label over what it names — the right column's figures.
function Col({ label, children }) {
  return (
    <div className="min-w-0">
      <div className="text-[13px] mb-1.5" style={{ color: "var(--text-2)" }}>{label}</div>
      {children}
    </div>
  );
}

// One person on a line of their own: the avatar, then the WHOLE name (the table
// shortens it for room; here there is room), a link to their «Xodim kartasi».
function Person({ name, shown, profileKey, photoVer, employeeId, code, note }) {
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <ProfileAvatar name={shown} colorKey={name} profileKey={profileKey || undefined}
        photoVer={profileKey ? photoVer : undefined} size={28} />
      <span className="min-w-0 text-sm font-medium leading-snug [overflow-wrap:anywhere]" style={{ color: "var(--text-1)" }}>
        <PersonLink employeeId={employeeId || undefined} name={name} code={code}>{shown}</PersonLink>
        {note && <span className="block text-xs font-normal" style={muted}>{note}</span>}
      </span>
    </div>
  );
}

/**
 * row            the live row of the register; null = a NEW machine
 * initial        the fields a new machine starts with ({ department }) — a stable reference
 * editing, onEditing(bool)   is the window a form now — the page holds it, since
 *                a row's ⋮ «Tahrirlash» and «Uskuna qo'shish» open it as one
 * T, ET          the page's words and «Uskunalar tozaligi»'s (shifts, «Standart»)
 * dept           the department as the column prints it (the cell's bo'lim first)
 * brigadirs, leaders   [{name, key, vid}] — the linked cell's people, else the typed names
 * vers           profile photo versions, by profile key
 * roundDefaults  { "1": "08:10-08:20, …", "2": … } — the windows a machine with none follows
 * timesOnly      the viewer changes round times and nothing else
 * canSetup       the viewer takes a machine's setup photos — the «Qabul qilingan rasmlar» tab is theirs
 * toast          (message, tone) — the photo form's notices
 * cells          every active cell's code — the «Mas'ul yacheyka» picker
 * typedDepts     the typed departments — suggestions for a row with no bo'lim
 * at, count, onStep(±1)   the place among the rows the table lists
 * onSave(body, { next }) → Promise<{ ok, times?: { shift, code } }> — never rejects
 * onDelete, onClose
 */
export default function EquipmentDetails({
  row, initial, editing, onEditing, T, ET, dept, brigadirs = [], leaders = [], vers, roundDefaults, timesOnly, canSetup,
  cells = [], typedDepts = [], at, count, onStep, onSave, onDelete, onClose, toast,
}) {
  const { t } = useLang();
  const { tl } = useTranslit();
  const isNew = !row;
  const rid = row ? row.id : "new";
  const r = row || EMPTY;
  const name = isNew ? T.newTitle : r.name_real || r.name_doc || `#${r.id}`;
  const dash = <span style={faint}>—</span>;

  // ── the draft: what was changed, over the live row, for THIS machine ──
  const seed = useMemo(() => ({ ...EMPTY, ...(row ? Object.fromEntries(FIELD_KEYS.map((k) => [k, row[k] ?? ""])) : initial) }), [row, initial]);
  const [draft, setDraft] = useState({ of: rid, edits: NONE, gen: 0 });
  const edits = draft.of === rid ? draft.edits : NONE;
  const [saving, setSaving] = useState(null);       // "save" | "next"
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const [timesErr, setTimesErr] = useState(null);   // { shift, code }
  const busy = !!saving;
  const put = (patch) => {
    setNote("");
    setDraft((s) => ({ of: rid, gen: s.gen, edits: { ...(s.of === rid ? s.edits : NONE), ...patch } }));
  };
  // `gen` re-seats the people pickers, which keep the person they were opened with
  const reset = () => { setDraft((s) => ({ of: rid, edits: NONE, gen: s.gen + 1 })); setTimesErr(null); setNote(""); };

  const d = { ...seed, ...Object.fromEntries(FIELD_KEYS.filter((k) => k in edits).map((k) => [k, edits[k]])) };
  const pairs = (s) => edits[`_t${s}`] || splitTimes(seed[`times${s}`]);
  const ed = editing && !timesOnly;                 // every field; else the round times alone
  const changed = [
    ...FIELD_KEYS.filter((k) => !k.startsWith("times") && norm(d[k]) !== norm(seed[k])),
    // a value typed and put back is no change
    ...[1, 2].filter((s) => edits[`_t${s}`] && joinTimes(edits[`_t${s}`]) !== joinTimes(splitTimes(seed[`times${s}`]))).map((s) => `times${s}`),
  ];
  const dirty = editing && changed.length > 0;
  const nameMissing = ed && !norm(d.name_real) && !norm(d.name_doc);
  const canSave = dirty && !nameMissing;
  const hasNext = !isNew && at >= 0 && at < count - 1;

  // A linked row's brigadir, leader and bo'lim are its cell's — read, never
  // typed — while «Mas'ul yacheyka» stands as it is stored.
  const linked = !!row?.cells?.length;
  const liveCell = linked && norm(d.cell_code) === norm(seed.cell_code);
  const liveDept = liveCell && !!row.cell_bolims?.length;
  const codes = String(r.cell_code || "").split(CODE_SPLIT).filter(Boolean);
  const picked = String(d.cell_code || "").split(CODE_SPLIT).filter(Boolean);

  const save = async (next) => {
    const body = Object.fromEntries(FIELD_KEYS.map((k) => [k, d[k]]));
    for (const s of [1, 2]) {
      // a shift's windows half filled never leave the form; the server judges the rest
      const v = joinTimes(pairs(s));
      if (v == null) { setTimesErr({ shift: s, code: "times_count" }); return; }
      body[`times${s}`] = v;
    }
    setSaving(next ? "next" : "save");
    setNote("");
    let res;
    try { res = await onSave(body, { next }); } finally { setSaving(null); }
    // A refusal keeps everything typed; what did land already equals the row.
    if (res?.ok) reset();
    else if (res?.times) setTimesErr(res.times);
  };
  // ── the tabs: «Ma'lumotlar» · «Tarix» · «Qabul qilingan rasmlar» ──
  const [tab, setTab] = useState("details");
  const view = isNew || (tab === "photos" && !canSetup) ? "details" : tab;
  // The photos panel stays mounted behind the other tabs once it was opened on
  // THIS machine — frames already taken survive a look at «Tarix» — and is a
  // new panel for every machine, so no frame ever follows ‹ › to another one.
  const [photosOf, setPhotosOf] = useState(null);
  if (view === "photos" && photosOf !== rid) setPhotosOf(rid);
  const go = (v) => {
    if (v === view || busy) return;
    // the form's buttons live on «Ma'lumotlar»: a draft is saved or cancelled before leaving it
    if (dirty) { setNote(t("production.pos.saveFirst")); return; }
    setTimesErr(null);
    setNote("");
    setTab(v);
  };
  // every tab opens at its top: the body is one scroller, whatever it shows
  const rootRef = useRef(null);
  useLayoutEffect(() => { const box = rootRef.current?.parentElement; if (box) box.scrollTop = 0; }, [view]);

  const close = () => { if (busy) return; if (dirty) setAsking(true); else onClose(); };
  // «Bekor qilish» is asked for by name: it drops the draft and hands the mode
  // back — the page closes a window that was opened as a form.
  const cancel = () => { reset(); onEditing(false); };
  // ‹ › leave this machine: a draft is saved or cancelled first.
  const settled = (go) => () => { if (dirty) setNote(t("production.pos.saveFirst")); else { setTimesErr(null); go(); } };

  // The footer's buttons change with the mode, so focus follows: into the first
  // field where a keyboard is at hand (on a phone that would raise it over the
  // form), and back onto «Tahrirlash» when the form closes.
  const firstRef = useRef(null);
  const editRef = useRef(null);
  const was = useRef(editing);
  useEffect(() => {
    if (editing && !was.current) {
      if (window.matchMedia?.("(pointer: fine)").matches) (firstRef.current || document.getElementById("eq-t1-0-a"))?.focus();
    } else if (!editing && was.current) editRef.current?.focus();
    was.current = editing;
  }, [editing]);

  // ── read: the values as the table prints them ──
  const line = (label, value, cls = "") => (
    <div className={`min-w-0 ${cls}`}>
      <dt className="text-xs" style={muted}>{label}</dt>
      <dd className="mt-0.5 text-[13px] font-medium leading-snug [overflow-wrap:anywhere]" style={{ color: "var(--text-1)" }}>
        {value || dash}
      </dd>
    </div>
  );
  const letter = r.status ? (
    <span className="inline-block rounded-md px-2 py-0.5 text-xs font-semibold uppercase"
      style={{ background: CARD, border: "1px solid var(--border)", color: "var(--text-1)" }}
      title={fill(T.grade, { g: r.status.toUpperCase() })}>{r.status}</span>
  ) : null;
  const people = (list) => (list.length
    ? <div className="space-y-2">{list.map((p, i) => (
        <Person key={`${i}:${p.key || p.name}`} name={p.name} shown={tl(p.name)} profileKey={p.key}
          photoVer={p.key ? vers?.[p.key] : undefined} employeeId={p.vid} code={r.cells?.[0]?.code || codes[0]} />
      ))}</div>
    : <div className="h-7 flex items-center text-sm">{dash}</div>);

  // ── write: the same places, as fields ──
  const text = (k, bg, extra = {}) => (
    <input value={d[k]} disabled={busy} maxLength={MAX[k]} onChange={(e) => put({ [k]: e.target.value })}
      className={inputCls} style={box(bg)} {...extra} />
  );
  // a name is one line of text on three rows: Enter would put a break in it
  const area = (k, extra = {}) => (
    <textarea rows={3} value={d[k]} disabled={busy} maxLength={MAX[k]}
      onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
      onChange={(e) => put({ [k]: e.target.value.replace(/\s*\n\s*/g, " ") })}
      className={`${inputCls} block resize-none leading-snug`} style={box(CARD)} {...extra} />
  );

  // One shift: who answers for the machine on it, and its three round windows —
  // the machine's own, else the default ones, said to be the default. The person
  // and the windows stand side by side where the window is wide, so the six
  // clock fields of the form have the room the reading list leaves.
  const shift = (s) => {
    const k = s === 1 ? "responsible" : "responsible2", idk = `${k}_id`;
    const who = r[k], id = r[idk];
    const own = seed[`times${s}`];
    const windows = splitTimes(own || roundDefaults?.[s] || "").filter(([a, b]) => a && b);
    return (
      // below md the frame gives its width to the six clock fields: a rule parts the shifts
      <div key={s} className={`min-w-0 md:rounded-xl md:border md:p-3.5 ${s > 1 ? "max-md:border-t max-md:pt-4" : ""}`}
        style={{ borderColor: "var(--border)" }}>
        <h4 className="text-[13px] font-semibold mb-3" style={{ color: "var(--text-1)" }}>{s === 1 ? ET.tm.s1 : ET.tm.s2}</h4>
        <div className="grid lg:grid-cols-[minmax(0,1fr)_300px] gap-x-5 gap-y-3.5">
          {ed ? (
            <ResponsibleField key={`${rid}:${draft.gen}:${s}`} T={T} label={T.colResp} keys={[idk, k]}
              id={d[idk]} name={d[k]} disabled={busy} onPick={put} />
          ) : (
            <div className="min-w-0">
              <div className="flex items-center min-h-[22px] mb-1.5 text-xs" style={muted}>{T.colResp}</div>
              <div className="min-h-9 flex items-center text-sm">
                {who
                  // a picked person carries the directory's shouted name — read in title case
                  ? <Person name={who} shown={id ? nameCase(tl(who)) : who} employeeId={id} note={id ? null : T.respTyped} />
                  : <span style={muted}>{T.dNoPerson}</span>}
              </div>
            </div>
          )}
          {editing ? (
            <FormField label={T.colTimes} alignTop
              error={timesErr?.shift === s ? ET.tm.err[timesErr.code] || ET.tm.err.other : null}>
              <RoundTimesFields T={ET} idPrefix={`eq-t${s}`} inherit={roundDefaults?.[s] || ""} value={pairs(s)}
                onChange={(v) => { setTimesErr(null); put({ [`_t${s}`]: v }); }} />
            </FormField>
          ) : (
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-h-[22px] mb-1.5">
                <span className="text-xs" style={muted}>{T.colTimes}</span>
                {!own && windows.length > 0 && (
                  <span className="rounded px-1.5 py-px text-[11px] font-medium"
                    style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}>{ET.tm.std}</span>
                )}
              </div>
              {windows.length
                // the three rounds in their order, one a line — the width never decides how they wrap
                ? <ol className="space-y-1 text-sm tabular-nums">
                    {windows.map(([a, b], i) => (
                      <li key={i} className="flex items-baseline gap-2.5 whitespace-nowrap">
                        <span className="w-3 text-xs" style={muted}>{i + 1}</span>
                        <span className="font-medium" style={{ color: "var(--text-1)" }}>{a}–{b}</span>
                      </li>
                    ))}
                  </ol>
                : <div className="text-sm">{dash}</div>}
            </div>
          )}
        </div>
      </div>
    );
  };

  const footBtn = "max-md:flex-1 max-md:min-h-[44px]";
  // A shift's refused times are said under its own fields — which may be below
  // the fold (shift 2 on a laptop, both on a phone) — so the footer, always in
  // view, says it too: a Save that changed nothing on screen reads as broken.
  const said = note || (timesErr ? fill(T.timesErr, { s: timesErr.shift, e: ET.tm.err[timesErr.code] || ET.tm.err.other }) : "");
  return (
    <Modal
      onClose={close}
      dirty={false}
      dismissable={!busy}
      maxWidth="max-w-4xl"
      title={<span className="text-base md:text-lg leading-snug">{name}</span>}
      subtitle={isNew ? undefined : (
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {r.inv_code && <span className="tabular-nums whitespace-nowrap">INV {r.inv_code}</span>}
          {letter}
          {/* below md the header keeps to two lines — the department stands in the column under it */}
          {dept && <span className="min-w-0 max-md:hidden">{dept}</span>}
        </span>
      )}
      headerRight={isNew ? null : (
        <>
          {at >= 0 && count > 1 && (
            <span className="flex items-center text-xs tabular-nums whitespace-nowrap" style={muted}>
              <Button variant="ghost" size="lg" className="!px-2" disabled={at < 1 || busy} aria-label={T.dPrev} title={T.dPrev}
                icon={<ChevronLeft size={16} />} onClick={settled(() => onStep(-1))} />
              {at + 1} / {count}
              <Button variant="ghost" size="lg" className="!px-2" disabled={at > count - 2 || busy} aria-label={T.dNext} title={T.dNext}
                icon={<ChevronRight size={16} />} onClick={settled(() => onStep(1))} />
            </span>
          )}
          {/* «Tarix» and the photos are tabs; what is left is the one action that removes the machine */}
          {!timesOnly && (
            <ActionMenu label={fill(T.actions, { name })} zIndex={90} items={[
              { key: "del", label: T.del, icon: Trash2, tone: "danger", onSelect: onDelete },
            ]} />
          )}
        </>
      )}
      subHeader={isNew ? null : (
        <SegmentedToggle asTabs value={view} onChange={go} ariaLabel={T.tabsLabel}
          options={[["details", T.tabInfo], ["history", T.history], canSetup && ["photos", ET.st.photos]].filter(Boolean)} />
      )}
      // ONE height on every tab and in both modes — a switch, «Tahrirlash» or a
      // short history never moves the strip or the footer under the pointer. A
      // phone's sheet stands at its full height; a short screen shrinks the body.
      bodyClassName="flex flex-col md:h-[640px] max-md:h-[100dvh]"
      footer={(
        <div className="flex flex-wrap items-center justify-end gap-2 w-full min-w-0">
          {said && <p role="alert" className="min-w-0 text-[13px] max-md:w-full md:flex-1" style={{ color: note ? "var(--status-warn)" : "var(--status-bad)" }}>{said}</p>}
          {view !== "details" ? (
            // «Tarix» is read and a photo set is sent by its own form: nothing here to save
            <Button variant="secondary" size="lg" className={footBtn} onClick={close}>{T.hClose}</Button>
          ) : !editing ? (
            <>
              <Button variant="secondary" size="lg" className={footBtn} onClick={close}>{T.hClose}</Button>
              <Button ref={editRef} size="lg" className={footBtn} onClick={() => onEditing(true)}
                icon={timesOnly ? <Clock size={14} /> : <Pencil size={14} />}>{timesOnly ? T.colTimes : T.edit}</Button>
            </>
          ) : (
            <>
              <Button variant="secondary" size="lg" className={footBtn} disabled={busy} onClick={cancel}>{T.cancel}</Button>
              {/* a run of machines is edited without leaving the form; a phone keeps two buttons */}
              {hasNext && (
                <Button variant="secondary" size="lg" className="max-md:hidden whitespace-nowrap" loading={saving === "next"}
                  disabled={!canSave || saving === "save"} onClick={() => save(true)}>{t("production.pos.saveNext")}</Button>
              )}
              <Button size="lg" className={footBtn} icon={<Save size={14} />} loading={saving === "save"}
                disabled={!canSave || saving === "next"} onClick={() => save(false)}>{T.save}</Button>
            </>
          )}
        </div>
      )}
    >
      <div ref={rootRef} className={view === "details" ? "grid flex-1 md:grid-cols-[256px_minmax(0,1fr)]" : "hidden"}
        role={isNew ? undefined : "tabpanel"} aria-label={isNew ? undefined : T.tabInfo}>
        <section className="min-w-0 px-5 py-5 border-b md:border-b-0 md:border-r"
          style={{ background: "var(--bg-inner)", borderColor: "var(--border)" }}>
          <h3 className="text-sm font-semibold mb-3" style={{ color: "var(--text-1)" }}>{T.dInfo}</h3>
          {ed ? (
            <div className="grid grid-cols-2 md:grid-cols-1 gap-x-3 gap-y-3">
              <div className="max-md:col-span-2">
                {/* the rule stands under the field from the start, so naming the machine moves nothing */}
                <FormField label={T.colReal} required hint={T.nameReq} error={nameMissing && dirty ? T.nameReq : null}>
                  {area("name_real", { ref: firstRef, "aria-label": T.colReal })}
                </FormField>
              </div>
              <div className="max-md:col-span-2">
                <FormField label={T.colDoc} required>{area("name_doc", { "aria-label": T.colDoc })}</FormField>
              </div>
              <FormField label={T.colSerial}>{text("serial", CARD, { "aria-label": T.colSerial })}</FormField>
              <FormField label={T.colInv}>{text("inv_code", CARD, { "aria-label": T.colInv })}</FormField>
              <FormField label={T.colStatus} alignTop>
                <StyledSelect value={d.status} onChange={(v) => put({ status: v })} disabled={busy} ariaLabel={T.colStatus}
                  triggerClassName={`!bg-[var(--bg-card)] ${pickCls}`}
                  options={[{ value: "", label: "—" }, ...GRADES.map((g) => ({ value: g, label: g.toUpperCase() }))]} />
              </FormField>
              <FormField label={T.colDept} alignTop hint={liveDept ? fill(T.fromCell, { code: codes.join(", ") }) : null}>
                {liveDept
                  ? <div className="py-2 text-[13px] font-medium leading-snug [overflow-wrap:anywhere]" style={{ color: "var(--text-1)" }}>{dept}</div>
                  : <>
                      {text("department", CARD, { list: "equipment-depts", "aria-label": T.colDept })}
                      <datalist id="equipment-depts">{typedDepts.map((x) => <option key={x} value={x} />)}</datalist>
                    </>}
              </FormField>
            </div>
          ) : (
            <dl className="grid grid-cols-2 md:grid-cols-1 gap-x-4 gap-y-3">
              {line(T.colReal, r.name_real, "max-md:col-span-2")}
              {line(T.colDoc, r.name_doc, "max-md:col-span-2")}
              {line(T.colSerial, r.serial && <span className="tabular-nums">{r.serial}</span>)}
              {line(T.colInv, r.inv_code && <span className="tabular-nums">{r.inv_code}</span>)}
              {line(T.colStatus, letter)}
              {line(T.colDept, dept)}
            </dl>
          )}
        </section>

        <div className="min-w-0 px-5 md:px-6 pt-4 pb-5">
          <section aria-label={T.dOwners}>
            {ed ? (
              <div className="grid sm:grid-cols-3 gap-x-4 gap-y-3">
                <FormField label={T.colCell} alignTop>
                  {/* Picked, never typed; two codes = 1-smena, then 2-smena. A stored code no active cell has stays pickable so an edit keeps it. */}
                  <StyledSelect multiple hideSelectAll searchable placeholder="—" disabled={busy} ariaLabel={T.colCell}
                    triggerClassName={pickCls} value={picked} onChange={(v) => put({ cell_code: v.join(", ") })}
                    countLabel={() => d.cell_code}
                    options={[...new Set([...picked, ...cells])].map((c) => ({ value: c, label: c }))} />
                </FormField>
                <FormField label={T.colBrig} alignTop>
                  {liveCell ? people(brigadirs) : text("brigadir", undefined, { "aria-label": T.colBrig })}
                </FormField>
                <FormField label={T.colLeader} alignTop>
                  {liveCell ? people(leaders) : text("leader", undefined, { "aria-label": T.colLeader })}
                </FormField>
              </div>
            ) : (
              <div className="grid sm:grid-cols-3 gap-x-4 gap-y-4">
                <Col label={T.colCell}>
                  <div className="min-h-7 flex flex-wrap items-center gap-x-1.5 text-[22px] leading-7 font-semibold tabular-nums" style={{ color: "var(--text-1)" }}>
                    {!codes.length ? dash : codes.map((c, i) => (
                      <span key={i} className="whitespace-nowrap">
                        {linked ? <CellLink id={r.cells.find((x) => x.code === c)?.id}>{c}</CellLink> : c}{i < codes.length - 1 ? "," : ""}
                      </span>
                    ))}
                  </div>
                </Col>
                <Col label={T.colBrig}>{people(brigadirs)}</Col>
                <Col label={T.colLeader}>{people(leaders)}</Col>
              </div>
            )}
            {/* a linked row's two people are the cell's today, never typed here */}
            {(ed ? liveCell : linked) && <p className="mt-3 text-[13px] leading-relaxed" style={muted}>{fill(T.dFromCell, { code: codes.join(", ") })}</p>}
          </section>

          <section className="mt-4 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
            <h3 className="text-sm font-semibold mb-3" style={{ color: "var(--text-1)" }}>{ET.title}</h3>
            <div className="space-y-3 max-md:space-y-4">{[1, 2].map(shift)}</div>
          </section>
        </div>
      </div>

      {view === "history" && (
        <div role="tabpanel" aria-label={T.history} className="min-w-0 px-5 md:px-6 py-5">
          <EquipmentMachineHistory id={r.id} T={T} />
        </div>
      )}
      {!isNew && canSetup && photosOf === rid && (
        <div role="tabpanel" aria-label={ET.st.photos} hidden={view !== "photos"} className="min-w-0 px-5 md:px-6 py-5">
          <Suspense fallback={<SkeletonBlock className="h-56 w-full rounded-xl" />}>
            <EquipmentPhotos key={rid} id={r.id} active={view === "photos"} T={T} ET={ET} toast={toast} />
          </Suspense>
        </div>
      )}

      {/* ✕, Escape, the backdrop and «Yopish» all come here; the question is the dialogs' own */}
      <ConfirmDialog open={asking} title={t("ui.modal.discardTitle")} message={t("ui.modal.discardMsg")}
        confirmLabel={t("ui.modal.discardConfirm")} cancelLabel={t("ui.modal.discardKeep")}
        onCancel={() => setAsking(false)} onConfirm={() => { setAsking(false); reset(); onClose(); }} />
    </Modal>
  );
}

/** «Mas'ul shaxs» — one of the plant's CURRENT workers, picked from the Verifix
 *  directory with a server-side search (the /assessment candidate picker's
 *  pattern), never typed. A name typed by hand before the picker stays as an
 *  option of its own until somebody is picked over it; «—» clears the field. */
function ResponsibleField({ T, id, name, onPick, label, disabled, keys = ["responsible_id", "responsible"] }) {
  const [idKey, nameKey] = keys;
  const { tl } = useTranslit();
  const [query, setQuery] = useState("");
  const [dq, setDq] = useState("");            // the query, once typing pauses
  const [picked, setPicked] = useState(id ? { employee_id: id, name } : null);

  useEffect(() => {
    const timer = setTimeout(() => setDq(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const search = useQuery({
    queryKey: ["equipment-people", dq],
    queryFn: () => api.get("/api/admin/equipment/people", { params: { q: dq } }).then((res) => res.data),
    placeholderData: keepPreviousData,
  });
  const typed = query.trim().length >= 2;
  const rows = useMemo(() => (typed ? search.data?.rows || [] : []), [typed, search.data]);
  const dir = search.data?.directory;
  const handTyped = !id && name ? name : "";

  const options = useMemo(() => {
    const opts = [];
    if (!typed && (id || handTyped)) opts.push({ value: "", label: "—", title: T.respNone });
    if (handTyped) opts.push({ value: TYPED, label: tl(handTyped), short: tl(handTyped), title: T.respTyped });
    const list = picked && id && !rows.some((w) => w.employee_id === picked.employee_id) ? [picked, ...rows] : rows;
    for (const w of list) {
      const place = workPlace(w);
      // the directory shouts its names — read in title case, as the window prints them
      const shown = nameCase(tl(w.name));
      opts.push({
        value: w.employee_id,
        title: [shown, place].filter(Boolean).join(" · "),
        short: shown,
        label: (
          <>
            <span className="block truncate">{shown}</span>
            {place && <span className="block truncate text-[11px]" style={{ color: "var(--text-3)" }}>{place}</span>}
          </>
        ),
      });
    }
    if (typed && search.data?.more) opts.push({ value: MORE, label: T.respMore, title: T.respMore, disabled: true });
    return opts;
  }, [rows, picked, id, handTyped, typed, search.data, tl, T]);

  const searchEmpty = dir && dir.count === 0 ? T.respDirEmpty
    : !typed ? T.respTypeMore
    : search.isFetching || dq !== query.trim() ? T.respSearching
    : T.respNotFound;

  const hint = handTyped ? T.respTypedHint : (picked && id && workPlace(picked)) || null;

  return (
    <FormField label={label || T.colResp} hint={hint} alignTop>
      <StyledSelect value={id || (handTyped ? TYPED : null)} ariaLabel={label || T.colResp} disabled={disabled}
        triggerClassName={pickCls}
        onChange={(v) => {
          if (v === "") { setPicked(null); onPick({ [idKey]: "", [nameKey]: "" }); return; }
          const w = rows.find((x) => x.employee_id === v);
          if (w) { setPicked(w); onPick({ [idKey]: w.employee_id, [nameKey]: w.name }); }
        }}
        options={options} placeholder={T.respPick}
        searchable onQuery={setQuery} searchPlaceholder={T.respSearch} searchEmpty={searchEmpty} />
    </FormField>
  );
}
