import { ReadingStatus } from "@/lib/enums";

/**
 * Who's who: the people in a book (BookCharacter), each with who they are
 * and the page they first come in on. While the reader is on their first
 * time through, people further on than their page stay hidden, so the list
 * never gives away who turns up later. Pure and client-safe.
 */

/** Longest name and description kept, and how many people a book holds. */
export const CHARACTER_NAME_MAX = 100;
export const CHARACTER_NOTE_MAX = 300;
export const CHARACTERS_PER_BOOK = 300;

export interface Character {
  id: string;
  name: string;
  note: string | null;
  page: number | null;
}

/** What says how far into a book the reader is. */
export interface ReaderPlace {
  status: ReadingStatus;
  currentPage: number | null;
  timesRead: number;
}

/**
 * The last page whose people may show, or null when every one may: a book
 * read before (finished now, or being read again) hides nobody. A book
 * being read, or put down, shows up to the reader's page; one not started
 * shows only people with no page.
 */
export function revealedUpTo(b: ReaderPlace): number | null {
  if (b.status === ReadingStatus.READ || b.timesRead > 0) return null;
  if (b.status === ReadingStatus.READING || b.status === ReadingStatus.DNF) return b.currentPage ?? 0;
  return 0;
}

/** People in book order: those with no page first (the ones the reader
 *  noted before starting, or the main ones), then by page, then A to Z. */
export function inBookOrder<C extends Pick<Character, "name" | "page">>(people: readonly C[]): C[] {
  return [...people].sort(
    (a, b) =>
      (a.page ?? -1) - (b.page ?? -1) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

/** The people to show, in book order, and how many are further on than
 *  the reader has got. */
export function splitAtPage<C extends Pick<Character, "name" | "page">>(
  people: readonly C[],
  upTo: number | null,
): { shown: C[]; later: C[] } {
  const ordered = inBookOrder(people);
  if (upTo === null) return { shown: ordered, later: [] };
  return {
    shown: ordered.filter((c) => c.page === null || c.page <= upTo),
    later: ordered.filter((c) => c.page !== null && c.page > upTo),
  };
}

/** Folded for matching names: case, accents and spacing aside. */
export function nameKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** People who match what's typed in the card's search: by name or by who
 *  they are. */
export function findPeople<C extends Pick<Character, "name" | "note">>(people: readonly C[], query: string): C[] {
  const q = nameKey(query);
  if (!q) return [...people];
  return people.filter((c) => nameKey(c.name).includes(q) || (c.note ? nameKey(c.note).includes(q) : false));
}

/** An earlier book in the series, with the people it lists. */
export interface EarlierBook extends ReaderPlace {
  id: string;
  title: string;
  seriesNumber: number | null;
  characters: Character[];
}

/**
 * The people from earlier books in a series to remind the reader of: each
 * book's own spoiler rule applies, and anyone this book lists already
 * (by name) is left out, as is anyone a later earlier book lists again
 * (the latest description wins). Books with nobody left are dropped.
 * Earliest book first.
 */
export function carriedOver(
  earlier: readonly EarlierBook[],
  here: readonly Pick<Character, "name">[],
): { book: Pick<EarlierBook, "id" | "title" | "seriesNumber">; characters: Character[] }[] {
  const taken = new Set(here.map((c) => nameKey(c.name)));
  const sorted = [...earlier].sort((a, b) => (b.seriesNumber ?? 0) - (a.seriesNumber ?? 0));
  const out: { book: Pick<EarlierBook, "id" | "title" | "seriesNumber">; characters: Character[] }[] = [];
  // Latest book first, so its description of someone wins.
  for (const b of sorted) {
    const { shown } = splitAtPage(b.characters, revealedUpTo(b));
    const fresh = shown.filter((c) => !taken.has(nameKey(c.name)));
    for (const c of fresh) taken.add(nameKey(c.name));
    if (fresh.length > 0) out.push({ book: { id: b.id, title: b.title, seriesNumber: b.seriesNumber }, characters: fresh });
  }
  return out.reverse();
}
