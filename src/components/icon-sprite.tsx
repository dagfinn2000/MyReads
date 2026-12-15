/**
 * Icons a page repeats dozens or hundreds of times, drawn once per page.
 *
 * Every rating is ten star icons (an outline row with a filled row clipped
 * over it), and every book without a cover carries the plain cover's book
 * icon. As lucide's own <svg>s, each one repeated its whole path, and on the
 * library page those paths were a quarter of the HTML. Here the paths
 * are <symbol>s in one hidden <svg> that the root layout renders, and each
 * icon is an <svg> with lucide's exact attributes holding a <use> of its
 * symbol, so it draws exactly as before. icon-sprite.test.ts checks the paths
 * against lucide's.
 */

export const SPRITE_PATHS = {
  star: [
    "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z",
  ],
  "book-open": [
    "M12 5v16",
    "M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z",
  ],
} as const;

export type SpriteName = keyof typeof SPRITE_PATHS;

/**
 * Gold leaf for rating stars (Preferences > Look > Rating stars,
 * globals.css "Gilt stars"): a fill with a band of light across it, and an
 * edge a little darker than the leaf, deeper still on a light page. Each
 * star's own box sets the gradient, so every star catches the light the
 * same way. They live here, in a sprite that is never display: none, as a
 * gradient in a hidden <svg> paints nothing.
 */
const GILT_GRADIENTS: { id: string; x2: number; stops: [number, string][] }[] = [
  {
    id: "gilt-leaf",
    x2: 0.75,
    stops: [[0, "#fff5c8"], [0.3, "#f4cb5c"], [0.52, "#d39c2c"], [0.66, "#f8de88"], [1, "#b77f18"]],
  },
  { id: "gilt-edge", x2: 0.6, stops: [[0, "#c99a3c"], [1, "#8d600f"]] },
  { id: "gilt-edge-dark", x2: 0.6, stops: [[0, "#f7dc8c"], [1, "#a87414"]] },
];

/** The symbols, once per page (app/layout.tsx). */
export function IconSprite() {
  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: "absolute" }}>
      <defs>
        {GILT_GRADIENTS.map((g) => (
          <linearGradient key={g.id} id={g.id} x1={0.1} y1={0} x2={g.x2} y2={1}>
            {g.stops.map(([offset, colour]) => (
              <stop key={offset} offset={offset} stopColor={colour} />
            ))}
          </linearGradient>
        ))}
      </defs>
      {Object.entries(SPRITE_PATHS).map(([name, paths]) => (
        <symbol key={name} id={`icon-${name}`} viewBox="0 0 24 24">
          {paths.map((d) => (
            <path key={d} d={d} />
          ))}
        </symbol>
      ))}
    </svg>
  );
}

/** A sprite icon, in place of lucide's component of the same name. */
export function SpriteIcon({ name, className }: { name: SpriteName; className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={["lucide", `lucide-${name}`, className].filter(Boolean).join(" ")}
      aria-hidden="true"
    >
      <use href={`#icon-${name}`} />
    </svg>
  );
}

/**
 * A sprite icon as markup, exactly what <SpriteIcon> draws, for places
 * that repeat it hundreds of times (components/stars.tsx): the browser
 * builds those from markup in one go, where React builds each element and
 * sets each attribute one at a time. icon-sprite.test.ts checks the two
 * agree.
 */
export function spriteIconHtml(name: SpriteName, className?: string): string {
  const cls = ["lucide", `lucide-${name}`, className]
    .filter(Boolean)
    .join(" ")
    .replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${cls}" aria-hidden="true"><use href="#icon-${name}"></use></svg>`;
}
