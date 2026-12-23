import DateRangePicker from "../ui/DateRangePicker";
import FormField from "../ui/FormField";
import TimeField from "../ui/TimeField";

/** When and where a sitting is held — day, hour, place, each of them optional.
 *  `value` is {held_on, held_at, place}, "" for one not set. */
export default function SittingWhen({ value, onChange, T }) {
  const set = (k) => (v) => onChange({ ...value, [k]: v || "" });
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label={T.heldOn}>
          <DateRangePicker single dateFrom={value.held_on} setDateFrom={set("held_on")} placeholder="—"
            triggerClassName="px-3 py-2 text-sm" />
        </FormField>
        <FormField label={T.heldAt}>
          <TimeField value={value.held_at} onChange={set("held_at")} aria-label={T.heldAt} />
        </FormField>
      </div>
      <FormField label={T.place}>
        <input value={value.place} onChange={(e) => set("place")(e.target.value)} placeholder={T.placePh} maxLength={200}
          autoComplete="off" className="w-full rounded-xl px-3 py-2 text-base sm:text-sm outline-none"
          style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" }} />
      </FormField>
    </>
  );
}
