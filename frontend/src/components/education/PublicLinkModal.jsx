import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Globe, RefreshCw } from "lucide-react";
import Modal from "../ui/Modal";
import Button from "../ui/Button";
import ConfirmDialog from "../ui/ConfirmDialog";
import FormField from "../ui/FormField";
import { SkeletonBlock } from "../ui/Skeleton";
import { useToast } from "../ui/Toast";
import api from "../../utils/api";
import { copyText } from "../../utils/copyText";
import { useAT, errText } from "../assessment/assessmentUtil";

const KEY = ["education-public-link"];

/** «Ochiq havola» — the address that opens «Ta'lim» with no sign-in: copy it,
 *  or replace it so the old one stops opening. Its managers' alone. */
export default function PublicLinkModal({ onClose }) {
  const T = useAT();
  const qc = useQueryClient();
  const toast = useToast();
  const [asking, setAsking] = useState(false);
  const q = useQuery({
    queryKey: KEY, staleTime: 0,
    queryFn: () => api.get("/api/education/public-link").then((r) => r.data),
  });
  const rotate = useMutation({
    mutationFn: () => api.post("/api/education/public-link/rotate").then((r) => r.data),
    onSuccess: (d) => { qc.setQueryData(KEY, d); setAsking(false); toast.success(T.pubReplaced); },
  });
  const url = q.data?.url;
  const copy = async () => ((await copyText(url)) ? toast.success(T.matLinkCopied) : toast.error(T.pubCopyFailed));
  return (
    <Modal open onClose={onClose} title={T.pubLink} subtitle={T.pubLinkSub} icon={<Globe size={18} />}
      footer={(
        <>
          <Button variant="secondary" icon={RefreshCw} onClick={() => setAsking(true)} disabled={!url}>{T.pubReplace}</Button>
          <Button icon={Copy} onClick={copy} disabled={!url}>{T.pubCopy}</Button>
        </>
      )}>
      <FormField label={T.pubAddress} error={q.isError ? errText(q.error, T) : undefined}>
        {url ? (
          <div className="select-all break-all rounded-xl px-3 py-2 text-sm"
            style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" }}>{url}</div>
        ) : <SkeletonBlock className="h-[38px] w-full rounded-xl" />}
      </FormField>
      {asking && (
        <ConfirmDialog title={T.pubReplaceQ} message={T.pubReplaceMsg} confirmLabel={T.pubReplace} tone="danger" icon={RefreshCw}
          loading={rotate.isPending} error={rotate.isError ? errText(rotate.error, T) : null}
          onCancel={() => { rotate.reset(); setAsking(false); }} onConfirm={() => rotate.mutate()} />
      )}
      {toast.node}
    </Modal>
  );
}
