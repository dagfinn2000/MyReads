/**
 * Words saved from books (BookWord): what they mean and where they were,
 * listed on each book's Words card and all together on Quotes › Words,
 * and downloaded as flashcards. Pure and client-safe.
 */

/** Longest word (or phrase) and meaning kept, and how many words a book
 *  holds. */
export const WORD_MAX = 100;
export const MEANING_MAX = 500;
export const WORDS_PER_BOOK = 500;

export interface SavedWord {
  id: string;
  word: string;
  meaning: string | null;
  page: number | null;
}

/** A word with the book it's from, as the Words page lists it. */
export interface LibraryWord extends SavedWord {
  book: { id: string; title: string };
}

/** Words A to Z the way a dictionary has them: case and accents aside. */
export function byWord<W extends Pick<SavedWord, "word">>(words: readonly W[]): W[] {
  return [...words].sort((a, b) => a.word.localeCompare(b.word, undefined, { sensitivity: "base" }));
}

/** The letter a word is filed under in the list, "#" for one that starts
 *  with no letter. */
export function wordLetter(word: string): string {
  const first = word.trim().normalize("NFD").replace(/\p{M}/gu, "").charAt(0);
  return /\p{L}/u.test(first) ? first.toLocaleUpperCase() : "#";
}

/** Folded for searching: case and accents aside. */
function fold(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/** Words whose word, meaning or book matches what's typed. */
export function findWords<W extends Pick<LibraryWord, "word" | "meaning"> & { book?: { title: string } }>(
  words: readonly W[],
  query: string,
): W[] {
  const q = fold(query.trim());
  if (!q) return [...words];
  return words.filter(
    (w) => fold(w.word).includes(q) || (w.meaning && fold(w.meaning).includes(q)) || (w.book && fold(w.book.title).includes(q)),
  );
}

/** One line of a flashcard file: no tabs or line breaks inside a field. */
const flat = (s: string) => s.replace(/[\t\r\n]+/g, " ").trim();

/**
 * Words as flashcards: one card a line, the word, a tab, then the back of
 * the card (the meaning, and where it came from). Anki ("Import File"),
 * Quizlet ("Import", tab between term and definition) and most flashcard
 * apps read it as it is.
 */
export function flashcardsText(words: readonly (SavedWord & { book?: { title: string } })[]): string {
  return (
    words
      .map((w) => {
        const where = [w.book?.title, w.page ? `p. ${w.page}` : null].filter(Boolean).join(", ");
        const back = [w.meaning ? flat(w.meaning) : "", where ? `(${flat(where)})` : ""].filter(Boolean).join(" ");
        return `${flat(w.word)}\t${back}`;
      })
      .join("\n") + "\n"
  );
}

/** A shuffled copy, for practising: Fisher–Yates with the given random
 *  source, so tests can pin it. */
export function shuffled<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
