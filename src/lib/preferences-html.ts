import { applyFont, type FontSlot } from "@/lib/fonts";
import type { Preferences } from "@/lib/preferences";
import { OWN_LOOK_PROPERTIES, ownLookStyle } from "@/lib/own-look-style";

/**
 * Appearance settings that the root layout puts on <html> as data
 * attributes, keyed by preference. The form sets the attribute straight
 * away as well as saving, so a change shows at once instead of after the
 * server round trip; the refreshed layout then writes the same value.
 */
export const HTML_ATTRIBUTES: Partial<Record<keyof Preferences, string>> = {
  textSize: "data-text-size",
  typography: "data-typography",
  ownWords: "data-own-words",
  writingPaper: "data-writing-paper",
  motion: "data-motion",
  pageChange: "data-page-change",
  tabChange: "data-tab-change",
  celebration: "data-celebration",
  coverArt: "data-covers",
  accent: "data-accent",
  corners: "data-corners",
  cardStyle: "data-cards",
  background: "data-background",
  backgroundMotion: "data-background-motion",
  coverTilt: "data-cover-tilt",
  progressRibbon: "data-ribbon",
  shelfWear: "data-shelf-wear",
  dogEars: "data-dog-ears",
  shelfWood: "data-shelf-wood",
  giltEdges: "data-gilt-edges",
  starFinish: "data-star-finish",
  ratingStyle: "data-rating-style",
  coverTone: "data-cover-tone",
  dividers: "data-dividers",
  rowEdges: "data-row-edges",
  spacing: "data-spacing",
  coverShadows: "data-cover-shadows",
  bookBackdrop: "data-book-backdrop",
  bookOpening: "data-book-opening",
  cardGlide: "data-card-glide",
  rollingNumbers: "data-rolling-numbers",
  timeOfDay: "data-time-light",
  finishPages: "data-finish-pages",
  spineFill: "data-spine-fill",
  inkStats: "data-ink-stats",
};

/** The face preferences, which go on <html> as an attribute and a custom
 *  property each (lib/fonts.ts applyFont). */
export const FONT_PREFS: Partial<Record<keyof Preferences, FontSlot>> = {
  bodyFont: "body",
  headingFont: "heading",
  longTextFont: "long",
};

/** Puts the settings in `patch` on <html> at once, as the root layout will
 *  once they're saved. `prefs` is what's set now, for the faces. */
export function mirrorPreferences(patch: Partial<Preferences>, prefs: Preferences): void {
  const root = document.documentElement;
  for (const [key, value] of Object.entries(patch)) {
    const attribute = HTML_ATTRIBUTES[key as keyof Preferences];
    if (attribute) root.setAttribute(attribute, String(value));
    const slot = FONT_PREFS[key as keyof Preferences];
    if (slot) applyFont(root, slot, String(value), { ...prefs, ...patch });
  }
  // The reader's own accent colour and photo, as custom properties.
  if ("ownAccent" in patch || "wallpaper" in patch) {
    const style = ownLookStyle({ ...prefs, ...patch });
    for (const name of OWN_LOOK_PROPERTIES) {
      if (style[name]) root.style.setProperty(name, style[name]);
      else root.style.removeProperty(name);
    }
  }
}
