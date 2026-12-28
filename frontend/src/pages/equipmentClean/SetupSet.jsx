// One setup set of a machine — clean, or not clean — as «Sozlash» shows it: the
// photos in force, the attempt being read or the one the AI refused (and why),
// and the three-frame form that sends a new set. Drawn by the setup dialog of
// «Uskunalar tozaligi» (Setup.jsx) and by the machine's window on «Uskunalar»
// (EquipmentPhotos.jsx) — one body, so a set reads and is replaced the same way
// wherever it is opened.
import { useState } from "react";
import { Loader2 } from "lucide-react";
import Button from "../../components/ui/Button";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import { fill } from "./ecText";
import { ServerPhotos } from "./parts";
import { ShotForm } from "./MyMachines";
import { dayTime, verdictWords } from "./ecUtil";
import { STATE, setOf, stateOf } from "./setupState";

// One set's state, as a coloured word with its glyph.
export function SetTag({ state, S }) {
  const s = STATE[state];
  const { Icon } = s;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium" style={{ color: s.ink }}>
      <Icon size={14} className={`flex-shrink-0 ${s.spin ? "animate-spin" : ""}`} aria-hidden />
      {S.setState[state]}
    </span>
  );
}

// `plain` leaves out the caption over the photos in force — for a surface that
// already heads them (the window's tab is itself «Qabul qilingan rasmlar»).
export function SetPanel({ row, kind, name, photos, T, toast, onSent, plain = false }) {
  const { t, lang } = useLang();
  const { tl } = useTranslit();
  const S = T.st;
  const set = setOf(row, kind);
  const state = stateOf(set);
  const [again, setAgain] = useState(false);
  const now = set.now;
  const last = set.last;
  const showForm = state !== "pending" && (!now || again);

  return (
    <div className="space-y-4">
      {now && (
        <section>
          <div className="pb-2 flex items-center justify-between gap-3">
            {!plain && <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{S.photos}</span>}
            <span className="text-xs" style={{ color: "var(--text-3)" }}>
              {fill(S.byAt, { name: tl(now.by || ""), t: dayTime(now.judged_at || now.at, t) }).replace(/^ · /, "")}
            </span>
          </div>
          <ServerPhotos ids={now.photos} T={T} setup />
        </section>
      )}

      {last && (last.status === "pending" || last.status === "rejected") && (
        <Attempt setup={last} kind={kind} T={T} lang={lang} />
      )}

      {showForm ? (
        <section>
          {now && <div className="pb-2 text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>{S.replace}</div>}
          <p className="text-[13px] leading-snug" style={{ color: "var(--text-2)" }}>{S.rule[kind]}</p>
          {now && <p className="mt-1 text-xs" style={{ color: "var(--text-3)" }}>{S.replaceNote}</p>}
          <ShotForm item={{ ...row, status: "todo", key: `setup:${row.id}:${kind}` }} name={name} photos={photos} T={T}
            url={`/api/equipment-clean/${row.id}/setup`} fields={{ kind }} upload
            toast={toast} onSent={() => { setAgain(false); onSent(); }} />
        </section>
      ) : now && state !== "pending" && (
        <Button variant="secondary" size="lg" className="w-full" onClick={() => setAgain(true)}>{S.replace}</Button>
      )}
    </div>
  );
}

// The attempt being read, or the one the AI refused — and why.
function Attempt({ setup, kind, T, lang }) {
  const S = T.st;
  if (setup.status === "pending") {
    return (
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0 flex items-start gap-2 text-[13px] leading-snug" style={{ color: "var(--kpi-blue)" }} role="status">
          <Loader2 size={16} className="animate-spin flex-shrink-0 mt-px" aria-hidden />
          <span>{setup.waiting ? T.waitingAi : S.checking}</span>
        </div>
        <div className="w-[132px] flex-shrink-0"><ServerPhotos ids={setup.photos} T={T} small setup /></div>
      </div>
    );
  }
  const { reason, findings, failed } = verdictWords(setup, T, lang);
  const flags = setup.verdict?.flags || [];
  const hint = failed ? T.aiFailed
    : flags.includes("mixed") ? S.hint.mixed
      : flags.includes("off_topic") ? S.hint.off_topic
        : flags.includes("not_dirty") ? S.hint.not_dirty
          : kind === "clean" && (flags.includes("dirty") || flags.includes("dirty_place")) ? S.hint.dirty
            : T.unclearHint;
  return (
    <div className="rounded-xl p-3" style={{ background: "color-mix(in srgb, #ef4444 9%, transparent)", border: "1px solid color-mix(in srgb, #ef4444 28%, transparent)" }}>
      <div className="flex items-start justify-between gap-3">
        <span className="pt-0.5 text-[13px] font-medium" style={{ color: "var(--status-bad)" }}>
          {S.last} · {S.setState.rejected}
        </span>
        {setup.photos?.length > 0 && (
          <div className="w-[120px] flex-shrink-0"><ServerPhotos ids={setup.photos} T={T} small setup /></div>
        )}
      </div>
      {reason && <p className="mt-2 text-[13px] leading-snug" style={{ color: "var(--text-1)" }}>{reason}</p>}
      {findings.length > 0 && kind === "clean" && (
        <ul className="mt-1.5 space-y-0.5 text-xs" style={{ color: "var(--text-2)" }}>
          {findings.map((f, i) => <li key={i} className="flex gap-1.5"><span aria-hidden>–</span><span>{f}</span></li>)}
        </ul>
      )}
      <p className="mt-2 text-xs font-medium" style={{ color: "var(--status-bad)" }}>{hint}</p>
    </div>
  );
}
