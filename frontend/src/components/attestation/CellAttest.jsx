import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Award, ChevronRight } from "lucide-react";
import { useCanOpen } from "../people/peopleUtil";
import { useTranslit } from "../../utils/transliterate";
import api from "../../utils/api";
import { fill, useAttestationT } from "../../pages/attestationText";

/** /cells/:id's attestation line: how many of the cell's people learn tested,
 *  passed, need help, and who is ready to lead it — one press opens
 *  «Attestatsiya» on this cell. Nothing for a viewer without the page, or a
 *  cell nobody was tested in. */
export default function CellAttest({ cellId }) {
  const T = useAttestationT();
  const { tl } = useTranslit();
  const navigate = useNavigate();
  const can = useCanOpen("attestation");
  const res = useQuery({
    queryKey: ["attestation-cell", cellId],
    queryFn: () => api.get(`/api/attestation/cell/${cellId}`).then((r) => r.data),
    enabled: can && Boolean(cellId),
    retry: false,
  });
  const d = res.data;
  if (!d || !d.tested) return null;
  const ready = d.ready.length
    ? fill(T.cellReady, { names: d.ready.map((p) => tl(p.name)).join(", ") })
    : T.cellNoReady;
  return (
    <button type="button" onClick={() => navigate(`/attestation?cell=${cellId}`)}
      className="w-full rounded-2xl px-4 py-3 flex items-center gap-3 text-left hover:bg-[var(--bg-inner)]"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
      <span className="grid place-items-center w-8 h-8 rounded-lg flex-shrink-0" style={{ background: "rgba(34,197,94,0.14)", color: "#22c55e" }}>
        <Award size={16} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm tabular-nums" style={{ color: "var(--text-1)" }}>
          {fill(T.cellLine, { t: d.tested, p: d.passed, f: d.failed })}
        </span>
        <span className="block text-xs truncate" style={{ color: d.ready.length ? "var(--text-2)" : "var(--status-warn)" }}>{ready}</span>
      </span>
      <ChevronRight size={16} className="flex-shrink-0" style={{ color: "var(--text-3)" }} aria-hidden />
    </button>
  );
}
