/**
 * Reading comfort on this device: how big the app's text is and how much
 * room its lines and letters get. It's kept in this browser (localStorage),
 * so a phone held at arm's length and a desk screen can each have their
 * own; where it isn't set, the account's Text size (Preferences) applies.
 *
 * It goes on <html> before the first paint (COMFORT_INIT_SCRIPT, run with
 * the theme's) as `data-comfort` and three custom properties, which
 * globals.css "Reading comfort" turns into the root font size, every
 * line height and, when there is some, letter spacing.
 */

export const COMFORT_STORAGE_KEY = "myreads-comfort";

/** Fired on window when this tab changes it, so every control showing it
 *  follows (another tab hears the storage event instead). */
export const COMFORT_EVENT = "myreads:comfort";

export type Comfort = {
  /** Body text in CSS pixels at the usual zoom; 16 is the app's usual. */
  px: number;
  /** Line height, as a share of the usual (1). */
  leading: number;
  /** Extra room between letters, in em. */
  tracking: number;
};

export type ComfortLimits = Record<keyof Comfort, { min: number; max: number; step: number }>;

export const COMFORT_LIMITS: ComfortLimits = {
  px: { min: 14, max: 26, step: 1 },
  leading: { min: 0.9, max: 1.5, step: 0.05 },
  tracking: { min: 0, max: 0.1, step: 0.01 },
};

export const USUAL_COMFORT: Comfort = { px: 16, leading: 1, tracking: 0 };

/** The one slider's stops, from snug to largest: text, line height and
 *  letter spacing grow together, as they do in a large-print book. */
export const COMFORT_STOPS: readonly { name: string; comfort: Comfort }[] = [
  { name: "Snug", comfort: { px: 15, leading: 0.95, tracking: 0 } },
  { name: "Usual", comfort: USUAL_COMFORT },
  { name: "Easy", comfort: { px: 17, leading: 1.05, tracking: 0 } },
  { name: "Comfortable", comfort: { px: 18, leading: 1.1, tracking: 0.01 } },
  { name: "Roomy", comfort: { px: 20, leading: 1.15, tracking: 0.01 } },
  { name: "Large print", comfort: { px: 22, leading: 1.2, tracking: 0.02 } },
  { name: "Largest", comfort: { px: 24, leading: 1.25, tracking: 0.02 } },
];

/** What the account's Text size (normal, large, larger) comes to in
 *  pixels, as globals.css sizes it: 100%, 112.5% and 125%. */
export const ACCOUNT_TEXT_PX: Record<string, number> = { normal: 16, large: 18, larger: 20 };

/**
 * A stored setting, or null for none (or one that can't be read). Values
 * are clamped and put on their step, so a slider shows them as they are.
 * Self-contained: it runs in the pre-paint script as well (toString).
 */
export function parseComfort(raw: string | null, limits: ComfortLimits): Comfort | null {
  if (!raw) return null;
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const read = function (key: keyof Comfort): number | null {
    const v = (o as Record<string, unknown>)[key];
    if (typeof v !== "number" || !isFinite(v)) return null;
    const l = limits[key];
    const stepped = l.min + Math.round((Math.min(l.max, Math.max(l.min, v)) - l.min) / l.step) * l.step;
    return Math.round(stepped * 1000) / 1000;
  };
  const px = read("px");
  const leading = read("leading");
  const tracking = read("tracking");
  if (px === null || leading === null || tracking === null) return null;
  return { px: px, leading: leading, tracking: tracking };
}

/**
 * Puts `comfort` on <html>, or takes it off (null) so the account's Text
 * size shows again. Self-contained, as parseComfort.
 */
export function applyComfort(root: HTMLElement, comfort: Comfort | null): void {
  if (!comfort) {
    root.removeAttribute("data-comfort");
    root.removeAttribute("data-comfort-spaced");
    root.style.removeProperty("--comfort-scale");
    root.style.removeProperty("--comfort-leading");
    root.style.removeProperty("--comfort-tracking");
    return;
  }
  root.style.setProperty("--comfort-scale", String(comfort.px / 16));
  root.style.setProperty("--comfort-leading", String(comfort.leading));
  root.style.setProperty("--comfort-tracking", comfort.tracking + "em");
  root.setAttribute("data-comfort", "");
  // Letter spacing only when there is some, so a theme's own (Terminal's,
  // say) stays as it is otherwise.
  if (comfort.tracking > 0) root.setAttribute("data-comfort-spaced", "");
  else root.removeAttribute("data-comfort-spaced");
}

/** The pre-paint part: this device's setting on <html>, and kept in step
 *  when another tab changes it. */
function comfortInit(
  key: string,
  limits: ComfortLimits,
  parse: typeof parseComfort,
  apply: typeof applyComfort,
): void {
  try {
    const root = document.documentElement;
    apply(root, parse(localStorage.getItem(key), limits));
    window.addEventListener("storage", function (e) {
      if (e.key === key) apply(root, parse(e.newValue, limits));
    });
  } catch {}
}

export const COMFORT_INIT_SCRIPT = `(${comfortInit.toString()})(${JSON.stringify(COMFORT_STORAGE_KEY)},${JSON.stringify(
  COMFORT_LIMITS,
)},${parseComfort.toString()},${applyComfort.toString()});`;

/** This device's setting, or null for the account's. */
export function readComfort(): Comfort | null {
  try {
    return parseComfort(localStorage.getItem(COMFORT_STORAGE_KEY), COMFORT_LIMITS);
  } catch {
    return null;
  }
}

/** Keeps `comfort` for this device (null forgets it) and shows it now. */
export function storeComfort(comfort: Comfort | null): void {
  const clean = comfort ? parseComfort(JSON.stringify(comfort), COMFORT_LIMITS) : null;
  try {
    if (clean) localStorage.setItem(COMFORT_STORAGE_KEY, JSON.stringify(clean));
    else localStorage.removeItem(COMFORT_STORAGE_KEY);
  } catch {}
  applyComfort(document.documentElement, clean);
  window.dispatchEvent(new CustomEvent(COMFORT_EVENT));
}

export function sameComfort(a: Comfort, b: Comfort): boolean {
  return a.px === b.px && a.leading === b.leading && a.tracking === b.tracking;
}

/** The stop `comfort` is, or the nearest one by text size. */
export function comfortStop(comfort: Comfort): number {
  const exact = COMFORT_STOPS.findIndex((s) => sameComfort(s.comfort, comfort));
  if (exact >= 0) return exact;
  let best = 0;
  for (let i = 1; i < COMFORT_STOPS.length; i++) {
    if (Math.abs(COMFORT_STOPS[i].comfort.px - comfort.px) < Math.abs(COMFORT_STOPS[best].comfort.px - comfort.px)) {
      best = i;
    }
  }
  return best;
}

/** What the reader sees on this device: its own setting, else the
 *  account's Text size with usual spacing. */
export function shownComfort(own: Comfort | null, accountTextSize: string): Comfort {
  return own ?? { ...USUAL_COMFORT, px: ACCOUNT_TEXT_PX[accountTextSize] ?? 16 };
}

/** Text size as a share of the usual, for a slider's value: "112%". */
export function textSizeWords(px: number): string {
  return `${Math.round((px / 16) * 100)}%`;
}

export function leadingWords(leading: number): string {
  return leading === 1 ? "Usual" : `${Math.round(leading * 100)}%`;
}

export function trackingWords(tracking: number): string {
  return tracking === 0 ? "None" : `+${Math.round(tracking * 100)}%`;
}
