import { Prisma } from "@prisma/client";
import { limitAddress } from "@/lib/ip-address";
import { prisma } from "@/lib/prisma";
import { registerLimiter } from "@/lib/rate-limit";
import {
  identityLabel,
  NO_PASSWORD,
  type SsoConfig,
  type SsoRefusal,
  usernameFromProfile,
} from "@/lib/sso-rules";

/**
 * Who a single sign-on signs in (auth.ts calls this once the provider has
 * vouched for the person): the account their identity is linked to; the
 * account a link from the Account page names, which it then links; or,
 * with OIDC_NEW_ACCOUNTS on, a new account. Never an account found by
 * name or email address alone: anyone who can set those at the provider
 * could otherwise take someone's account here.
 */

/** The issuer as identities are kept: without a trailing slash, so adding
 *  or dropping one in OIDC_ISSUER doesn't unlink everyone. */
export function issuerKey(issuer: string): string {
  return issuer.replace(/\/+$/, "");
}

export interface SsoAccount {
  id: string;
  username: string;
  tokenVersion: number;
}

export type SsoOutcome =
  | { ok: true; user: SsoAccount; created: boolean; linked: boolean }
  | { ok: false; code: SsoRefusal };

const ACCOUNT = { id: true, username: true, tokenVersion: true } as const;

export async function resolveSsoSignIn({
  config,
  subject,
  profile,
  linkUserId,
  ip = "unknown",
}: {
  config: SsoConfig;
  /** The provider's `sub` for the person. */
  subject: string;
  profile: Record<string, unknown>;
  /** The account a link from the Account page names, if one does. */
  linkUserId?: string | null;
  /** Where the sign-in came from (lib/rate-limit.ts's clientIp). */
  ip?: string;
}): Promise<SsoOutcome> {
  const issuer = issuerKey(config.issuer);
  const label = identityLabel(profile);
  const existing = await prisma.ssoIdentity.findUnique({
    where: { issuer_subject: { issuer, subject } },
    select: { id: true, user: { select: ACCOUNT } },
  });

  if (existing) {
    if (linkUserId && linkUserId !== existing.user.id) return { ok: false, code: "linked-elsewhere" };
    await prisma.ssoIdentity.update({
      where: { id: existing.id },
      data: { lastUsedAt: new Date(), ...(label ? { label } : {}) },
    });
    return { ok: true, user: existing.user, created: false, linked: false };
  }

  if (linkUserId) {
    const user = await prisma.user.findUnique({ where: { id: linkUserId }, select: ACCOUNT });
    if (!user) return { ok: false, code: "not-linked" };
    try {
      await prisma.ssoIdentity.create({
        data: { userId: user.id, issuer, subject, label, lastUsedAt: new Date() },
      });
    } catch (err) {
      // This account has an identity at this provider already (or the same
      // identity was linked a moment ago, which the next try finds).
      if (isUniqueViolation(err)) return { ok: false, code: "already-linked" };
      throw err;
    }
    return { ok: true, user, created: false, linked: true };
  }

  if (!config.newAccounts) return { ok: false, code: "not-linked" };
  const username = usernameFromProfile(profile);
  if (!username) return { ok: false, code: "no-name" };
  // New accounts count against the address as sign-ups do: a provider
  // anyone can join would otherwise make them without end.
  const ipKey = `register:${limitAddress(ip)}`;
  if (registerLimiter.blocked(ipKey)) return { ok: false, code: "too-many" };
  registerLimiter.hit(ipKey);
  try {
    const user = await prisma.$transaction(async (tx) => {
      const made = await tx.user.create({
        data: { username, passwordHash: NO_PASSWORD },
        select: ACCOUNT,
      });
      await tx.ssoIdentity.create({
        data: { userId: made.id, issuer, subject, label, lastUsedAt: new Date() },
      });
      return made;
    });
    return { ok: true, user, created: true, linked: false };
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    // The name is someone else's; or two sign-ins of the same person at
    // once both made it here, and the other one's account now exists.
    const raced = await prisma.ssoIdentity.findUnique({
      where: { issuer_subject: { issuer, subject } },
      select: { user: { select: ACCOUNT } },
    });
    return raced ? { ok: true, user: raced.user, created: false, linked: false } : { ok: false, code: "name-taken" };
  }
}

function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
}

/** The account's identity at the server's provider, for the Account page. */
export async function ssoIdentityFor(userId: string, config: SsoConfig) {
  return prisma.ssoIdentity.findUnique({
    where: { userId_issuer: { userId, issuer: issuerKey(config.issuer) } },
    select: { id: true, label: true, createdAt: true, lastUsedAt: true },
  });
}
