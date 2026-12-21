"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/actions/helpers";
import { calendarPath, makeCalendarKey } from "@/lib/calendar-feed";
import { securityLog } from "@/lib/security-log";

/**
 * The reading calendar's link (lib/calendar-feed.ts), from Plan ahead:
 * made (or made again, which stops the old one), the plan in it or not,
 * and turned off.
 */

/** A new link, replacing any the reader had. Its address is only ever
 *  given here: the page shows it once. */
export async function makeCalendarLink(): Promise<{ path: string }> {
  const userId = await requireUserId();
  const { key, start, hash } = await makeCalendarKey();
  await prisma.calendarFeed.upsert({
    where: { userId },
    create: { userId, start, hash },
    update: { start, hash, createdAt: new Date(), lastUsedAt: null },
  });
  securityLog("api-key-created", { userId, method: "calendar link" });
  revalidatePath("/reading/plan");
  return { path: calendarPath(key) };
}

/** Whether the plan goes in the calendar, as well as the days books are
 *  due. */
export async function setCalendarPlan(on: unknown): Promise<void> {
  const userId = await requireUserId();
  const parsed = z.boolean().safeParse(on);
  if (!parsed.success) return;
  await prisma.calendarFeed.updateMany({ where: { userId }, data: { plan: parsed.data } });
  revalidatePath("/reading/plan");
}

/** No more calendar: the link stops working. */
export async function turnOffCalendarLink(): Promise<void> {
  const userId = await requireUserId();
  const { count } = await prisma.calendarFeed.deleteMany({ where: { userId } });
  if (count) securityLog("api-key-deleted", { userId, method: "calendar link" });
  revalidatePath("/reading/plan");
}
