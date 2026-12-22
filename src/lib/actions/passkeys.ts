"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { signOut, unstable_update } from "@/auth";
import { authOrUnavailable } from "@/lib/database-health";
import { prisma } from "@/lib/prisma";
import { lockList } from "@/lib/list-lock";
import { requireUserId } from "@/lib/actions/helpers";
import { actionIp } from "@/lib/action-ip";
import { confirmOwner, confirmOwnerById } from "@/lib/password-check";
import { limitAddress } from "@/lib/ip-address";
import { clientIp, loginLimiter, passkeyAskLimiter } from "@/lib/rate-limit";
import { MAX_PASSKEYS, expectedSite, issueChallenge, passkeyName, takeChallenge } from "@/lib/passkeys";
import { forgetOtherPushDevices } from "@/lib/push-devices";
import { keepSessionProof } from "@/lib/session-keep";
import { securityLog } from "@/lib/security-log";
import { PASSKEY_ALGORITHMS, WebAuthnError, userHandle, verifyRegistration } from "@/lib/webauthn";

/**
 * Passkeys (Account › Passkeys) and "Sign out everywhere else". Signing in
 * with a passkey is the "passkey" provider in auth.ts; what a browser sends
 * is checked in lib/webauthn.ts.
 */

const NOT_HERE = "Passkeys can’t be used at this address.";

/**
 * What a browser needs to make a passkey for this account, once the
 * account's password is given. A passkey signs in for as long as it's kept,
 * so a moment at someone else's unlocked, signed-in browser mustn't be
 * enough to add one; and a passkey can only be added by answering a
 * challenge given here.
 */
export async function passkeyRegistrationOptions(password: unknown) {
  const userId = await requireUserId();
  const site = expectedSite(await headers());
  if (!site) return { error: NOT_HERE } as const;
  const [user, existing] = await Promise.all([
    prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, username: true, passwordHash: true } }),
    prisma.passkey.findMany({ where: { userId }, select: { id: true, transports: true } }),
  ]);
  if (existing.length >= MAX_PASSKEYS) {
    return { error: `An account can have ${MAX_PASSKEYS} passkeys. Remove one to add another.` } as const;
  }
  // An account single sign-on made has no password: a recent sign-in
  // stands in for it (lib/password-check.ts).
  const verified = await confirmOwner(user, password, "Enter your password first.");
  if ("error" in verified) return { error: verified.error } as const;
  return {
    options: {
      challenge: issueChallenge("register", userId),
      rp: { name: "MyReads", id: site.rpId },
      user: { id: userHandle(userId), name: user.username, displayName: user.username },
      pubKeyCredParams: PASSKEY_ALGORITHMS.map((alg) => ({ type: "public-key" as const, alg })),
      timeout: 5 * 60_000,
      attestation: "none" as const,
      authenticatorSelection: {
        residentKey: "required" as const,
        requireResidentKey: true,
        // The device checks it's you (fingerprint, face, PIN or screen
        // lock), not only that someone touched it: lib/webauthn.ts refuses
        // a passkey made or used without that.
        userVerification: "required" as const,
      },
      // Don't make a second one on a device that already has one.
      excludeCredentials: existing.map((p) => ({ type: "public-key" as const, id: p.id, transports: p.transports })),
    },
  } as const;
}

const registrationSchema = z.object({
  id: z.string().min(1).max(1400),
  clientDataJSON: z.string().min(1).max(8000),
  attestationObject: z.string().min(1).max(20000),
  transports: z.array(z.string().max(20)).max(8).optional(),
});

/** Keeps a passkey the browser just made, once it checks out. */
export async function addPasskey(raw: unknown): Promise<{ error?: string; name?: string }> {
  const userId = await requireUserId();
  const h = await headers();
  const site = expectedSite(h);
  const parsed = registrationSchema.safeParse(raw);
  if (!site || !parsed.success) return { error: NOT_HERE };
  try {
    const made = verifyRegistration(parsed.data, site);
    if (!takeChallenge(made.challenge, "register", userId)) {
      return { error: "That took too long. Try adding it again." };
    }
    const name = passkeyName(made.aaguid, h.get("user-agent"));
    // Counted and kept under a lock on the account's passkeys
    // (lib/list-lock.ts).
    const refused = await prisma.$transaction(async (tx) => {
      await lockList(tx, "passkeys", userId);
      if ((await tx.passkey.count({ where: { userId } })) >= MAX_PASSKEYS) {
        return `An account can have ${MAX_PASSKEYS} passkeys.`;
      }
      const taken = await tx.passkey.findUnique({ where: { id: made.id }, select: { userId: true } });
      if (taken) return taken.userId === userId ? "That passkey is already here." : NOT_HERE;
      await tx.passkey.create({
        data: {
          id: made.id,
          userId,
          publicKey: made.publicKey,
          algorithm: made.algorithm,
          signCount: made.signCount,
          transports: parsed.data.transports ?? [],
          name,
        },
      });
      return null;
    });
    if (refused) return { error: refused };
    securityLog("passkey-added", { userId, ip: clientIp(h) });
    revalidatePath("/account");
    return { name };
  } catch (e) {
    if (e instanceof WebAuthnError) return { error: "That passkey couldn’t be checked, so it wasn’t added." };
    throw e;
  }
}

const idSchema = z.string().min(1).max(1400);
const nameSchema = z.string().trim().min(1, "Give it a name").max(60, "Keep the name under 60 characters");

/** Renames one of the account's passkeys. */
export async function renamePasskey(id: unknown, name: unknown): Promise<{ error?: string }> {
  const userId = await requireUserId();
  const pid = idSchema.safeParse(id);
  const pname = nameSchema.safeParse(name);
  if (!pid.success) return { error: "That passkey is gone." };
  if (!pname.success) return { error: pname.error.issues[0]?.message ?? "Give it a name" };
  const { count } = await prisma.passkey.updateMany({ where: { id: pid.data, userId }, data: { name: pname.data } });
  revalidatePath("/account");
  return count ? {} : { error: "That passkey is gone." };
}

/** Removes one of the account's passkeys: it no longer signs in here.
 *  With the password, as adding one asks for. */
export async function removePasskey(id: unknown, password: unknown): Promise<{ error?: string }> {
  const userId = await requireUserId();
  const pid = idSchema.safeParse(id);
  if (!pid.success) return {};
  const verified = await confirmOwnerById(userId, password);
  if ("error" in verified) return verified;
  const { count } = await prisma.passkey.deleteMany({ where: { id: pid.data, userId } });
  if (count) securityLog("passkey-removed", { userId, ip: await actionIp() });
  revalidatePath("/account");
  return {};
}

/** What a browser needs to sign in with a passkey (no account yet). */
export async function passkeySignInOptions() {
  const h = await headers();
  const site = expectedSite(h);
  if (!site) return { error: NOT_HERE } as const;
  // An address with too many failed sign-ins is turned away here too.
  const ip = clientIp(h);
  if (loginLimiter.blocked(`login:ip:${limitAddress(ip)}`)) {
    return { error: "Too many failed attempts — wait a few minutes and try again." } as const;
  }
  // Asks are counted too. A challenge costs the server nothing while it
  // waits (lib/passkeys.ts), so a flood can't push out anyone else's, but
  // one address still can't ask without end.
  const askKey = `passkey-ask:${limitAddress(ip)}`;
  if (passkeyAskLimiter.blocked(askKey)) {
    return { error: "Too many tries — wait a minute and try again." } as const;
  }
  passkeyAskLimiter.hit(askKey);
  return {
    options: {
      challenge: issueChallenge("sign-in"),
      rpId: site.rpId,
      timeout: 5 * 60_000,
      userVerification: "required" as const,
    },
  } as const;
}

/**
 * Signs out every other browser and phone signed in to this account, and
 * keeps this one signed in: the account's sessions all end (tokenVersion,
 * as a password change does), and this one is moved onto the new version.
 * Reading reminders stop in the others too, which name the book being read:
 * `pushEndpoint` is this browser's own push address, the one to keep.
 */
export async function signOutEverywhereElse(pushEndpoint: string | null = null): Promise<{ error?: string }> {
  const session = await authOrUnavailable();
  const userId = session?.user?.id;
  if (!userId) throw new Error("Not authenticated");
  const { tokenVersion } = await prisma.user.update({
    where: { id: userId },
    data: { tokenVersion: { increment: 1 } },
    select: { tokenVersion: true },
  });
  await forgetOtherPushDevices(userId, pushEndpoint);
  securityLog("signed-out-elsewhere", { userId, ip: await actionIp() });
  const proof = keepSessionProof(userId, tokenVersion);
  // Without AUTH_SECRET there's no proof to make: this one goes too.
  if (!proof) await signOut({ redirectTo: "/login" });
  await unstable_update({ keepSession: proof } as never);
  return {};
}
