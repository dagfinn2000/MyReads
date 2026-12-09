"use client";

import { useState } from "react";
import { MissingCover } from "@/components/missing-cover";

/**
 * A book's cover picture, or, if it doesn't load (its file gone from the
 * covers folder, a restore without covers, a host that's down, a link that
 * never was one), the drawn cover a book without one gets, instead of the
 * browser's broken-picture box with "Cover of …" spilling across it.
 *
 * A picture can fail before the page has come to life and could hear it,
 * so one that is already broken by then counts too.
 */
export function CoverImage({
  title,
  author,
  ...img
}: React.ComponentProps<"img"> & { title: string; author?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <MissingCover title={title} author={author} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
    <img
      {...img}
      ref={(el) => {
        if (el?.complete && el.naturalWidth === 0 && el.getAttribute("src")) setFailed(true);
      }}
      onError={() => setFailed(true)}
    />
  );
}
