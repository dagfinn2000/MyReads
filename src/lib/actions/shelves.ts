"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { BULK_CHUNK, chunk } from "@/lib/bulk";
import { challengeQuery } from "@/lib/challenges";
import { prisma } from "@/lib/prisma";
import { idSchema } from "@/lib/reading-log-input";
import { canonicalViewQueryFromString } from "@/lib/saved-views";
import { challengesOnShelf, smartShelvesOnShelf } from "@/lib/shelf-references";
import { cleanShelfLook, type ShelfLook } from "@/lib/shelf-look";
import { smartRulesQuery } from "@/lib/smart-shelves";
import { equalsIgnoringCase } from "@/lib/utils";
import { shelfNameSchema } from "@/lib/validation";
import { requireUserId } from "@/lib/actions/helpers";
import type { ActionState } from "@/lib/actions/helpers";
import { forgetShelfView } from "@/lib/shelf-views";

/** When the book to put on the new shelf was deleted in another tab. */
const BOOK_GONE = "That book isn’t in your library any more, so the shelf wasn’t made.";

/**
 * Create a custom shelf. If the form carries a `bookId`, the book is put on
 * the new shelf immediately — that's the "new shelf" input on the book
 * detail page; the library page creates empty shelves. An `emoji` and a
 * `colour` give it its look (lib/shelf-look.ts); ones that aren't are left
 * out.
 */
export async function createShelf(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const userId = await requireUserId();

  const parsed = shelfNameSchema.safeParse(formData.get("name"));
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid name" };
  }
  const name = parsed.data;

  // Case-insensitive: "Favourites" and "favourites" side by side is never
  // what anyone meant.
  const existing = await prisma.shelf.findFirst({
    where: { userId, name: equalsIgnoringCase(name) },
    select: { name: true },
  });
  if (existing) return { error: `You already have a shelf called "${existing.name}"` };
  const smart = await prisma.smartShelf.findFirst({
    where: { userId, name: equalsIgnoringCase(name) },
    select: { name: true },
  });
  if (smart) return { error: `You already have a smart shelf called "${smart.name}"` };

  const sent = formData.get("bookId");
  const bookId = typeof sent === "string" && sent ? sent : null;
  if (bookId !== null && !idSchema.safeParse(bookId).success) return { error: BOOK_GONE };
  const look = cleanShelfLook({
    emoji: formData.get("emoji") ?? undefined,
    colour: formData.get("colour") ?? undefined,
  });
  try {
    await prisma.shelf.create({
      data: {
        userId,
        name,
        ...look,
        // connect is safe even from a form-supplied id: the book must also
        // belong to this user or the connect fails, and nothing is made.
        ...(bookId !== null ? { books: { connect: { id: bookId, userId } } } : {}),
      },
    });
  } catch (err) {
    // The book was deleted (in another tab, say) since its page opened.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") return { error: BOOK_GONE };
    // The same form sent twice at once: the other one made the shelf.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: `You already have a shelf called "${name}"` };
    }
    throw err;
  }

  revalidatePath("/books");
  if (bookId) revalidatePath(`/books/${bookId}`);
  return { success: true };
}

export interface ShelfRenameResult {
  error?: string;
  /** True when the name belonged to another shelf and the two became one. */
  merged?: boolean;
  /** The shelf that has the name now: this one, or the one it merged into. */
  shelfId?: string;
  name?: string;
  /** After a merge, how many books the merged shelf holds. */
  count?: number;
}

/**
 * Rename a shelf. A name another of the reader's shelves already has (in
 * any case) merges the two: the books join that shelf, this one goes, and
 * saved views, challenges and smart shelves that filtered on it follow
 * the books. Changing only the case of a shelf's own name just renames it.
 * A smart shelf's name is refused: the two kinds can't merge.
 */
export async function renameShelf(shelfId: string, name: string): Promise<ShelfRenameResult> {
  const userId = await requireUserId();
  if (!idSchema.safeParse(shelfId).success) return { error: "Shelf not found" };

  const parsed = shelfNameSchema.safeParse(name);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid name" };
  }
  const newName = parsed.data;

  const source = await prisma.shelf.findFirst({
    where: { id: shelfId, userId },
    select: { id: true, name: true, emoji: true, colour: true },
  });
  if (!source) return { error: "Shelf not found" };
  if (newName === source.name) return { shelfId: source.id, name: source.name };

  const [target, smart] = await Promise.all([
    prisma.shelf.findFirst({
      where: { userId, id: { not: source.id }, name: equalsIgnoringCase(newName) },
      select: { id: true, name: true, emoji: true, colour: true },
    }),
    prisma.smartShelf.findFirst({
      where: { userId, name: equalsIgnoringCase(newName) },
      select: { name: true },
    }),
  ]);
  if (smart) return { error: `You already have a smart shelf called "${smart.name}"` };

  if (!target) {
    try {
      await prisma.shelf.update({ where: { id: source.id, userId }, data: { name: newName } });
    } catch (err) {
      // Another tab made a shelf with this name a moment ago.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        return { error: `You already have a shelf called "${newName}"` };
      }
      throw err;
    }
    revalidatePath("/books");
    revalidatePath("/account");
    return { shelfId: source.id, name: newName };
  }

  const count = await prisma.$transaction(
    async (tx) => {
      const moving = await tx.book.findMany({
        where: { userId, shelves: { some: { id: source.id } } },
        select: { id: true },
      });
      const already = await tx.book.findMany({
        where: { userId, shelves: { some: { id: target.id } } },
        select: { id: true },
      });
      // Books on both shelves are already where they need to be.
      const onTarget = new Set(already.map((b) => b.id));
      const toConnect = moving.map((b) => b.id).filter((id) => !onTarget.has(id));
      for (const part of chunk(toConnect, BULK_CHUNK)) {
        await tx.shelf.update({
          where: { id: target.id },
          data: { books: { connect: part.map((id) => ({ id })) } },
        });
      }

      await tx.shelf.delete({ where: { id: source.id } });
      await forgetShelfView(tx, userId, source.id);
      // The shelf kept keeps its own look; one it lacks comes from the
      // shelf merged into it.
      if ((!target.emoji && source.emoji) || (!target.colour && source.colour)) {
        await tx.shelf.update({
          where: { id: target.id },
          data: { emoji: target.emoji ?? source.emoji, colour: target.colour ?? source.colour },
        });
      }

      // Saved views that opened this shelf open the merged one instead.
      const views = await tx.savedView.findMany({
        where: { userId, query: { contains: `shelfId=${source.id}` } },
        select: { id: true, query: true },
      });
      for (const view of views) {
        const params = new URLSearchParams(view.query);
        if (params.get("shelfId") !== source.id) continue;
        params.set("shelfId", target.id);
        await tx.savedView.update({
          where: { id: view.id },
          data: { query: canonicalViewQueryFromString(params.toString()) },
        });
      }
      // So do challenges counting its books.
      for (const c of await challengesOnShelf(tx, userId, source.id)) {
        const params = new URLSearchParams(c.query);
        params.set("shelfId", target.id);
        await tx.challenge.update({
          where: { id: c.id },
          data: { query: challengeQuery(params.toString()) },
        });
      }
      // And smart shelves keeping to it.
      for (const smartShelf of await smartShelvesOnShelf(tx, userId, source.id)) {
        const params = new URLSearchParams(smartShelf.rules);
        params.set("shelfId", target.id);
        await tx.smartShelf.update({
          where: { id: smartShelf.id },
          data: { rules: smartRulesQuery(params.toString()) },
        });
      }

      return tx.book.count({ where: { userId, shelves: { some: { id: target.id } } } });
    },
    { timeout: 60_000 },
  );

  revalidatePath("/books");
  revalidatePath("/account");
  revalidatePath("/stats");
  return { merged: true, shelfId: target.id, name: target.name, count };
}

/**
 * Give a shelf of either kind its look: an emoji before its name and a
 * colour (lib/shelf-look.ts). A field left out stays as it is; an emoji
 * that isn't one, or a colour that isn't known, is taken as none.
 */
export async function saveShelfLook(
  shelfId: string,
  look: Partial<ShelfLook>,
): Promise<{ error?: string; look?: ShelfLook }> {
  const userId = await requireUserId();
  if (!idSchema.safeParse(shelfId).success) return { error: "Shelf not found" };
  const data = cleanShelfLook(look);
  const select = { emoji: true, colour: true } as const;
  // The two kinds' ids never meet, so whichever holds this one is it.
  const [hand, smart] = await Promise.all([
    prisma.shelf.updateManyAndReturn({ where: { id: shelfId, userId }, data, select }),
    prisma.smartShelf.updateManyAndReturn({ where: { id: shelfId, userId }, data, select }),
  ]);
  const saved = hand[0] ?? smart[0];
  if (!saved) return { error: "That shelf is gone." };
  revalidatePath("/books", "layout");
  revalidatePath("/friends", "layout");
  return { look: saved };
}

/**
 * Delete a shelf. Books on it are untouched — only the grouping goes, and
 * with it any challenge to read the books on it, which has nothing left to
 * count.
 */
export async function deleteShelf(shelfId: string): Promise<void> {
  const userId = await requireUserId();
  if (!idSchema.safeParse(shelfId).success) return;
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.shelf.deleteMany({ where: { id: shelfId, userId } });
    if (count === 0) return;
    await forgetShelfView(tx, userId, shelfId);
    const gone = await challengesOnShelf(tx, userId, shelfId);
    if (gone.length > 0) {
      await tx.challenge.deleteMany({ where: { id: { in: gone.map((c) => c.id) }, userId } });
    }
  });
  revalidatePath("/books");
  revalidatePath("/stats");
}

/** Put a book on / take it off a shelf (ownership-checked on both sides). */
export async function toggleBookShelf(
  bookId: string,
  shelfId: string,
  member: boolean,
): Promise<void> {
  const userId = await requireUserId();
  if (!idSchema.safeParse(bookId).success || !idSchema.safeParse(shelfId).success) return;

  const [book, shelf] = await Promise.all([
    prisma.book.findFirst({ where: { id: bookId, userId }, select: { id: true } }),
    prisma.shelf.findFirst({ where: { id: shelfId, userId }, select: { id: true } }),
  ]);
  if (!book || !shelf) return;

  await prisma.book.update({
    where: { id: bookId },
    data: {
      shelves: member ? { connect: { id: shelfId } } : { disconnect: { id: shelfId } },
    },
  });

  revalidatePath("/books");
  revalidatePath(`/books/${bookId}`);
}
