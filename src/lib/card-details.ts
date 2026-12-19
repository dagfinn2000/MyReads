import type { BookFormat } from "@/lib/enums";
import { cleanFieldValues, formatFieldValue, type BookField } from "@/lib/book-fields";
import type { FormatPrefs } from "@/lib/display";
import type { LibraryDisplay } from "@/lib/library-view";

/**
 * The details a library card can show beyond its title and cover (the
 * View menu's "Choose what cards show"), as the server sends them: only
 * the ones the reader shows, so a library of hundreds doesn't carry every
 * book's tags and fields to the browser for nothing.
 */
export interface CardExtras {
  publishedYear?: string | null;
  format?: BookFormat;
  moods?: string[];
  tags?: string[];
  fieldLines?: string[];
}

/** The year in a catalogue's date ("1965", "1965-08", "1965-08-01"). */
export function publishedYear(date: string | null | undefined): string | null {
  return date?.match(/^\d{3,4}/)?.[0] ?? null;
}

/** A book's extras for its card, as `display` asks. */
export function cardExtras(
  book: {
    publishedDate?: string | null;
    format?: BookFormat;
    moods?: string[];
    tags?: string[];
    fields?: unknown;
  },
  display: Pick<LibraryDisplay, "showPublished" | "showFormat" | "showMoods" | "showTags" | "showFields">,
  customFields: readonly BookField[],
  prefs?: FormatPrefs,
): CardExtras {
  const out: CardExtras = {};
  if (display.showPublished) out.publishedYear = publishedYear(book.publishedDate);
  if (display.showFormat && book.format) out.format = book.format;
  if (display.showMoods && book.moods?.length) out.moods = book.moods;
  if (display.showTags && book.tags?.length) out.tags = book.tags;
  if (display.showFields.length > 0 && book.fields) {
    const values = cleanFieldValues(book.fields, customFields);
    const shown = new Set(display.showFields);
    const lines = customFields
      .filter((f) => shown.has(f.id) && values[f.id] !== undefined)
      .map((f) => `${f.name}: ${formatFieldValue(f, values[f.id], prefs)}`);
    if (lines.length > 0) out.fieldLines = lines;
  }
  return out;
}
