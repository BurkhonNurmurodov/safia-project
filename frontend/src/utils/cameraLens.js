// Which camera a phone means by «the camera», and how to hold it there — the
// one rule for every in-page camera on the platform: the leaders' proof camera
// (pages/ProofCamera.jsx) and the photo camera of a form (components/ui/
// CameraSheet.jsx). Moved here word for word from ProofCamera on 2026-12-07,
// when the second camera arrived; the remembered lens (LENS_KEY) is shared, so
// a phone that found its main lens on one opens it straight away on the other.

// A lens correction that the WebView never answers must not hold the open guard
// shut — the guard is what stands the frame watchdog down.
export const LENS_FIX_MS = 1500;
// The chosen lens is remembered per facing so the second shot costs ONE
// «Allow camera?» sheet instead of two. The key is VERSIONED: a phone that
// pinned its ultra-wide under an older rule answers with that lens forever,
// and a value already sitting in somebody's localStorage cannot be reached any
// other way. Bump it whenever the rule below changes its mind.
export const LENS_KEY = "proof.camera.lens4";
// The shape asked of every camera, in one place: it travels with the zoom
// correction too, because applyConstraints REPLACES the set a track was opened
// with and a lens fix must not quietly cost the resolution.
export const VIDEO_SIZE = { width: { ideal: 1920 }, height: { ideal: 1080 } };

export const FRONT_LENS = /front|face|user|selfie|фронт|перед|\boldi?\b|ön/i;
// Lens words to avoid when a phone offers several rear cameras. An ultra-wide
// shoots the whole room and bends straight lines, a macro cannot focus past
// 10 cm, a telephoto cannot step back — all three make a workplace photo look
// like evidence of a different place. The MAIN camera is the one none of these
// words describe.
export const AVOID_LENS = /(ultra|wide.?angle|tele|zoom|macro|depth|truedepth|infrared|monochrome|\bir\b|широк|макро|теле|глубин|keng)/i;
// A FUSED rear camera — one device standing for two or three sensors. It is a
// real camera, so it is never disqualified; it is only ever second choice,
// because WHICH member it opens on is the phone's decision and on iOS that
// decision is regularly the 0.5x. In the phone's own language too: a Russian
// iPhone names it «Задняя тройная камера», which otherwise tied with its plain
// «Камера на задней панели» and won on list order (2026-11-28).
export const FUSED_LENS = /(dual|triple|quad|virtual|multi|двойн|тройн)/i;
// iOS names the plain 1x sensor «Back Camera»; Android's main one is index 0.
export const MAIN_LENS = /(back|rear|main|camera2 0|задн|основн|orqa|asosiy|arka)/i;

/** How much a label looks like the camera a person means by «the camera». */
export function lensScore(label) {
  const l = label || "";
  return (MAIN_LENS.test(l) ? 6 : 0)
    - (FUSED_LENS.test(l) ? 3 : 0)
    - (AVOID_LENS.test(l) ? 10 : 0);
}

/** Pull a fused rear camera back onto its 1x lens.
 *
 *  0.5x is not a separate camera on every phone. Where the rear device is ONE
 *  fused camera, Chrome reports a zoom range that starts BELOW 1 — 0.5 is the
 *  ultra-wide member, 1 is the main sensor — and some builds open it at the
 *  bottom of that range, on the very device the labels just called the main
 *  one. No deviceId can correct that; only the zoom can. Moving it is a
 *  constraint on a stream we already hold, not a second getUserMedia, so it
 *  costs no «Allow camera?» sheet.
 *
 *  The range is the guard: a camera counting zoom in percent (min 100) or
 *  carrying no ultra-wide (min 1) never enters the branch, and an iPhone —
 *  which reports no zoom at all — falls straight through to its label-picked
 *  lens. */
export async function useMainLens(track) {
  try {
    const z = track?.getCapabilities?.().zoom;
    if (!z || !(z.min < 1) || !(z.max >= 1)) return;
    if (track.getSettings?.().zoom === 1) return;
    await Promise.race([
      track.applyConstraints({ ...VIDEO_SIZE, zoom: 1 }),
      new Promise((resolve) => { setTimeout(resolve, LENS_FIX_MS); }),
    ]);
  } catch { /* a lens that will not move is still a lens */ }
}

/** The lens this phone means by «the camera» on `want`'s side — the one
 *  remembered for it, else the best-scored label; null when no label tells
 *  front from back (then the caller keeps the facingMode it opened). */
export function pickLens(list, want) {
  const saved = localStorage.getItem(`${LENS_KEY}.${want}`);
  if (saved && list.some((d) => d.deviceId === saved)) return saved;
  // Labels are the only thing that tells an ultra-wide from the main sensor,
  // and some WebViews leave them blank even after the grant. Choosing by
  // POSITION there is how a phone gets pinned to its 0.5x lens — or its front
  // one — for good: answer nothing, and keep the camera facingMode picked.
  const isFront = (d) => FRONT_LENS.test(d.label || "");
  const isBack = (d) => MAIN_LENS.test(d.label || "");

  // If we can't identify ANY camera, trust facingMode rather than making a blind guess.
  if (!list.some(isFront) && !list.some(isBack)) return null;

  let side;
  if (want === "user") {
    side = list.filter(isFront);
    // If we want front but didn't find any explicit front label, pick what's NOT a known back camera
    if (!side.length) side = list.filter((d) => !isBack(d));
  } else {
    side = list.filter(isBack);
    // If we want back but didn't find any explicit back label, pick what's NOT a known front camera
    if (!side.length) side = list.filter((d) => !isFront(d));
  }
  const pool = side.length ? side : list;
  // Modern phones expose three or four rear cameras and their labels are the
  // only difference between them. SCORE every one and take the best, rather
  // than the first that matches something: «facing back» describes the
  // ultra-wide exactly as well as it describes the main sensor, so on a list
  // that happens to name it first, first-match hands over the 0.5x.
  let best = null;
  let top = -Infinity;
  for (const d of pool) {
    const s = lensScore(d.label);
    if (s > top) { top = s; best = d; }
  }
  return best?.deviceId || null;
}
