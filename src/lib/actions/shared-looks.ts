"use server";

import { refresh } from "next/cache";
import type { Prisma } from "@prisma/client";
import { requireUserId } from "@/lib/actions/helpers";
import { LOOK_ID } from "@/lib/looks";
import { parsePreferences } from "@/lib/preferences";
import { prisma } from "@/lib/prisma";
import { canSeeSharedLook, isLookAudience, lookSnapshot } from "@/lib/shared-looks";

/**
 * Shares one of the reader's looks with their friends or with everyone on
 * this server, or (null) stops sharing it. What's shared is a copy of the
 * look as it is now, its own themes' colours with it; sharing it again
 * brings the copy up to date.
 */
export async function shareLook(lookId: string, audience: string | null): Promise<void> {
  const userId = await requireUserId();
  if (typeof lookId !== "string" || !LOOK_ID.test(lookId)) return;
  if (audience === null) {
    await prisma.sharedLook.deleteMany({ where: { userId, lookId } });
    refresh();
    return;
  }
  if (!isLookAudience(audience)) return;
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { preferences: true } });
  const prefs = parsePreferences(user?.preferences);
  const look = prefs.looks.find((l) => l.id === lookId);
  if (!look) return;
  const snapshot = lookSnapshot(look, prefs.ownThemes);
  const data = { name: look.name, look: snapshot as Prisma.InputJsonObject, audience };
  await prisma.sharedLook.upsert({
    where: { userId_lookId: { userId, lookId } },
    create: { userId, lookId, ...data },
    update: data,
  });
  refresh();
}

/**
 * Counts a reader wearing a shared look from "Shared here", once it's in
 * their looks. Only a look they can see, and never their own.
 */
export async function countLookWorn(id: string): Promise<void> {
  const userId = await requireUserId();
  if (typeof id !== "string" || id.length > 64) return;
  if (!(await canSeeSharedLook(userId, id))) return;
  await prisma.sharedLook.update({ where: { id }, data: { copies: { increment: 1 } } });
}
