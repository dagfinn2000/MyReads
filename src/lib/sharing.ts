/**
 * What a reader lets their friends see (Friends › What friends can see),
 * kept in User.sharing. One JSON object of switches rather than a column
 * each, so adding one needs no migration: parseSharing fills in the default
 * for anything missing, and drops anything it doesn't know.
 *
 * Nothing here reaches anyone who isn't a friend: every page that shows
 * another reader's books checks the friendship first (lib/friends.ts).
 */
export interface Sharing {
  /** The books being read now and the last few finished, on the reader's
   *  page in their friends' Friends. */
  reading: boolean;
  /** Every book in the library, to browse and search. Shelves can be
   *  shared on their own instead (Shelf.sharing). */
  library: boolean;
  /** The reader's star ratings, wherever a friend sees one of their books. */
  ratings: boolean;
  /** The reader's reviews, the same way. */
  reviews: boolean;
  /** Each year's review: the books finished, the numbers, the reading
   *  calendar and the story (friends/[username]/year/[year]). Off until
   *  the reader shares it, as it lists every book finished. */
  year: boolean;
}

export const DEFAULT_SHARING: Sharing = {
  reading: true,
  library: false,
  ratings: true,
  reviews: false,
  year: false,
};

export type SharingKey = keyof Sharing;

export const SHARING_KEYS = Object.keys(DEFAULT_SHARING) as SharingKey[];

/** The switches as stored, with a default for each one missing or not a
 *  boolean. */
export function parseSharing(value: unknown): Sharing {
  const obj = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const out = { ...DEFAULT_SHARING };
  for (const key of SHARING_KEYS) {
    if (typeof obj[key] === "boolean") out[key] = obj[key];
  }
  return out;
}
