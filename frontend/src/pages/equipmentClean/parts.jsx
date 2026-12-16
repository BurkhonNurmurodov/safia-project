// «Uskunalar tozaligi» — what both views draw the same way: a machine's day
// status and a sending's photos from the server.
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ProxyPhoto } from "../../components/leaders/ProofPhoto";
import Lightbox from "../../components/ui/Lightbox";
import api from "../../utils/api";
import { fill } from "./ecText";
import { STATUS } from "./ecUtil";

export function StatusTag({ status, T, compact = false }) {
  const s = STATUS[status] || STATUS.todo;
  const { Icon } = s;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap font-medium ${compact ? "text-xs" : "text-[13px]"}`}
      style={{ color: s.ink }}>
      <Icon size={compact ? 14 : 16} className={`flex-shrink-0 ${s.spin ? "animate-spin" : ""}`} aria-hidden />
      {T.status[status] || status}
    </span>
  );
}

// A machine's rounds of the day as dots, in order (2026-12-08: three a day) —
// each filled with its round's answer colour, a hollow grey ring while the
// round is not sent. A day before the rounds has one dot.
export function RoundDots({ rounds, T, size = 9 }) {
  if (!rounds?.length) return null;
  const label = rounds.map((s, i) => fill(T.roundTip, { i: i + 1, s: T.status[s] || s })).join(" · ");
  return (
    <span className="inline-flex items-center gap-1 flex-shrink-0" role="img" aria-label={label} title={label}>
      {rounds.map((s, i) => {
        const c = (STATUS[s] || STATUS.todo).fill;
        // a round the day did not owe: a dashed ring, never a hole to fill
        const hollow = s === "todo" || s === "skip";
        return (
          <span key={i} className="rounded-full flex-shrink-0"
            style={{ width: size, height: size, background: hollow ? "transparent" : c, border: `1.5px ${s === "skip" ? "dashed" : "solid"} ${c}` }} />
        );
      })}
    </span>
  );
}

// ── photos from the server ───────────────────────────────────────────────────
// a daily sending's photo, or (`setup`) one a machine was registered with
const photoUrl = (id, setup) => `/api/equipment-clean/${setup ? "setup-photo" : "photo"}/${id}`;
const blob = (id, thumb, setup) => api.get(photoUrl(id, setup), {
  responseType: "blob", params: thumb ? { s: "thumb" } : undefined, _browserKept: true,
});

function useFullPhoto(id, setup) {
  const { data } = useQuery({
    queryKey: ["equipment-clean-photo", setup ? "setup" : "day", id],
    queryFn: () => blob(id, false, setup).then((r) => r.data),
    enabled: id != null,
    staleTime: Infinity,
    retry: 0,
  });
  const url = useMemo(() => (data ? URL.createObjectURL(data) : null), [data]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  return url;
}

// A sending's photos as square tiles; a tap opens the full photo. `small`
// tiles (a thumb beside the AI's words) drop the failure's caption, which
// would not fit them. `setup`: the photos a machine was registered with.
export function ServerPhotos({ ids, T, small = false, setup = false }) {
  const [zoom, setZoom] = useState(null);
  const [tiles, setTiles] = useState({});
  const full = useFullPhoto(zoom != null ? ids[zoom] : null, setup);
  const n = ids.length;
  return (
    <>
      <div className={`grid grid-cols-3 ${small ? "gap-1.5" : "gap-2"}`}>
        {ids.map((id, i) => (
          <div key={id} className="aspect-square w-full">
            <ProxyPhoto thumb failCaption={!small} T={T} className="" deps={[id, setup]}
              load={() => blob(id, true, setup)}
              onReady={(url) => setTiles((t) => ({ ...t, [i]: url }))}
              zoomLabel={fill(T.photoOf, { i: i + 1, n })}
              onClick={() => setZoom(i)} />
          </div>
        ))}
      </div>
      <Lightbox src={zoom != null ? full || tiles[zoom] : null} onClose={() => setZoom(null)}
        alt={zoom != null ? fill(T.photoOf, { i: zoom + 1, n }) : ""}
        onPrev={zoom > 0 ? () => setZoom(zoom - 1) : undefined}
        onNext={zoom != null && zoom < n - 1 ? () => setZoom(zoom + 1) : undefined}
        prevLabel={T.prev} nextLabel={T.next} />
    </>
  );
}
