import { prisma } from "@/lib/prisma";
import { confirmTokenOk, readConfirmToken, resetTokenOk, resetTokenUser } from "@/lib/password-reset";

/**
 * What an emailed link is for, for its page to show before anything is
 * changed (app/(auth)/reset-password and confirm-email). The changes
 * themselves are lib/actions/password-reset.ts.
 */

/** The account a reset link is for, while it still works. */
export async function resetLinkAccount(token: unknown): Promise<{ username: string } | null> {
  const id = resetTokenUser(token);
  if (!id) return null;
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, username: true, passwordHash: true, tokenVersion: true, recoveryChangedAt: true },
  });
  return user && resetTokenOk(user, token) ? { username: user.username } : null;
}

/** What a confirm link would do, while it still works. */
export async function confirmLinkClaim(token: unknown): Promise<{ username: string; address: string } | null> {
  const claim = readConfirmToken(token);
  if (!claim) return null;
  const user = await prisma.user.findUnique({
    where: { id: claim.userId },
    select: { username: true, tokenVersion: true, recoveryChangedAt: true },
  });
  if (!user || !confirmTokenOk(token as string, user)) return null;
  return { username: user.username, address: claim.address };
}
