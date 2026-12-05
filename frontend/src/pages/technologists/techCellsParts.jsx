/**
 * «Texnologlar biriktiruvi» — the screen's small pieces and its three dialogs:
 * a technologist's card (who they are, how to reach them, their cells by
 * brigadir), the add / edit form, and one cell's technologists.
 * `TechCells.jsx` is the page; docs/technologists.md.
 */
import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { IdCard, Pencil, Phone, UserRound, X } from "lucide-react";
import Button from "../../components/ui/Button";
import CellLink from "../../components/ui/CellLink";
import FormField from "../../components/ui/FormField";
import Modal from "../../components/ui/Modal";
import ProfileAvatar from "../../components/ui/ProfileAvatar";
import StyledSelect from "../../components/ui/StyledSelect";
import { PersonLink, nameCase, useCanOpen } from "../../components/people/peopleUtil";
import { useTranslit } from "../../utils/transliterate";
import { phoneHref, phoneText } from "../../utils/phone";
import { givenInitial } from "../../utils/personName";
import api from "../../utils/api";
import { API, errorText, fill, HUE, inputCls, inputStyle, useT, useTechRefresh } from "./techUtil";

// The app's own hue (its launcher tile is teal) — an accent for the screen's
// bars, never a status.
export const TEAL = "#14b8a6";
export const SHIFTS = [1, 2, 3];
const MORE = "__more__";

export const shiftsText = (shifts) => (shifts?.length ? shifts.join(" · ") : "—");

/** How a technologist is NAMED in a list: the given name and the surname's
 * initial — «Dilmurod R.». Only somebody tied to Verifix, whose name is known
 * to be «Surname Name»; a typed name («Basida opa») is printed as typed. The
 * whole name stays on the card, in the form and one hover away. */
export const techShort = (tech, tl) => (tech?.employee_id ? givenInitial(tl(tech.name)) : tl(tech?.name || ""));

/** A technologist's face — their Verifix photo where the register says there
 * is one (`photo`), their initials on their name's hue otherwise. */
export function TechFace({ tech, size = 28, className = "" }) {
  const { tl } = useTranslit();
  return (
    <ProfileAvatar name={tl(tech.name)} colorKey={tech.name} size={size} className={className}
      photoUrl={tech.photo ? `${API}/staff/${tech.id}/photo?size=${size > 48 ? 192 : 96}` : undefined} />
  );
}

/** Does this cell work outside the technologist's shifts? Unknown on either
 * side (no shift named, a cell with no brigadir) is never a mismatch. */
export const offShift = (tech, cell) => !!(tech?.shifts?.length && cell?.shift != null && !tech.shifts.includes(cell.shift));

/** A stored phone as a link that dials it — «—» where there is none. */
export function PhoneLink({ phone, icon = false, className = "" }) {
  const text = phoneText(phone);
  if (!text) return <span style={{ color: "var(--text-4)" }}>—</span>;
  return (
    <a href={phoneHref(phone)} onClick={(e) => e.stopPropagation()}
      className={`inline-flex items-center gap-1.5 tabular-nums whitespace-nowrap hover:underline underline-offset-2 ${className}`}
      style={{ color: "var(--text-1)" }}>
      {icon && <Phone size={12} aria-hidden="true" style={{ color: "var(--text-3)" }} />}
      {text}
    </a>
  );
}

/** A count with its bar against the list's own top — the «Yacheykalar» column. */
export function CountBar({ value, max, label }) {
  const w = max > 0 ? Math.max(value > 0 ? 4 : 0, Math.round((value * 100) / max)) : 0;
  return (
    <div className="flex items-center gap-2.5" role="img" aria-label={label}>
      <span className="w-6 text-right tabular-nums font-semibold">{value}</span>
      <span aria-hidden="true" className="h-1.5 flex-1 min-w-[48px] rounded-full overflow-hidden" style={{ background: "var(--bg-inner)" }}>
        <span className="block h-full rounded-full" style={{ width: `${w}%`, background: TEAL }} />
      </span>
    </div>
  );
}

const groupCells = (cells, tl, T) => {
  const groups = new Map();
  for (const c of cells) {
    const key = c.unit_id ?? "none";
    if (!groups.has(key)) {
      groups.set(key, { key, name: c.brigadir ? tl(c.brigadir) : T.tcNoBrig, shift: c.shift, cells: [] });
    }
    groups.get(key).cells.push(c);
  }
  return [...groups.values()].sort((a, b) => (a.key === "none") - (b.key === "none") || a.name.localeCompare(b.name));
};

// ── a technologist's card ─────────────────────────────────────────────────────

export function TechCardModal({ tech, cellById, manager, onClose, onEdit }) {
  const T = useT();
  const { tl } = useTranslit();
  const canPeople = useCanOpen("people");
  const cells = useMemo(() => tech.cells.map((id) => cellById.get(id)).filter(Boolean), [tech, cellById]);
  const groups = useMemo(() => groupCells(cells, tl, T), [cells, tl, T]);
  const fact = (label, node) => (
    <div className="min-w-0">
      <div className="text-[11px] uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{label}</div>
      <div className="mt-0.5 text-sm">{node}</div>
    </div>
  );
  return (
    <Modal onClose={onClose} title={tl(tech.name)} icon={<TechFace tech={tech} size={40} />}
      subtitle={fill(T.tcCellsN, { n: cells.length })} maxWidth="max-w-xl"
      footer={manager ? (
        <>
          <Button variant="secondary" onClick={onClose}>{T.close}</Button>
          <Button icon={<Pencil size={13} />} onClick={onEdit}>{T.edit}</Button>
        </>
      ) : null}>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-3">
        {fact(T.tcColShift, <span className="tabular-nums">{shiftsText(tech.shifts)}</span>)}
        {fact(T.tcColPhone, <PhoneLink phone={tech.phone} />)}
        {tech.employee_id && canPeople && fact(T.tcPersonCard, (
          <PersonLink employeeId={tech.employee_id} className="inline-flex items-center gap-1.5">
            <IdCard size={13} aria-hidden="true" />{T.open}
          </PersonLink>
        ))}
      </div>
      <div className="pt-3" style={{ borderTop: "1px solid var(--border)" }}>
        <div className="text-[11px] uppercase tracking-wider mb-2" style={{ color: "var(--text-3)" }}>{T.tcCellsOf}</div>
        {groups.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--text-3)" }}>{T.tcNoCells}</p>
        ) : (
          <div className="space-y-3">
            {groups.map((g) => (
              <div key={g.key}>
                <div className="flex items-baseline justify-between gap-3 text-xs mb-1.5">
                  <span className="truncate min-w-0" style={{ color: "var(--text-2)" }}>{g.name}</span>
                  <span className="flex-shrink-0 tabular-nums" style={{ color: "var(--text-3)" }}>
                    {g.shift != null ? `${fill(T.tcShiftN, { n: g.shift })} · ` : ""}{g.cells.length}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {g.cells.map((c) => {
                    const off = offShift(tech, c);
                    return (
                      <span key={c.id} title={off ? T.tcOtherHint : undefined}
                        className="inline-flex items-center px-2 py-1 rounded-lg text-xs font-mono font-semibold"
                        style={{ background: "var(--bg-inner)", border: `1px ${off ? "dashed" : "solid"} ${off ? HUE.yellow : "var(--border)"}` }}>
                        <CellLink id={c.id}>{c.code}</CellLink>
                      </span>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

// ── add / edit a technologist ────────────────────────────────────────────────

/** «Verifix'dagi xodim» — one of the plant's current workers, searched on the
 * server (the equipment register's «Mas'ul shaxs» pattern). Optional: a
 * technologist the directory does not know stays a typed name. */
function VerifixField({ T, value, onPick, error }) {
  const { tl } = useTranslit();
  const [query, setQuery] = useState("");
  const [dq, setDq] = useState("");
  useEffect(() => {
    const id = setTimeout(() => setDq(query.trim()), 250);
    return () => clearTimeout(id);
  }, [query]);
  const typed = dq.length >= 2;
  const search = useQuery({
    queryKey: ["tech", "staff-people", dq],
    queryFn: () => api.get(`${API}/staff/people`, { params: { q: dq } }).then((r) => r.data),
    enabled: typed,
    placeholderData: keepPreviousData,
  });
  const rows = useMemo(() => (typed && query.trim().length >= 2 ? search.data?.rows || [] : []), [typed, query, search.data]);
  const options = useMemo(() => {
    const opts = [];
    if (value && !rows.length) opts.push({ value: "", label: "—", title: T.tcVerifixNone });
    const list = value && !rows.some((w) => w.employee_id === value.employee_id) ? [value, ...rows] : rows;
    for (const w of list) {
      const place = [w.job, w.code || w.unit].filter(Boolean).join(" · ");
      opts.push({
        value: w.employee_id, short: tl(nameCase(w.name)), title: [tl(nameCase(w.name)), place].filter(Boolean).join(" · "),
        label: (
          <>
            <span className="block truncate">{tl(nameCase(w.name))}</span>
            {place && <span className="block truncate text-[11px]" style={{ color: "var(--text-3)" }}>{place}</span>}
          </>
        ),
      });
    }
    if (rows.length && search.data?.more) opts.push({ value: MORE, label: T.tcMore, title: T.tcMore, disabled: true });
    return opts;
  }, [rows, value, search.data, tl, T]);
  const searchEmpty = query.trim().length < 2 ? T.tcTypeMore
    : search.isFetching || dq !== query.trim() ? T.tcSearching : T.tcNotFound;
  return (
    <FormField label={T.tcVerifix} hint={error ? undefined : T.tcVerifixHint} error={error}>
      <StyledSelect value={value?.employee_id ?? null} ariaLabel={T.tcVerifix} placeholder={T.tcVerifixPick}
        onChange={(v) => {
          if (v === "") { onPick(null); return; }
          const w = rows.find((r) => r.employee_id === v);
          if (w) onPick({ employee_id: w.employee_id, name: w.name, job: w.job, unit: w.unit, code: w.code });
        }}
        options={options} searchable onQuery={setQuery} searchPlaceholder={T.tcVerifixSearch} searchEmpty={searchEmpty} />
    </FormField>
  );
}

export function TechFormModal({ tech, board, onClose, toast }) {
  const T = useT();
  const { tl } = useTranslit();
  const refresh = useTechRefresh();
  const [person, setPerson] = useState(tech?.employee_id ? { employee_id: tech.employee_id, name: tech.name } : null);
  const [name, setName] = useState(tech?.name || "");
  const [phone, setPhone] = useState(tech?.phone ? phoneText(tech.phone) : "");
  const [shifts, setShifts] = useState(tech?.shifts || []);
  const [cellIds, setCellIds] = useState(tech?.cells || []);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const touch = (fn) => (v) => { fn(v); setDirty(true); setErrors({}); };

  const techName = useMemo(() => new Map(board.technologists.map((p) => [p.id, tl(p.name)])), [board, tl]);
  const cellById = useMemo(() => new Map(board.cells.map((c) => [c.id, c])), [board]);
  // Grouped by brigadir, and each cell naming who covers it already — a
  // manager sees a second technologist being added before saving it.
  const cellOpts = useMemo(() => {
    const rows = board.cells.map((c) => ({
      c, group: c.brigadir ? tl(c.brigadir) : T.tcNoBrig,
      held: c.technologists.filter((id) => id !== tech?.id).map((id) => techName.get(id)).filter(Boolean).join(", "),
    }));
    rows.sort((a, b) => !a.c.brigadir - !b.c.brigadir || a.group.localeCompare(b.group) || a.c.code.localeCompare(b.c.code));
    return rows.map(({ c, group, held }) => ({
      value: c.id, group, title: [c.code, group, held].filter(Boolean).join(" · "),
      label: (
        <span className="flex items-baseline gap-2 min-w-0">
          <span className="font-mono font-semibold">{c.code}</span>
          {held && <span className="truncate text-[11px]" style={{ color: "var(--text-3)" }}>{held}</span>}
        </span>
      ),
    }));
  }, [board, tech, techName, tl, T]);
  const picked = useMemo(() => cellIds.map((id) => cellById.get(id)).filter(Boolean)
    .sort((a, b) => a.code.localeCompare(b.code)), [cellIds, cellById]);
  const shiftLabel = shifts.length ? [...shifts].sort().map((n) => fill(T.tcShiftN, { n })).join(" · ") : T.tcShiftsNone;

  const pickPerson = (w) => {
    // The directory's name fills an empty field (or replaces the one the last
    // pick put there); a name somebody typed is theirs.
    if (w && (!name.trim() || (person && name === nameCase(person.name)))) setName(nameCase(w.name));
    setPerson(w);
    setDirty(true);
    setErrors({});
  };

  const save = async () => {
    if (!name.trim()) { setErrors({ name: T.e_no_name }); return; }
    setBusy(true);
    setErrors({});
    const body = { name, phone, shifts, employee_id: person?.employee_id || null, cell_ids: cellIds };
    try {
      if (tech) await api.put(`${API}/staff/${tech.id}`, body);
      else await api.post(`${API}/staff`, body);
      refresh();
      toast?.success(T.tcSaved);
      onClose();
    } catch (e) {
      const code = e?.response?.data?.detail?.code;
      const text = errorText(T, e);
      if (code === "no_name" || code === "duplicate_name") setErrors({ name: text });
      else if (code === "duplicate_person" || code === "unknown_person") setErrors({ person: text });
      else setErrors({ form: text });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal onClose={onClose} title={tech ? T.tcFormEdit : T.tcFormAdd} icon={<UserRound size={16} />}
      subtitle={tech ? tl(tech.name) : undefined} dirty={dirty} maxWidth="max-w-xl"
      footer={<>
        <Button variant="secondary" onClick={onClose}>{T.cancel}</Button>
        <Button onClick={save} loading={busy}>{T.saveBtn}</Button>
      </>}>
      <VerifixField T={T} value={person} onPick={pickPerson} error={errors.person} />
      <FormField label={T.tcName} required error={errors.name}>
        <input value={name} onChange={(e) => touch(setName)(e.target.value)} placeholder={T.tcNamePh} maxLength={120}
          className={inputCls} style={inputStyle} aria-label={T.tcName} />
      </FormField>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <FormField label={T.tcColPhone} alignTop>
          <input value={phone} onChange={(e) => touch(setPhone)(e.target.value)} placeholder={T.tcPhonePh} maxLength={24}
            type="tel" inputMode="tel" autoComplete="off" className={`${inputCls} tabular-nums`} style={inputStyle} aria-label={T.tcColPhone} />
        </FormField>
        <FormField label={T.tcColShift} hint={T.tcShiftsHint} alignTop>
          <StyledSelect multiple hideSelectAll value={shifts} onChange={touch(setShifts)} ariaLabel={T.tcColShift}
            options={SHIFTS.map((n) => ({ value: n, label: fill(T.tcShiftN, { n }) }))}
            allLabel={shiftLabel} countLabel={() => shiftLabel} />
        </FormField>
      </div>
      <FormField label={T.tcColCells}>
        <StyledSelect multiple hideSelectAll searchable value={cellIds} onChange={touch(setCellIds)} ariaLabel={T.tcColCells}
          options={cellOpts} searchPlaceholder={T.tcCellSearch}
          allLabel={T.tcCellsPick} countLabel={(n) => fill(T.tcCellsN, { n })} />
      </FormField>
      {picked.length > 0 && (
        <div className="flex flex-wrap gap-1.5" data-no-draft>
          {picked.map((c) => (
            <button key={c.id} type="button" title={fill(T.tcRemoveCell, { code: c.code })}
              aria-label={fill(T.tcRemoveCell, { code: c.code })}
              onClick={() => touch(setCellIds)(cellIds.filter((id) => id !== c.id))}
              className="inline-flex items-center gap-1 pl-2 pr-1.5 py-1 rounded-lg text-xs font-mono font-semibold"
              style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" }}>
              {c.code}<X size={12} aria-hidden="true" style={{ color: "var(--text-3)" }} />
            </button>
          ))}
        </div>
      )}
      {errors.form && <p className="text-xs" role="alert" style={{ color: HUE.red }}>{errors.form}</p>}
    </Modal>
  );
}

// ── one cell's technologists ──────────────────────────────────────────────────

export function CellTechsModal({ cell, people, onClose, toast }) {
  const T = useT();
  const { tl } = useTranslit();
  const refresh = useTechRefresh();
  const [ids, setIds] = useState(cell.technologists);
  const [dirty, setDirty] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const options = useMemo(() => people.map((p) => ({
    value: p.id, title: tl(p.name),
    label: (
      <span className="flex items-baseline justify-between gap-3 min-w-0">
        <span className="truncate">{tl(p.name)}</span>
        <span className="flex-shrink-0 text-[11px] tabular-nums" style={{ color: "var(--text-3)" }}>{fill(T.tcCellsN, { n: p.cells.length })}</span>
      </span>
    ),
  })), [people, tl, T]);
  const save = async () => {
    setBusy(true);
    setErr("");
    try {
      await api.put(`${API}/staff/cell/${cell.id}`, { technologist_ids: ids });
      refresh();
      toast?.success(T.tcSaved);
      onClose();
    } catch (e) {
      setErr(errorText(T, e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal onClose={onClose} title={T.tcPickTitle} icon={<UserRound size={16} />} dirty={dirty}
      subtitle={[cell.code, cell.brigadir ? tl(cell.brigadir) : null].filter(Boolean).join(" · ")}
      footer={<>
        <Button variant="secondary" onClick={onClose}>{T.cancel}</Button>
        <Button onClick={save} loading={busy}>{T.saveBtn}</Button>
      </>}>
      <FormField label={T.tcColTech} hint={T.tcPickHint}>
        <StyledSelect multiple hideSelectAll searchable value={ids} ariaLabel={T.tcColTech}
          onChange={(v) => { setIds(v); setDirty(true); setErr(""); }} options={options}
          allLabel={ids.length ? fill(T.tcPickN, { n: ids.length }) : T.tcPickNone}
          countLabel={(n) => fill(T.tcPickN, { n })} />
      </FormField>
      {err && <p className="text-xs" role="alert" style={{ color: HUE.red }}>{err}</p>}
    </Modal>
  );
}
