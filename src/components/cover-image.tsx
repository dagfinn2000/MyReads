"use client";

import { useState } from "react";
import { coverSrcSet } from "@/lib/cover-src";
import { MissingCover } from "@/components/missing-cover";

/**
 * A book's cover picture, or, if it doesn't load (its file gone from the
 * covers folder, a restore without covers, a host that's down, a link that
 * never was one), the drawn cover a book without one gets, instead of the
 * browser's broken-picture box with "Cover of …" spilling across it.
 *
 * A picture can fail before the page has come to life and could hear it,
 * so one that is already broken by then counts too.
 *
 * A cached cover comes in smaller copies (lib/cover-src.ts): the browser
 * takes the one its box needs, measured from the page ("auto"; 10rem where
 * that isn't understood). One loaded at once (`eager`, the book page's own)
 * keeps the original. The copies' addresses are put together here rather
 * than by the page: a page drawn on the server sends every prop along with
 * its HTML, and with hundreds of covers on it the same address six times
 * over was much of what it sent.
 */
export function CoverImage({
  src,
  title,
  author,
  eager = false,
}: {
  src: string;
  title: string;
  author?: string;
  eager?: boolean;
}) {
  // The picture that failed: a new one gets a fresh try.
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === src) return <MissingCover title={title} author={author} />;
  const copies = eager ? undefined : coverSrcSet(src);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={src}
      src={src}
      srcSet={copies}
      sizes={copies && "auto, 10rem"}
      alt={`Cover of ${title}`}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      className="h-full w-full object-cover"
      ref={(el) => {
        if (el?.complete && el.naturalWidth === 0 && el.getAttribute("src")) setFailed(src);
      }}
      onError={() => setFailed(src)}
    />
  );
}
