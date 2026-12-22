/**
 * Following what lies behind the pages from the browser, for the moving
 * scenes (components/background-scene.tsx) and the light of the time of
 * day over them (components/daylight.tsx).
 */

/** Calls `onChange` when the Background, the theme or whether the theme
 *  brings its own picture changes on <html>; returns an unsubscribe. For
 *  useSyncExternalStore. */
export function subscribeBackground(onChange: () => void): () => void {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-background", "data-own-background", "data-theme"],
  });
  return () => observer.disconnect();
}

/** Runs `update` now (unless `now` is false, for a page that already shows
 *  this minute), then once a minute, and at once when the tab comes back
 *  into view after hours away; returns a stop. Once a minute is
 *  plenty for the sky and the daylight, which change over the better part
 *  of an hour. */
export function everyMinute(update: () => void, now = true): () => void {
  if (now) update();
  const timer = setInterval(update, 60_000);
  const onShow = () => {
    if (document.visibilityState === "visible") update();
  };
  document.addEventListener("visibilitychange", onShow);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onShow);
  };
}
