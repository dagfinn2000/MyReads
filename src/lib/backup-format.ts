/**
 * The backup format: what `library.json` in a backup zip is, which versions
 * of it this MyReads can restore, and how an older one is read. The whole
 * format is described in docs/BACKUP-FORMAT.md; change the two together.
 *
 * Within a version, fields are only ever added, and a reader ignores the
 * ones it doesn't know, so a backup restores into any MyReads that writes
 * the same version or a later one. The version goes up when a field is
 * removed or changes meaning. This MyReads writes BACKUP_VERSION and
 * restores every version since the first.
 */

export const BACKUP_FORMAT = "myreads-export";

/**
 * The version this MyReads writes.
 *
 * 1: MyReads 1.x and 2.x. Goals in three lists (`readingGoals` counted in
 *    books, `pageGoals` in pages, `moreGoals` for the rest), so that an
 *    older MyReads didn't read a pages goal as a number of books; a book's
 *    `owned` boolean beside its `ownership`.
 * 2: MyReads 3.0. Every goal in one `goals` list with its own `unit` and
 *    `span`; `owned` gone.
 */
export const BACKUP_VERSION = 2;

type Payload = Record<string, unknown>;

const isObject = (v: unknown): v is Payload => typeof v === "object" && v !== null && !Array.isArray(v);
const listOf = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
/** Goals a backup may list: lib/import.ts takes the first 1000. */
const goalsOf = (v: unknown): unknown[] => listOf(v).slice(0, 1000);

/**
 * `library.json` from a backup of any version, read as the current one, or
 * why it can't be. Only the outline is looked at here: lib/import.ts checks
 * every field as it restores it.
 */
export function readBackup(raw: unknown): { payload: Payload } | { error: string } {
  if (!isObject(raw) || raw.format !== BACKUP_FORMAT) {
    return { error: "Not a MyReads backup." };
  }
  const version = raw.version;
  if (typeof version === "number" && Number.isInteger(version) && version > BACKUP_VERSION) {
    return {
      error: `This backup was made by a newer MyReads (backup format ${version}). Update this server to restore it.`,
    };
  }
  if (version === 1) return { payload: fromVersion1(raw) };
  if (version === BACKUP_VERSION) return { payload: raw };
  return { error: "Not a MyReads backup, or one from a version this MyReads doesn't know." };
}

/** A version-1 backup as a version-2 one. */
function fromVersion1(v1: Payload): Payload {
  const { readingGoals, pageGoals, moreGoals, ...rest } = v1;
  const yearGoal = (unit: string) => (goal: unknown) =>
    isObject(goal) ? { ...goal, unit, span: "YEAR" } : goal;

  const out: Payload = {
    ...rest,
    version: 2,
    goals: [
      ...goalsOf(readingGoals).map(yearGoal("BOOKS")),
      ...goalsOf(pageGoals).map(yearGoal("PAGES")),
      ...goalsOf(moreGoals),
    ],
    books: listOf(v1.books).map(bookFromVersion1),
  };

  // "Copy subjects as tags" was on or off before it had three choices.
  if (isObject(v1.settings) && isObject(v1.settings.preferences)) {
    const { importTags, ...preferences } = v1.settings.preferences;
    if (importTags === false && !("importTagsMode" in preferences)) preferences.importTagsMode = "off";
    out.settings = { ...v1.settings, preferences };
  }
  return out;
}

/**
 * A book from a version-1 backup. One written before ownership had four
 * states carries only `owned`, which meant just two things: true = on my
 * shelf, false = on the wishlist.
 */
function bookFromVersion1(book: unknown): unknown {
  if (!isObject(book)) return book;
  const { owned, ...rest } = book;
  if (rest.ownership == null && owned === false) rest.ownership = "WISHLIST";
  return rest;
}
