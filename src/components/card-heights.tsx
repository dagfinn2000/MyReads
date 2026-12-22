"use client";

import { useEffect } from "react";
import { addressNow, keepCardHeights, restoreCardHeights } from "@/lib/card-heights";

/** Notes how tall the cards of a long list are as the reader leaves it, and
 *  gives them back when they return (lib/card-heights.ts). Nothing to see. */
export function CardHeights() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest("a[href]")) keepCardHeights();
    };
    // Back, Forward, and pages opened by the app itself (Quick find, the
    // keyboard) are heard of here just before they happen. Older browsers
    // have no such event, and keep to the clicks.
    const onNavigate = (e: Event) => {
      const type = (e as Event & { navigationType?: string }).navigationType;
      if (type === "push" || type === "traverse") keepCardHeights();
    };
    const onPopState = () => restoreCardHeights(addressNow());
    const navigation = (window as { navigation?: EventTarget }).navigation;
    document.addEventListener("click", onClick, true);
    navigation?.addEventListener("navigate", onNavigate);
    window.addEventListener("popstate", onPopState);
    return () => {
      document.removeEventListener("click", onClick, true);
      navigation?.removeEventListener("navigate", onNavigate);
      window.removeEventListener("popstate", onPopState);
    };
  }, []);
  return null;
}
