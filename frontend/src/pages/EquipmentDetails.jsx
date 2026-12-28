// «Uskunalar» — the machine's window (2026-12-28): a click on a row of the
// register opens everything about ONE machine, laid out like the product window
// of «Zagruzka fayli» (`PositionModal`) — the machine itself on the left (a
// narrow column: both names, serial, INV code, condition, department), who
// answers for it on the right (its cell with today's brigadir and leader, then
// each shift's responsible person and round windows), ‹ n / N › over the rows
// the table lists and a ⋮ of the row's own actions.
//
// It READS: every field is shown whatever the columns picker hides, each as the
// table prints it. Changing one is still the page's ONE form, which «Tahrirlash»
// opens over this window (an Automation Specialist's is the round times alone).
// Nothing is typed here, so closing never asks.
import { ChevronLeft, ChevronRight, Camera, Clock, History, Pencil, Trash2 } from "lucide-react";
import Modal from "../components/ui/Modal";
import Button from "../components/ui/Button";
import ActionMenu from "../components/ui/ActionMenu";
import CellLink from "../components/ui/CellLink";
import ProfileAvatar from "../components/ui/ProfileAvatar";
import { PersonLink } from "../components/people/peopleUtil";
import { useTranslit } from "../utils/transliterate";
import { nameCase } from "../utils/personName";
import { fill } from "./equipmentText";
import { splitTimes } from "./equipmentClean/roundWindows";

const CODE_SPLIT = /[\s,;/]+/;
const muted = { color: "var(--text-3)" };
const faint = { color: "var(--text-4)" };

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
 * row            the live row of the register
 * T, ET          the page's words and «Uskunalar tozaligi»'s (shifts, «Standart»)
 * dept           the department as the column prints it (the cell's bo'lim first)
 * brigadirs, leaders   [{name, key, vid}] — the linked cell's people, else the typed names
 * vers           profile photo versions, by profile key
 * roundDefaults  { "1": "08:10-08:20, …", "2": … } — the windows a machine with none follows
 * timesOnly      the viewer changes round times and nothing else
 * canSetup       the viewer takes a machine's setup photos
 * at, count, onStep(±1)   the place among the rows the table lists
 * onEdit, onHistory, onSetup, onDelete, onClose
 */
export default function EquipmentDetails({
  row: r, T, ET, dept, brigadirs, leaders, vers, roundDefaults, timesOnly, canSetup,
  at, count, onStep, onEdit, onHistory, onSetup, onDelete, onClose,
}) {
  const { tl } = useTranslit();
  const name = r.name_real || r.name_doc || `#${r.id}`;
  const linked = !!r.cells?.length;
  const codes = String(r.cell_code || "").split(CODE_SPLIT).filter(Boolean);
  const dash = <span style={faint}>—</span>;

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
      style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-1)" }}
      title={fill(T.grade, { g: r.status.toUpperCase() })}>{r.status}</span>
  ) : null;
  const people = (list) => (list.length
    ? <div className="space-y-2">{list.map((p, i) => (
        <Person key={`${i}:${p.key || p.name}`} name={p.name} shown={tl(p.name)} profileKey={p.key}
          photoVer={p.key ? vers?.[p.key] : undefined} employeeId={p.vid} code={r.cells?.[0]?.code || codes[0]} />
      ))}</div>
    : <div className="h-7 flex items-center text-sm">{dash}</div>);

  // One shift: who answers for the machine on it, and its three round windows —
  // the machine's own, else the default ones, said to be the default.
  const shift = (s) => {
    const k = s === 1 ? "responsible" : "responsible2";
    const who = r[k], id = r[`${k}_id`];
    const own = r[`times${s}`];
    const windows = splitTimes(own || roundDefaults?.[s] || "").filter(([a, b]) => a && b);
    return (
      <div key={s} className="min-w-0 rounded-xl border p-3.5" style={{ borderColor: "var(--border)" }}>
        <h4 className="text-[13px] font-semibold mb-3" style={{ color: "var(--text-1)" }}>{s === 1 ? ET.tm.s1 : ET.tm.s2}</h4>
        <div className="text-xs mb-1.5" style={muted}>{T.colResp}</div>
        {/* one height whatever it holds, so the two shifts' round times start on one line */}
        <div className="min-h-9 flex items-center text-sm">
          {who
            // a picked person carries the directory's shouted name — read in title case
            ? <Person name={who} shown={id ? nameCase(tl(who)) : who} employeeId={id} note={id ? null : T.respTyped} />
            : <span style={muted}>{T.dNoPerson}</span>}
        </div>
        <div className="flex items-center gap-2 min-h-[22px] mt-3 mb-1.5">
          <span className="text-xs" style={muted}>{T.colTimes}</span>
          {!own && windows.length > 0 && (
            <span className="rounded px-1.5 py-px text-[11px] font-medium"
              style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-2)" }}>{ET.tm.std}</span>
          )}
        </div>
        {windows.length
          // the three rounds in their order, one a line — a tile's width never decides how they wrap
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
    );
  };

  return (
    <Modal
      onClose={onClose}
      dirty={false}
      maxWidth="max-w-4xl"
      title={<span className="text-base md:text-lg leading-snug">{name}</span>}
      subtitle={(
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {r.inv_code && <span className="tabular-nums whitespace-nowrap">INV {r.inv_code}</span>}
          {letter}
          {/* below md the header keeps to two lines — the department stands in the column under it */}
          {dept && <span className="min-w-0 max-md:hidden">{dept}</span>}
        </span>
      )}
      headerRight={(
        <>
          {at >= 0 && count > 1 && (
            <span className="flex items-center text-xs tabular-nums whitespace-nowrap" style={muted}>
              <Button variant="ghost" size="lg" className="!px-2" disabled={at < 1} aria-label={T.dPrev} title={T.dPrev}
                icon={<ChevronLeft size={16} />} onClick={() => onStep(-1)} />
              {at + 1} / {count}
              <Button variant="ghost" size="lg" className="!px-2" disabled={at > count - 2} aria-label={T.dNext} title={T.dNext}
                icon={<ChevronRight size={16} />} onClick={() => onStep(1)} />
            </span>
          )}
          <ActionMenu label={fill(T.actions, { name })} zIndex={90} items={[
            { key: "history", label: T.history, icon: History, onSelect: onHistory },
            canSetup && { key: "setup", label: ET.st.photos, icon: Camera, onSelect: onSetup },
            !timesOnly && { key: "del", label: T.del, icon: Trash2, tone: "danger", onSelect: onDelete },
          ]} />
        </>
      )}
      bodyClassName="flex flex-col"
      footer={(
        <>
          <Button variant="secondary" size="lg" className="max-md:flex-1 max-md:min-h-[44px]" onClick={onClose}>{T.hClose}</Button>
          <Button size="lg" className="max-md:flex-1 max-md:min-h-[44px]" onClick={onEdit}
            icon={timesOnly ? <Clock size={14} /> : <Pencil size={14} />}>{timesOnly ? T.colTimes : T.edit}</Button>
        </>
      )}
    >
      <div className="grid flex-1 md:grid-cols-[256px_minmax(0,1fr)]">
        <section className="min-w-0 px-5 py-5 border-b md:border-b-0 md:border-r"
          style={{ background: "var(--bg-inner)", borderColor: "var(--border)" }}>
          <h3 className="text-sm font-semibold mb-3" style={{ color: "var(--text-1)" }}>{T.dInfo}</h3>
          <dl className="grid grid-cols-2 md:grid-cols-1 gap-x-4 gap-y-3">
            {line(T.colReal, r.name_real, "max-md:col-span-2")}
            {line(T.colDoc, r.name_doc, "max-md:col-span-2")}
            {line(T.colSerial, r.serial && <span className="tabular-nums">{r.serial}</span>)}
            {line(T.colInv, r.inv_code && <span className="tabular-nums">{r.inv_code}</span>)}
            {line(T.colStatus, letter)}
            {line(T.colDept, dept)}
          </dl>
        </section>

        <div className="min-w-0 px-5 md:px-6 pt-4 pb-5">
          <section aria-label={T.dOwners}>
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
            {/* a linked row's two people are the cell's today, never typed here */}
            {linked && <p className="mt-3 text-[13px] leading-relaxed" style={muted}>{fill(T.dFromCell, { code: codes.join(", ") })}</p>}
          </section>

          <section className="mt-4 pt-4" style={{ borderTop: "1px solid var(--border)" }}>
            <h3 className="text-sm font-semibold mb-3" style={{ color: "var(--text-1)" }}>{ET.title}</h3>
            <div className="grid sm:grid-cols-2 gap-3">{[1, 2].map(shift)}</div>
          </section>
        </div>
      </div>
    </Modal>
  );
}
