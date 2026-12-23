"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { lockList } from "@/lib/list-lock";
import { requireUserId } from "@/lib/actions/helpers";
import { actionIp } from "@/lib/action-ip";
import { MAX_API_KEYS, apiKeyNameSchema, makeApiKey } from "@/lib/api-keys";
import { confirmOwner, confirmOwnerById } from "@/lib/password-check";
import { securityLog } from "@/lib/security-log";

/**
 * API keys on the Account page (Account › API keys). What a key may do
 * once made is lib/api-v1.ts.
 */

/**
 * Makes a key, once the account's password is given (or, for an account
 * single sign-on made, after a recent sign-in): a key reads the library
 * for as long as it's kept, so a moment at someone else's unlocked,
 * signed-in browser mustn't be enough to make one. The key is in the
 * answer, and only there: it's never shown again.
 */
export async function createApiKey(input: {
  name: unknown;
  canWrite: unknown;
  password: unknown;
}): Promise<{ error?: string; made?: { key: string; name: string } }> {
  const userId = await requireUserId();
  const name = apiKeyNameSchema.safeParse(input.name);
  if (!name.success) return { error: name.error.issues[0]?.message ?? "Give the key a name" };
  const canWrite = input.canWrite === true;
  const [user, count] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, username: true, passwordHash: true } }),
    prisma.apiKey.count({ where: { userId } }),
  ]);
  if (count >= MAX_API_KEYS) {
    return { error: `An account can have ${MAX_API_KEYS} API keys. Delete one to make another.` };
  }
  const verified = await confirmOwner(user, input.password, "Enter your password first.");
  if ("error" in verified) return verified;

  const made = await makeApiKey();
  // Counted again and made under a lock on the account's keys
  // (lib/list-lock.ts): the count above only spares a full account the
  // password check.
  const kept = await prisma.$transaction(async (tx) => {
    await lockList(tx, "api-keys", userId);
    if ((await tx.apiKey.count({ where: { userId } })) >= MAX_API_KEYS) return false;
    await tx.apiKey.create({
      data: { userId, name: name.data, start: made.start, hash: made.hash, canWrite },
    });
    return true;
  });
  if (!kept) return { error: `An account can have ${MAX_API_KEYS} API keys. Delete one to make another.` };
  securityLog("api-key-created", {
    userId,
    ip: await actionIp(),
    method: canWrite ? "read and log reading" : "read",
  });
  revalidatePath("/account");
  return { made: { key: made.key, name: name.data } };
}

const idSchema = z.string().min(1).max(64);

/** Deletes one of the account's keys: it stops working at once. With the
 *  password, as making one asks for. */
export async function deleteApiKey(id: unknown, password: unknown): Promise<{ error?: string }> {
  const userId = await requireUserId();
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return {};
  const verified = await confirmOwnerById(userId, password);
  if ("error" in verified) return verified;
  const { count } = await prisma.apiKey.deleteMany({ where: { id: parsed.data, userId } });
  if (count) securityLog("api-key-deleted", { userId, ip: await actionIp() });
  revalidatePath("/account");
  return {};
}
