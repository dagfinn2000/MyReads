"use server";

import { signOut } from "@/auth";
import { authOrUnavailable } from "@/lib/database-health";
import { prisma } from "@/lib/prisma";
import { deleteCachedCovers, deleteUploads } from "@/lib/covers";
import { uploadsOf } from "@/lib/cover-uploads";
import { actionIp } from "@/lib/action-ip";
import { BUSY, checkPassword, confirmOwner } from "@/lib/password-check";
import { hashPassword, PasswordWorkBusy } from "@/lib/password-work";
import { passwordProblem } from "@/lib/password-rules";
import { hasPassword } from "@/lib/sso-rules";
import { parsePreferences } from "@/lib/preferences";
import { forgetPushDevice } from "@/lib/push-devices";
import { secureAccount, securedText } from "@/lib/secure-account";
import { securityLog } from "@/lib/security-log";
import { removeServerBackups } from "@/lib/server-backups-run";
import { changePasswordSchema, passwordSchema } from "@/lib/validation";
import type { ActionState } from "@/lib/actions/helpers";

/**
 * Account-level actions. Changing the password and deleting the account
 * re-verify the current password — a session cookie proves you're signed
 * in, not that you're the account owner sitting at an unlocked machine
 * (lib/password-check.ts, which shares the sign-in limiter's per-username
 * budget).
 */

/** The signed-in user, fetched fresh (not from the JWT). */
async function requireUser() {
  const session = await authOrUnavailable();
  if (!session?.user?.id) throw new Error("Not authenticated");
  const user = await prisma.user.findUnique({ where: { id: session.user.id } });
  if (!user) throw new Error("Not authenticated");
  return user;
}

/**
 * Sign out of this browser (the top bar, components/sign-out-form.tsx).
 * Reminders to it stop too, when it says which push address is its own:
 * they name the book being read, on what may be a shared computer.
 */
export async function signOutHere(formData: FormData): Promise<void> {
  try {
    const session = await authOrUnavailable();
    if (session?.user?.id) await forgetPushDevice(session.user.id, formData.get("pushEndpoint"));
  } catch (err) {
    // The database isn't answering: signing out goes ahead all the same.
    console.warn("[myreads] reminders to a browser signed out of weren't stopped:", err);
  }
  // Throws Next's redirect to /login — never returns.
  await signOut({ redirectTo: "/login" });
}

/**
 * Change the account password (current password required).
 *
 * Takes away what a session alone could have set up (push devices, the
 * calendar link, API keys, invites, the monthly email; passkeys when the
 * form asks), lib/secure-account.ts.
 *
 * Bumps `tokenVersion` in the same write, which invalidates every JWT issued
 * against the old password — the point of changing it after a suspected
 * compromise is that the other party loses access, and with JWT sessions
 * there is no session row to delete. That necessarily includes the session
 * doing the changing, so this signs out and sends you back to /login to sign
 * in with the new password.
 */
export async function changePassword(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();

  // An account single sign-on made has no password yet, so there's none to
  // type: a recent sign-in proves it's the owner (lib/password-check.ts).
  const first = !hasPassword(user);
  const parsed = first
    ? passwordSchema.safeParse(formData.get("newPassword"))
    : changePasswordSchema.safeParse({
        currentPassword: formData.get("currentPassword"),
        newPassword: formData.get("newPassword"),
      });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  }
  const newPassword = typeof parsed.data === "string" ? parsed.data : parsed.data.newPassword;
  const problem = passwordProblem(newPassword, user.username);
  if (problem) return { error: problem };

  const verified =
    typeof parsed.data === "string"
      ? await confirmOwner(user, null, "")
      : await checkPassword(user, parsed.data.currentPassword);
  if ("error" in verified) return verified;

  let passwordHash: string;
  try {
    passwordHash = await hashPassword(newPassword);
  } catch (err) {
    if (err instanceof PasswordWorkBusy) return { error: BUSY };
    throw err;
  }
  // And whatever a session alone could have set up goes with the old
  // password (lib/secure-account.ts).
  const secured = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    });
    return secureAccount(tx, user.id, { passkeys: formData.get("removePasskeys") === "on" });
  });
  const ip = await actionIp();
  securityLog("password-changed", { userId: user.id, username: user.username, ip });
  securityLog("account-secured", { userId: user.id, username: user.username, ip, removed: securedText(secured) });

  // Throws Next's redirect — never returns.
  await signOut({ redirectTo: "/login?changed=1" });
  return { success: true };
}

/**
 * Delete the account and everything in it. The database rows cascade from
 * the User delete (books → quotes/reads/progress, shelves, goals); cached
 * cover files and the server's nightly copies of the library don't live in
 * Postgres, so they're cleaned up once it has gone. Signs out afterwards —
 * with JWT sessions there's no server-side session row, and a cookie for a
 * deleted user must not linger looking signed-in.
 */
export async function deleteAccount(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();

  const verified = await confirmOwner(user, formData.get("password"), "Enter your password to confirm");
  if ("error" in verified) return verified;

  // Collect the cover paths *before* the delete (the rows are about to go),
  // but unlink the files only once the database delete has actually landed.
  // The other order loses your images to a failed delete, leaving a library
  // that still lists every book with a broken cover — the same trap
  // updateBook already avoids when it replaces a cover.
  // Books in Recently deleted still hold their covers too.
  const books = [
    ...(await prisma.book.findMany({ where: { userId: user.id }, select: { coverUrl: true } })),
    ...(await prisma.deletedBook.findMany({ where: { userId: user.id }, select: { coverUrl: true } })),
  ];

  // And the photo behind the pages is a picture of theirs in the same place,
  // as is every photo they uploaded and never kept on a book (a form they
  // left, a photo behind the pages they changed).
  const photo = parsePreferences(user.preferences).wallpaper.url;
  const uploads = await uploadsOf(user.id);

  await prisma.user.delete({ where: { id: user.id } });
  securityLog("account-deleted", { userId: user.id, username: user.username, ip: await actionIp() });

  // One look at which covers are still in use, not one search of every
  // book in the instance per cover (tolerates already-missing files).
  await deleteCachedCovers([...books.map((b) => b.coverUrl), photo]);
  await deleteUploads(uploads.map((url) => url.slice("/api/covers/".length)));
  await removeServerBackups(user.id);

  // Throws Next's redirect to /login — never returns.
  await signOut({ redirectTo: "/login" });
  return { success: true };
}
