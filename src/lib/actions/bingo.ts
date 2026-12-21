"use server";

import { randomInt } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/actions/helpers";
import { savePreferences } from "@/lib/actions/preferences";
import { cardFor, dealCard, swapSquare } from "@/lib/bingo";
import { parsePreferences } from "@/lib/preferences";

/**
 * Reading bingo's card for a year (lib/bingo.ts): dealt anew, one square
 * swapped for another, or back to the year's own card. Kept in
 * Preferences.bingoCards.
 */

const yearSchema = z.number().int().min(1900).max(2200);
const keySchema = z.string().min(1).max(40);

async function storedCards(userId: string): Promise<Record<string, string[]>> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { preferences: true } });
  return parsePreferences(user?.preferences).bingoCards;
}

/** The saved cards with one year's card put in (or taken out, with
 *  null). Through a Map, so the year never becomes a property name
 *  written on an object of ours. */
async function saveCard(cards: Record<string, string[]>, year: number, card: string[] | null): Promise<void> {
  const next = new Map(Object.entries(cards));
  if (card) next.set(String(year), card);
  else next.delete(String(year));
  await savePreferences({ bingoCards: Object.fromEntries(next) });
  revalidatePath("/stats");
  revalidatePath("/stats/bingo");
}

/** A new card for the year, at random. */
export async function dealBingoCard(year: unknown): Promise<void> {
  const userId = await requireUserId();
  const y = yearSchema.safeParse(year);
  if (!y.success) return;
  const cards = await storedCards(userId);
  await saveCard(cards, y.data, dealCard(randomInt(2 ** 31)));
}

/** One square of the year's card swapped for another from the pool. */
export async function swapBingoSquare(year: unknown, from: unknown, to: unknown): Promise<void> {
  const userId = await requireUserId();
  const y = yearSchema.safeParse(year);
  const a = keySchema.safeParse(from);
  const b = keySchema.safeParse(to);
  if (!y.success || !a.success || !b.success) return;
  const cards = await storedCards(userId);
  const next = swapSquare(cardFor(y.data, cards), a.data, b.data);
  if (next) await saveCard(cards, y.data, next);
}

/** Back to the card everyone has for the year. */
export async function resetBingoCard(year: unknown): Promise<void> {
  const userId = await requireUserId();
  const y = yearSchema.safeParse(year);
  if (!y.success) return;
  const cards = await storedCards(userId);
  if (!Object.hasOwn(cards, String(y.data))) return;
  await saveCard(cards, y.data, null);
}
