import { inTelegram } from "./session";

/** A web link opens in the real browser — inside Telegram a `target=_blank`
 *  is swallowed, so its own opener is asked first. */
export function openExternal(url) {
  const tg = window?.Telegram?.WebApp;
  if (inTelegram() && tg?.openLink) {
    try { tg.openLink(url); return; } catch { /* the plain way below */ }
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

/** The in-app route an address on THIS platform names — a «Ta'lim» guide
 *  (/education/guide/…) a material links to — or null for anything else: a
 *  foreign host, a file (a path ending in an extension) or a server path. A
 *  route opens in the app itself; leaving for the browser would sign the
 *  reader out of it (Telegram) or open a second copy of the app. */
export function appPath(url) {
  try {
    const u = new URL(url, window.location.href);
    if (u.origin !== window.location.origin) return null;
    if (/\.[a-z0-9]+$/i.test(u.pathname) || /^\/(api|bot)(\/|$)/.test(u.pathname)) return null;
    return u.pathname + u.search + u.hash;
  } catch {
    return null;
  }
}
