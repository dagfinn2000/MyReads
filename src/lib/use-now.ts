import { useEffect, useState } from "react";

/** The current moment, refreshed every `everyMs` while `ticking` and the
 *  page is in view, and at once when it comes back into view. */
export function useNow(ticking: boolean, everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ticking) return;
    let id: number | undefined;
    const tick = () => setNow(Date.now());
    const start = () => {
      if (id === undefined && !document.hidden) id = window.setInterval(tick, everyMs);
    };
    const stop = () => {
      if (id !== undefined) window.clearInterval(id);
      id = undefined;
    };
    const onVisibility = () => {
      if (document.hidden) stop();
      else {
        tick();
        start();
      }
    };
    tick();
    start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [ticking, everyMs]);
  return now;
}
