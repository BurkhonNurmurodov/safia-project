// «Uskunalar tozaligi» — one machine on one shift of one day: every sending of
// it, newest first, each with its photos and what the AI said about them — under its
// round's heading on a day of rounds (2026-12-08).
import { useQuery } from "@tanstack/react-query";
import Modal from "../../components/ui/Modal";
import { SkeletonBlock } from "../../components/ui/Skeleton";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import api from "../../utils/api";
import { fill } from "./ecText";
import { StatusTag, ServerPhotos } from "./parts";
import { hhmm, useWhere, verdictWords } from "./ecUtil";

export default function ItemDialog({ item, day, T, onClose }) {
  const { tx, tl } = useTranslit();
  const where = useWhere();
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["equipment-clean-item", item?.id, item?.shift, day],
    queryFn: () => api.get(`/api/equipment-clean/item/${item.id}`, {
      params: { shift: item.shift || 1, ...(day ? { day } : {}) },
    }).then((r) => r.data),
    enabled: !!item,
    refetchInterval: (q) => (q.state.data?.status === "pending" ? 4000 : false),
  });
  if (!item) return null;
  const shown = data || item;
  const history = data?.history || [];
  const person = [shown.shift && fill(T.shiftN, { s: shown.shift }), shown.person && tl(shown.person.name)]
    .filter(Boolean).join(" · ");
  const multi = (shown.rounds?.length || 1) > 1;

  return (
    <Modal open onClose={onClose} title={tx(shown.name)} maxWidth="max-w-xl"
      subtitle={<>{where(shown, { link: false })}{person && <><span aria-hidden> · </span>{person}</>}</>}>
      {isPending && (
        <div className="space-y-3" aria-hidden>
          <SkeletonBlock className="h-5 w-40" />
          <div className="grid grid-cols-3 gap-2">
            {[0, 1, 2].map((i) => <SkeletonBlock key={i} className="aspect-square w-full rounded-xl" />)}
          </div>
        </div>
      )}
      {isError && !data && (
        <div className="py-6 text-center text-sm" style={{ color: "var(--text-3)" }}>
          {T.loadFail} · <button type="button" className="underline underline-offset-2" onClick={() => refetch()}>{T.retry}</button>
        </div>
      )}
      {data && history.length === 0 && (
        <div className="py-6 text-center text-sm" style={{ color: "var(--text-3)" }}>{T.noSend}</div>
      )}
      {history.map((c, i) => {
        // a round's heading over its first (newest) sending; one round: «earlier» over the rest
        const head = multi ? i === 0 || history[i - 1].round !== c.round : i === 1;
        return (
          <div key={c.id}>
            {head && (
              <div className={`${i ? "pt-2" : ""} pb-3 text-[11px] font-semibold uppercase tracking-wider`}
                style={{ color: "var(--text-3)", borderTop: i ? "1px solid var(--border)" : undefined }}>
                {multi ? fill(T.roundN, { i: c.round }) : T.earlier}
              </div>
            )}
            <Sending check={c} T={T} name={tx(shown.name)} />
          </div>
        );
      })}
      {(shown.setup?.length > 0 || shown.setup_dirty?.length > 0) && (
        // what the AI compares every sending with (2026-12-16): the machine
        // clean, and the machine not clean
        <div className="pt-2 space-y-3" style={{ borderTop: history.length ? "1px solid var(--border)" : undefined }}>
          <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{T.machinePhotos}</div>
          {[["setup", T.st.kind.clean], ["setup_dirty", T.st.kind.dirty]].map(([k, label]) => shown[k]?.length > 0 && (
            <div key={k}>
              <div className="pb-1.5 text-xs" style={{ color: "var(--text-3)" }}>{label}</div>
              <ServerPhotos ids={shown[k]} T={T} setup />
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

function Sending({ check, T, name }) {
  const { lang } = useLang();
  const { tl } = useTranslit();
  const { reason, findings, failed } = verdictWords(check, T, lang);
  const other = (check.verdict?.flags || []).includes("other_machine");
  return (
    <div className="space-y-2.5 pb-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <StatusTag status={check.status} T={T} />
        <span className="text-xs tabular-nums" style={{ color: "var(--text-3)" }}>
          {fill(T.sentBy, { name: tl(check.by || ""), time: hhmm(check.at) }).replace(/^ · /, "")}
          {check.late && <span className="ml-1.5 font-medium" style={{ color: "var(--status-over)" }}>· {T.an.res.late}</span>}
        </span>
      </div>
      {check.photos?.length > 0 && <ServerPhotos ids={check.photos} T={T} />}
      {failed && <p className="text-[13px]" style={{ color: "var(--status-warn)" }}>{T.aiFailed}</p>}
      {other && <p className="text-[13px] font-medium" style={{ color: "var(--status-warn)" }}>{fill(T.otherHint, { name })}</p>}
      {reason && <p className="text-[13px] leading-snug" style={{ color: "var(--text-1)" }}>{reason}</p>}
      {findings.length > 0 && (
        <ul className="space-y-0.5 text-xs" style={{ color: "var(--text-2)" }}>
          {findings.map((f, i) => <li key={i} className="flex gap-1.5"><span aria-hidden>–</span><span>{f}</span></li>)}
        </ul>
      )}
    </div>
  );
}
