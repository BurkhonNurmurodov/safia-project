// What this device says about itself on a sign-in (2026-12-07, after the
// attack on the login): a random id kept in this browser, plus what any page
// can read — time zone, languages, screen, platform, and on Android the model.
// Sent as `X-Device` on the /api/auth/ calls only (utils/api.js); the server
// keys wrong-password counts and «new device» notices on the id
// (backend/app/services/signin_guard.py — docs/web-clients.md).
//
// A MAC address is not readable by any page, and nothing here is a secret:
// the id only tells one browser from another. Clearing the site's storage
// makes a new one.
const KEY = "safia.device";
let cached = null;
let hints = null;

function deviceId() {
  try {
    let id = localStorage.getItem(KEY);
    if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
      const a = new Uint8Array(16);
      crypto.getRandomValues(a);
      id = Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return null;
  }
}

// Chrome and Android's web view tell the model only when asked, and only
// asynchronously — asked once at load, used from the next call on.
try {
  const uad = navigator.userAgentData;
  if (uad && typeof uad.getHighEntropyValues === "function") {
    uad.getHighEntropyValues(["model", "platformVersion", "fullVersionList"])
      .then((h) => {
        const brand = (h.fullVersionList || [])
          .filter((b) => !/not.?a.?brand|chromium/i.test(b.brand || ""))
          .map((b) => `${b.brand} ${String(b.version || "").split(".")[0]}`)[0];
        hints = { model: h.model || "", pv: h.platformVersion || "", br: brand || "" };
        cached = null;
      })
      .catch(() => {});
  }
} catch {
  /* an old browser: the user agent is all there is */
}

export function deviceHeader() {
  if (cached) return cached;
  const d = {};
  const id = deviceId();
  if (id) d.id = id;
  try { d.tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { /* none */ }
  try { d.lang = (navigator.languages || [navigator.language]).slice(0, 3).join(","); } catch { /* none */ }
  try {
    const dpr = Math.round((window.devicePixelRatio || 1) * 100) / 100;
    d.scr = `${window.screen.width}x${window.screen.height}@${dpr}`;
  } catch { /* none */ }
  try { d.plat = navigator.userAgentData?.platform || navigator.platform || ""; } catch { /* none */ }
  d.tp = navigator.maxTouchPoints || 0;
  if (navigator.deviceMemory) d.mem = navigator.deviceMemory;
  if (navigator.hardwareConcurrency) d.cores = navigator.hardwareConcurrency;
  if (hints) {
    for (const [k, v] of Object.entries(hints)) if (v) d[k] = v;
  }
  cached = encodeURIComponent(JSON.stringify(d));
  return cached;
}
