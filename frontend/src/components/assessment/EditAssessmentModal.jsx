import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import FormField from "../ui/FormField";
import SegmentedToggle from "../ui/SegmentedToggle";
import SittingWhen from "./SittingWhen";
import api from "../../utils/api";
import { useAT, errText, POSITIONS } from "./assessmentUtil";

/** Correct what a sitting is FOR and when and where it is held (2026-12-22) — the
 *  candidates imported from a file arrive with no day. Nothing else moves:
 *  the ticket, the seats and the grades stay as they are. */
export default function EditAssessmentModal({ data, subtitle, onClose, onSaved }) {
  const T = useAT();
  const qc = useQueryClient();
  const [position, setPosition] = useState(data.position);
  const was = { held_on: data.held_on || "", held_at: data.held_at || "", place: data.place || "" };
  const [when, setWhen] = useState(was);
  const save = useMutation({
    mutationFn: () => api.put(`/api/assessment/assessments/${data.id}`, { position, ...when }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["assessment-list"] });
      qc.invalidateQueries({ queryKey: ["assessment-tickets"] });
      onSaved();
    },
  });
  const changed = position !== data.position || Object.keys(was).some((k) => when[k] !== was[k]);

  return (
    <Modal open onClose={onClose} title={T.sittingEditTitle} subtitle={subtitle} icon={<Pencil size={18} />} dirty={changed}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose}>{T.cancel}</Button>
          <Button onClick={() => save.mutate()} disabled={!changed || save.isPending} loading={save.isPending}>{T.save}</Button>
        </>
      )}>
      <FormField label={T.colPosition} required hint={T.positionHint}>
        <SegmentedToggle fill value={position} onChange={setPosition} ariaLabel={T.colPosition}
          options={POSITIONS.map((p) => [p, T.position[p]])} />
      </FormField>
      <SittingWhen value={when} onChange={setWhen} T={T} />
      {save.isError && <div role="alert" className="text-xs" style={{ color: "var(--status-bad)" }}>{errText(save.error, T)}</div>}
    </Modal>
  );
}
