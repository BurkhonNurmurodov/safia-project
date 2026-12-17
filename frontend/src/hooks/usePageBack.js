import { createContext, useContext, useEffect, useRef } from "react";

/**
 * A page's own back, handed to the app bar — where the back button of EVERY
 * page is drawn (components/layout/HeaderBack.jsx). Layout provides the slot;
 * `BackButton` (components/ui/BackButton.jsx) fills it.
 *
 * Without an entry the app bar still shows a back whenever a page of ours
 * stands behind this one; an entry adds what the history cannot know: where a
 * page opened cold goes (`to`), a back that is not «the page before»
 * (`onClick`), and the place it names (`label`).
 */
export const PageBackCtx = createContext(null);

/** Register `{ to, label, onClick }` while mounted. Returns false outside a
 *  Layout, where nothing can draw it. */
export function usePageBack({ to, label, onClick }) {
  const ctx = useContext(PageBackCtx);
  const ref = useRef({ to, label, onClick });
  useEffect(() => { ref.current = { to, label, onClick }; });
  const add = ctx?.add;
  const remove = ctx?.remove;
  // Re-registered when what the bar SHOWS changes (a label arriving with the
  // translations); a new onClick each render is read through the ref.
  useEffect(() => {
    if (!add) return undefined;
    ref.current = { to, label, onClick: ref.current.onClick };
    add(ref);
    return () => remove(ref);
  }, [add, remove, to, label]);
  return Boolean(ctx);
}
