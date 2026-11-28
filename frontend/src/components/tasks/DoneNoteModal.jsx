/**
 * The closing note a LEADER's task asks for before it is marked done (the
 * operator, 2026-11-28: «make finishing a leader's task require a comment like
 * concerns»). The status PATCH posts it into the task's thread as its
 * «resolution» message; the server refuses a done without it.
 *
 * Opened by /tasks and «Rahbariyat vazifalari» whenever `needsDoneNote(row)`.
 */
import { useState } from "react";
import { Check } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import FormField from "../ui/FormField";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { KIND_LEADER } from "../../utils/taskTiers";

// A leader's task flipping INTO done — the one save the server asks a note for.
export const needsDoneNote = (kind, from, to) =>
  (kind || KIND_LEADER) === KIND_LEADER && to === "done" && from !== "done";

export default function DoneNoteModal({ text, saving, error, onClose, onSubmit }) {
  const { t } = useLang();
  const { tx } = useTranslit();
  const [note, setNote] = useState("");
  const [missing, setMissing] = useState(false);
  const submit = () => (note.trim() ? onSubmit(note.trim()) : setMissing(true));

  return (
    <Modal
      onClose={onClose}
      title={t("tasks.doneTitle")}
      subtitle={tx(text || "").slice(0, 90)}
      icon={<Check size={16} />}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button loading={saving} onClick={submit}>{t("tasks.status.done")}</Button>
        </>
      }
    >
      <FormField label={t("tasks.doneNote")} required
                 error={missing && !note.trim() ? t("tasks.noteRequired") : error}>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          maxLength={4000}
          placeholder={t("tasks.doneNoteHint")}
          className="w-full rounded-lg px-3 py-2 text-sm outline-none resize-none"
          style={{ background: "var(--bg-inner)", border: "1px solid var(--border-md)", color: "var(--text-1)" }}
        />
      </FormField>
    </Modal>
  );
}
