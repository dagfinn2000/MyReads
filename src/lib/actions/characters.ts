"use server";

import { revalidatePath } from "next/cache";
import { pagePastTheEnd } from "@/lib/book-notes";
import { prisma } from "@/lib/prisma";
import { idSchema } from "@/lib/reading-log-input";
import { characterSchema } from "@/lib/validation";
import { CHARACTERS_PER_BOOK } from "@/lib/whos-who";
import { requireUserId } from "@/lib/actions/helpers";
import type { ActionState } from "@/lib/actions/helpers";

/** Add someone to a book's Who's who (the form carries the bookId). */
export async function addCharacter(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const userId = await requireUserId();

  const bookId = formData.get("bookId");
  if (!idSchema.safeParse(bookId).success) return { error: "Book not found" };
  const book = await prisma.book.findFirst({
    where: { id: bookId as string, userId },
    select: { id: true, pageCount: true, _count: { select: { characters: true } } },
  });
  if (!book) return { error: "Book not found" };
  if (book._count.characters >= CHARACTERS_PER_BOOK) {
    return { error: `A book holds up to ${CHARACTERS_PER_BOOK} people.` };
  }

  const parsed = characterSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const data = parsed.data;
  const pageError = pagePastTheEnd(data.page, book.pageCount);
  if (pageError) return { error: pageError };

  await prisma.bookCharacter.create({
    data: { bookId: book.id, name: data.name, note: data.note ?? null, page: data.page || null },
  });

  revalidatePath(`/books/${book.id}`);
  return { success: true };
}

/** Change someone on a book's Who's who (ownership checked through the
 *  book). */
export async function updateCharacter(
  characterId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const userId = await requireUserId();
  // Bound on the client, so not runtime-typed: an object here would reach
  // the `where` as a filter.
  if (!idSchema.safeParse(characterId).success) return { error: "Not found" };

  const existing = await prisma.bookCharacter.findFirst({
    where: { id: characterId, book: { userId } },
    select: { bookId: true, book: { select: { pageCount: true } } },
  });
  if (!existing) return { error: "Not found" };

  const parsed = characterSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const data = parsed.data;
  const pageError = pagePastTheEnd(data.page, existing.book.pageCount);
  if (pageError) return { error: pageError };

  await prisma.bookCharacter.update({
    where: { id: characterId },
    data: { name: data.name, note: data.note ?? null, page: data.page || null },
  });

  revalidatePath(`/books/${existing.bookId}`);
  return { success: true };
}

/** Take someone off a book's Who's who. */
export async function deleteCharacter(characterId: string): Promise<void> {
  const userId = await requireUserId();
  if (!idSchema.safeParse(characterId).success) return;

  const existing = await prisma.bookCharacter.findFirst({
    where: { id: characterId, book: { userId } },
    select: { bookId: true },
  });
  if (!existing) return;

  await prisma.bookCharacter.delete({ where: { id: characterId } });
  revalidatePath(`/books/${existing.bookId}`);
}
