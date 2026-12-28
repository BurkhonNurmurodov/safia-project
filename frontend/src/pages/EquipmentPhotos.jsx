// «Uskunalar» — the «Qabul qilingan rasmlar» tab of a machine's window
// (2026-12-28, the operator: «History and Accepted Photos should be also
// visible and editable in there»): the machine's two setup sets — clean, and
// not clean — as «Uskunalar tozaligi» · «Sozlash» keeps them, read from the
// same answer under the same query key (`GET /api/equipment-clean/setup`), and
// REPLACED here through the same three-frame form (`SetPanel`): a new set is
// sent, the AI reads it, and it takes the old one's place once accepted.
//
// The window is wide, so the two sets stand side by side — each headed by where
// it stands — instead of behind a second toggle under the window's tabs. The
// tab is drawn only for whoever sets machines up (`equipment.setup`, admins);
// a machine outside a plant-bound specialist's reach is not in their answer
// and says so.
//
// Its own chunk (the camera, the photo tiles): loaded when the tab first opens.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, RotateCw } from "lucide-react";
import Button from "../components/ui/Button";
import EmptyState from "../components/ui/EmptyState";
import { SkeletonBlock } from "../components/ui/Skeleton";
import { useTranslit } from "../utils/transliterate";
import api from "../utils/api";
import { KEY, KINDS, reading, setOf, stateOf } from "./equipmentClean/setupState";
import { SetPanel, SetTag } from "./equipmentClean/SetupSet";

const tile = "min-w-0 rounded-xl border p-3.5";

/**
 * id      the machine
 * active  is the tab the one on screen — the panel stays mounted behind the
 *         other tabs so frames already taken survive a look at them, and reads
 *         nothing while it is hidden
 * T, ET   the page's words and «Uskunalar tozaligi»'s
 * toast   (message, tone) — the form's own notices
 */
export default function EquipmentPhotos({ id, active, T, ET, toast }) {
  const { tx } = useTranslit();
  const qc = useQueryClient();
  const S = ET.st;
  const q = useQuery({
    queryKey: KEY,
    queryFn: () => api.get("/api/equipment-clean/setup").then((r) => r.data),
    enabled: active,
    staleTime: 10_000,
    // the AI reads a set in seconds: the answer is read again while it does
    refetchInterval: (query) => (active && query.state.data?.rows?.some((r) => r.id === id && reading(r)) ? 4000 : false),
  });
  const row = q.data?.rows?.find((r) => r.id === id);

  if (!q.data && q.isError) {
    return <EmptyState tone="danger" icon={AlertTriangle} title={T.errTitle} message={T.errMsg} showUploadLink={false} height="h-56"
      action={<Button variant="secondary" onClick={() => q.refetch()} icon={<RotateCw size={14} />}>{T.retry}</Button>} />;
  }
  if (!q.data) {
    return (
      <div className="grid md:grid-cols-2 gap-4" aria-busy="true">
        {KINDS.map((k) => (
          <div key={k} className={tile} style={{ borderColor: "var(--border)" }}>
            <SkeletonBlock className="h-4 w-28" />
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[0, 1, 2].map((i) => <SkeletonBlock key={i} className="aspect-square w-full rounded-lg" />)}
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (!row) {
    return <EmptyState title={T.pNoReach} message="" showUploadLink={false} height="h-56" />;
  }

  return (
    <div className="min-w-0">
      <p className="mb-4 text-[13px] leading-snug" style={{ color: "var(--text-2)" }}>{S.intro}</p>
      <div className="grid md:grid-cols-2 gap-4 items-start">
        {KINDS.map((k) => (
          <section key={k} className={tile} style={{ borderColor: "var(--border)" }} aria-label={S.kind[k]}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h4 className="text-[13px] font-semibold" style={{ color: "var(--text-1)" }}>{S.kind[k]}</h4>
              <SetTag state={stateOf(setOf(row, k))} S={S} />
            </div>
            <SetPanel plain row={row} kind={k} name={tx(row.name)} photos={q.data.photos || 3} T={ET} toast={toast}
              onSent={() => qc.invalidateQueries({ queryKey: KEY })} />
          </section>
        ))}
      </div>
    </div>
  );
}
