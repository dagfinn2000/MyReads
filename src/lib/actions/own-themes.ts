"use server";

import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/actions/helpers";
import { ReadingStatus } from "@/lib/enums";

export type StudioCover = { id: string; title: string; cover: string };

/**
 * Covers to make a theme from in the theme studio: the books being read
 * first, then the ones touched most lately. Only covers kept on this
 * server, which the browser can read the colours of (another site's image
 * can't be read without its leave).
 */
export async function studioCovers(): Promise<StudioCover[]> {
  const userId = await requireUserId();
  const select = { id: true, title: true, coverUrl: true } as const;
  const where = { userId, coverUrl: { startsWith: "/api/covers/" } };
  const [reading, recent] = await Promise.all([
    prisma.book.findMany({
      where: { ...where, status: ReadingStatus.READING },
      orderBy: { updatedAt: "desc" },
      take: 6,
      select,
    }),
    prisma.book.findMany({ where, orderBy: { updatedAt: "desc" }, take: 24, select }),
  ]);
  const seen = new Set<string>();
  const out: StudioCover[] = [];
  for (const b of [...reading, ...recent]) {
    if (seen.has(b.id) || !b.coverUrl || out.length >= 18) continue;
    seen.add(b.id);
    out.push({ id: b.id, title: b.title, cover: b.coverUrl });
  }
  return out;
}
