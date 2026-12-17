import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

/**
 * Back to the page the reader came from — or, when this page was the first of
 * the visit (a bot button, a shared link, a reload), to `to`: its parent list.
 * `navigate(-1)` alone would leave the app on a cold open; `to` alone would
 * throw away the filters and the scroll of the page the reader drilled in from.
 * React Router numbers its own entries (`history.state.idx`), so idx > 0 means
 * an in-app page sits behind this one.
 */
export function useGoBack(to = "/") {
  const navigate = useNavigate();
  return useCallback(() => {
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
    else navigate(to, { replace: true });
  }, [navigate, to]);
}
