import { colourWords } from "@/lib/colour";
import { THEME_CATEGORIES, type ThemeDef } from "@/lib/themes";
import { foldForSearch } from "@/lib/utils";

/**
 * Finding a theme in the palette menu by what the reader remembers of it:
 * its name, its note ("wine red and sea-glass green"), its kind ("glass"),
 * light or dark, the colours of its swatch, or that it's a favourite or one
 * of their own.
 */

const CATEGORY_LABELS: Record<string, string> = {
  ...Object.fromEntries(THEME_CATEGORIES.map((c) => [c.id, c.label])),
  own: "your own mine",
};

/** Everything a theme can be found by, folded for search. */
export function themeSearchText(t: ThemeDef, favourite = false): string {
  return foldForSearch(
    [
      t.name,
      t.note ?? "",
      t.silly ?? "",
      CATEGORY_LABELS[t.category] ?? "",
      t.mode,
      t.mode === "dark" ? "night" : "day",
      colourWords(t.swatch[0]),
      colourWords(t.swatch[1]),
      t.ownBackground ? "picture" : "",
      t.scene ? `${t.scene} moving` : "",
      favourite ? "favourite favorite starred" : "",
    ].join(" "),
  );
}

/** The themes matching `query`: every word of it starts a word of what
 *  the theme can be found by. Names that start with the query come first. */
export function findThemes(themes: ThemeDef[], query: string, favourites: string[] = []): ThemeDef[] {
  const words = foldForSearch(query).split(/[^\p{L}\p{N}-]+/u).filter(Boolean);
  if (words.length === 0) return themes;
  const starred = new Set(favourites);
  const found = themes.filter((t) => {
    const text = " " + themeSearchText(t, starred.has(t.id)).replace(/[^\p{L}\p{N}-]+/gu, " ");
    return words.every((w) => text.includes(" " + w));
  });
  const first = foldForSearch(query.trim());
  const named = (t: ThemeDef) => foldForSearch(t.name).startsWith(first);
  return [...found.filter(named), ...found.filter((t) => !named(t))];
}
