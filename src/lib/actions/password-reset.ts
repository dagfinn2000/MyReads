"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/actions/helpers";
import { actionIp } from "@/lib/action-ip";
import { isEmailAddress } from "@/lib/email-address";
import { MailError, mailConfig, mailErrorText, sendMail } from "@/lib/mail";
import { expectedSite } from "@/lib/passkeys";
import { BUSY, confirmOwner, confirmOwnerById } from "@/lib/password-check";
import { hashPassword, PasswordWorkBusy } from "@/lib/password-work";
import { passwordProblem } from "@/lib/password-rules";
import {
  confirmEmail,
  confirmToken,
  confirmTokenOk,
  linkSite,
  readConfirmToken,
  resetEmail,
  resetToken,
  resetTokenOk,
  resetTokenUser,
} from "@/lib/password-reset";
import { limitAddress } from "@/lib/ip-address";
import { loginLimiter, resetAskLimiter, resetMailLimiter } from "@/lib/rate-limit";
import { secureAccount, securedText } from "@/lib/secure-account";
import { securityLog } from "@/lib/security-log";
import { passwordSchema } from "@/lib/validation";

/**
 * Forgotten passwords by email (lib/password-reset.ts has the links): the
 * Account page's address for resets, "Forgot your password?" on the
 * sign-in page, and choosing the new password from the emailed link.
 */

const NO_MAIL = "This server can’t send email, so ask whoever runs it for a new password.";
const LINK_GONE = "This link has run out or was already used. Ask for a new one.";

/**
 * "Forgot your password?": emails a reset link to the account's confirmed
 * address, found by its username or by that address. It answers the same
 * whether or not there is such an account, and sends after answering, so
 * neither the words nor the time it takes say which accounts exist.
 */
export async function askPasswordReset(identifier: unknown): Promise<{ error?: string }> {
  const config = mailConfig();
  if (!config) return { error: NO_MAIL };
  const ip = await actionIp();
  const askKey = `reset-ask:${ip && limitAddress(ip)}`;
  if (resetAskLimiter.blocked(askKey)) {
    return { error: "Too many asks from here. Try again in an hour." };
  }
  resetAskLimiter.hit(askKey);

  const wanted = typeof identifier === "string" ? identifier.trim().toLowerCase() : "";
  if (!wanted || wanted.length > 254) return { error: "Type your username or email address." };

  const accounts = await prisma.user.findMany({
    where: isEmailAddress(wanted) ? { recoveryEmail: wanted } : { username: wanted },
    select: {
      id: true,
      username: true,
      passwordHash: true,
      tokenVersion: true,
      recoveryEmail: true,
      recoverySite: true,
      recoveryChangedAt: true,
    },
    take: 10,
  });
  for (const user of accounts) {
    const site = linkSite(user.recoverySite);
    if (!user.recoveryEmail || !site) continue;
    const mailKey = `reset-mail:${user.id}`;
    if (resetMailLimiter.blocked(mailKey)) continue;
    resetMailLimiter.hit(mailKey);
    securityLog("password-reset-asked", { userId: user.id, username: user.username, ip });
    const link = `${site}/reset-password?token=${encodeURIComponent(resetToken(user))}`;
    const email = resetEmail(user.username, link);
    void sendMail({ to: user.recoveryEmail, ...email, headers: { "Auto-Submitted": "auto-generated" } }, config).catch(
      (err: unknown) => {
        console.error(
          JSON.stringify({
            time: new Date().toISOString(),
            level: "error",
            kind: "mail",
            what: "password reset link",
            userId: user.id,
            error: err instanceof MailError ? err.message : mailErrorText(err, config),
          }),
        );
      },
    );
  }
  return {};
}

/**
 * Sets the new password chosen from an emailed link. Every session of the
 * account ends, as with any password change, with what a session alone
 * could set up (lib/secure-account.ts), and the link stops working (it was
 * signed over the old password).
 */
export async function resetPasswordWithLink(
  token: unknown,
  password: unknown,
  removePasskeys: unknown = false,
): Promise<{ error?: string }> {
  const id = resetTokenUser(token);
  const user = id
    ? await prisma.user.findUnique({
        where: { id },
        select: { id: true, username: true, passwordHash: true, tokenVersion: true, recoveryChangedAt: true },
      })
    : null;
  if (!user || !resetTokenOk(user, token)) return { error: LINK_GONE };
  const parsed = passwordSchema.safeParse(password);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Choose another password." };
  const problem = passwordProblem(parsed.data, user.username);
  if (problem) return { error: problem };

  let passwordHash: string;
  try {
    passwordHash = await hashPassword(parsed.data);
  } catch (err) {
    if (err instanceof PasswordWorkBusy) return { error: BUSY };
    throw err;
  }
  // Only if nothing changed since the check: two tabs with the same link
  // can't both set one.
  // What a session alone could have set up goes with the old password
  // (lib/secure-account.ts).
  const secured = await prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: user.id, passwordHash: user.passwordHash, tokenVersion: user.tokenVersion },
      data: { passwordHash, tokenVersion: { increment: 1 } },
    });
    return count === 0 ? null : secureAccount(tx, user.id, { passkeys: removePasskeys === true });
  });
  if (!secured) return { error: LINK_GONE };
  // Proved it's theirs: earlier wrong guesses don't keep the name locked.
  loginLimiter.clear(`login:u:${user.username}`);
  const ip = await actionIp();
  securityLog("password-reset", { userId: user.id, username: user.username, ip, method: "email link" });
  securityLog("account-secured", { userId: user.id, username: user.username, ip, removed: securedText(secured) });
  return {};
}

/**
 * The first half of giving an address for resets (Account › Signing in):
 * checks the password, as for anything that adds a way in, and emails the
 * address a link to confirm it. Nothing changes until that link is used.
 */
export async function startRecoveryEmail(address: unknown, password: unknown): Promise<{ error?: string }> {
  const config = mailConfig();
  if (!config) return { error: "This server can’t send email." };
  const userId = await requireUserId();
  const to = typeof address === "string" ? address.trim().toLowerCase() : "";
  if (!isEmailAddress(to)) return { error: "That isn’t an email address." };
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, username: true, passwordHash: true, tokenVersion: true },
  });
  const verified = await confirmOwner(user, password, "Enter your password first.");
  if ("error" in verified) return verified;
  const site = linkSite(expectedSite(await headers())?.origin ?? null);
  if (!site) return { error: "MyReads can’t tell its own address. Set AUTH_URL on the server." };

  const mailKey = `reset-mail:${user.id}`;
  if (resetMailLimiter.blocked(mailKey)) return { error: "That’s enough emails for now. Try again in an hour." };
  resetMailLimiter.hit(mailKey);
  const link = `${site}/confirm-email?token=${encodeURIComponent(confirmToken({ userId, address: to, site }, user.tokenVersion))}`;
  try {
    await sendMail({ to, ...confirmEmail(user.username, link), headers: { "Auto-Submitted": "auto-generated" } }, config);
  } catch (err) {
    return { error: err instanceof MailError ? err.message : mailErrorText(err, config) };
  }
  return {};
}

/** The second half: the link from the inbox was opened and confirmed. */
export async function confirmRecoveryEmail(token: unknown): Promise<{ error?: string }> {
  const claim = readConfirmToken(token);
  const user = claim
    ? await prisma.user.findUnique({
        where: { id: claim.userId },
        select: { id: true, username: true, tokenVersion: true, recoveryChangedAt: true },
      })
    : null;
  if (!claim || !user || !confirmTokenOk(token as string, user)) return { error: LINK_GONE };
  // Only if the address didn't change since the check, so two taps on one
  // link confirm it once. From now on, links sent before this are dead.
  const { count: confirmed } = await prisma.user.updateMany({
    where: { id: user.id, recoveryChangedAt: user.recoveryChangedAt },
    data: { recoveryEmail: claim.address, recoverySite: claim.site, recoveryChangedAt: new Date() },
  });
  if (confirmed === 0) return { error: LINK_GONE };
  securityLog("recovery-email-set", { userId: user.id, username: user.username, ip: await actionIp() });
  revalidatePath("/account");
  return {};
}

/** Stops password resets by email for this account. With the password,
 *  as giving the address asks for. */
export async function removeRecoveryEmail(password: unknown): Promise<{ error?: string }> {
  const userId = await requireUserId();
  const verified = await confirmOwnerById(userId, password);
  if ("error" in verified) return verified;
  const { count } = await prisma.user.updateMany({
    where: { id: userId, recoveryEmail: { not: null } },
    // Links sent to it, to confirm it again or to reset the password, stop
    // working (lib/password-reset.ts).
    data: { recoveryEmail: null, recoverySite: null, recoveryChangedAt: new Date() },
  });
  if (count) securityLog("recovery-email-removed", { userId, ip: await actionIp() });
  revalidatePath("/account");
  return {};
}
