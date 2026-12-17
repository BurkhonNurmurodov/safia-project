import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CameraOff, Loader2, X } from "lucide-react";
import Button from "./Button";
import { isTopLayer, trapTab, useDialogLayer } from "./dialogLayers";
import useLeaveRef from "../../hooks/useLeaveRef";
import { useLang } from "../../context/LangContext";
import {
  LENS_KEY, VIDEO_SIZE, pickLens, useMainLens as pullToMainLens,
} from "../../utils/cameraLens";

/**
 * CameraSheet — THE in-page camera for a FORM's photos (2026-12-07, first on
 * «Uskunalar tozaligi»): a full-screen live view and a shutter, for where the
 * device's own camera input is not honoured — the Safia IMS Android app hands
 * `<input type=file capture>` to the system FILE picker, so a person there
 * could only pick a file, never take a picture. Since 2026-12-08 that page opens
 * it on EVERY device and has no file input at all. (The leaders' checklist proofs
 * keep their own page, `pages/ProofCamera.jsx`; both choose the lens by
 * `utils/cameraLens.js`.)
 *
 *   <CameraSheet open={…} onClose={…} title="Mixer 30 kg" step="Photo 2 / 3"
 *     onShot={async (file, taken) => …} onFile={() => input.click()} />
 *
 * `onShot(file, taken)` gets each shot as a JPEG `File` and its wall clock as
 * EXIF writes it («YYYY:MM:DD HH:MM:SS» — a canvas photo carries no EXIF of
 * its own); the caller decides whether the sheet stays open for the next one.
 * `onFile` offers «choose a file» — ONLY when the camera cannot open (refused,
 * none on the device, no answer), so the way out is there exactly when it is
 * needed. Its handler runs inside the tap, so it may click a file input.
 *
 * `guide` is a node drawn under the title, above the live view — what the
 * person should look at WHILE shooting: «Uskunalar tozaligi» puts the
 * machine's clean and unclean setup photos there (2026-12-17), because the
 * bot opens this camera straight away and the card they stand on is never
 * seen first. It sits on the black: give it light ink.
 *
 * The camera is held only while the sheet is open AND on screen: closing,
 * unmounting or the app going to the background stops every track, and coming
 * back opens it again — a camera left held is the next camera's black frame.
 */
const Z = 210;
// A camera that has not answered by now is not slow, it is not coming: say so
// and offer the way out. Past the slowest open the proof camera ever saw
// (17.4 s, 2026-09-18).
const OPEN_TIMEOUT_MS = 20 * 1000;
// …and before that, say it is still opening rather than leave a black screen.
const OPEN_SLOW_MS = 9 * 1000;
// A track the system takes back (a call, another app) is opened again — twice;
// a camera that keeps dropping is a failure to state, not a loop.
const REOPENS = 2;
// Small print on a machine (a label, a gauge) stays legible.
const JPEG_Q = 0.92;
// A <video> with no poster is drawn by Android's WebView as a grey «play» glyph
// until the first frame (ProofCamera, plan D4).
const NO_POSTER = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

const pad2 = (n) => String(n).padStart(2, "0");
/** The device's wall clock as EXIF writes it. */
function wallClock(d = new Date()) {
  return `${d.getFullYear()}:${pad2(d.getMonth() + 1)}:${pad2(d.getDate())} `
    + `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

const refusal = (e) => e?.name === "NotAllowedError" || e?.name === "SecurityError";

async function cameras() {
  try {
    return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
  } catch {
    return null;
  }
}

/** The rear MAIN lens: the one this phone is known to mean, else facingMode
 *  then the best-labelled lens — the proof camera's order, one sheet per open
 *  once the lens is remembered. */
async function acquire() {
  const want = "environment";
  const gum = (video) => navigator.mediaDevices.getUserMedia({ video, audio: false });
  let remembered = null;
  try { remembered = localStorage.getItem(`${LENS_KEY}.${want}`); } catch { /* private mode */ }
  if (remembered) {
    const list = await cameras();
    if (list?.some((d) => d.deviceId === remembered)) {
      try {
        return await gum({ deviceId: { exact: remembered }, ...VIDEO_SIZE });
      } catch (e) {
        if (refusal(e)) throw e;
        try { localStorage.removeItem(`${LENS_KEY}.${want}`); } catch { /* nothing to forget */ }
      }
    }
  }
  let stream;
  try {
    stream = await gum({ facingMode: { exact: want }, ...VIDEO_SIZE });
  } catch (e) {
    if (refusal(e)) throw e;
    stream = await gum({ facingMode: { ideal: want }, ...VIDEO_SIZE });   // a laptop: its one camera
  }
  const list = (await cameras()) || [];
  const id = pickLens(list, want);
  if (id && stream.getVideoTracks()[0]?.getSettings?.().deviceId !== id) {
    stream.getTracks().forEach((tr) => tr.stop());
    stream = await gum({ deviceId: { exact: id }, ...VIDEO_SIZE });
  }
  if (id) {
    try { localStorage.setItem(`${LENS_KEY}.${want}`, id); } catch { /* not remembered, still open */ }
  }
  return stream;
}

export default function CameraSheet({ open, onClose, onShot, onFile, title, step, guide }) {
  const { t } = useLang();
  const rootRef = useRef(null);
  const setRoot = useLeaveRef(rootRef);
  const closeRef = useRef(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const attemptRef = useRef(0);
  const reopensRef = useRef(0);
  const startRef = useRef(null);   // the track's «ended» opens again through it
  // opening · live · denied · none · failed
  const [state, setState] = useState("opening");
  const [slow, setSlow] = useState(false);
  const [flash, setFlash] = useState(0);
  const [busy, setBusy] = useState(false);
  const layer = useDialogLayer(open, Z, rootRef);

  /** Let the camera go, and make every open still in flight drop its stream. */
  const stop = useCallback(() => {
    attemptRef.current += 1;
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const start = useCallback(async () => {
    stop();
    const attempt = attemptRef.current;
    const mine = () => attemptRef.current === attempt;
    setState("opening");
    setSlow(false);
    // No camera API at all (an old web view) is the same answer as no camera.
    // A device with none — Telegram Desktop lists zero — is told by
    // getUserMedia itself, in milliseconds (`NotFoundError`): a device list
    // read BEFORE the grant is not trusted to say so, some web views list
    // nothing until then.
    if (!navigator.mediaDevices?.getUserMedia) { setState("none"); return; }
    const slowTimer = setTimeout(() => { if (mine()) setSlow(true); }, OPEN_SLOW_MS);
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error("no answer"), { name: "TimeoutError" })), OPEN_TIMEOUT_MS);
    });
    const opening = acquire();
    // a stream that lands after the sheet moved on is let go at once
    opening.then((s) => { if (!mine()) s.getTracks().forEach((tr) => tr.stop()); }, () => {});
    try {
      const stream = await Promise.race([opening, deadline]);
      if (!mine()) return;
      streamRef.current = stream;
      const v = videoRef.current;
      if (v) {
        v.srcObject = stream;
        v.play?.().catch(() => { /* muted + playsInline: the frames still arrive */ });
      }
      const track = stream.getVideoTracks()[0];
      await pullToMainLens(track);
      if (!mine()) return;
      track?.addEventListener("ended", () => {
        if (!mine()) return;
        if (reopensRef.current >= REOPENS) { stop(); setState("failed"); return; }
        reopensRef.current += 1;
        startRef.current?.();
      });
      setState("live");
    } catch (e) {
      if (!mine()) return;
      if (e?.name === "TimeoutError") attemptRef.current += 1;   // the late stream, if any, is dropped
      setState(refusal(e) ? "denied"
        : e?.name === "NotFoundError" || e?.name === "OverconstrainedError" ? "none" : "failed");
    } finally {
      clearTimeout(slowTimer);
      clearTimeout(timer);
    }
  }, [stop]);
  useEffect(() => { startRef.current = start; }, [start]);

  // Open with the sheet (from a timer, so the open's own state is set off the
  // render that mounted it), let go with it.
  useEffect(() => {
    if (!open) return undefined;
    reopensRef.current = 0;
    const first = setTimeout(() => start(), 0);
    return () => { clearTimeout(first); stop(); };
  }, [open, start, stop]);

  // Off screen the camera is let go; back on screen it is asked for again.
  useEffect(() => {
    if (!open) return undefined;
    const vis = () => {
      if (document.visibilityState === "visible") start();
      else stop();
    };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, [open, start, stop]);

  // Like a dialog: Escape closes (when this is the top layer), Tab stays inside,
  // focus returns to the opener.
  const onKey = useEffectEvent((e) => {
    if (e.defaultPrevented || !isTopLayer(layer)) return;
    if (e.key === "Escape") { e.preventDefault(); onClose?.(); return; }
    if (e.key === "Tab" && rootRef.current) trapTab(e, rootRef.current);
  });
  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    const root = rootRef.current;
    closeRef.current?.focus({ preventScroll: true });
    const h = (e) => onKey(e);
    window.addEventListener("keydown", h);
    return () => {
      window.removeEventListener("keydown", h);
      const a = document.activeElement;
      if ((!a || a === document.body || root?.contains(a)) && opener?.isConnected && opener !== document.body) {
        opener.focus?.({ preventScroll: true });
      }
    };
  }, [open]);

  const shoot = async () => {
    const v = videoRef.current;
    if (busy || state !== "live" || !v?.videoWidth) return;
    setBusy(true);
    try {
      const c = document.createElement("canvas");
      c.width = v.videoWidth;
      c.height = v.videoHeight;
      c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
      setFlash((n) => n + 1);
      const blob = await new Promise((resolve) => { c.toBlob(resolve, "image/jpeg", JPEG_Q); });
      if (blob) await onShot?.(new File([blob], "photo.jpg", { type: "image/jpeg" }), wallClock());
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;
  const failed = state === "denied" || state === "none" || state === "failed";
  return createPortal(
    <div ref={setRoot} role="dialog" aria-modal="true" aria-label={title || t("ui.camera.shutter")}
      className="fade-in fixed inset-0 flex flex-col" style={{ zIndex: Z, background: "#000", color: "#fff" }}>
      <div className="flex items-center gap-3 px-3 pb-2"
        style={{ paddingTop: "calc(var(--tg-safe-top, 0px) + 0.5rem)" }}>
        <button ref={closeRef} type="button" onClick={onClose} aria-label={t("ui.camera.close")}
          className="w-11 h-11 flex-shrink-0 grid place-items-center rounded-full"
          style={{ background: "rgba(255,255,255,0.14)" }}>
          <X size={20} aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          {title && <div className="text-sm font-semibold truncate">{title}</div>}
          {step && <div className="text-xs truncate" style={{ color: "rgba(255,255,255,0.78)" }} aria-live="polite">{step}</div>}
        </div>
      </div>
      {/* capped: on a wide screen a full-width guide would take the live view's room */}
      {guide && <div className="flex-shrink-0 px-3 pb-3 w-full max-w-md">{guide}</div>}

      <div className="relative flex-1 min-h-0 overflow-hidden">
        <video ref={videoRef} autoPlay playsInline muted poster={NO_POSTER} aria-hidden
          className="absolute inset-0 w-full h-full object-contain" />
        {flash > 0 && <div key={flash} className="cam-flash absolute inset-0 pointer-events-none" style={{ background: "#fff" }} />}
        {state === "opening" && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center" role="status">
            <div className="flex flex-col items-center gap-3 max-w-xs">
              <Loader2 size={28} className="animate-spin" aria-hidden />
              <p className="text-sm">{t("ui.camera.opening")}</p>
              {slow && <p className="text-xs" style={{ color: "rgba(255,255,255,0.78)" }}>{t("ui.camera.slow")}</p>}
            </div>
          </div>
        )}
        {failed && (
          <div className="absolute inset-0 grid place-items-center p-6 text-center" role="alert">
            <div className="flex flex-col items-center gap-4 max-w-xs">
              <span className="grid place-items-center w-14 h-14 rounded-2xl"
                style={{ background: "rgba(239,68,68,0.18)", color: "#fca5a5" }}>
                <CameraOff size={26} aria-hidden />
              </span>
              {/* with no file to fall back on, «no camera» never tells them to pick one */}
              <p className="text-sm leading-relaxed">{t(state === "none" && !onFile ? "ui.camera.noneTake" : `ui.camera.${state}`)}</p>
              <div className="flex flex-col gap-2 w-full">
                {state !== "none" && (
                  <Button size="lg" className="w-full" onClick={() => { reopensRef.current = 0; start(); }}>
                    {t("ui.camera.retry")}
                  </Button>
                )}
                {onFile && (
                  <Button size="lg" variant="secondary" className="w-full" onClick={onFile}>
                    {t("ui.camera.file")}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* a camera that cannot open has no shutter — its way out is above */}
      <div className="grid place-items-center pt-4"
        style={{ paddingBottom: "calc(var(--tg-safe-bottom, 0px) + 1.25rem)", visibility: failed ? "hidden" : undefined }}>
        <button type="button" onClick={shoot} disabled={state !== "live" || busy}
          aria-label={t("ui.camera.shutter")}
          className="w-[76px] h-[76px] rounded-full grid place-items-center disabled:opacity-40"
          style={{ border: "4px solid #fff" }}>
          <span className="w-[60px] h-[60px] rounded-full grid place-items-center" style={{ background: "#fff" }}>
            {busy && <Loader2 size={22} className="animate-spin" style={{ color: "#000" }} aria-hidden />}
          </span>
        </button>
      </div>
    </div>,
    document.body,
  );
}
