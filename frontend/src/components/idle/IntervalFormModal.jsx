import { useState, useMemo, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { Clock, Timer, AlertTriangle, Play, Square, Sunrise, Info } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import FormField from "../ui/FormField";
import StyledSelect from "../ui/StyledSelect";
import SegmentedToggle from "../ui/SegmentedToggle";
import TimeWheelPicker from "../ui/TimeWheelPicker";
import CountStepper from "../ui/CountStepper";
import api from "../../utils/api";
import { errText } from "../../utils/idleErrors";
import { CATS, iconFor, catByName, catColor } from "./categories";
import { DAY, toMin, fmtDur, durationOf, crossesMidnight, nightBase, nightMin } from "../../utils/idleTime";

// The server's allowance for a phone clock a few minutes fast
// (`idle_cell.FUTURE_GRACE_MIN`).
const FUTURE_GRACE_MIN = 5;
import { useLang } from "../../context/LangContext";
import CategoryLegendModal from "../ui/CategoryLegendModal";
import useIsMobile from "../../hooks/useIsMobile";
import { useFloorText } from "../../pages/floorPhoneText";

// Add or correct ONE ojidaniya — the only writer for cell_ojidaniya_intervals.
//
// Every rule this form enforces is enforced by making the wrong answer
// UNPICKABLE rather than by rejecting it afterwards:
//   • the end wheel opens on the window [start + 1min, start + 23h59m], so a
//     zero-length range, a backwards range and a range longer than a day cannot
//     be produced at all — and a range that runs past midnight is reached by
//     simply scrolling on, which is what shift 2 needs;
//   • the end field stays disabled until a start exists, because "end before
//     start" is not a thing to be corrected if it is never expressible;
//   • moving the start onto the existing end clears the end rather than
//     silently leaving a 24-hour stop behind;
//   • Cat H's stopped/not-stopped toggle is locked, since that category has no
//     not-stopped half anywhere in the system;
//   • a Tozalash (`cleaners` category) must say how many people cleaned —
//     «Tozalovchilar», 1 up to the cell's people that day (`cell.cleaners_max`,
//     the server's own cap), because the figures count those people and not
//     the whole cell. Every save sends the key, so an old entry being edited is
//     asked for its count too.
// A duration longer than 8h is the one mistake that stays possible (a real
// range can be that long), so it WARNS instead of blocking — and it warns
// before Save, not after.
//
// Overlapping an existing ojidaniya is deliberately NOT prevented: a cell can
// genuinely wait on two causes at once. The union arithmetic on the server is
// what stops those shared minutes being counted twice.
// A cell's people can be a share of a work centre (2.5) — print it the way the
// register does, never with float noise.
const fmtPeople = (n) => (Number.isInteger(n) ? String(n) : Number(n).toFixed(1));

export default function IntervalFormModal({
  open, onClose, cell, date, interval = null, initialCategory = "", onSaved,
  // A NIGHT cell's own hours, `["20:00", "08:00"]`: the wheels then run along
  // its shift (18:00 → the next day's 17:59, opening on 20:00) instead of along
  // the date's midnight → midnight. null = the calendar day, as ever.
  night = null,
}) {
  const { t } = useLang();
  const editing = !!interval;
  // Below md (2026-11-20, the leader-phone redesign) the form carries no notes
  // — «pick the start first», «pick both times», «only stopped waits count»,
  // «(majburiy)» beside a red * — and the category guide moves here from the
  // page's toolbar, to where the category is chosen. md+ unchanged.
  const phone = useIsMobile(768);
  const F = useFloorText();
  const [guide, setGuide] = useState(false);

  const [category, setCategory] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [stopped, setStopped] = useState(true);
  const [note, setNote] = useState("");
  const [cleaners, setCleaners] = useState(null);
  const [picker, setPicker] = useState(null);   // "start" | "end" | null
  const [err, setErr] = useState("");

  // Seed on the OPEN transition (and on which row is being edited), never on
  // `interval`'s object identity: a background refetch hands back an equal row
  // with a new reference, and re-seeding on that would wipe whatever the
  // operator had half-typed while the dialog stood open.
  useEffect(() => {
    if (!open) return;
    setCategory(interval?.category || initialCategory || "");
    setStart(interval?.start || "");
    setEnd(interval?.end || "");
    setStopped(interval ? !!interval.stopped : true);
    setNote(interval?.note || "");
    setCleaners(Number.isInteger(interval?.cleaners) ? interval.cleaners : null);
    setErr("");
    setPicker(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, interval?.id, initialCategory]);

  const cat = catByName(category);
  const lockedStopped = !!cat?.alwaysStopped;
  // «Tozalovchilar». The cap is the server's (`cleaners_max` = the cell's
  // people that day, rounded up); null while nobody typed that number, where
  // the server only refuses a typo above 200.
  const needsCrew = !!cat?.cleaners;
  const crewMax = Number.isInteger(cell?.cleaners_max) ? cell.cleaners_max : null;
  const crewOver = needsCrew && cleaners != null && crewMax != null && cleaners > crewMax;
  const crewOk = !needsCrew || (cleaners != null && cleaners >= 1 && cleaners <= (crewMax ?? 200));
  // Keep the answer honest when the category changes under it.
  useEffect(() => { if (lockedStopped) setStopped(true); }, [lockedStopped]);

  // Nothing that has not HAPPENED yet (2026-11-29: at 14:00 a 16:52–17:00 stop
  // was filed for today). `cap` = minutes from the entry day's midnight to the
  // plant's clock now (+ the server's 5-minute grace), so an end the wheel can
  // reach has passed — the same rule `_ends_in_future` applies in Python.
  // Read at every render: a dialog left open keeps up with the clock.
  const cap = /^\d{4}-\d{2}-\d{2}$/.test(date || "")
    ? Math.floor((Date.now() - Date.parse(`${date}T00:00:00+05:00`)) / 60000) + FUTURE_GRACE_MIN
    : Infinity;
  // A row filed on the calendar reading (a 14:00 on this very date) would stand
  // AHEAD of the clock on the night one — it is edited on the reading it has.
  const nightAt = nightBase(night);
  const rowAhead = nightAt != null && editing && interval?.start && interval?.end
    && nightMin(toMin(interval.start), nightAt) + durationOf(interval.start, interval.end) > cap;
  const base = rowAhead ? null : nightAt;
  const startMin = nightMin(toMin(start), base);
  const startLo = base ?? 0;
  const startHi = Math.min(startLo + DAY - 1, cap - 1);
  // The end's whole legal range, expressed as the wheel's bounds.
  const endWindow = startMin == null ? null
    : { lo: startMin + 1, hi: Math.min(startMin + DAY - 1, cap) };
  const endMinAbs = start && end ? startMin + durationOf(start, end) : null;
  const ahead = (startMin != null && startMin > startHi) || (endMinAbs != null && endMinAbs > cap);
  const minutes = start && end ? durationOf(start, end) : 0;
  const nextDay = start && end && crossesMidnight(start, end);
  const longRun = minutes > 8 * 60;

  const catOptions = useMemo(
    () => CATS.map((c) => {
      const Icon = iconFor(c.code);
      const label = `${t("idleCell.category")} ${c.code}`;
      return {
        value: c.name,
        title: `${label} · ${t(`downtime.cat.${c.code}.label`)}`,
        label: (
          <span className="flex items-center gap-2 min-w-0">
            <Icon size={14} style={{ color: catColor(c.name), flexShrink: 0 }} />
            <span className="flex-shrink-0">{label}</span>
            <span className="truncate text-[11px]" style={{ color: "var(--text-3)" }}>
              {t(`downtime.cat.${c.code}.label`)}
            </span>
          </span>
        ),
      };
    }),
    [t],
  );

  const valid = !!category && !!start && !!end && note.trim().length > 0 && crewOk && !ahead;

  const save = useMutation({
    mutationFn: () => {
      // `cleaners` ALWAYS rides the body — null on every other cause — because
      // a body without the key is how the server recognises a tab from before
      // the count existed, and lets it through.
      const body = {
        cell_id: cell.cell_id, date, category, start, end, stopped, note: note.trim(),
        cleaners: needsCrew ? cleaners : null,
      };
      return editing
        ? api.put(`/api/idle-cell/intervals/${interval.id}`, body).then((r) => r.data)
        : api.post("/api/idle-cell/intervals", body).then((r) => r.data);
    },
    // Every save lands on the register outright — a leader's too, since the
    // approval step went (2026-08-22) — so the page needs only to know whether
    // it was an edit or a new row.
    onSuccess: () => { onSaved?.(editing); onClose(); },
    // The failure stays ON the dialog: a modal that closes on error takes the
    // reason with it, and the operator is left guessing whether it saved.
    onError: (e) => {
      setErr(errText(e, t));
    },
  });

  const timeButton = (which, value, disabled) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() => setPicker(which)}
      className="w-full rounded-lg px-3 py-2.5 text-base md:text-sm flex items-center justify-between gap-2 outline-none transition-colors disabled:cursor-not-allowed"
      style={{
        background: "var(--bg-inner)",
        border: `1px solid ${value ? "var(--border-md)" : "var(--border)"}`,
        color: value ? "var(--text-1)" : "var(--text-4)",
        opacity: disabled ? 0.5 : 1,
        fontVariantNumeric: "tabular-nums",
      }}
    >
      <span className={value ? "font-semibold" : ""}>{value || "--:--"}</span>
      <Clock size={14} style={{ color: "var(--text-4)", flexShrink: 0 }} />
    </button>
  );

  return (
    <>
      <Modal
        open={open}
        onClose={save.isPending ? undefined : onClose}
        dismissable={!save.isPending}
        icon={<Timer size={16} style={{ color: "var(--brand-text)" }} />}
        title={editing ? t("idleCell.editInterval") : t("idleCell.addInterval")}
        subtitle={`${cell?.verifix_code || ""} · ${phone && /^\d{4}-\d{2}-\d{2}$/.test(date || "") ? `${date.slice(8, 10)}.${date.slice(5, 7)}.${date.slice(0, 4)}` : date}${base != null ? ` · ${night[0]}–${night[1]}` : ""}`}
        maxWidth="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={onClose} disabled={save.isPending} className="max-md:min-h-[44px]">
              {t("idleCell.cancel")}
            </Button>
            <Button
              variant="primary"
              className="max-md:min-h-[44px]"
              disabled={!valid}
              loading={save.isPending}
              onClick={() => save.mutate()}
            >
              {t("idleCell.save")}
            </Button>
          </>
        }
      >
        <FormField label={t("idleCell.category")} required>
          {phone ? (
            <div className="flex items-stretch gap-2">
              <StyledSelect
                value={category}
                onChange={setCategory}
                options={catOptions}
                placeholder={t("idleCell.pickCategory")}
                triggerClassName="px-3 py-3 text-sm"
                className="flex-1 min-w-0"
              />
              <Button
                variant="secondary" size="lg" icon={<Info size={16} />}
                className="flex-shrink-0 !w-11 !min-h-[44px] !px-0 justify-center"
                aria-label={F.catGuide} title={F.catGuide}
                onClick={() => setGuide(true)}
              />
            </div>
          ) : (
          <StyledSelect
            value={category}
            onChange={setCategory}
            options={catOptions}
            placeholder={t("idleCell.pickCategory")}
            triggerClassName="px-3 py-2.5 text-sm"
          />
          )}
        </FormField>
        {/* The definition of the category, where the choice is made — it used to
            live behind an ⓘ toggle on the row, i.e. everywhere except the
            moment somebody has to pick the right one. */}
        {cat && (
          <p className="text-[11px] max-md:text-xs leading-snug -mt-1" style={{ color: "var(--text-3)" }}>
            {t(`downtime.cat.${cat.code}.note`)}
          </p>
        )}

        {needsCrew && (
          <FormField
            label={t("idleCell.cleaners")}
            required
            hint={crewOver ? undefined
              : cell?.people != null
                ? t("idleCell.cleanersHintPeople").replace("{n}", fmtPeople(cell.people)).replace("{max}", String(crewMax))
                : t("idleCell.cleanersHintNoPeople")}
            error={crewOver ? t("idleCell.cleanersAboveErr").replace("{max}", String(crewMax)) : undefined}
          >
            <CountStepper
              value={cleaners}
              onChange={setCleaners}
              min={1}
              max={crewMax ?? 200}
              invalid={crewOver}
              aria-label={t("idleCell.cleaners")}
            />
          </FormField>
        )}

        <div className="grid grid-cols-2 gap-3">
          {/* alignTop on BOTH: the end field's hint makes its cell the taller
              one, and a growing label would spend that height above the start
              button instead of leaving the two on one line. */}
          <FormField label={t("idleCell.startTime")} required alignTop>
            {timeButton("start", start, false)}
          </FormField>
          <FormField
            label={t("idleCell.endTime")}
            required
            alignTop
            hint={!start && !phone ? t("idleCell.endNeedsStart") : undefined}
          >
            {timeButton("end", end, !start)}
          </FormField>
        </div>

        {/* Duration read-out: the one number that says whether the two times
            picked mean what the operator thought they meant. */}
        <div
          className="rounded-xl px-3 py-2.5 flex items-center gap-2.5"
          style={{
            background: "var(--bg-inner)",
            border: `1px solid ${ahead ? "#ef4444" : longRun ? "#eab308" : "var(--border)"}`,
          }}
        >
          <Timer size={16} style={{ color: minutes ? "var(--text-2)" : "var(--text-4)", flexShrink: 0 }} />
          {minutes ? (
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-semibold" style={{ color: "var(--text-1)" }}>
                  {fmtDur(minutes, t)}
                </span>
                <span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>
                  {start} → {end}
                </span>
                {nextDay && (
                  <span
                    className="inline-flex items-center gap-1 text-[10px] max-md:text-xs font-semibold px-1.5 py-0.5 rounded"
                    style={{ background: "rgba(148,163,184,0.18)", color: "var(--text-2)" }}
                    title={t("idleCell.nextDayHint")}
                  >
                    <Sunrise size={10} />
                    {t("idleCell.nextDay")}
                  </span>
                )}
              </div>
              {ahead && (
                <div className="flex items-start gap-1.5 mt-1 text-[11px] leading-snug" style={{ color: "#ef4444" }}>
                  <AlertTriangle size={12} className="flex-shrink-0 mt-px" />
                  <span>{t("idleCell.futureTimeErr")}</span>
                </div>
              )}
              {longRun && (
                <div className="flex items-start gap-1.5 mt-1 text-[11px] leading-snug" style={{ color: "#eab308" }}>
                  <AlertTriangle size={12} className="flex-shrink-0 mt-px" />
                  <span>{t("idleCell.longRunWarn")}</span>
                </div>
              )}
            </div>
          ) : (
            <span className="text-xs" style={{ color: "var(--text-4)" }}>{phone ? "—" : t("idleCell.pickBothTimes")}</span>
          )}
        </div>

        <FormField
          label={t("idleCell.stoppedQuestion")}
          required
          hint={lockedStopped ? t("idleCell.catHAlwaysStopped") : phone ? undefined : t("idleCell.stoppedHint")}
        >
          <SegmentedToggle
            fill
            size={phone ? "lg" : "md"}
            value={stopped}
            onChange={(v) => !lockedStopped && setStopped(v)}
            options={[
              {
                value: true,
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <Square size={12} />{t("idleCell.stopped")}
                  </span>
                ),
                title: t("idleCell.stopped"),
              },
              {
                value: false,
                label: (
                  <span className="inline-flex items-center gap-1.5">
                    <Play size={12} />{t("idleCell.notStopped")}
                  </span>
                ),
                title: t("idleCell.notStopped"),
                disabled: lockedStopped,
              },
            ]}
          />
        </FormField>

        <FormField label={t("idleCell.note")} required error={err || undefined}>
          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={phone ? F.notePh : t("idleCell.notePlaceholder")}
            className="w-full rounded-lg px-3 py-2 text-base md:text-sm outline-none resize-y"
            style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-1)" }}
          />
        </FormField>
      </Modal>

      {guide && open && (
        <CategoryLegendModal
          catNames={CATS.map((c) => c.name)}
          catColors={CATS.map((c) => catColor(c.name))}
          onClose={() => setGuide(false)}
        />
      )}

      {/* Start: the whole clock, per the operator's call — a cell can wait at
          any hour, and a bound guessed from a shift would refuse honest data. */}
      <TimeWheelPicker
        open={picker === "start"}
        lo={startLo}
        hi={startHi}
        value={start || (base != null ? night[0] : "")}
        title={t("idleCell.startTime")}
        onConfirm={(v) => {
          setStart(v);
          // An end equal to the new start would read as "crossed midnight" and
          // become a silent 24-hour stop — drop it and let it be re-picked.
          if (end && toMin(end) === toMin(v)) setEnd("");
          setPicker(null);
        }}
        onClose={() => setPicker(null)}
      />
      {/* End: bounded to AFTER the start and shorter than a day. The wheel
          renders extended hours as wall clock, so scrolling past 23:59 simply
          continues into the next morning. */}
      <TimeWheelPicker
        open={picker === "end" && !!endWindow && endWindow.hi >= endWindow.lo}
        lo={endWindow?.lo}
        hi={endWindow?.hi}
        value={end}
        title={t("idleCell.endTime")}
        onConfirm={(v) => { setEnd(v); setPicker(null); }}
        onClose={() => setPicker(null)}
      />
    </>
  );
}
