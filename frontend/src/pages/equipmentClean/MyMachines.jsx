// «Uskunalar tozaligi» — the responsible person's day: their machines as a
// list that empties itself. A machine still owing photos is a card with three
// frames and ONE button that always does the next thing («2 more photos» opens
// the camera, then «Send»). A machine is photographed in three ROUNDS a day
// (2026-12-08), in order: a round the AI finds clean opens the next on the same
// card — «Raund 2 / 3» and a dot per round say where it stands — and a machine
// whose every round is clean leaves the list for «Tayyor» below. A card is a
// machine on ONE shift (2026-12-09: each shift has its own person); where an
// admin set the rounds' hours the card says the window, a round not open yet
// says when it opens on its button, and one past its window says so in orange
// and is still taken. It opens with the machines the AI sent back on top; after
// that it never reorders under a thumb — a card keeps its place while the AI
// reads it, and only a finished machine leaves.
import { useEffect, useMemo, useRef, useState } from "react";
import { AlarmClock, Camera, ChevronRight, CirclePause, Clock, ImageUp, Loader2, Send, X } from "lucide-react";
import KPICard from "../../components/ui/KPICard";
import { Meter } from "../../components/ui/Meter";
import Button from "../../components/ui/Button";
import CameraSheet from "../../components/ui/CameraSheet";
import { useLang } from "../../context/LangContext";
import { useTranslit } from "../../utils/transliterate";
import api from "../../utils/api";
import { fill } from "./ecText";
import { Examples, RoundDots, StatusTag, ServerPhotos } from "./parts";
import { STATUS, hhmm, shrinkPhoto, useWhere, verdictWords } from "./ecUtil";

// every round of the day answered — nothing more is asked of the machine
const isDone = (i) => i.round == null;
const coll = new Intl.Collator(undefined, { numeric: true });
// the opening order: sent back or past its window first, then not sent, then
// being read, then not open yet
const RANK = { dirty: 0, unclear: 0, late: 0, todo: 1, pending: 2, wait: 3 };
const firstOrder = (list, tx) => [...list]
  .sort((a, b) => (RANK[a.status] ?? 4) - (RANK[b.status] ?? 4)
    || (a.opens_at || "").localeCompare(b.opens_at || "") || coll.compare(tx(a.name), tx(b.name)))
  .map((i) => i.key);

export default function MyMachines({ mine, photos, T, onSent, onOpen, toast, focus, onFocused }) {
  const { tx } = useTranslit();
  // The bot's slot (`focus`) is used by the FIRST list drawn — its card's own
  // effect ran before this one — and dropped whether or not the list held it:
  // a card that appears later must never open a camera by itself.
  useEffect(() => { onFocused?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once
  const items = mine.items;
  // named to it, but nothing is owed yet — the machine or the shift is not set
  // up, or it was set up after the day's last window (2026-12-16)
  const waiting = mine.waiting || [];
  const done = items.filter(isDone);
  const openNow = useMemo(() => items.filter((i) => !isDone(i)), [items]);
  // The order is fixed the first time a machine is seen on this page: a new
  // answer of the day keeps every card where it was and adds a newcomer last.
  const [seq, setSeq] = useState(() => ({ items, ids: firstOrder(openNow, tx) }));
  let ids = seq.ids;
  if (seq.items !== items) {
    const known = new Set(ids);
    ids = [...ids, ...firstOrder(openNow.filter((i) => !known.has(i.key)), tx)];
    setSeq({ items, ids });
  }
  const byId = new Map(openNow.map((i) => [i.key, i]));
  // a person who answers for a machine on both shifts sees which card is which
  const twoShifts = new Set(items.map((i) => i.shift)).size > 1;
  const open = ids.map((id) => byId.get(id)).filter(Boolean);
  const n = items.length;
  const all = done.length === n;
  // the meter counts ROUNDS — a machine two rounds in is not where it started;
  // a round the day did not owe (set up after its window) is not counted
  const perDay = items[0]?.rounds?.length || 1;
  const total = items.reduce((a, i) => a + ((i.rounds || []).filter((s) => s !== "skip").length || 1), 0);
  const roundsDone = items.reduce((a, i) => a + (i.rounds || []).filter((s) => s === "clean" || s === "broken").length, 0);
  const pct = total ? Math.round((roundsDone * 100) / total) : 0;
  const roundsLine = fill(T.roundsDone, { d: roundsDone, n: total });

  return (
    <div className="space-y-5">
      {n > 0 && <KPICard
        label={T.readyToday}
        value={done.length}
        unit={fill(T.kOf, { n })}
        size="lg"
        valueColor={all ? "var(--status-ok)" : "var(--text-1)"}
        sub={all ? T.allDone : roundsDone ? roundsLine : fill(T.perDay, { r: perDay, n: photos })}
      >
        <Meter value={pct} color={STATUS.clean.fill} height={8} label={roundsLine} />
      </KPICard>}

      {open.length > 0 && (
        <section aria-labelledby="ec-to-shoot">
          <h2 id="ec-to-shoot" className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>
            {T.toShoot} <span className="tabular-nums" style={{ color: "var(--text-2)" }}>· {open.length}</span>
          </h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3 items-start">
            {open.map((item) => (
              <MachineCard key={item.key} item={item} photos={photos} T={T} onSent={onSent} toast={toast} twoShifts={twoShifts}
                focus={focus?.key === item.key ? focus : null} />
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
              <li key={item.key} style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
                <button type="button" onClick={() => onOpen(item)}
                  className="w-full flex items-center gap-3 px-4 py-3 min-h-[52px] text-left rounded-none hover:bg-[var(--bg-inner)]">
                  <span className="flex-1 min-w-0 truncate text-sm font-medium" style={{ color: "var(--text-1)" }}>{tx(item.name)}</span>
                  {twoShifts && <span className="flex-shrink-0 text-xs" style={{ color: "var(--text-3)" }}>{fill(T.shiftN, { s: item.shift })}</span>}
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

      {waiting.length > 0 && (
        <section aria-labelledby="ec-waiting">
          <h2 id="ec-waiting" className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: "var(--text-3)" }}>
            {T.waitTitle} <span className="tabular-nums" style={{ color: "var(--text-2)" }}>· {waiting.length}</span>
          </h2>
          <ul className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            {waiting.map((w, i) => (
              <li key={w.key} className="flex items-start gap-3 px-4 py-3 min-h-[52px]"
                style={i ? { borderTop: "1px solid var(--border)" } : undefined}>
                <CirclePause size={16} className="flex-shrink-0 mt-0.5" style={{ color: "var(--text-3)" }} aria-hidden />
                <span className="flex-1 min-w-0">
                  <span className="flex items-baseline gap-2 min-w-0">
                    <span className="truncate text-sm font-medium" style={{ color: "var(--text-1)" }}>{tx(w.name)}</span>
                    {w.inv && <span className="flex-shrink-0 font-mono text-xs" style={{ color: "var(--text-3)" }}>INV {w.inv}</span>}
                    {new Set(waiting.map((x) => x.shift)).size > 1 && (
                      <span className="flex-shrink-0 text-xs" style={{ color: "var(--text-3)" }}>{fill(T.shiftN, { s: w.shift })}</span>
                    )}
                  </span>
                  <span className="block mt-0.5 text-xs" style={{ color: "var(--text-3)" }}>
                    {w.tomorrow ? T.tomorrow : w.needs.map((k) => T.needs[k] || k).join(" · ")}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs" style={{ color: "var(--text-3)" }}>{T.waitHint}</p>
        </section>
      )}
    </div>
  );
}

// ── one machine still owing its photos ──────────────────────────────────────
function MachineCard({ item, photos, T, onSent, toast, twoShifts, focus }) {
  const { tx } = useTranslit();
  const where = useWhere();
  const check = item.check;
  const pending = item.status === "pending";
  const again = item.status === "dirty" || item.status === "unclear";
  // Opened from the bot on THIS slot (`focus`, EquipmentClean): the card is
  // brought into view once, and its camera opens by itself when there is
  // nothing to read first — a round not sent yet, or the bot's «retake».
  const autoCam = !!focus && item.status !== "wait" && (focus.cam || item.status === "todo" || item.status === "late");
  useEffect(() => {
    if (focus) document.getElementById(`ec-m-${item.key}`)?.scrollIntoView({ block: "start" });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, at the card's first sight

  return (
    <article id={`ec-m-${item.key}`} className="rounded-2xl p-4 min-w-0 scroll-mt-4"
      style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }} aria-label={tx(item.name)}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[15px] font-semibold leading-snug min-w-0" style={{ color: "var(--text-1)" }}>{tx(item.name)}</h3>
        {item.rounds?.length > 1 && (
          <span className="flex-shrink-0 flex items-center gap-2 pt-1 text-xs font-medium tabular-nums whitespace-nowrap" style={{ color: "var(--text-2)" }}>
            {fill(T.roundOf, { i: item.round, n: item.rounds.length })}
            <RoundDots rounds={item.rounds} T={T} />
          </span>
        )}
      </div>
      <div className="mt-0.5 text-xs leading-relaxed" style={{ color: "var(--text-3)" }}>{where(item)}</div>
      <When item={item} T={T} twoShifts={twoShifts} />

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
          {again && check && <Verdict check={check} photos={photos} T={T} name={tx(item.name)} />}
          {/* the machine clean and not clean, seen before the camera opens —
              and in it, where the bot's button lands (2026-12-17) */}
          <div className="mt-3"><Examples clean={item.setup} dirty={item.setup_dirty} T={T} /></div>
          <ShotForm item={item} name={tx(item.name)} photos={photos} T={T} onSent={onSent} toast={toast} autoCam={autoCam}
            guide={<Examples clean={item.setup} dirty={item.setup_dirty} T={T} dark />} />
        </>
      )}
    </article>
  );
}

// The round's window and the card's shift, on one line: orange once the
// window has passed with the round unsent (it is still taken, as late).
function When({ item, T, twoShifts }) {
  const win = item.round && item.windows ? item.windows[item.round - 1] : null;
  if (!win && !twoShifts) return null;
  const late = item.status === "late" && win;
  const Icon = late ? AlarmClock : Clock;
  const parts = [twoShifts && fill(T.shiftN, { s: item.shift }),
    win && (late ? fill(T.lateSince, { t: win[1] }) : fill(T.window, { a: win[0], b: win[1] }))].filter(Boolean);
  return (
    <div className="mt-1.5 flex items-center gap-1.5 text-xs font-medium tabular-nums"
      style={{ color: late ? "var(--status-over)" : "var(--text-2)" }}>
      <Icon size={13} className="flex-shrink-0" aria-hidden />
      <span>{parts.join(" · ")}</span>
    </div>
  );
}

// What the AI said about the last photos — why the machine is back on the list.
function Verdict({ check, photos, T, name }) {
  const { lang } = useLang();
  const { reason, findings, failed } = verdictWords(check, T, lang);
  const s = STATUS[check.status] || STATUS.unclear;
  // another machine than the one registered (2026-12-16): shoot THIS one
  const other = (check.verdict?.flags || []).includes("other_machine");
  const hint = failed ? T.aiFailed : other ? fill(T.otherHint, { name })
    : check.status === "dirty" ? fill(T.dirtyHint, { n: photos }) : T.unclearHint;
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

// The three frames and the button that always does the next thing — or, while
// the round's window has not opened, says when it opens (2026-12-09). A photo is TAKEN on this page, never chosen (2026-12-08, the operator:
// «It should be taking pictures on camera itself. Just like on the leaders
// monitoring»): a frame opens the in-page camera (`CameraSheet`) on every
// device — Telegram, a browser, the Android app — which fills the frame
// tapped, then each empty one in turn, and closes when none is left. There is
// no file input and no «choose a file»: a camera that cannot open says why and
// offers «try again», as the leaders' proof camera does. A shot is kept here,
// shrunk, until it is sent. «Sozlash» files a machine's setup photos through
// the same form (`url`, `fields` — the daily sending's shift by default).
// `upload` (the setup sets on «Sozlash» only, 2026-12-17) also takes photos
// the person already has: «Qurilmadan yuklash», a drop on the frames, and the
// camera's own «Fayldan tanlash» when it cannot open. A daily round never
// passes it — those stay camera-only (2026-12-08). `guide` is drawn in the
// camera above the live view — a daily round's examples (2026-12-17).
export function ShotForm({ item, name, photos, T, onSent, toast, autoCam, url, fields, sentText, upload, guide }) {
  const [shots, setShots] = useState(() => Array(photos).fill(null));
  const [bad, setBad] = useState(null);
  const [busy, setBusy] = useState(false);
  // the frame the in-page camera is filling, or null while it is closed
  const [camAt, setCamAt] = useState(autoCam ? 0 : null);
  // files dragged over the frames
  const [over, setOver] = useState(false);
  const fileRef = useRef(null);
  const live = useRef(shots);
  useEffect(() => { live.current = shots; }, [shots]);
  // every preview made here is let go when the card leaves
  useEffect(() => () => live.current.forEach((s) => s && URL.revokeObjectURL(s.url)), []);

  const have = shots.filter(Boolean).length;
  const next = shots.findIndex((s) => !s);
  const left = photos - have;

  const wait = item.status === "wait";
  const opens = wait ? hhmm(item.opens_at) || item.windows?.[item.round - 1]?.[0] || "" : "";
  const take = (i) => { if (!wait) setCamAt(i); };
  const put = (i, shot) => setShots((cur) => {
    const out = [...cur];
    if (out[i]) URL.revokeObjectURL(out[i].url);
    out[i] = shot;
    return out;
  });
  // A shot from the camera: its clock is the one it was taken at.
  const onCamShot = async (file, taken) => {
    const i = camAt;
    if (i == null) return;
    const ready = await shrinkPhoto(file);
    put(i, { file: ready, url: URL.createObjectURL(ready), taken });
    if (bad === i) setBad(null);
    const after = shots.findIndex((s, j) => j !== i && !s);
    setCamAt(after >= 0 ? after : null);
  };
  // Photos picked or dropped: each fills the next empty frame — the one the
  // camera was opened on first — and its clock is whatever the file carries
  // (the server reads it); a set may be older than a round's 12 hours.
  const fromFiles = async (list) => {
    const files = [...(list || [])];
    if (!files.length) return;
    const imgs = files.filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|hei[cf])$/i.test(f.name));
    // the camera may have been opened on a filled frame, to take it again
    const at = camAt;
    const empty = [...(at != null ? [at] : []),
      ...live.current.map((s, i) => (s || i === at ? -1 : i)).filter((i) => i >= 0)];
    const ready = await Promise.all(imgs.slice(0, empty.length).map(shrinkPhoto));
    ready.forEach((f, k) => put(empty[k], { file: f, url: URL.createObjectURL(f), taken: "" }));
    if (bad != null && empty.slice(0, ready.length).includes(bad)) setBad(null);
    setCamAt(null);
    if (imgs.length < files.length) toast(T.notImage, "warning");
    else if (imgs.length > empty.length) toast(fill(T.tooMany, { n: photos }), "warning");
  };
  const pick = () => fileRef.current?.click();
  const hasFiles = (e) => upload && left > 0 && Array.from(e.dataTransfer?.types || []).includes("Files");
  const drop = upload ? {
    onDragOver: (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setOver(true); },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); },
    onDrop: (e) => { if (!hasFiles(e)) return; e.preventDefault(); setOver(false); fromFiles(e.dataTransfer.files); },
  } : {};

  const send = async () => {
    setBusy(true);
    const fd = new FormData();
    shots.forEach((s, i) => {
      fd.append("photos", s.file, `photo-${i + 1}.jpg`);
      fd.append("taken", s.taken || "");
    });
    Object.entries(fields ?? { shift: String(item.shift) }).forEach(([k, v]) => fd.append(k, v));
    try {
      const { data } = await api.post(url || `/api/equipment-clean/${item.id}/send`, fd);
      toast(sentText || T.sent, "success");
      onSent(data);
    } catch (err) {
      const raw = err?.response?.data?.detail_raw;
      const code = raw && typeof raw === "object" ? raw.code : null;
      const slot = raw && typeof raw === "object" && Number.isInteger(raw.slot) ? raw.slot : null;
      toast(fill(T.err[code] || T.err.other, { i: (slot ?? 0) + 1, n: photos, at: raw?.at || "" }), "error");
      if (slot != null) {
        put(slot, null);
        setBad(slot);
      }
      if (code === "pending" || code === "done" || code === "not_open" || code === "not_ready") onSent(null);
    } finally {
      setBusy(false);
    }
  };

  const ready = have === photos;
  const both = upload && !ready && !wait;
  return (
    <div className="mt-3 space-y-3">
      <div className="grid grid-cols-3 gap-2 rounded-xl" {...drop}
        style={over ? { outline: "2px dashed var(--brand)", outlineOffset: 4 } : undefined}>
        {shots.map((s, i) => (
          <Frame key={i} i={i} shot={s} bad={bad === i} T={T} disabled={wait}
            onTake={() => take(i)} onRemove={() => put(i, null)} />
        ))}
      </div>

      <div className={both ? "grid grid-cols-1 sm:grid-cols-2 gap-2" : undefined}>
        <Button size="lg" className="w-full" loading={busy} disabled={busy || wait}
          variant={ready && !wait ? "primary" : "secondary"}
          icon={wait ? Clock : ready ? Send : Camera}
          onClick={ready ? send : () => take(next)}>
          {wait ? fill(T.opensAt, { t: opens }) : ready ? T.send : left === 1 ? T.moreOne : fill(T.moreN, { n: left })}
        </Button>
        {both && (
          <Button size="lg" className="w-full" variant="secondary" icon={ImageUp} disabled={busy} onClick={pick}>
            {T.upload}
          </Button>
        )}
      </div>
      {upload && (
        // data-no-draft: a picked photo is a frame's like a camera shot, which
        // never asks before the dialog closes either
        <input ref={fileRef} type="file" accept="image/*" multiple hidden data-no-draft
          onChange={(e) => { fromFiles(e.target.files); e.target.value = ""; }} />
      )}

      <CameraSheet open={camAt != null} onClose={() => setCamAt(null)} onShot={onCamShot}
        onFile={upload ? pick : undefined} guide={guide}
        title={name} step={camAt != null ? fill(T.camStep, { i: camAt + 1, n: photos }) : ""} />
    </div>
  );
}

function Frame({ i, shot, bad, T, disabled, onTake, onRemove }) {
  const label = fill(T.photoN, { i: i + 1 });
  return (
    <div className="relative aspect-square">
      <button type="button" onClick={onTake} aria-label={fill(T.addPhoto, { i: i + 1 })} disabled={disabled}
        className="absolute inset-0 rounded-xl overflow-hidden grid place-items-center transition-colors disabled:opacity-50"
        style={shot
          ? { border: bad ? "2px solid var(--status-bad)" : "1px solid var(--border)", background: "var(--bg-inner)" }
          : { border: `1.5px dashed ${bad ? "var(--status-bad)" : "var(--text-4)"}`, background: "var(--bg-inner)" }}>
        {shot ? (
          <img src={shot.url} alt={label} className="w-full h-full object-cover" />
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
