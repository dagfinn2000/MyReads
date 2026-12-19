import type { Prisma } from "@prisma/client";
import { ReadingStatus, ShelfSharing } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import { smartShelfWhere } from "@/lib/library-where";
import { parsePreferences, serverTimeZone } from "@/lib/preferences";
import type { Friend } from "@/lib/friends";

/**
 * Shared shelves: which of a friend's books this reader may see, and how
 * they're found. A shelf of either kind is shared with no one (the
 * default), every friend, or chosen friends (ShelfShare rows). A reader can
 * also share their whole library, and what they're reading
 * (lib/sharing.ts). Everything here assumes the caller has already made
 * sure the two are friends (lib/friends.ts friendByName); the ShelfShare
 * rows alone prove nothing.
 */

/** How many of a friend's last finished books their page shows, and so
 *  how many sharing "What I'm reading" lets them open. */
export const FINISHED_SHOWN = 6;

/** Shelves of `ownerId` that `viewerId` may see, as a `where` for either
 *  kind. */
function visibleTo(ownerId: string, viewerId: string) {
  return {
    userId: ownerId,
    OR: [
      { sharing: ShelfSharing.FRIENDS },
      { sharing: ShelfSharing.CHOSEN, shares: { some: { friendId: viewerId } } },
    ],
  };
}

/** What the books on a friend's shelves, and a friend's year in review,
 *  are worked out with: the owner's own preferences, which a smart shelf's
 *  rules and the year's counting are read by. */
export async function ownerPrefs(ownerId: string) {
  const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: { preferences: true } });
  const prefs = parsePreferences(owner?.preferences);
  return { ...prefs, timeZone: prefs.timeZone || serverTimeZone() };
}

export interface SharedShelf {
  id: string;
  name: string;
  smart: boolean;
  /** The owner's emoji and colour for it (lib/shelf-look.ts). */
  emoji: string | null;
  colour: string | null;
  /** The `where` for its books, in the owner's library. */
  where: Prisma.BookWhereInput;
}

const LOOK = { emoji: true, colour: true } as const;

/** The friend's shelves this reader may see, both kinds, by name. */
export async function sharedShelves(viewerId: string, owner: Pick<Friend, "id">): Promise<SharedShelf[]> {
  const [hand, smart] = await Promise.all([
    prisma.shelf.findMany({ where: visibleTo(owner.id, viewerId), select: { id: true, name: true, ...LOOK } }),
    prisma.smartShelf.findMany({
      where: visibleTo(owner.id, viewerId),
      select: { id: true, name: true, rules: true, ...LOOK },
    }),
  ]);
  const prefs = smart.length ? await ownerPrefs(owner.id) : null;
  const shelves: SharedShelf[] = [
    ...hand.map((s) => ({
      id: s.id,
      name: s.name,
      smart: false,
      emoji: s.emoji,
      colour: s.colour,
      where: { userId: owner.id, shelves: { some: { id: s.id } } },
    })),
    ...(await Promise.all(
      smart.map(async (s) => ({
        id: s.id,
        name: s.name,
        smart: true,
        emoji: s.emoji,
        colour: s.colour,
        where: await smartShelfWhere(owner.id, s.rules, prefs!),
      })),
    )),
  ];
  return shelves.sort((a, b) => a.name.localeCompare(b.name));
}

/** One of the friend's shelves, if this reader may see it. */
export async function sharedShelf(
  viewerId: string,
  owner: Pick<Friend, "id">,
  shelfId: string,
): Promise<SharedShelf | null> {
  const shelves = await sharedShelves(viewerId, owner);
  return shelves.find((s) => s.id === shelfId) ?? null;
}

/**
 * Whether this reader may open one of a friend's books: the friend shares
 * their whole library, or a shelf the book is on, or what they're reading
 * and it's being read or one of the last ones finished, or their year in
 * review and it was finished on a known day (so it's in one of their
 * years), or lent it to this reader and hasn't had it back.
 */
export async function canSeeFriendBook(viewerId: string, owner: Friend, bookId: string): Promise<boolean> {
  const book = await prisma.book.findFirst({
    where: { id: bookId, userId: owner.id },
    select: { id: true, loans: { where: { borrowerId: viewerId, returnedAt: null }, select: { id: true } } },
  });
  if (!book) return false;
  if (owner.sharing.library || book.loans.length > 0) return true;

  if (owner.sharing.reading) {
    const reading = await prisma.book.count({ where: { id: bookId, status: ReadingStatus.READING } });
    if (reading) return true;
    const finished = await prisma.book.findMany({
      where: { userId: owner.id, status: ReadingStatus.READ, dateFinished: { not: null } },
      select: { id: true },
      orderBy: { dateFinished: "desc" },
      take: FINISHED_SHOWN,
    });
    if (finished.some((b) => b.id === bookId)) return true;
  }

  if (owner.sharing.year) {
    const inAYear = await prisma.book.count({
      where: {
        id: bookId,
        OR: [
          { status: ReadingStatus.READ, dateFinished: { not: null } },
          { reads: { some: { dateFinished: { not: null } } } },
        ],
      },
    });
    if (inAYear) return true;
  }

  const shelves = await sharedShelves(viewerId, owner);
  if (shelves.length === 0) return false;
  const onOne = await prisma.book.count({
    where: { id: bookId, OR: shelves.map((s) => s.where) },
  });
  return onOne > 0;
}

/** Whether a friend shares anything with this reader at all. */
export function sharesAnything(owner: Friend, shelves: SharedShelf[]): boolean {
  return owner.sharing.reading || owner.sharing.library || owner.sharing.year || shelves.length > 0;
}
