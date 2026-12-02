// «Liderlar KPI» → Muvofiqlik — an admin drops HR's monthly «Соответствие»
// workbook for the month on screen (`POST /api/category-compliance/hr`). The
// server rebuilds every cell's workers and stores the month only when each
// cell averages to HR's own figure; otherwise the row says why and nothing
// changes. A re-upload replaces the month.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import { UploadDropzone, FileStateList, useFileStates } from "../ui/UploadDropzone";
import api from "../../utils/api";
import { fill } from "../../pages/leadersKpiText";

const XLSX = { "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"] };

export default function ComplianceUpload({ onClose, ym, mLabel, T, onSaved }) {
  const H = T.cpHr;
  const qc = useQueryClient();
  const fs = useFileStates();
  const [busy, setBusy] = useState(false);

  const send = async (files) => {
    if (!files.length || busy) return;
    const [{ id, file }] = fs.begin(files.slice(0, 1));
    setBusy(true);
    const fd = new FormData();
    fd.append("file", file, file.name);
    try {
      const { data } = await api.post("/api/category-compliance/hr", fd, {
        params: { month: ym },
        onUploadProgress: (e) => {
          const pct = e.total ? Math.round((e.loaded / e.total) * 100) : 50;
          fs.patch(id, { progress: pct, status: pct >= 100 ? "processing" : "uploading" });
        },
      });
      fs.patch(id, { status: "ok", progress: 100, detail: fill(H.upDone, { c: data.cells, p: data.people }) });
      qc.invalidateQueries({ queryKey: ["cc-people"] });
      onSaved?.();
    } catch (e) {
      // `utils/api` flattens `detail` to text; the structure stays in `detail_raw`.
      const raw = e?.response?.data?.detail_raw;
      const why = raw?.code === "hr_month" ? fill(H.upWrongMonth, { m: raw.month }) : e?.response?.data?.detail;
      fs.patch(id, { status: "error", progress: 100, detail: why || e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={H.upTitle} subtitle={mLabel} maxWidth="max-w-lg"
      icon={<Upload size={18} style={{ color: "var(--brand-text)" }} />}
      footer={<Button variant="secondary" onClick={onClose}>{T.done}</Button>}>
      <UploadDropzone multiple={false} busy={busy} onFiles={send} label={H.upDrop} accept={XLSX} />
      <FileStateList states={fs.states} busy={busy} className="mt-3" />
    </Modal>
  );
}
