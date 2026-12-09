"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/** How long a page may take before the bar shows: most come sooner, and a
 *  bar that flashes on every click is noise. */
const SHOW_AFTER_MS = 300;
/** A page that hasn't come by now isn't coming from this click (a link
 *  something else took over, say): the bar goes rather than stay forever. */
const GIVE_UP_MS = 20_000;

/**
 * A thin bar across the top while a page is on its way. Pages here are made
 * fresh for every visit, and most have no loading placeholder, so on a slow
 * connection a click used to change nothing until the whole page arrived:
 * it looked as if the link hadn't worked, and was clicked again.
 *
 * It starts on a click of a link to another page of the app (not a new
 * tab, a download or /api/) and ends when the address changes. Moves made
 * by script (Pick for me, a cover flying to its book) are quick or animate
 * on their own. With animations off it simply shows, without moving.
 */
export function NavigationProgress() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const here = `${pathname}?${search}`;
  // The address the bar is waiting to leave: once the page has moved on,
  // the bar is gone without anything having to take it down.
  const [waitingAt, setWaitingAt] = useState<string | null>(null);
  const hereRef = useRef(here);
  useEffect(() => {
    hereRef.current = here;
  }, [here]);

  useEffect(() => {
    let show: number | undefined;
    let giveUp: number | undefined;
    const stop = () => {
      window.clearTimeout(show);
      window.clearTimeout(giveUp);
      setWaitingAt(null);
    };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const to = new URL(link.href, window.location.href);
      if (to.origin !== window.location.origin || to.pathname.startsWith("/api/")) return;
      if (to.pathname === window.location.pathname && to.search === window.location.search) return;
      stop();
      const from = hereRef.current;
      show = window.setTimeout(() => hereRef.current === from && setWaitingAt(from), SHOW_AFTER_MS);
      giveUp = window.setTimeout(stop, GIVE_UP_MS);
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", stop);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", stop);
      window.clearTimeout(show);
      window.clearTimeout(giveUp);
    };
  }, []);

  // Arrived: forget the old address, so coming back to it later (by a
  // script's move, which starts no bar) doesn't bring the bar back.
  if (waitingAt !== null && waitingAt !== here) setWaitingAt(null);
  if (waitingAt !== here) return null;
  return <div className="nav-progress" role="progressbar" aria-label="Loading the page" />;
}
