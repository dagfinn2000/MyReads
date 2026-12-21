import { BookFormat, BookOwnership } from "@/lib/enums";
import { daysFrom } from "@/lib/dates";

/**
 * Reading bingo: a card for each year, five squares by five, each square a
 * kind of book ("Over 500 pages", "Translated", "A re-read"). Squares fill
 * by themselves from the books finished that year, one book to a square,
 * and a row, a column or a diagonal filled is a bingo. The middle square
 * is free.
 *
 * Every reader gets the same card for a year (dealt from the year, so
 * friends can compare) until they deal a new one or swap a square, which
 * keeps their own card in Preferences.bingoCards.
 */

/** Squares on a card, the free middle one included. */
export const BINGO_SIZE = 25;
/** Where the free square is. */
export const FREE_INDEX = 12;
/** Squares a card picks: every one but the free one. */
export const BINGO_PICKS = BINGO_SIZE - 1;

/** One finish of one book in the card's year, and what the squares ask
 *  about it. */
export interface BingoEntry {
  book: {
    id: string;
    title: string;
    authors: string[];
    coverUrl: string | null;
    pageCount: number | null;
    format: BookFormat;
    ownership: BookOwnership;
    borrowedFrom: string | null;
    language: string | null;
    translatedFrom: string | null;
    translators: string[];
    recommendedBy: string | null;
    seriesName: string | null;
    seriesNumber: number | null;
    moods: string[];
    publishedDate: string | null;
    createdAt: Date;
  };
  /** "YYYY-MM-DD" it was finished, in the reader's zone. */
  day: string;
  /** "YYYY-MM-DD" it was started, if known. */
  startDay: string | null;
  /** Finished before, in an earlier pass. */
  reread: boolean;
  /** 1 to 10 (half stars), the pass's or the book's. */
  rating: number | null;
  /** Saved from it, ever: quotes, notes, words, loans of the reader's copy. */
  quotes: number;
  notes: number;
  words: number;
  loans: number;
  /** Its authors are new to the reader: nothing of theirs finished before. */
  newAuthor: boolean;
  /** Another book by one of its authors was finished in the same year. */
  authorTwice: boolean;
  /** The language the reader reads most, if any. */
  usualLanguage: string | null;
}

export interface BingoSquareDef {
  key: string;
  label: string;
  /** What counts, said in full for the square's tooltip. */
  hint: string;
  fits: (e: BingoEntry, year: number) => boolean;
}

const NUMBER_WORDS =
  /(^|[^\p{L}\p{N}])(\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|hundred|thousand|million|first|second|third)(?=$|[^\p{L}\p{N}])/iu;
const COLOUR_WORDS =
  /(^|[^\p{L}])(red|blue|green|black|white|yellow|golden|gold|silver|grey|gray|orange|purple|pink|scarlet|crimson|amber|violet|indigo|brown|azure|ivory|ebony)(?=$|[^\p{L}])/iu;

/** The year in a catalogue's date ("1965-08-01"), as lib/card-details.ts
 *  reads it. */
const publishedYear = (date: string | null) => date?.match(/^\d{3,4}/)?.[0] ?? null;

const hasMood = (e: BingoEntry, ...keys: string[]) => e.book.moods.some((m) => keys.includes(m));
const fold = (s: string) => s.trim().toLowerCase();

/** Every square a card can have. Adding one adds it to the pool; taking
 *  one away drops it from saved cards (parseBingoCards). */
export const BINGO_SQUARES: readonly BingoSquareDef[] = [
  { key: "long", label: "Over 500 pages", hint: "A book of more than 500 pages.", fits: (e) => (e.book.pageCount ?? 0) > 500 },
  { key: "short", label: "Under 200 pages", hint: "A book of fewer than 200 pages.", fits: (e) => (e.book.pageCount ?? 0) > 0 && e.book.pageCount! < 200 },
  {
    key: "translated",
    label: "Translated",
    hint: "A book translated from another language.",
    fits: (e) => !!e.book.translatedFrom || e.book.translators.length > 0,
  },
  {
    key: "language",
    label: "Not in your usual language",
    hint: "A book in another language than the one you read most.",
    fits: (e) => !!e.book.language && !!e.usualLanguage && fold(e.book.language) !== fold(e.usualLanguage),
  },
  { key: "recommended", label: "Someone recommended it", hint: "A book with Recommended by filled in.", fits: (e) => !!e.book.recommendedBy },
  { key: "series", label: "Part of a series", hint: "Any book in a series.", fits: (e) => !!e.book.seriesName },
  {
    key: "series-start",
    label: "First in a series",
    hint: "Book 1 of a series.",
    fits: (e) => !!e.book.seriesName && e.book.seriesNumber === 1,
  },
  { key: "reread", label: "A re-read", hint: "A book you had finished before.", fits: (e) => e.reread },
  { key: "audiobook", label: "Listened to", hint: "An audiobook.", fits: (e) => e.book.format === BookFormat.AUDIOBOOK },
  { key: "ebook", label: "Read as an ebook", hint: "An ebook.", fits: (e) => e.book.format === BookFormat.EBOOK },
  {
    key: "borrowed",
    label: "Borrowed",
    hint: "A borrowed copy: from a library, a friend, anyone.",
    fits: (e) => e.book.ownership === BookOwnership.BORROWED || !!e.book.borrowedFrom,
  },
  { key: "five-stars", label: "Five stars", hint: "A book you gave five stars.", fits: (e) => e.rating === 10 },
  {
    key: "classic",
    label: "Published before 1950",
    hint: "A book first published before 1950.",
    fits: (e) => Number(publishedYear(e.book.publishedDate) ?? 9999) < 1950,
  },
  {
    key: "new-release",
    label: "Out this year or last",
    hint: "A book published in the card's year or the one before.",
    fits: (e, year) => Number(publishedYear(e.book.publishedDate) ?? 0) >= year - 1,
  },
  {
    key: "long-wait",
    label: "On your list a year",
    hint: "A book you added at least a year before you finished it.",
    fits: (e) => daysFrom(e.book.createdAt.toISOString().slice(0, 10), e.day) >= 365,
  },
  {
    key: "quick",
    label: "Read within a week",
    hint: "Started and finished within seven days.",
    fits: (e) => !!e.startDay && daysFrom(e.startDay, e.day) < 7,
  },
  {
    key: "slow",
    label: "Over a month to read",
    hint: "More than a month from starting it to finishing it.",
    fits: (e) => !!e.startDay && daysFrom(e.startDay, e.day) > 31,
  },
  { key: "new-author", label: "An author new to you", hint: "The first book you finished by its author.", fits: (e) => e.newAuthor },
  { key: "author-twice", label: "Two by one author", hint: "One of two or more books by the same author that year.", fits: (e) => e.authorTwice },
  { key: "two-authors", label: "More than one author", hint: "A book with two authors or more.", fits: (e) => e.book.authors.length > 1 },
  { key: "quote", label: "You saved a quote", hint: "A book you saved a quote from.", fits: (e) => e.quotes > 0 },
  { key: "word", label: "You saved a word", hint: "A book you saved a word from.", fits: (e) => e.words > 0 },
  { key: "notes", label: "You wrote notes", hint: "A book you wrote notes on.", fits: (e) => e.notes > 0 },
  { key: "lent", label: "You lent it out", hint: "A book of yours you lent to someone.", fits: (e) => e.loans > 0 },
  { key: "number-title", label: "A number in the title", hint: "A title with a number in it, in figures or words.", fits: (e) => NUMBER_WORDS.test(e.book.title) },
  { key: "colour-title", label: "A colour in the title", hint: "A title with a colour in it.", fits: (e) => COLOUR_WORDS.test(e.book.title) },
  {
    key: "one-word",
    label: "A one-word title",
    hint: "A title of a single word (a “The” or “A” in front is fine).",
    fits: (e) => e.book.title.trim().replace(/^(the|a|an)\s+/i, "").split(/\s+/).length === 1,
  },
  { key: "funny", label: "A funny one", hint: "A book with the Funny or Light-hearted mood.", fits: (e) => hasMood(e, "funny", "lighthearted", "whimsical") },
  { key: "dark", label: "A dark one", hint: "A book with the Dark, Spooky or Tense mood.", fits: (e) => hasMood(e, "dark", "spooky", "tense") },
  { key: "adventure", label: "An adventure", hint: "A book with the Adventurous mood.", fits: (e) => hasMood(e, "adventurous") },
  { key: "mystery", label: "A mystery", hint: "A book with the Mysterious mood.", fits: (e) => hasMood(e, "mysterious") },
  { key: "moving", label: "One that moved you", hint: "A book with the Emotional or Sad mood.", fits: (e) => hasMood(e, "emotional", "sad") },
  { key: "december", label: "Finished in December", hint: "A book you finished in December.", fits: (e) => e.day.slice(5, 7) === "12" },
] as const;

const BY_KEY = new Map(BINGO_SQUARES.map((s) => [s.key, s]));

export function bingoSquare(key: string): BingoSquareDef | undefined {
  return BY_KEY.get(key);
}

/** A small seeded random (mulberry32), so a year's card is the same on
 *  every visit and every server. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 24 squares from the pool, in card order (the free one goes between).
 *  The same seed deals the same card. */
export function dealCard(seed: number): string[] {
  const random = seeded(seed);
  const keys = BINGO_SQUARES.map((s) => s.key);
  for (let i = keys.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [keys[i], keys[j]] = [keys[j], keys[i]];
  }
  return keys.slice(0, BINGO_PICKS);
}

/** The card everyone has for a year until they deal their own. */
export function yearCard(year: number): string[] {
  return dealCard(year * 7919 + 17);
}

/** A reader's card for a year: their own, or the year's. */
export function cardFor(year: number, cards: Readonly<Record<string, string[]>>): string[] {
  return cards[String(year)] ?? yearCard(year);
}

/** Preferences.bingoCards as stored, cleaned: years as four digits, each
 *  card 24 different squares the pool still has. Anything else is dropped,
 *  and that year goes back to the year's own card. */
export function parseBingoCards(raw: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [year, card] of Object.entries(raw)) {
    if (!/^\d{4}$/.test(year) || !Array.isArray(card)) continue;
    const keys = card.filter((k): k is string => typeof k === "string" && BY_KEY.has(k));
    if (keys.length === BINGO_PICKS && new Set(keys).size === BINGO_PICKS) out[year] = keys;
  }
  return out;
}

/** The card with one square swapped for another from the pool. Null when
 *  the swap makes no sense (the square isn't there, the new one is already
 *  on the card or isn't one). */
export function swapSquare(card: readonly string[], from: string, to: string): string[] | null {
  const at = card.indexOf(from);
  if (at < 0 || !BY_KEY.has(to) || card.includes(to)) return null;
  const next = [...card];
  next[at] = to;
  return next;
}

export interface FilledSquare {
  /** Null for the free square. */
  def: BingoSquareDef | null;
  /** The book that fills it, or null. */
  entry: BingoEntry | null;
  /** Other books that would fit, for "and 3 more". */
  more: number;
}

export interface FilledCard {
  squares: FilledSquare[];
  /** Squares filled, the free one included. */
  filled: number;
  /** The rows, columns and diagonals filled, as the squares' indexes. */
  lines: number[][];
}

/** Every row, column and diagonal of a 5 by 5 card. */
export const BINGO_LINES: readonly number[][] = [
  ...[0, 1, 2, 3, 4].map((r) => [0, 1, 2, 3, 4].map((c) => r * 5 + c)),
  ...[0, 1, 2, 3, 4].map((c) => [0, 1, 2, 3, 4].map((r) => r * 5 + c)),
  [0, 6, 12, 18, 24],
  [4, 8, 12, 16, 20],
];

/**
 * The card filled from the year's finishes: as many squares as the books
 * can fill, one book to a square (a matching, so a book that fits two
 * squares goes where it's needed). Among books that could fill a square,
 * the one finished first gets it.
 */
export function fillCard(card: readonly string[], entries: readonly BingoEntry[], year: number): FilledCard {
  const defs = card.map((k) => BY_KEY.get(k)!);
  // One candidate per book: a book read twice in the year fits a square
  // if either finish does; its first finish is the one shown.
  const byBook = new Map<string, BingoEntry[]>();
  for (const e of [...entries].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))) {
    const list = byBook.get(e.book.id);
    if (list) list.push(e);
    else byBook.set(e.book.id, [e]);
  }
  const books = [...byBook.values()];
  const fits = defs.map((def) =>
    books.flatMap((finishes, b) => {
      const hit = finishes.find((e) => def.fits(e, year));
      return hit ? [{ b, entry: hit }] : [];
    }),
  );

  // Kuhn's matching: each square tries its candidates in finish order,
  // taking one from another square only when that square can move.
  const owner = new Map<number, number>(); // book -> square
  const tryFill = (sq: number, seen: Set<number>): boolean => {
    for (const { b } of fits[sq]) {
      if (seen.has(b)) continue;
      seen.add(b);
      const other = owner.get(b);
      if (other === undefined || tryFill(other, seen)) {
        owner.set(b, sq);
        return true;
      }
    }
    return false;
  };
  for (let sq = 0; sq < defs.length; sq++) tryFill(sq, new Set());

  const chosen = new Map<number, BingoEntry>();
  for (const [b, sq] of owner) chosen.set(sq, fits[sq].find((f) => f.b === b)!.entry);

  const squares: FilledSquare[] = [];
  for (let i = 0, picked = 0; i < BINGO_SIZE; i++) {
    if (i === FREE_INDEX) {
      squares.push({ def: null, entry: null, more: 0 });
      continue;
    }
    const sq = picked++;
    const entry = chosen.get(sq) ?? null;
    squares.push({ def: defs[sq], entry, more: fits[sq].length - (entry ? 1 : 0) });
  }
  const done = (i: number) => i === FREE_INDEX || squares[i].entry !== null;
  return {
    squares,
    filled: squares.filter((_, i) => done(i)).length,
    lines: BINGO_LINES.filter((line) => line.every(done)).map((line) => [...line]),
  };
}

/** "9 of 25 squares · 2 bingos". */
export function bingoSummary(card: FilledCard): string {
  const lines = card.lines.length;
  const bingos = lines === 0 ? "no bingo yet" : lines === 1 ? "a bingo" : `${lines} bingos`;
  if (card.filled === BINGO_SIZE) return "Every square filled: a full house";
  return `${card.filled} of ${BINGO_SIZE} squares · ${bingos}`;
}

/** A square as a page hands it to the card (components/bingo-card.tsx):
 *  what it asks, and the book that fills it. Null for the free square. */
export type BingoCell = {
  key: string;
  label: string;
  hint: string;
  book: { id: string; title: string; authors: string[]; coverUrl: string | null; finished: string } | null;
} | null;

/** The filled card as cells, with each book's finish day in words. */
export function bingoCells(card: FilledCard, day: (key: string) => string): BingoCell[] {
  return card.squares.map(({ def, entry }) =>
    def
      ? {
          key: def.key,
          label: def.label,
          hint: def.hint,
          book: entry && {
            id: entry.book.id,
            title: entry.book.title,
            authors: entry.book.authors,
            coverUrl: entry.book.coverUrl,
            finished: day(entry.day),
          },
        }
      : null,
  );
}

/** The squares a card could swap to: the pool's, less the card's own. */
export function spareSquares(card: readonly string[]): { key: string; label: string; hint: string }[] {
  return BINGO_SQUARES.filter((s) => !card.includes(s.key)).map(({ key, label, hint }) => ({ key, label, hint }));
}
