"use client";

import { useEffect } from "react";
import { motionAllowed } from "@/lib/motion";
import { revealBy } from "@/lib/scroll-row";

/**
 * Brings a cover reached with the keyboard wholly into view in a row that
 * scrolls sideways (`scroll-row`: a series' books, an author's, More like
 * this, Up next's covers, the reading calendar). A browser moving focus
 * scrolls only when the item is out of sight altogether, so the last cover
 * that fits halfway stayed cut in two at the row's end, and, with the
 * row's ends fading out, mostly faded, focus ring and all. This scrolls
 * the row (only the row) until the item sits clear of the ends, by the
 * row's scroll padding (globals.css "Soft row edges").
 *
 * One listener for the whole page, and only for keyboard focus: a click
 * on a cover opens the book, and the row shouldn't slide away under it.
 */
export function ScrollRowFocus() {
  useEffect(() => {
    function reveal(event: FocusEvent) {
      const item = event.target;
      if (!(item instanceof HTMLElement) || !item.matches(":focus-visible")) return;
      const row = item.parentElement?.closest<HTMLElement>(".scroll-row");
      if (!row || row.scrollWidth <= row.clientWidth) return;
      const style = getComputedStyle(row);
      const by = revealBy(
        row.getBoundingClientRect(),
        item.getBoundingClientRect(),
        parseFloat(style.scrollPaddingLeft) || 0,
        parseFloat(style.scrollPaddingRight) || 0,
        style.direction === "rtl",
      );
      if (Math.abs(by) >= 1) row.scrollBy({ left: by, behavior: motionAllowed() ? "smooth" : "auto" });
    }
    document.addEventListener("focusin", reveal);
    return () => document.removeEventListener("focusin", reveal);
  }, []);
  return null;
}
