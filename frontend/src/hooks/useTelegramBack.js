import { useEffect, useRef } from "react";
import { inTelegram } from "../utils/session";
import { hasOpenDialog } from "../components/ui/dialogLayers";

/**
 * Telegram's own Back button — the one at the top-left of the mini app, and
 * Android's back gesture inside Telegram, which press it.
 *
 * Without it that corner says «Close»: on a page opened by drilling in (a cell,
 * a person, a day report) the reader's natural «back» closes the WHOLE app.
 * The app bar's back (components/layout/HeaderBack.jsx) calls this with its
 * own action, so both go to the same place — and inside Telegram the bar
 * draws no arrow of its own, this one IS the back; a full-screen page with no
 * Layout (a guide) calls it directly.
 *
 * ONE dispatcher is attached to Telegram, once: Telegram fires every handler
 * given to `onClick`, so two pages (or two copies of the button on one page —
 * a phone and a wide layout) each attaching their own would run both. The
 * handlers sit on a stack instead; the newest mounted one answers, and the
 * button hides when none is left.
 *
 * While a dialog is open the press closes the TOP dialog, exactly as Escape
 * does (`dialogLayers.js`) — so a draft in it still asks first — and the page
 * under it stays where it is.
 */
const stack = []; // refs to the current handler of each mounted caller
let attached = false;

function webApp() {
  const tg = window.Telegram?.WebApp;
  if (!inTelegram() || !tg?.BackButton || !tg.isVersionAtLeast?.("6.1")) return null;
  return tg;
}

/** Is Telegram's own Back button there to drive? Then the app bar draws no
 *  back of its own (it would be a second arrow on the same screen). */
export function telegramBackAvailable() {
  return webApp() !== null;
}

function dispatch() {
  if (hasOpenDialog()) {
    const el = document.activeElement && document.activeElement !== document.body
      ? document.activeElement : document.body;
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
    return;
  }
  stack[stack.length - 1]?.current?.();
}

function sync() {
  const tg = webApp();
  if (!tg) return;
  try {
    if (!attached) { tg.BackButton.onClick(dispatch); attached = true; }
    if (stack.length) tg.BackButton.show(); else tg.BackButton.hide();
  } catch { /* the bridge is gone (index.html) — nothing to show it on */ }
}

/** Show Telegram's Back button while mounted; a press runs `handler`. A falsy
 *  `handler` registers nothing. */
export function useTelegramBack(handler) {
  const ref = useRef(handler);
  useEffect(() => { ref.current = handler; });
  const on = Boolean(handler);
  useEffect(() => {
    if (!on) return undefined;
    stack.push(ref);
    sync();
    return () => {
      const i = stack.lastIndexOf(ref);
      if (i >= 0) stack.splice(i, 1);
      sync();
    };
  }, [on]);
}
