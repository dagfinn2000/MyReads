import { z } from "zod";
import { checkUrlAllowed } from "@/lib/net-guard";
import { prisma } from "@/lib/prisma";
import { lockList } from "@/lib/list-lock";
import { MAX_PUSH_DEVICES, deviceLabel } from "@/lib/reminders";
import { fromBase64Url, toBase64Url } from "@/lib/web-push";

/**
 * The account's browsers that take reading reminders (PushDevice). Saved
 * from Preferences when a browser turns them on (actions/reminders.ts),
 * and by the reminders' service worker when the browser's push service
 * hands it a new address (api/push/renew).
 */

/** The longest push address kept. */
const MAX_ENDPOINT = 2000;

const base64Url = z.string().max(200).regex(/^[A-Za-z0-9_-]+={0,2}$/);

/** What PushSubscription.toJSON() gives, as far as sending needs it. */
const subscriptionSchema = z.object({
  endpoint: z
    .string()
    .max(MAX_ENDPOINT)
    .refine((s) => URL.canParse(s) && new URL(s).protocol === "https:"),
  keys: z.object({ p256dh: base64Url, auth: base64Url }),
});

/**
 * Saves a browser's subscription for `userId`. One already saved (under
 * this account or another: the browser is the one signed in now) is taken
 * over with its new keys, and so is the row for `replacing`, the address
 * the browser had before, when it is this account's.
 */
export async function savePushDevice(
  userId: string,
  raw: unknown,
  userAgent: string | null,
  replacing?: string | null,
): Promise<{ error?: string }> {
  const sub = subscriptionSchema.safeParse(raw);
  const p256dh = sub.success ? fromBase64Url(sub.data.keys.p256dh) : null;
  const auth = sub.success ? fromBase64Url(sub.data.keys.auth) : null;
  if (!sub.success || p256dh?.length !== 65 || p256dh[0] !== 4 || auth?.length !== 16) {
    return { error: "This browser’s subscription couldn’t be read." };
  }
  const { endpoint } = sub.data;
  const allowed = await checkUrlAllowed(endpoint);
  if (!allowed.ok) return { error: "This server can’t reach that browser’s push service." };

  const keys = { p256dh: toBase64Url(p256dh), auth: toBase64Url(auth) };
  const label = deviceLabel(userAgent);
  if (replacing && replacing !== endpoint) {
    const renewed = await prisma.pushDevice.updateMany({
      where: { endpoint: replacing, userId },
      data: { endpoint, label, ...keys },
    });
    if (renewed.count > 0) return {};
  }
  // Counted and kept under a lock on the account's browsers
  // (lib/list-lock.ts).
  const kept = await prisma.$transaction(async (tx) => {
    await lockList(tx, "push-devices", userId);
    const existing = await tx.pushDevice.findUnique({ where: { endpoint }, select: { userId: true } });
    if (existing?.userId !== userId && (await tx.pushDevice.count({ where: { userId } })) >= MAX_PUSH_DEVICES) {
      return false;
    }
    await tx.pushDevice.upsert({
      where: { endpoint },
      create: { userId, endpoint, label, ...keys },
      update: { userId, label, ...keys },
    });
    return true;
  });
  if (!kept) return { error: `Reminders can be on for ${MAX_PUSH_DEVICES} browsers at most. Remove one first.` };
  return {};
}

/**
 * Moves a browser that already takes `userId`'s reminders to the new
 * address its push service gave it. Only ever one that's on the account's
 * list: the browser may have another reader signed in by now, who never
 * asked for reminders there. A browser that can't say what its old address
 * was is taken to be one of the account's when it has any.
 */
export async function renewPushDevice(
  userId: string,
  raw: unknown,
  userAgent: string | null,
  oldEndpoint: string | null,
): Promise<{ error?: string }> {
  const ours = await prisma.pushDevice.count({
    where: { userId, ...(oldEndpoint ? { endpoint: oldEndpoint } : {}) },
  });
  if (!ours) return {};
  return savePushDevice(userId, raw, userAgent, oldEndpoint);
}

/** Stops `userId`'s reminders to one browser, by its push address, as it
 *  signs out. */
export async function forgetPushDevice(userId: string, endpoint: unknown): Promise<void> {
  if (typeof endpoint !== "string" || !endpoint || endpoint.length > MAX_ENDPOINT) return;
  await prisma.pushDevice.deleteMany({ where: { userId, endpoint } });
}

/** Stops `userId`'s reminders to every browser but the one at `endpoint`
 *  (null when this one takes none), as the others are signed out. */
export async function forgetOtherPushDevices(userId: string, endpoint: unknown): Promise<void> {
  const keep = typeof endpoint === "string" && endpoint.length <= MAX_ENDPOINT ? endpoint : "";
  await prisma.pushDevice.deleteMany({ where: { userId, endpoint: { not: keep } } });
}
