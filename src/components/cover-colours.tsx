"use client";

import { useEffect } from "react";

/**
 * A book's page in its cover's colours: the rules lib/cover-theme.ts made
 * for it, drawn with the page, so they're there from its first paint and
 * gone when the reader leaves it. A theme picked while on the page (the
 * palette menu, or the Account page in another tab) shows at once: the
 * cover's colours stand down until the next book.
 */
export function CoverColours({ css }: { css: string }) {
  useEffect(() => {
    const root = document.documentElement;
    // Only a real change: the page's own sync writes the same values again.
    const observer = new MutationObserver((records) => {
      if (records.some((r) => r.oldValue !== root.getAttribute(r.attributeName!))) {
        root.setAttribute("data-cover-colours", "off");
      }
    });
    observer.observe(root, {
      attributes: true,
      attributeOldValue: true,
      attributeFilter: ["data-theme-account", "data-theme-device", "data-theme-parts"],
    });
    return () => {
      observer.disconnect();
      root.removeAttribute("data-cover-colours");
    };
  }, []);
  // The css is built from checked colour codes only (lib/cover-theme.ts),
  // so nothing in it can close the element.
  return <style data-cover-colours="" dangerouslySetInnerHTML={{ __html: css }} />;
}
