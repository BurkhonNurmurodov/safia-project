import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { BotMessageSquare, Mic, Volume2, VolumeX, X } from "lucide-react";
import api from "../../utils/api";
import { leaveRef } from "../../utils/leave";
import { CATEGORY_COLORS } from "../../utils/chartPalette";
import { useLang } from "../../context/LangContext";
import { ACTIVE, useAssistant } from "../../context/AssistantContext";
import { hasOpenDialog } from "../ui/dialogLayers";
import Button from "../ui/Button";
import useAT from "./useAT";
import useAssistantPages from "./useAssistantPages";
import useVoiceRecorder, { MAX_SECONDS, voiceSupported, warmMic } from "./useVoiceRecorder";
import useSpeaker, { chime, unlockAudio } from "./useSpeaker";
import { quietGate, spokenLine } from "./voiceUtil";

/**
 * «Yordamchi» as a VOICE — the orb in the bottom-right corner (2026-11-26, the
 * operator: «a voice assistant just like Siri … when you speak it should move
 * … it should speak also»).
 *
 * It is the small form of the assistant, and the panel stays the full one:
 * the orb hears a question, shows what it heard, shows and SAYS the answer's
 * first line, and hands the rest — a table, a file, a plan to confirm — to
 * the chat behind «To'liq javob». It owns no brain of its own: a spoken
 * question goes down the very road a typed one does (`/transcribe` →
 * `A.send` → the run engine), so every permission, the Confirm step and the
 * Jurnal are the chat's. A change is NEVER confirmed by voice.
 *
 * Four states, told apart by shape first and the halo's hue second:
 *   idle       a microphone          tap → listen
 *   (starting  an arc: the microphone is opening — a moment on a cold one,
 *              nothing on a warm one; two notes say when to speak)
 *   listening  bars moving with YOU   tap → send (it also sends by itself
 *                                     once you stop talking — `quietGate`)
 *   thinking   a turning arc          tap → open the chat
 *   speaking   bars moving with IT    tap → stop and listen again
 *
 * Turned on from the panel's header (`A.orb`, kept per device); hidden while
 * the panel or the full page is open — the conversation is on screen there.
 *
 * A spoken question is waited for with nothing to read, so the wait is
 * ANSWERED at once: two notes up when it starts to listen and down when it
 * sends (`chime`), and — where the answer is still being worked out two
 * seconds on — a short spoken «Hozir qarayman» (`FILLERS`), once a question.
 * Both follow the mute.
 */
const HUE = { starting: CATEGORY_COLORS[2], listening: CATEGORY_COLORS[2], thinking: CATEGORY_COLORS[5],
  speaking: CATEGORY_COLORS[6] };
const BARS = [0.5, 0.8, 1, 0.75, 0.45];
const MUTE_KEY = "assistant_orb_muted";
// What it says while it looks something up — SPOKEN, never shown, in the
// language of the QUESTION (not the interface's), two of each so the same
// words are not heard every time.
const FILLERS = {
  uz: ["Hozir qarayman.", "Bir daqiqa."],
  ru: ["Сейчас посмотрю.", "Одну минуту."],
  en: ["One moment.", "Let me check."],
};
const FILLER_AFTER_MS = 1500;
// The microphone hears the opening chime's tail: the end-of-speech watch
// starts once it is over, or the chime would count as a voice.
const GRACE_MS = 400;

/** The filler is said BEFORE the question has been turned into text, so its
 *  language is the interface's: Uzbek for both Uzbek scripts. */
const fillerSet = (lang) => FILLERS[lang === "ru" || lang === "en" ? lang : "uz"];

// A filler's sound, fetched once a session per phrase (a WAV, kept as bytes:
// decoding consumes the buffer it is given, so each play gets a copy).
const fillerBytes = new Map();
function fillerSound(text, lang) {
  if (!fillerBytes.has(text)) {
    fillerBytes.set(text, api.post("/api/assistant/speak", { text, lang }, { responseType: "arraybuffer" })
      .then((r) => r.data)
      .catch(() => { fillerBytes.delete(text); return null; }));
  }
  return fillerBytes.get(text);
}
// Refusals of a send that have words of their own (routers/assistant.py).
const SEND_ERRORS = ["running", "busy", "not_configured", "no_access", "exam"];

export default function VoiceOrb() {
  const A = useAssistant();
  const on = !!A?.allowed && A.orb && !A.open && !A.onPage
    && A.me?.configured !== false && A.me?.voice !== false && voiceSupported();
  return on ? createPortal(<Orb />, document.body) : null;
}

function Orb() {
  const t = useAT();
  const A = useAssistant();
  const { lang } = useLang();
  const pages = useAssistantPages();
  const rec = useVoiceRecorder();
  const voice = useSpeaker();
  const [phase, setPhase] = useState("idle");
  const [caption, setCaption] = useState(null);     // { text, tone: heard · answer · error, more }
  const [job, setJob] = useState(null);             // the run this orb asked for: { tid, runId }
  const [muted, setMuted] = useState(() => {
    try { return localStorage.getItem(MUTE_KEY) === "1"; } catch { return false; }
  });
  // Bumped by every new action: an answer to an older one that lands late
  // (a transcript, a spoken line still downloading) is dropped.
  const seq = useRef(0);

  // «Hozir qarayman»: its timer, the sound while it plays, and whose turn it is.
  const fillerTimer = useRef(0);
  const fillerPlaying = useRef(null);
  const fillerTurn = useRef(0);
  const dropFiller = () => { clearTimeout(fillerTimer.current); fillerTimer.current = 0; };

  const fail = (key, more = false) => {
    dropFiller();
    setPhase("idle");
    setCaption({ text: t(key), tone: "error", more });
  };

  // The orb goes away when the panel opens. A question still being turned
  // into text then is sent all the same (it appears in the chat that just
  // opened), but its answer is announced the usual way, not hushed for an orb
  // that is no longer there.
  const gone = useRef(false);
  // The stopwatch of the answer in hand (routers/assistant.py «the orb's
  // stopwatch» names every mark): t0 is the instant the question ENDED, and
  // the marks go to the run once, when the answer is heard — or shown, where
  // it is not said.
  const clock = useRef(null);
  const recAt = useRef(0);          // when the microphone opened
  const tapAt = useRef(0);          // … and the tap that asked for it
  const micMs = useRef(0);          // how long that took: a warm microphone is ~0
  const since = (from) => Math.round(performance.now() - from);
  const postClock = () => {
    const c = clock.current;
    if (!c?.runId || c.sent) return;
    c.sent = true;
    api.post(`/api/assistant/runs/${c.runId}/timing`, { marks: c.m }).catch(() => {});
  };
  useEffect(() => {
    gone.current = false;
    return () => { gone.current = true; clearTimeout(fillerTimer.current); A.hush(null); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The microphone was refused, or would not open.
  useEffect(() => {
    if (rec.state !== "denied" && rec.state !== "error") return;
    fail(rec.state === "denied" ? "assistant.voice.denied" : "assistant.voice.failed");
    rec.reset();
  }, [rec.state]); // eslint-disable-line react-hooks/exhaustive-deps

  const canSpeak = !muted && !!A.me?.speech;

  // `text` is shown; `aloud` is the same answer written to be SAID (numbers and
  // dates in words — the model's `SAY:` line), where the server has one.
  const say = async (text, more, aloud) => {
    const my = ++seq.current;
    dropFiller();
    setCaption({ text, tone: "answer", more });
    const c = clock.current;
    if (c) c.m.text = since(c.t0);
    if (!canSpeak) { if (c) c.m.spoken = false; postClock(); setPhase("idle"); return; }
    // «Speaking» from here on, the second or two the voice takes to arrive
    // included: the answer is on screen, so the orb is no longer thinking —
    // and its shoulder button is the mute, not a Stop that would wipe it.
    setPhase("speaking");
    try {
      const asked = performance.now();
      const r = await api.post("/api/assistant/speak", { text: aloud || text, lang }, { responseType: "arraybuffer" });
      if (c) {
        c.m.tts = since(asked);
        c.m.tts_model = Number(r.headers?.["x-model-ms"]) || 0;
        c.m.down_kb = Math.round(r.data.byteLength / 1024);
      }
      await fillerPlaying.current;        // «Hozir qarayman» is let finish, never cut mid-word
      // Dropped when something newer happened — or the orb itself is gone:
      // a sound started now would have nothing left to stop it.
      if (my !== seq.current || gone.current) return;
      await voice.play(r.data, () => {
        if (c) { c.m.first_sound = since(c.t0); c.m.spoken = true; }
        postClock();
      });
    } catch { /* the caption already answers; a voice that failed is not a second message */ }
    if (c && c === clock.current && !c.sent) { c.m.spoken = false; postClock(); }   // the voice failed
    if (my === seq.current) setPhase("idle");
  };

  const finish = async (auto = false) => {
    const ended = performance.now();      // the question ends HERE: packing the recording is part of the wait
    const out = rec.stop();
    if (!out) { fail("assistant.voice.tooShort"); return; }
    if (!muted) chime(false);
    const my = ++seq.current;
    const c = { t0: ended, runId: null, sent: false,
                m: { mic: micMs.current, listen: Math.round(ended - recAt.current), auto,
                     up_kb: Math.round(out.blob.size / 1024) } };
    clock.current = c;
    setPhase("thinking");
    setCaption(null);
    if (canSpeak) {
      // Nothing to hear a second and a half after the question ended: say so,
      // once — the wait is the hearing, the answering and the voice, and
      // production's first stopwatch put the first sound 20 s out. The sound
      // was asked for when the listening began (`onOrb`); one that is still
      // not here is skipped rather than said late, over the answer.
      const set = fillerSet(lang);
      fillerTurn.current += 1;
      let bytes = null;
      fillerSound(set[fillerTurn.current % set.length], lang).then((b) => { bytes = b; });
      fillerTimer.current = setTimeout(() => {
        if (my !== seq.current || gone.current || !bytes) return;
        fillerPlaying.current = voice.play(bytes.slice(0), () => {
          c.m.filler = true;
          c.m.filler_at = since(c.t0);
        }).catch(() => {});
      }, FILLER_AFTER_MS);
    }
    let said;
    try {
      const fd = new FormData();
      fd.append("audio", out.blob, "voice.wav");
      fd.append("lang", lang);
      fd.append("orb", "1");            // heard on the orb's fast row, not the chat's careful one
      const heard = (await api.post("/api/assistant/transcribe", fd)).data || {};
      c.m.stt = since(c.t0);
      c.m.stt_model = Number(heard.ms) || 0;
      said = (heard.text || "").trim();
    } catch (e) {
      if (my === seq.current) {
        fail(e?.response?.data?.detail === "no_key" ? "assistant.voice.noKey" : "assistant.voice.failed");
      }
      return;
    }
    if (my !== seq.current) return;
    if (!said) { fail("assistant.voice.empty"); return; }
    setCaption({ text: said, tone: "heard" });
    try {
      // `orb` is what makes the server answer on the fast model, in words to be heard.
      const sending = performance.now();
      const d = await A.send({ text: said, voice: { seconds: out.seconds, orb: true }, pages });
      c.m.send = since(sending);
      c.runId = d.run_id;
      c.runAt = performance.now();
      if (gone.current) return;
      if (my !== seq.current) { A.cancel(d.run_id).catch(() => {}); return; }   // stopped while it was being sent
      A.hush(d.run_id);
      setJob({ tid: d.thread_id, runId: d.run_id });
    } catch (e) {
      if (my !== seq.current) return;
      const code = e?.response?.data?.detail;
      fail(SEND_ERRORS.includes(code) ? `assistant.err.${code}` : "assistant.err.send");
    }
  };

  const stopAll = () => {
    seq.current += 1;
    dropFiller();
    voice.stop();
    rec.cancel();
    if (job) { A.cancel(job.runId).catch(() => {}); setJob(null); }
    setPhase("idle");
    setCaption(null);
  };

  // It sends by itself once the speaker has stopped talking, gives up when
  // nobody spoke, and never records past the recorder's cap.
  const recording = rec.state === "recording";
  // What the timers below read: this render's level and handlers.
  const live = useRef({});
  useEffect(() => {
    live.current = { level: rec.level, finish, fail, cancel: rec.cancel, stopAll, muted };
  });
  // A microphone that opens AFTER the listening was called off (the browser's
  // permission prompt answered late) is closed again at once.
  useEffect(() => {
    if (recording && phase !== "listening") rec.cancel();
  }, [recording, phase]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!recording) return undefined;
    const gate = quietGate();
    const from = performance.now();
    recAt.current = from;
    micMs.current = Math.round(from - tapAt.current);
    // The two notes mean «speak now»: they sound when the microphone is LIVE,
    // not at the tap — a cold one takes a moment to open, and words spoken
    // into it before that are words nobody heard.
    if (!live.current.muted) chime(true);
    const id = setInterval(() => {
      const now = performance.now();
      if (now - from < GRACE_MS) return;
      const verdict = now - from >= MAX_SECONDS * 1000 ? "send" : gate(live.current.level, now);
      if (verdict) clearInterval(id);      // one verdict per recording — never a second send
      if (verdict === "send") live.current.finish(true);
      else if (verdict === "nothing") {
        seq.current += 1;
        live.current.cancel();
        live.current.fail("assistant.voice.empty");
      }
    }, 100);
    return () => clearInterval(id);
  }, [recording]);

  // The run it asked for, read twice a second while it works — a spoken
  // question is waited for with nothing to read (the chat reads its own once
  // a second, the context an out-of-sight chat every three).
  const q = useQuery({
    queryKey: ["assistant", "thread", job?.tid],
    queryFn: () => api.get(`/api/assistant/threads/${job.tid}`).then((r) => r.data),
    enabled: !!job,
    refetchInterval: (query) => (ACTIVE.includes(query.state.data?.run?.status) ? 500 : false),
    retry: false,
  });
  const run = q.data?.run;
  useEffect(() => {
    if (!job || !run || run.id !== job.runId || ACTIVE.includes(run.status)) return;
    setJob(null);
    if (clock.current?.runId === run.id) clock.current.m.run = since(clock.current.runAt);
    if (run.status === "cancelled") { dropFiller(); setPhase("idle"); setCaption(null); return; }
    // A change waits for a tap on its plan card in the chat — never for a spoken «yes».
    if (run.status === "awaiting_confirm") { say(t("assistant.orb.plan"), true); return; }
    if (run.status !== "done") { dropFiller(); fail("assistant.orb.failed", true); return; }
    const m = [...(q.data.messages || [])].reverse().find((x) => x.role === "assistant" && x.run_id === run.id);
    const { line, more } = spokenLine(m?.text);
    const extra = (m?.data?.files || []).length > 0 || (m?.data?.links || []).length > 0;
    say(line || t("assistant.orb.ready"), more || extra || !line, m?.data?.say);
  }, [job, run?.id, run?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const onOrb = () => {
    unlockAudio();      // inside the tap: the answer plays long after it
    if (phase === "listening") { if (recording) finish(); return; }
    if (phase === "thinking") { A.setOpen(true); return; }
    seq.current += 1;
    dropFiller();
    voice.stop();
    tapAt.current = performance.now();
    setCaption(null);
    setPhase("listening");
    rec.start();
    // The «one moment» this question may need, asked for now so it is ready.
    if (canSpeak) fillerSound(fillerSet(lang)[(fillerTurn.current + 1) % 2], lang);
  };
  // The pointer has reached the orb: open the microphone before the tap lands.
  const warm = () => { if (phase === "idle" || phase === "speaking") warmMic(); };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    try { localStorage.setItem(MUTE_KEY, next ? "1" : "0"); } catch { /* storage refused */ }
    if (next) dropFiller();
    if (next && phase === "speaking") {      // also the voice still on its way
      seq.current += 1;
      voice.stop();
      setPhase("idle");
    } else if (next) voice.stop();            // a filler being said
  };

  useEffect(() => {
    if (phase !== "listening") return undefined;
    const onKey = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || hasOpenDialog()) return;
      live.current.stopAll();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  const level = phase === "listening" ? Math.min(1, rec.level * 2.2)
    : phase === "speaking" ? Math.min(1, voice.level * 1.6) : 0;
  // Asked to listen, microphone not live yet: an arc, not the bars — bars
  // that do not move while somebody talks say «I am deaf».
  const shown = phase === "listening" && !recording ? "starting" : phase;
  const bars = shown === "listening" || shown === "speaking";
  const busy = phase === "listening" || phase === "thinking";
  const label = t(shown === "starting" ? "assistant.voice.asking" : `assistant.orb.${phase}`);
  const stopLabel = t(phase === "listening" ? "assistant.voice.cancel" : "assistant.stop");
  const muteLabel = t(muted ? "assistant.orb.unmute" : "assistant.orb.mute");

  return (
    <div ref={leaveRef} className="orb-dock rise-in">
      <div role="status" aria-live="polite">
        {caption && (
          <div ref={leaveRef} className="orb-caption pop" data-side="top">
            <div className="flex items-start gap-2">
              <p className="flex-1 min-w-0 text-sm leading-snug break-words"
                style={{ color: caption.tone === "error" ? "var(--status-bad)"
                  : caption.tone === "heard" ? "var(--text-3)" : "var(--text-1)" }}>
                {caption.text}
              </p>
              {phase !== "thinking" && (
                <button type="button" onClick={() => setCaption(null)}
                  aria-label={t("assistant.close")} title={t("assistant.close")}
                  className="relative -mr-1 -mt-0.5 w-6 h-6 flex items-center justify-center rounded-md flex-shrink-0 hover:bg-[var(--bg-inner)]"
                  style={{ color: "var(--text-3)" }}>
                  <X size={14} />
                  <span className="absolute -inset-2.5 md:hidden" aria-hidden="true" />
                </button>
              )}
            </div>
            {caption.more && (
              <Button size="sm" variant="secondary" className="mt-2" onClick={() => A.setOpen(true)}>
                {t("assistant.orb.open")}
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="relative flex-shrink-0">
        <button type="button" onClick={onOrb} onPointerEnter={warm} onPointerDown={warm}
          className="orb" data-phase={shown}
          style={{ "--orb-hue": HUE[shown], "--orb-live": level }}
          aria-label={label} title={label}>
          <span className="orb-halo" aria-hidden="true" />
          <span className="orb-halo orb-halo-2" aria-hidden="true" />
          <span className="orb-core" aria-hidden="true">
            {bars ? BARS.map((w) => <span key={w} className="orb-bar" style={{ "--w": w }} />)
              : phase === "thinking" ? <BotMessageSquare size={22} /> : <Mic size={24} />}
          </span>
        </button>
        {/* The button on its shoulder: stop while it works; at rest, the
            voice's mute — where there is a voice to mute. */}
        {busy ? (
          <button type="button" onClick={stopAll} className="orb-chip" aria-label={stopLabel} title={stopLabel}>
            <X size={13} />
          </button>
        ) : A.me?.speech ? (
          <button type="button" onClick={toggleMute} className="orb-chip" aria-pressed={muted}
            aria-label={muteLabel} title={muteLabel}>
            {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
          </button>
        ) : null}
      </div>
    </div>
  );
}
