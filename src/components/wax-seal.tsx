"use client";

import { useId, useLayoutEffect, useRef } from "react";
import { motionAllowed } from "@/lib/motion";
import type { WaxSeal as Wax } from "@/lib/preferences";
import { SEAL_BEADS, SEAL_BOOK, sealShape } from "@/lib/wax-seal";

/**
 * A wax seal, pressed on a finished book's reading card (Look > Covers and
 * books > Wax seal): a pool of wax with its own uneven edge (lib/wax-seal.ts),
 * and pressed into it a disc ringed with beads, an open book and the year
 * the book was finished. The wax is lit from the top left; what the matrix
 * raised catches that light on one side and throws a shadow on the other.
 * Colours are in globals.css ("Wax seals").
 *
 * `press` changes when the book has just been finished, and the seal is
 * then stamped on: it comes down, the wax squeezes out under it, and it
 * settles. Not when animations are off.
 */
export function WaxSeal({
  seed,
  wax,
  year,
  press,
}: {
  seed: string;
  wax: Exclude<Wax, "off">;
  year: number | null;
  press?: unknown;
}) {
  const id = useId().replace(/[^\w-]/g, "");
  const { outline, tilt } = sealShape(seed);
  const ref = useRef<SVGSVGElement>(null);

  useLayoutEffect(() => {
    const seal = ref.current;
    if (!press || !seal || !motionAllowed()) return;
    const ease = "cubic-bezier(0.2, 0.7, 0.3, 1)";
    seal.animate(
      [
        { opacity: 0, scale: 1.7, translate: "0 -0.6rem" },
        { opacity: 1, scale: 0.92, translate: "0 0", offset: 0.55 },
        { scale: 1.03, offset: 0.78 },
        { scale: 1 },
      ],
      { duration: 700, delay: 250, easing: ease, fill: "backwards" },
    );
    seal.querySelector(".wax-seal-pool")?.animate([{ scale: 0.78 }, { scale: 0.78, offset: 0.5 }, { scale: 1.04, offset: 0.75 }, { scale: 1 }], {
      duration: 700,
      delay: 250,
      easing: ease,
      fill: "backwards",
    });
  }, [press]);

  // Everything the matrix raised, once lit from the top left, once in its
  // own shadow, and once in the wax.
  const raised = (art: React.ReactNode) => (
    <>
      <g className="wax-seal-light" transform="translate(-0.7 -0.7)">
        {art}
      </g>
      <g className="wax-seal-shade" transform="translate(0.7 0.7)">
        {art}
      </g>
      <g className="wax-seal-raised">{art}</g>
    </>
  );

  return (
    <svg
      ref={ref}
      className="wax-seal"
      data-wax={wax}
      style={{ rotate: `${tilt}deg` }}
      viewBox="0 0 100 100"
      role="img"
      aria-label={year ? `Sealed: finished in ${year}` : "Sealed: finished"}
    >
      <defs>
        <radialGradient id={`${id}-wax`} cx="0.36" cy="0.3" r="0.75">
          <stop offset="0" className="wax-seal-stop-light" />
          <stop offset="0.45" className="wax-seal-stop" />
          <stop offset="1" className="wax-seal-stop-dark" />
        </radialGradient>
        <linearGradient id={`${id}-rim`} x1="0.2" y1="0.1" x2="0.8" y2="0.9">
          <stop offset="0" stopColor="#fff" stopOpacity="0.45" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.55" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity="0.5" />
        </linearGradient>
        <linearGradient id={`${id}-wall`} x1="0.2" y1="0.1" x2="0.8" y2="0.9">
          <stop offset="0" stopColor="#000" stopOpacity="0.55" />
          <stop offset="0.5" stopColor="#000" stopOpacity="0" />
          <stop offset="0.55" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.4" />
        </linearGradient>
      </defs>
      <path className="wax-seal-pool" d={outline} fill={`url(#${id}-wax)`} />
      <circle cx="50" cy="50" r="34.5" fill="none" stroke={`url(#${id}-rim)`} strokeWidth="3" />
      <circle className="wax-seal-disc" cx="50" cy="50" r="32.5" stroke={`url(#${id}-wall)`} strokeWidth="2" />
      {raised(
        <>
          {SEAL_BEADS.map(([x, y]) => (
            <circle key={`${x},${y}`} cx={x} cy={y} r="0.95" />
          ))}
          <path
            d={SEAL_BOOK}
            className="wax-seal-book"
            transform={year ? undefined : "translate(0 8.5)"}
          />
          {year && (
            <text x="50" y="65" textAnchor="middle" className="wax-seal-year">
              {year}
            </text>
          )}
        </>,
      )}
    </svg>
  );
}
