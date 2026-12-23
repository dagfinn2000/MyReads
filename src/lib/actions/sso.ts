"use server";

import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/actions/helpers";
import { actionIp } from "@/lib/action-ip";
import { confirmOwner, PASSWORD_FIRST } from "@/lib/password-check";
import { securityLog } from "@/lib/security-log";
import { issuerKey } from "@/lib/sso";
import { hasPassword, LINK_COOKIE, linkedPath, linkProof, newLinkFlow, ssoConfig } from "@/lib/sso-rules";

/**
 * Linking this account to the reader's account at the server's identity
 * provider, and unlinking it (Account › Signing in › Single sign-on).
 */

/**
 * The first half of a link: checks the password, as adding a passkey does
 * (a new way in is something a borrowed session mustn't add), and leaves
 * a proof in a cookie that auth.ts's `signIn` reads when the provider
 * sends the reader back (lib/sso-rules.ts). The page then goes to the
 * provider, coming back to `redirectTo`, which only this sign-in carries.
 */
export async function startSsoLink(password: unknown): Promise<{ error: string } | { ok: true; redirectTo: string }> {
  const config = ssoConfig();
  if (!config) return { error: "Single sign-on isn't set up on this server." };
  const userId = await requireUserId();
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, username: true, passwordHash: true },
  });
  const verified = await confirmOwner(user, password, "Enter your password first.");
  if ("error" in verified) return verified;
  const linked = await prisma.ssoIdentity.findFirst({
    where: { userId, issuer: issuerKey(config.issuer) },
    select: { id: true },
  });
  if (linked) return { error: `This account is already linked to ${config.name}.` };

  // Only the sign-in that comes back to this flow's address can use the
  // proof (lib/sso-rules.ts).
  const flow = newLinkFlow();
  const proof = linkProof(userId, flow);
  if (!proof) return { error: "MyReads has no AUTH_SECRET, so it can't link accounts." };
  (await cookies()).set(LINK_COOKIE, proof, {
    httpOnly: true,
    sameSite: "lax",
    // Over https only when the page is (a server action always says
    // which page sent it).
    secure: ((await headers()).get("origin") ?? "").startsWith("https:"),
    path: "/",
    maxAge: 5 * 60,
  });
  return { ok: true, redirectTo: linkedPath(flow) };
}

/** Unlinks the provider, with the password, as linking asks for. An
 *  account with no password of its own would then have no way in, so it
 *  has to set one first. */
export async function unlinkSso(password: unknown): Promise<{ error?: string }> {
  const config = ssoConfig();
  const userId = await requireUserId();
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, username: true, passwordHash: true },
  });
  if (!hasPassword(user)) {
    return { error: "This account has no password yet. Set one first, or you couldn't sign in." };
  }
  const verified = await confirmOwner(user, password, PASSWORD_FIRST);
  if ("error" in verified) return verified;
  const removed = await prisma.ssoIdentity.deleteMany({
    where: { userId, ...(config ? { issuer: issuerKey(config.issuer) } : {}) },
  });
  if (removed.count > 0) securityLog("sso-unlinked", { userId, username: user.username, ip: await actionIp() });
  revalidatePath("/account");
  return {};
}
