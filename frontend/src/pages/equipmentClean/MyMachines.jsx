// «Uskunalar tozaligi» — the responsible person's day: their machines as a
// list that empties itself. A machine still owing photos is a card with three
// frames and ONE button that always does the next thing («2 more photos» opens
// the camera, then «Send»); a machine the AI found clean (or one reported
// broken) leaves the list for «Tayyor» below. It opens with the machines the
// AI sent back on top; after that it never reorders under a thumb — a card
// keeps its place while the AI reads it, and only a finished machine leaves.
import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, ChevronRight, Loader2, Send, X } from "lucide-react";
import KPICard from "../../components/ui/KPICard";
import { Meter } from "../../components/ui/Meter";
import Button from "../../components/ui/Button";
import SegmentedToggle from "../../components/ui/SegmentedToggle";
import CameraSheet from "../../components/ui/CameraSheet";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import api from "../../utils/api";
import { inAndroidApp } from "../../utils/session";
import { fill } from "./ecText";
import { StatusTag, ServerPhotos } from "./parts";
import { STATUS, cameraClock, hhmm, shrinkPhoto, useWhere, verdictWords } from "./ecUtil";

const DONE = new Set(["clean", "broken"]);
const coll = new Intl.Collator(undefined, { numeric: true });
// the opening order: sent back first, then not sent, then being read
const RANK = { dirty: 0, unclear: 0, todo: 1, pending: 2 };
const firstOrder = (list, tx) => [...list]
  .sort((a, b) => (RANK[a.status] ?? 3) - (RANK[b.status] ?? 3) || coll.compare(tx(a.name), tx(b.name)))
  .map((i) => i.id);

export default function MyMachines({ mine, photos, T, onSent, onOpen, toast }) {
  const { tx } = useTranslit();
  const items = mine.items;
  const done = items.filter((i) => DONE.has(i.status));
  const openNow = useMemo(() => items.filter((i) => !DONE.has(i.status)), [items]);
  // The order is fixed the first time a machine is seen on this page: a new
  // answer of the day keeps every card where it was and adds a newcomer last.
  const [seq, setSeq] = useState(() => ({ items, ids: firstOrder(openNow, tx) }));
  let ids = seq.ids;
  if (seq.items !== items) {
    const known = new Set(ids);
    ids = [...ids, ...firstOrder(openNow.filter((i) => !known.has(i.id)), tx)];
    setSeq({ items, ids });
  }
  const byId = new Map(openNow.map((i) => [i.id, i]));
  const open = ids.map((id) => byId.get(id)).filter(Boolean);
  const n = items.length;
  const all = done.length === n;
  const pct = n ? Math.round((done.length * 100) / n) : 0;

  return (
    <div className="space-y-5">
      <KPICard
        label={T.readyToday}
        value={done.length}
        unit={fill(T.kOf, { n })}
        size="lg"
        valueColor={all ? "var(--status-ok)" : "var(--text-1)"}
        sub={all ? T.allDone : fill(T.perMachine, { n: photos })}
      >
        <Meter value={pct} color={STATUS.clean.fill} height={8} label={`${done.length} ${fill(T.kOf, { n })}`} />
      </KPICard>

      {open.length > 0 && (
        <section aria-labelledby="ec-to-shoot">
          <h2 id="ec-to-shoot" className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>
            {T.toShoot} <span className="tabular-nums" style={{ color: "var(--text-2)" }}>· {open.length}</span>
          </h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 items-start">
            {open.map((item) => (
              <MachineCard key={item.id} item={item} photos={photos} T={T} onSent={onSent} toast={toast} />
            ))}
          </div>
        </section>
      )}

      {done.length > 0 && (
        <section aria-labelledby="ec-done">
          <h2 id="ec-done" className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>
            {T.done} <span className="tabular-nums" style={{ color: "var(--text-2)" }}>· {done.length}</span>
          </h2>
          <ul className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            {done.map((item, i) => (
              <li key={item.id} style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
                <button type="button" onClick={() => onOpen(item)}
                  className="w-full flex items-center gap-3 px-4 py-3 min-h-[52px] text-left rounded-none hover:bg-[var(--bg-inner)]">
                  <span className="flex-1 min-w-0 truncate text-sm font-medium" style={{ color: "var(--text-1)" }}>{tx(item.name)}</span>
                  <StatusTag status={item.status} T={T} compact />
                  <span className="text-xs tabular-nums w-10 text-right" style={{ color: "var(--text-3)" }}>
                    {hhmm(item.check?.judged_at || item.check?.at)}
                  </span>
                  <ChevronRight size={16} className="flex-shrink-0" style={{ color: "var(--text-4)" }} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// ── one machine still owing its photos ──────────────────────────────────────
function MachineCard({ item, photos, T, onSent, toast }) {
  const { tx } = useTranslit();
  const where = useWhere();
  const check = item.check;
  const pending = item.status === "pending";
  const again = item.status === "dirty" || item.status === "unclear";

  return (
    <article id={`ec-m-${item.id}`} className="rounded-2xl p-4 min-w-0 scroll-mt-4"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }} aria-label={tx(item.name)}>
      <h3 className="text-[15px] font-semibold leading-snug" style={{ color: "var(--text-1)" }}>{tx(item.name)}</h3>
      <div className="mt-0.5 text-xs leading-relaxed" style={{ color: "var(--text-3)" }}>{where(item)}</div>

      {pending && check ? (
        <div className="mt-3 flex items-center gap-3">
          <div className="flex-1 min-w-0 flex items-start gap-2 text-[13px] leading-snug" style={{ color: "var(--kpi-blue)" }} role="status">
            <Loader2 size={16} className="animate-spin flex-shrink-0 mt-px" aria-hidden />
            <span>{check.waiting ? T.waitingAi : T.checking}</span>
          </div>
          <div className="w-[132px] flex-shrink-0"><ServerPhotos ids={check.photos} T={T} small /></div>
        </div>
      ) : (
        <>
          {again && check && <Verdict check={check} photos={photos} T={T} />}
          <ShotForm item={item} name={tx(item.name)} photos={photos} T={T} onSent={onSent} toast={toast} />
        </>
      )}
    </article>
  );
}

// What the AI said about the last photos — why the machine is back on the list.
function Verdict({ check, photos, T }) {
  const { lang } = useLang();
  const { reason, findings, failed } = verdictWords(check, T, lang);
  const s = STATUS[check.status] || STATUS.unclear;
  const hint = failed ? T.aiFailed : check.status === "dirty" ? fill(T.dirtyHint, { n: photos }) : T.unclearHint;
  return (
    <div className="mt-3 rounded-xl p-3" style={{ background: `color-mix(in srgb, ${s.fill} 9%, transparent)`, border: `1px solid color-mix(in srgb, ${s.fill} 28%, transparent)` }}>
      <div className="flex items-start justify-between gap-3">
        <span className="pt-0.5"><StatusTag status={check.status} T={T} /></span>
        {check.photos?.length > 0 && (
          <div className="w-[120px] flex-shrink-0"><ServerPhotos ids={check.photos} T={T} small /></div>
        )}
      </div>
      {reason && <p className="mt-2 text-[13px] leading-snug" style={{ color: "var(--text-1)" }}>{reason}</p>}
      {findings.length > 0 && (
        <ul className="mt-1.5 space-y-0.5 text-xs" style={{ color: "var(--text-2)" }}>
          {findings.map((f, i) => <li key={i} className="flex gap-1.5"><span aria-hidden>–</span><span>{f}</span></li>)}
        </ul>
      )}
      <p className="mt-2 text-xs font-medium" style={{ color: s.ink }}>{hint}</p>
    </div>
  );
}

// The three frames, «works / broken», and the button that always does the next
// thing. A photo is read for its camera clock BEFORE it is shrunk (the shrink
// drops it), then kept here until it is sent.
//
// Where the device's camera input is not honoured — the Safia IMS Android app
// hands `capture` to the FILE picker — a frame opens the in-page camera
// (`CameraSheet`) instead: it fills the frame tapped, then each empty one in
// turn, and closes when none is left (2026-12-07). Everywhere else the input
// opens the phone's own camera, as before.
const IN_PAGE_CAMERA = inAndroidApp();

function ShotForm({ item, name, photos, T, onSent, toast }) {
  const [broken, setBroken] = useState(false);
  const [note, setNote] = useState("");
  const [shots, setShots] = useState(() => Array(photos).fill(null));
  const [working, setWorking] = useState(() => Array(photos).fill(false));
  const [bad, setBad] = useState(null);
  const [busy, setBusy] = useState(false);
  // the frame the in-page camera is filling, or null while it is closed
  const [camAt, setCamAt] = useState(null);
  const inputs = useRef([]);
  const live = useRef(shots);
  useEffect(() => { live.current = shots; }, [shots]);
  // every preview made here is let go when the card leaves
  useEffect(() => () => live.current.forEach((s) => s && URL.revokeObjectURL(s.url)), []);

  const have = shots.filter(Boolean).length;
  const next = shots.findIndex((s) => !s);
  const left = photos - have;

  const take = (i) => (IN_PAGE_CAMERA ? setCamAt(i) : inputs.current[i]?.click());
  const put = (i, shot) => setShots((cur) => {
    const out = [...cur];
    if (out[i]) URL.revokeObjectURL(out[i].url);
    out[i] = shot;
    return out;
  });
  const onPick = async (i, e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setWorking((w) => w.map((v, j) => (j === i ? true : v)));
    const taken = await cameraClock(file);
    const ready = await shrinkPhoto(file);
    setWorking((w) => w.map((v, j) => (j === i ? false : v)));
    put(i, { file: ready, url: URL.createObjectURL(ready), taken });
    if (bad === i) setBad(null);
  };

  // A shot from the in-page camera: its clock is the one it was taken at.
  const onCamShot = async (file, taken) => {
    const i = camAt;
    if (i == null) return;
    const ready = await shrinkPhoto(file);
    put(i, { file: ready, url: URL.createObjectURL(ready), taken });
    if (bad === i) setBad(null);
    const after = shots.findIndex((s, j) => j !== i && !s);
    setCamAt(after >= 0 ? after : null);
  };
  // The camera could not open: the file picker for the same frame, from the tap.
  const camFile = () => {
    const i = camAt;
    setCamAt(null);
    if (i != null) inputs.current[i]?.click();
  };

  const send = async () => {
    setBusy(true);
    const fd = new FormData();
    shots.forEach((s, i) => {
      fd.append("photos", s.file, `photo-${i + 1}.jpg`);
      fd.append("taken", s.taken || "");
    });
    fd.append("broken", broken ? "true" : "false");
    if (broken && note.trim()) fd.append("note", note.trim());
    try {
      const { data } = await api.post(`/api/equipment-clean/${item.id}/send`, fd);
      toast(broken ? T.sentBroken : T.sent, "success");
      onSent(data);
    } catch (err) {
      const raw = err?.response?.data?.detail_raw;
      const code = raw && typeof raw === "object" ? raw.code : null;
      const slot = raw && typeof raw === "object" && Number.isInteger(raw.slot) ? raw.slot : null;
      toast(fill(T.err[code] || T.err.other, { i: (slot ?? 0) + 1, n: photos }), "error");
      if (slot != null) {
        put(slot, null);
        setBad(slot);
      }
      if (code === "pending" || code === "done") onSent(null);
    } finally {
      setBusy(false);
    }
  };

  const ready = have === photos;
  return (
    <div className="mt-3 space-y-3">
      <SegmentedToggle fill value={broken} onChange={setBroken} ariaLabel={T.stateLabel}
        options={[
          { value: false, label: T.working },
          { value: true, label: T.broken, activeBg: STATUS.broken.fill, activeFg: "#fff" },
        ]} />

      <div className="grid grid-cols-3 gap-2">
        {shots.map((s, i) => (
          <Frame key={i} i={i} shot={s} busy={working[i]} bad={bad === i} T={T}
            onTake={() => take(i)} onRemove={() => put(i, null)}
            inputRef={(el) => { inputs.current[i] = el; }} onPick={(e) => onPick(i, e)} />
        ))}
      </div>

      {broken && (
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={T.notePh}
          aria-label={T.notePh}
          className="w-full px-3 py-2.5 rounded-xl text-base md:text-sm outline-none focus:border-[var(--brand)]"
          style={{ background: "var(--bg-inner)", border: "1px solid var(--border)", color: "var(--text-1)" }} />
      )}

      <Button size="lg" className="w-full" loading={busy} disabled={busy || working.some(Boolean)}
        variant={ready ? "primary" : "secondary"}
        icon={ready ? Send : Camera}
        onClick={ready ? send : () => take(next)}>
        {ready ? T.send : left === 1 ? T.moreOne : fill(T.moreN, { n: left })}
      </Button>

      {IN_PAGE_CAMERA && (
        <CameraSheet open={camAt != null} onClose={() => setCamAt(null)} onShot={onCamShot} onFile={camFile}
          title={name} step={camAt != null ? fill(T.camStep, { i: camAt + 1, n: photos }) : ""} />
      )}
    </div>
  );
}

function Frame({ i, shot, busy, bad, T, onTake, onRemove, inputRef, onPick }) {
  const label = fill(T.photoN, { i: i + 1 });
  return (
    <div className="relative aspect-square">
      <input ref={inputRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1}
        aria-hidden onChange={onPick} />
      <button type="button" onClick={onTake} aria-label={fill(T.addPhoto, { i: i + 1 })}
        className="absolute inset-0 rounded-xl overflow-hidden grid place-items-center transition-colors"
        style={shot
          ? { border: bad ? "2px solid var(--status-bad)" : "1px solid var(--border)", background: "var(--bg-inner)" }
          : { border: `1.5px dashed ${bad ? "var(--status-bad)" : "var(--text-4)"}`, background: "var(--bg-inner)" }}>
        {shot ? (
          <img src={shot.url} alt={label} className="w-full h-full object-cover" />
        ) : busy ? (
          <Loader2 size={20} className="animate-spin" style={{ color: "var(--text-3)" }} aria-hidden />
        ) : (
          <span className="flex flex-col items-center gap-1" style={{ color: bad ? "var(--status-bad)" : "var(--text-3)" }}>
            <Camera size={20} aria-hidden />
            <span className="text-[11px] font-medium">{label}</span>
          </span>
        )}
      </button>
      {shot && (
        // 28px on sight, 44px to a finger: the pad reaches past the frame's corner
        <button type="button" onClick={onRemove} aria-label={fill(T.removePhoto, { i: i + 1 })}
          className="absolute -top-2 -right-2 w-11 h-11 grid place-items-center rounded-full">
          <span className="grid place-items-center w-7 h-7 rounded-full shadow"
            style={{ background: "var(--bg-card)", border: "1px solid var(--border)", color: "var(--text-2)" }}>
            <X size={14} aria-hidden />
          </span>
        </button>
      )}
    </div>
  );
}
