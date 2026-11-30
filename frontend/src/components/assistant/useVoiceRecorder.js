import { useCallback, useEffect, useRef, useState } from "react";
import { inAndroidApp } from "../../utils/session";

/**
 * Voice → a 16 kHz mono WAV, recorded with the Web Audio API.
 *
 * WAV and not MediaRecorder: Chrome records WebM/Opus, Safari MP4/AAC,
 * Telegram's web views either, and Gemini's audio formats list neither WebM nor
 * MP4 — a PCM WAV is the one container every recorder here can produce and
 * every model reads. 16 kHz mono is speech quality: a minute is ~1.9 MB.
 *
 * ScriptProcessorNode, deprecated as it is, rather than an AudioWorklet: a
 * worklet module is a script load the CSP and older iOS web views make
 * fragile, and a two-minute voice note does not need its real-time guarantees.
 *
 * The Safia Android app grants a page the camera only (MainActivity) — the
 * microphone needs a new APK — so the mic is not offered there until the app
 * says it can (`window.__safiaApp.mic`).
 */
export const MAX_SECONDS = 120;
const RATE = 16000;
// The microphone is OPENED ONCE and kept for a while, not opened per recording
// (2026-11-27, the operator, in a desktop browser: «if you start talking
// immediately after pressing the button, it's not listening. It's starting to
// listen almost 2-3 seconds after»). Opening a microphone is the slow part —
// the browser starts the device and its processing chain — so:
//   · it stays open WARM_MS after a recording: a follow-up question is heard
//     from the instant it is asked;
//   · it is opened ahead of the tap where that costs nothing (`warmMic` — the
//     pointer reaching the orb), but only where the microphone is already
//     ALLOWED: a hover must never raise the browser's permission prompt;
//   · echo cancellation is OFF: nothing plays while this records, and the
//     system's echo canceller is the slowest piece to start (and ducks every
//     other sound on the computer while it runs).
// The price is the browser's «microphone in use» mark staying on for that
// long after a question. One microphone for the tab: the orb and the chat's
// composer share it.
const WARM_MS = 45000;
const PREWARM_MS = 5000;

let mic = null;         // { stream, ctx, src, proc, sink, idle }
let opening = null;     // the getUserMedia in flight, shared by whoever asks meanwhile

const micLive = () => !!mic && mic.stream.getAudioTracks().some((t) => t.readyState === "live");

function releaseMic() {
  const m = mic;
  mic = null;
  if (!m) return;
  clearTimeout(m.idle);
  try { m.proc.disconnect(); } catch { /* already gone */ }
  try { m.src.disconnect(); } catch { /* already gone */ }
  m.stream.getTracks().forEach((tr) => tr.stop());
  m.ctx.close().catch(() => {});
}

/** Close the microphone in `ms`, unless somebody is recording by then. */
function lingerMic(ms) {
  if (!mic) return;
  clearTimeout(mic.idle);
  mic.idle = setTimeout(() => { if (mic && !mic.sink) releaseMic(); }, ms);
}

function openMic() {
  if (micLive()) { clearTimeout(mic.idle); return Promise.resolve(mic); }
  releaseMic();           // its track ended (unplugged, permission taken back)
  if (!opening) {
    opening = (async () => {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true },
      });
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(2048, 1, 1);
      const m = { stream, ctx, src, proc, sink: null, idle: 0 };
      proc.onaudioprocess = (ev) => { if (m.sink) m.sink(ev.inputBuffer.getChannelData(0)); };
      src.connect(proc);
      proc.connect(ctx.destination);
      mic = m;
      return m;
    })().finally(() => { opening = null; });
  }
  return opening;
}

/** Open the microphone ahead of the tap (the pointer has reached the orb).
 *  Only where it is already allowed; let go again if no recording follows. */
export function warmMic() {
  if (micLive() || opening || !voiceSupported()) return;
  const asked = navigator.permissions?.query?.({ name: "microphone" });
  if (!asked) return;                       // a browser that cannot say: wait for the tap
  asked.then((p) => (p.state === "granted" ? openMic() : null))
    .then((m) => { if (m && !m.sink) lingerMic(PREWARM_MS); })
    .catch(() => {});
}

export function voiceSupported() {
  if (typeof window === "undefined") return false;
  if (!navigator.mediaDevices?.getUserMedia) return false;
  if (!(window.AudioContext || window.webkitAudioContext)) return false;
  if (inAndroidApp() && !window.__safiaApp?.mic) return false;
  return true;
}

export default function useVoiceRecorder() {
  const [state, setState] = useState("idle");   // idle · asking · recording · denied · error
  const [seconds, setSeconds] = useState(0);
  const [level, setLevel] = useState(0);
  const ref = useRef(null);       // THIS recording: { chunks, sink, timer, startedAt, rate }

  // Stop taking samples. The microphone itself stays open for a follow-up.
  const end = useCallback(() => {
    const r = ref.current;
    ref.current = null;
    if (!r) return null;
    clearInterval(r.timer);
    if (mic && mic.sink === r.sink) { mic.sink = null; lingerMic(WARM_MS); }
    return r;
  }, []);

  useEffect(() => () => { end(); }, [end]);

  const start = useCallback(async () => {
    if (ref.current) return;
    const r = { chunks: [], sink: null, timer: 0, startedAt: 0, rate: 0 };
    ref.current = r;
    setState("asking");
    setSeconds(0);
    let m;
    try {
      m = await openMic();
      // Opened ahead of the tap it was made outside a gesture, and sleeps until
      // one. Woken, never waited for: a resume() that stays pending must not
      // leave the recorder — the chat's too — «starting» for ever.
      if (m.ctx.state !== "running") m.ctx.resume().catch(() => {});
    } catch (e) {
      if (ref.current === r) ref.current = null;
      setState(e?.name === "NotAllowedError" || e?.name === "SecurityError" ? "denied" : "error");
      return;
    }
    // Called off while the microphone was opening: it is not this recording's any more.
    if (ref.current !== r) { if (!m.sink) lingerMic(PREWARM_MS); return; }
    r.rate = m.ctx.sampleRate;
    r.sink = (input) => {
      r.chunks.push(new Float32Array(input));
      let peak = 0;
      for (let i = 0; i < input.length; i += 64) peak = Math.max(peak, Math.abs(input[i]));
      setLevel(peak);
    };
    r.startedAt = Date.now();
    r.timer = setInterval(() => {
      setSeconds(Math.floor((Date.now() - r.startedAt) / 1000));
    }, 250);
    m.sink = r.sink;
    setState("recording");
  }, []);

  /** Stop and hand back { blob, seconds } — or null when nothing was said. */
  const stop = useCallback(() => {
    const r = end();
    if (!r) return null;
    setState("idle");
    setLevel(0);
    if (!r.rate) return null;               // the microphone had not opened yet
    const secs = Math.max(1, Math.round((Date.now() - r.startedAt) / 1000));
    const total = r.chunks.reduce((n, c) => n + c.length, 0);
    if (total < r.rate * 0.4) return null;
    const merged = new Float32Array(total);
    let off = 0;
    for (const c of r.chunks) { merged.set(c, off); off += c.length; }
    return { blob: encodeWav(downsample(merged, r.rate, RATE), RATE), seconds: secs };
  }, [end]);

  const cancel = useCallback(() => {
    end();
    setState("idle");
    setLevel(0);
    setSeconds(0);
  }, [end]);

  return { state, seconds, level, start, stop, cancel, reset: () => setState("idle") };
}

function downsample(buf, from, to) {
  if (from === to) return buf;
  const ratio = from / to;
  const len = Math.floor(buf.length / ratio);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i += 1) {
    const a = Math.floor(i * ratio);
    const b = Math.min(buf.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = a; j < b; j += 1) sum += buf[j];
    out[i] = sum / Math.max(1, b - a);
  }
  return out;
}

function encodeWav(samples, rate) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buffer);
  const w = (o, s) => { for (let i = 0; i < s.length; i += 1) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); w(8, "WAVE");
  w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true);
  v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, samples.length * 2, true);
  let off = 44;
  for (let i = 0; i < samples.length; i += 1, off += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([v], { type: "audio/wav" });
}
