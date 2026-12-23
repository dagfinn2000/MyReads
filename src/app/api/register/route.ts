import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { readBodyCapped } from "@/lib/capped-read";
import { usableInvite } from "@/lib/friends";
import { friendPair } from "@/lib/friends-rules";
import { hashPassword, PasswordWorkBusy } from "@/lib/password-work";
import { limitAddress } from "@/lib/ip-address";
import { clientIp, registerLimiter } from "@/lib/rate-limit";
import {
  FIRST_ACCOUNT_LOCK,
  registrationMode,
  registrationOpen,
  SETUP_CODE_WRONG,
  setupCodeMatches,
  setupCodeNeeded,
} from "@/lib/registration";
import { securityLog } from "@/lib/security-log";
import { registerSchema } from "@/lib/validation";

/** The most of a sign-up that is read, in bytes. */
const BODY_MAX = 16 * 1024;

/**
 * POST /api/register — create a new account.
 *
 * Open until the first account exists, then closed (lib/registration.ts;
 * REGISTRATION=open keeps it open). That first account needs the setup
 * code the server prints in its log, so a stranger who finds a new server
 * before its owner can't take it.
 * Rate-limited per IP either way, so an open instance can't be flooded with
 * junk accounts.
 *
 * With an `invite` (the secret from a member's invite link, lib/friends.ts)
 * the account is made even while registration is closed, unless
 * DISABLE_INVITES=true, and starts out as the inviter's friend. The link
 * works once: making the account deletes it, in the same transaction, so two
 * sign-ups racing on one link make one account.
 *
 * Anyone can reach this address, signed in or not, so it reads no more than
 * a sign-up could need (BODY_MAX) and only JSON, which a form on another
 * site can't send: it read whatever it was sent before, and 300 MB sent to
 * it held 840 MB of the server's memory (measured 2026-12-21).
 */
export async function POST(req: Request) {
  const ip = clientIp(req.headers);
  const ipKey = `register:${limitAddress(ip)}`;
  if (registerLimiter.blocked(ipKey)) {
    securityLog("sign-up-refused", { ip, reason: "too many" });
    return NextResponse.json(
      { error: "Too many registration attempts — try again later" },
      { status: 429 },
    );
  }

  if (!/^application\/json\b/i.test(req.headers.get("content-type") ?? "")) {
    return NextResponse.json({ error: "Expected JSON" }, { status: 415 });
  }
  const bytes = await readBodyCapped(req, BODY_MAX);
  if (!bytes) return NextResponse.json({ error: "Too large" }, { status: 413 });
  let body: unknown = null;
  try {
    body = JSON.parse(bytes.toString("utf8"));
  } catch {
    // Read as nothing: the checks below say what's missing.
  }
  const inviteToken = body && typeof body === "object" ? (body as { invite?: unknown }).invite : undefined;
  const invite = inviteToken === undefined || inviteToken === "" ? null : await usableInvite(inviteToken);
  if (inviteToken !== undefined && inviteToken !== "" && !invite) {
    // Counted, so a made-up link can't be tried without end; it was
    // refused 300 times a second, each one a line in the log.
    registerLimiter.hit(ipKey);
    securityLog("sign-up-refused", { ip, reason: "invite gone" });
    return NextResponse.json(
      { error: "This invite link has been used, cancelled or has expired. Ask for a new one." },
      { status: 410 },
    );
  }

  if (!invite && !(await registrationOpen())) return registrationClosed(ip);

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 },
    );
  }

  // Count validated attempts, so both junk-account creation and probing
  // usernames via the "taken" error burn the budget. Malformed requests
  // above create nothing and stay free.
  registerLimiter.hit(ipKey);

  // After the hit, so each wrong code counts against the address.
  const code = body && typeof body === "object" ? (body as { setupCode?: unknown }).setupCode : undefined;
  if (!invite && (await setupCodeNeeded()) && !setupCodeMatches(code)) {
    securityLog("sign-up-refused", { ip, reason: "setup code" });
    return NextResponse.json({ error: SETUP_CODE_WRONG }, { status: 403 });
  }

  const username = parsed.data.username.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    return NextResponse.json(
      { error: "That username is already taken" },
      { status: 409 },
    );
  }

  let passwordHash: string;
  try {
    passwordHash = await hashPassword(parsed.data.password);
  } catch (err) {
    if (!(err instanceof PasswordWorkBusy)) throw err;
    return NextResponse.json(
      { error: "MyReads is busy right now. Try again in a moment." },
      { status: 503, headers: { "Retry-After": "5" } },
    );
  }
  let userId = "";
  try {
    await prisma.$transaction(async (tx) => {
      // Two sign-ups at once on a new server would both find no account
      // above; the lock lets one finish first, and the other then finds it.
      if (!invite && registrationMode() === "first") {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${FIRST_ACCOUNT_LOCK})`;
        if (await tx.user.findFirst({ select: { id: true } })) throw new NotFirst();
      }
      const user = await tx.user.create({ data: { username, passwordHash }, select: { id: true } });
      userId = user.id;
      if (!invite) return;
      const used = await tx.invite.deleteMany({
        where: { id: invite.id, expiresAt: { gt: new Date() } },
      });
      if (used.count !== 1) throw new InviteGone();
      await tx.friendship.create({
        data: {
          ...friendPair(invite.userId, user.id),
          requestedById: invite.userId,
          acceptedAt: new Date(),
        },
      });
    });
  } catch (err) {
    if (err instanceof NotFirst) return registrationClosed(ip);
    if (err instanceof InviteGone) {
      return NextResponse.json(
        { error: "This invite link was used a moment ago. Ask for a new one." },
        { status: 410 },
      );
    }
    // The check above is not atomic: two concurrent signups for the same name
    // both pass it, and the unique index rejects the loser. That's the
    // constraint doing its job — report it as the same conflict rather than
    // letting it surface as an unhandled 500.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return NextResponse.json(
        { error: "That username is already taken" },
        { status: 409 },
      );
    }
    throw err;
  }

  securityLog("sign-up", { userId, username, ip, method: invite ? "invite" : undefined });
  return NextResponse.json({ ok: true }, { status: 201 });
}

/** The invite went between the look and the sign-up: another sign-up on the
 *  same link, or its inviter cancelled it. Rolls the account back. */
class InviteGone extends Error {}

/** Someone else made the server's first account a moment ago. */
class NotFirst extends Error {}

function registrationClosed(ip: string) {
  securityLog("sign-up-refused", { ip, reason: "closed" });
  return NextResponse.json(
    { error: "Registration is closed on this server. Ask someone who uses it for an invite link." },
    { status: 403 },
  );
}
