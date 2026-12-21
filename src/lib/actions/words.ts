"use server";

import { revalidatePath } from "next/cache";
import { pagePastTheEnd } from "@/lib/book-notes";
import { prisma } from "@/lib/prisma";
import { idSchema } from "@/lib/reading-log-input";
import { wordSchema } from "@/lib/validation";
import { WORDS_PER_BOOK } from "@/lib/words";
import { requireUserId } from "@/lib/actions/helpers";
import type { ActionState } from "@/lib/actions/helpers";

/** Save a word from a book (the form carries the bookId). */
export async function addWord(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const userId = await requireUserId();

  const bookId = formData.get("bookId");
  if (!idSchema.safeParse(bookId).success) return { error: "Book not found" };
  const book = await prisma.book.findFirst({
    where: { id: bookId as string, userId },
    select: { id: true, pageCount: true, _count: { select: { words: true } } },
  });
  if (!book) return { error: "Book not found" };
  if (book._count.words >= WORDS_PER_BOOK) {
    return { error: `A book holds up to ${WORDS_PER_BOOK} words.` };
  }

  const parsed = wordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const data = parsed.data;
  const pageError = pagePastTheEnd(data.page, book.pageCount);
  if (pageError) return { error: pageError };

  await prisma.bookWord.create({
    data: { bookId: book.id, word: data.word, meaning: data.meaning ?? null, page: data.page || null },
  });

  revalidatePath(`/books/${book.id}`);
  revalidatePath("/quotes/words");
  return { success: true };
}

/** Change a saved word (ownership checked through the book). */
export async function updateWord(
  wordId: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const userId = await requireUserId();
  // Bound on the client, so not runtime-typed: an object here would reach
  // the `where` as a filter.
  if (!idSchema.safeParse(wordId).success) return { error: "Not found" };

  const existing = await prisma.bookWord.findFirst({
    where: { id: wordId, book: { userId } },
    select: { bookId: true, book: { select: { pageCount: true } } },
  });
  if (!existing) return { error: "Not found" };

  const parsed = wordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const data = parsed.data;
  const pageError = pagePastTheEnd(data.page, existing.book.pageCount);
  if (pageError) return { error: pageError };

  await prisma.bookWord.update({
    where: { id: wordId },
    data: { word: data.word, meaning: data.meaning ?? null, page: data.page || null },
  });

  revalidatePath(`/books/${existing.bookId}`);
  revalidatePath("/quotes/words");
  return { success: true };
}

/** Forget a saved word. */
export async function deleteWord(wordId: string): Promise<void> {
  const userId = await requireUserId();
  if (!idSchema.safeParse(wordId).success) return;

  const existing = await prisma.bookWord.findFirst({
    where: { id: wordId, book: { userId } },
    select: { bookId: true },
  });
  if (!existing) return;

  await prisma.bookWord.delete({ where: { id: wordId } });
  revalidatePath(`/books/${existing.bookId}`);
  revalidatePath("/quotes/words");
}
