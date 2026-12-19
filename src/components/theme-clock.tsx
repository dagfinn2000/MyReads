"use client";

import { useEffect } from "react";
import { moveScheduledThemeOn, scheduledThemeId } from "@/lib/themes";
import { motionAllowed } from "@/lib/motion";

/**
 * Keeps a theme that changes by itself moving on while a page stays open
 * (lib/themes.ts: "clock:" by the time of day, "daily:" at midnight), and
 * when a page comes back into view after a while away. The pre-paint
 * script picks the right one as each page loads; this is for the hours
 * between. The change fades slowly over the whole page, like the light
 * going, unless animations are off.
 */
export function ThemeClock() {
  useEffect(() => {
    const root = document.documentElement;
    const tick = () => {
      const setting = root.getAttribute("data-theme-schedule");
      if (!setting || scheduledThemeId(setting, new Date()) === root.getAttribute("data-theme")) return;
      if (document.visibilityState !== "visible" || !document.startViewTransition || !motionAllowed()) {
        moveScheduledThemeOn();
        return;
      }
      root.classList.add("theme-dusk");
      const transition = document.startViewTransition(() => moveScheduledThemeOn());
      transition.finished.finally(() => root.classList.remove("theme-dusk")).catch(() => {});
    };
    const timer = window.setInterval(tick, 30_000);
    const seen = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", seen);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", seen);
    };
  }, []);
  return null;
}
