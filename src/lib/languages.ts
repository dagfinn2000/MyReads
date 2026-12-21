/**
 * Languages a book is read in and translated from (Book.language,
 * Book.translatedFrom), and who translated or narrates it. Stored by their
 * English names, since that is what the reader types and reads back, and
 * tidied here so "norwegian", "Norwegian " and "NORWEGIAN" are one
 * language in filters, groups and Stats. Pure and client-safe.
 */

/** Longest language name kept. */
export const LANGUAGE_MAX = 60;
/** Longest translator or narrator name kept, and how many of each. */
export const PERSON_MAX = 200;
export const PEOPLE_MAX = 10;

/**
 * MARC language codes (what Open Library uses) that differ from the
 * ISO 639-2/T ones Intl knows: the old "bibliographic" spellings.
 */
const MARC_TO_ISO: Record<string, string> = {
  alb: "sqi", arm: "hye", baq: "eus", bur: "mya", chi: "zho", cze: "ces",
  dut: "nld", fre: "fra", geo: "kat", ger: "deu", gre: "ell", ice: "isl",
  mac: "mkd", mao: "mri", may: "msa", per: "fas", rum: "ron", slo: "slk",
  tib: "bod", wel: "cym",
  // MARC's own, not ISO's.
  scc: "srp", scr: "hrv", esk: "iku", gag: "glg", lan: "oci", lap: "smi",
  mol: "ron", tag: "tgl", tar: "tat", gae: "gla", iri: "gle", far: "fao",
  esp: "epo", eth: "gez", fri: "fry", int: "ina", max: "glv", sao: "smo",
  snh: "sin", sso: "sot", swz: "ssw", tsw: "tsn",
};

let namer: Intl.DisplayNames | null | undefined;
function displayNames(): Intl.DisplayNames | null {
  if (namer === undefined) {
    try {
      namer = new Intl.DisplayNames(["en"], { type: "language", fallback: "none" });
    } catch {
      namer = null;
    }
  }
  return namer;
}

/**
 * A language's English name from a catalogue's code: "en", "eng", "nob",
 * Open Library's "/languages/fre". Null for a code no one knows, "und"
 * (undetermined) and "mul" (several).
 */
export function languageFromCode(code: string | null | undefined): string | null {
  if (!code) return null;
  let c = code.trim().toLowerCase().replace(/^\/languages\//, "");
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(c)) return null;
  c = MARC_TO_ISO[c] ?? c;
  if (c === "und" || c === "mul" || c === "zxx" || c === "mis") return null;
  let name: string | undefined;
  try {
    name = displayNames()?.of(c);
  } catch {
    return null;
  }
  // Without a name Intl knows, the code would show as itself.
  if (!name || name.toLowerCase() === c) return null;
  // The list's spelling where Intl's differs.
  return name === "Bangla" ? "Bengali" : name;
}

/**
 * The languages the form suggests, by name, A to Z. Chosen for how many
 * books are read in them, with the Nordic ones in, since MyReads already
 * searches nb.no. Any other language can still be typed. Written out
 * rather than named by Intl, whose names differ between the server and
 * browsers ("Bangla", "Bengali"), which the page's first draw can't have.
 */
export const COMMON_LANGUAGES: string[] = [
  "Ancient Greek", "Arabic", "Basque", "Bengali", "Bulgarian", "Catalan",
  "Chinese", "Croatian", "Czech", "Danish", "Dutch", "English", "Estonian",
  "Finnish", "French", "German", "Greek", "Hebrew", "Hindi", "Hungarian",
  "Icelandic", "Indonesian", "Irish", "Italian", "Japanese", "Korean",
  "Latin", "Latvian", "Lithuanian", "Northern Sami", "Norwegian",
  "Norwegian Bokmål", "Norwegian Nynorsk", "Persian", "Polish",
  "Portuguese", "Romanian", "Russian", "Serbian", "Slovak", "Slovenian",
  "Spanish", "Swahili", "Swedish", "Thai", "Turkish", "Ukrainian", "Urdu",
  "Vietnamese", "Welsh",
];

/** The words in a name, folded to compare ("Norwegian bokmål" with
 *  "Norwegian Bokmål"). */
function fold(s: string): string {
  return s.normalize("NFC").toLocaleLowerCase("en");
}

/**
 * A language as typed, tidied: trimmed, single-spaced, and spelt the way
 * the reader already spells it (`known`, their languages so far) or the
 * way the suggestions do, else with a capital first letter. Null for an
 * empty box. A two- or three-letter code the catalogues use ("en", "ger")
 * becomes its name.
 */
export function tidyLanguage(
  raw: string | null | undefined,
  known: readonly string[] = [],
): string | null {
  const s = (raw ?? "").replace(/\s+/g, " ").trim().slice(0, LANGUAGE_MAX).trim();
  if (!s) return null;
  const f = fold(s);
  const same = known.find((k) => fold(k) === f) ?? COMMON_LANGUAGES.find((k) => fold(k) === f);
  if (same) return same;
  if (/^[a-z]{2,3}$/i.test(s)) {
    const named = languageFromCode(s);
    if (named) return named;
  }
  // Typed in capitals: "SAMI" reads as "Sami".
  const cased = s.length > 3 && s === s.toLocaleUpperCase("en") ? s.toLocaleLowerCase("en") : s;
  return cased.charAt(0).toLocaleUpperCase("en") + cased.slice(1);
}

/** Comma-separated names (translators, narrators) as a list: trimmed, each
 *  once, at most PEOPLE_MAX. */
export function peopleList(raw: string | readonly string[] | null | undefined): string[] {
  const parts = typeof raw === "string" ? raw.split(",") : (raw ?? []);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of parts) {
    const name = p.replace(/\s+/g, " ").trim().slice(0, PERSON_MAX).trim();
    if (!name || seen.has(fold(name))) continue;
    seen.add(fold(name));
    out.push(name);
    if (out.length >= PEOPLE_MAX) break;
  }
  return out;
}

/** A book's language details, as the page and Stats read them. */
export interface BookLanguage {
  language: string | null;
  translatedFrom: string | null;
  translators: readonly string[];
  narrators?: readonly string[];
}

/** Whether a book is a translation: it says what it was translated from,
 *  or who translated it. */
export function isTranslated(b: Pick<BookLanguage, "translatedFrom" | "translators">): boolean {
  return !!b.translatedFrom || b.translators.length > 0;
}

/** "Anna and Ben", "Anna, Ben and Cleo". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * The line under a translated book's authors: "Translated from Japanese by
 * Jay Rubin", "Translated from Japanese", "Translated by Jay Rubin". Null
 * for a book that isn't a translation.
 */
export function translationLine(b: Pick<BookLanguage, "translatedFrom" | "translators">): string | null {
  if (!isTranslated(b)) return null;
  const from = b.translatedFrom ? ` from ${b.translatedFrom}` : "";
  const by = b.translators.length > 0 ? ` by ${joinNames(b.translators)}` : "";
  return `Translated${from}${by}`;
}

/** The library's `translated` filter: "yes" for every translation, or a
 *  language's name for the books translated from it. */
export const TRANSLATED_ANY = "yes";

/** A tidy count per language, most first, then A to Z; books without a
 *  language are left out. */
export function countLanguages(
  books: readonly { language: string | null }[],
): { language: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const b of books) {
    if (!b.language) continue;
    counts.set(b.language, (counts.get(b.language) ?? 0) + 1);
  }
  return [...counts]
    .map(([language, count]) => ({ language, count }))
    .sort((a, b) => b.count - a.count || a.language.localeCompare(b.language, "en"));
}

/** What the Stats Languages card shows for a set of books. */
export interface LanguageSummary {
  /** Books per language read in, most first. */
  languages: { language: string; count: number }[];
  /** Books in the set. */
  total: number;
  /** Of those, how many are translations. */
  translated: number;
  /** The languages translations came from, most first. */
  from: { language: string; count: number }[];
  /** Translators by how many of the books they translated, most first;
   *  only those with two or more. */
  translators: { name: string; count: number }[];
}

/** The Languages card's numbers (Stats). */
export function languageSummary(
  books: readonly (Pick<BookLanguage, "language" | "translatedFrom" | "translators">)[],
): LanguageSummary {
  const translations = books.filter(isTranslated);
  const people = new Map<string, number>();
  for (const b of translations) for (const t of b.translators) people.set(t, (people.get(t) ?? 0) + 1);
  return {
    languages: countLanguages(books),
    total: books.length,
    translated: translations.length,
    from: countLanguages(translations.map((b) => ({ language: b.translatedFrom }))),
    translators: [...people]
      .filter(([, n]) => n >= 2)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "en"))
      .slice(0, 3),
  };
}

/** Whether a reader uses languages at all: some book says one. */
export function usesLanguages(books: readonly Pick<BookLanguage, "language" | "translatedFrom" | "translators">[]): boolean {
  return books.some((b) => !!b.language || isTranslated(b));
}
