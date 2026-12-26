import { useEffect, useState } from "react";
import { hasOpenDialog } from "../components/ui/dialogLayers";

const busy = () => hasOpenDialog()
  || !!document.activeElement?.matches?.("input, textarea, select, [contenteditable='true']");

/**
 * Is a change that opens at a named moment (`at`, epoch ms) open yet? It turns
 * true on a page already on screen too — but never under somebody's hands:
 * while a field has the cursor or a dialog stands it waits and looks again.
 */
export function useOpenFrom(at) {
  const [open, setOpen] = useState(() => Date.now() >= at);
  useEffect(() => {
    if (open) return undefined;
    let timer;
    const look = () => {
      const left = at - Date.now();
      if (left <= 0 && !busy()) { setOpen(true); return; }
      // never past a minute: a sleeping phone's timers run late
      timer = setTimeout(look, left > 0 ? Math.min(left, 60000) : 3000);
    };
    look();
    return () => clearTimeout(timer);
  }, [at, open]);
  return open;
}
