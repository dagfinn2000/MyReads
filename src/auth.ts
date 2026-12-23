import NextAuth, { CredentialsSignin, type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import type { OIDCConfig } from "next-auth/providers";
import { cookies, headers } from "next/headers";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authConfig } from "@/auth.config";
import { limitAddress } from "@/lib/ip-address";
import { clientIp, loginLimiter } from "@/lib/rate-limit";
import { passkeySignIn } from "@/lib/passkey-sign-in";
import { passwordWork, PasswordWorkBusy } from "@/lib/password-work";
import { keptVersion } from "@/lib/session-keep";
import { isSignedOut, recordSignOut } from "@/lib/session-ids";
import { newSessionClaims, sessionId, sessionOutlived } from "@/lib/session-limit";
import { securityLog } from "@/lib/security-log";
import { onHttps, sessionCookieConfig } from "@/lib/session-cookie";
import { resolveSsoSignIn } from "@/lib/sso";
import { LINK_COOKIE, linkProofUser, providerSignedInAt, type SsoConfig, ssoConfig } from "@/lib/sso-rules";

const credentialsSchema = z.object({
  // Longer than any account's name or password could be (usernames are at
  // most 32 characters, lib/validation.ts): turned away before bcrypt, and
  // before a made-up name of any length becomes a rate-limit key.
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(1000),
});

/** Thrown when a username or IP has burned through its failed-attempt
 *  budget. The `code` surfaces in the client `signIn` response so the login
 *  page can say "slow down" instead of "wrong password". */
class RateLimited extends CredentialsSignin {
  code = "rate-limited";
}

/** Thrown when too many passwords are being checked at once
 *  (lib/password-work.ts): the login page says to try again in a moment. */
class Busy extends CredentialsSignin {
  code = "busy";
}

/**
 * Signing in through the server's own identity provider (lib/sso-rules.ts
 * has the settings), when it's set up. Auth.js checks everything the
 * provider sends back (state, PKCE, nonce, the ID token's signature and
 * issuer); the `signIn` callback below then decides which MyReads account
 * that is. The id `profile` gives is the provider's, until then.
 */
function ssoProvider(config: SsoConfig): OIDCConfig<Record<string, unknown>> {
  return {
    id: "oidc",
    name: config.name,
    type: "oidc",
    issuer: config.issuer,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    checks: ["pkce", "state", "nonce"],
    authorization: { params: { scope: "openid profile email" } },
    // The ID token is still checked, but the name and email address come
    // from the userinfo endpoint (checked to be the same person): several
    // providers, Authelia among them, leave them out of the ID token.
    idToken: false,
    profile: (profile) => ({ id: String(profile.sub ?? "") }),
  };
}

const sso = ssoConfig();

/** Takes away a link to single sign-on started in this browser. */
async function forgetLinkProof(): Promise<void> {
  try {
    const jar = await cookies();
    if (jar.has(LINK_COOKIE)) jar.delete(LINK_COOKIE);
  } catch {
    // Not in a request (tests): nothing to take away.
  }
}

/**
 * Full Auth.js setup (Node runtime): the edge-safe base config plus the
 * Credentials provider that checks username/password against the database,
 * passkeys, and single sign-on when it's set up.
 */
const config: NextAuthConfig = {
  ...authConfig,
  providers: [
    Credentials({
      credentials: {
        username: { label: "Username" },
        password: { label: "Password", type: "password" },
      },
      /**
       * Returns the user object on success or null on any failure.
       * Deliberately does not distinguish "unknown user" from "wrong
       * password" — both surface as the same login error.
       *
       * Failed attempts are rate-limited per username *and* per IP (see
       * lib/rate-limit.ts), so an online guessing attack locks itself out
       * long before it can try a meaningful number of passwords.
       */
      async authorize(credentials, request) {
        const parsed = credentialsSchema.safeParse(credentials);
        if (!parsed.success) return null;

        const username = parsed.data.username.trim().toLowerCase();
        const ip = clientIp(request.headers);
        const userKey = `login:u:${username}`;
        const ipKey = `login:ip:${limitAddress(ip)}`;
        // This name's part of the address's failures, to take back once
        // its password is right.
        const pairKey = `login:ip-u:${limitAddress(ip)}:${username}`;
        if (loginLimiter.blocked(userKey) || loginLimiter.blocked(ipKey)) {
          securityLog("sign-in-locked", { username, ip, method: "password" });
          throw new RateLimited();
        }
        // Counted now, before the slow check, and taken back below if the
        // password is right: counted after it, a burst of guesses sent at
        // once all passed the check above before the first was counted.
        loginLimiter.hit(userKey);
        loginLimiter.hit(ipKey);
        loginLimiter.hit(pairKey);

        const user = await prisma.user.findUnique({ where: { username } });
        // Compare against a real hash even for unknown users, so response
        // timing doesn't reveal whether the username exists.
        // An account single sign-on made has no password (an empty hash,
        // lib/sso-rules.ts), and is timed like the others too.
        let valid: boolean;
        try {
          valid = await passwordWork(() =>
            bcrypt.compare(
              parsed.data.password,
              user?.passwordHash ||
                // cost-12 hash of a random throwaway string
                "$2b$12$ZIgPF.pZ5kI2j99acoA77etRoBI8rt0AYAxOK8wKk52ZBwSHqA2Ky",
            ),
          );
        } catch (err) {
          if (!(err instanceof PasswordWorkBusy)) throw err;
          // Not checked, so not a guess.
          loginLimiter.forgive(userKey, 1);
          loginLimiter.forgive(ipKey, 1);
          loginLimiter.forgive(pairKey, 1);
          securityLog("sign-in-locked", { username, ip, method: "password", reason: "too many at once" });
          throw new Busy();
        }

        if (!user || !valid) {
          securityLog("sign-in-failed", {
            username,
            ip,
            method: "password",
            reason: !user ? "no such account" : user.passwordHash ? "wrong password" : "single sign-on only",
          });
          return null;
        }

        // Their own mistakes are forgiven. Wrong passwords for other names
        // still count against the address, or anyone with an account could
        // sign in to it between guesses at everyone else's.
        loginLimiter.clear(userKey);
        loginLimiter.forgive(ipKey, loginLimiter.usage(pairKey).count);
        loginLimiter.clear(pairKey);
        securityLog("sign-in", { userId: user.id, username, ip, method: "password" });
        return {
          id: user.id,
          name: user.username,
          tokenVersion: user.tokenVersion,
        };
      },
    }),
    /**
     * Signing in with a passkey (Account › Passkeys): `response` is the
     * browser's signed answer to a challenge from passkeySignInOptions,
     * checked in lib/passkey-sign-in.ts. A failure counts against the
     * address like a wrong password does.
     */
    Credentials({
      id: "passkey",
      name: "Passkey",
      credentials: { response: {} },
      async authorize(credentials, request) {
        const ip = clientIp(request.headers);
        const ipKey = `login:ip:${limitAddress(ip)}`;
        if (loginLimiter.blocked(ipKey)) {
          securityLog("sign-in-locked", { ip, method: "passkey" });
          throw new RateLimited();
        }
        // Counted before the check, as for passwords, and taken back when
        // the passkey is good.
        loginLimiter.hit(ipKey);
        const user = await passkeySignIn(credentials?.response, request.headers);
        if (!user) {
          securityLog("sign-in-failed", { ip, method: "passkey" });
          return null;
        }
        loginLimiter.forgive(ipKey, 1);
        securityLog("sign-in", { userId: user.id, username: user.username, ip, method: "passkey" });
        return { id: user.id, name: user.username, tokenVersion: user.tokenVersion };
      },
    }),
    ...(sso ? [ssoProvider(sso)] : []),
  ],
  events: {
    /** Sign out ends the session on the server, not only in this browser
     *  (lib/session-ids.ts). With JWT sessions Auth.js hands over the
     *  cookie's token. */
    async signOut(message) {
      const token = "token" in message ? message.token : null;
      await recordSignOut(token);
      // A link to single sign-on started in this browser goes with the
      // session, so the next person to sign in here can't finish it.
      try {
        (await cookies()).delete(LINK_COOKIE);
      } catch {
        // Not in a request (tests): nothing to delete.
      }
      if (typeof token?.id === "string") securityLog("sign-out", { userId: token.id });
    },
  },
  /**
   * A failed sign-in is an answer, not a fault: it is written to the
   * security log above, with the name, address and time, so Auth.js's own
   * stack trace for each one is left out. Every other error still prints.
   */
  logger: {
    error(error) {
      if ((error as { type?: string }).type === "CredentialsSignin") return;
      console.error("[auth][error]", error);
    },
  },
  callbacks: {
    ...authConfig.callbacks,
    /**
     * Passwords and passkeys have been checked by `authorize` above by the
     * time this runs. A single sign-on is turned into a MyReads account
     * here (lib/sso.ts): the provider's user becomes that account, for the
     * `jwt` callback below. A refusal goes back to the sign-in page, or to
     * the Account page for a link, saying why (lib/sso-rules.ts).
     */
    async signIn({ user, account, profile }) {
      if (account?.provider !== "oidc") {
        // A link started in this browser can't be finished by whoever
        // signs in next (lib/sso-rules.ts).
        await forgetLinkProof();
        return true;
      }
      const ip = clientIp(await headers());
      const subject = typeof profile?.sub === "string" ? profile.sub : null;
      if (!sso || !subject) {
        securityLog("sign-in-failed", { ip, method: "single sign-on", reason: "no subject" });
        return "/login?sso=failed";
      }
      const jar = await cookies();
      // Only the sign-in the Link button started still has the proof: any
      // other started since took it away (api/auth/[...nextauth]/route.ts).
      const linkUserId = linkProofUser(jar.get(LINK_COOKIE)?.value);
      if (jar.has(LINK_COOKIE)) jar.delete(LINK_COOKIE);

      const outcome = await resolveSsoSignIn({
        config: sso,
        subject,
        profile: profile as Record<string, unknown>,
        linkUserId,
        ip,
      });
      if (!outcome.ok) {
        securityLog("sign-in-failed", {
          userId: linkUserId ?? undefined,
          ip,
          method: "single sign-on",
          reason: outcome.code,
        });
        return linkUserId ? `/account?sso=${outcome.code}#single-sign-on` : `/login?sso=${outcome.code}`;
      }
      const { id, username, tokenVersion } = outcome.user;
      if (outcome.created) securityLog("sign-up", { userId: id, username, ip, method: "single sign-on" });
      if (outcome.linked) securityLog("sso-linked", { userId: id, username, ip });
      securityLog("sign-in", { userId: id, username, ip, method: "single sign-on" });
      // The cookie holds the MyReads account, and nothing else from the
      // provider (no email address or picture), with when the reader last
      // signed in there, for the changes only the owner may make.
      Object.assign(user, {
        id,
        name: username,
        tokenVersion,
        email: null,
        image: null,
        provenAt: providerSignedInAt(account.id_token),
      });
      return true;
    },
    /**
     * Session revocation. JWT sessions have no server-side row to delete, so
     * a stolen cookie would otherwise stay valid for its full lifetime even
     * after the owner changed their password. The token carries the
     * `tokenVersion` it was minted with; here — on the Node runtime, where
     * Prisma is available — it's checked against the database on every
     * session read, and a mismatch destroys the session.
     *
     * Returning null invalidates the token. The edge-safe config in
     * auth.config.ts deliberately keeps its DB-free callback for the proxy,
     * so a revoked token still passes the middleware and is rejected here
     * instead: every page and server action resolves its session through
     * this config, so a revoked session can neither read nor write.
     *
     * Each sign-in also gets an id and a sign-in time of its own
     * (lib/session-limit.ts): a session signed out of is refused by its id
     * (lib/session-ids.ts), and every session ends 30 days after sign-in
     * however often the cookie was renewed. A cookie made before these
     * existed has neither and is sent to sign in once more.
     */
    async jwt({ token, user, account, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.tokenVersion = user.tokenVersion ?? 0;
        Object.assign(token, newSessionClaims());
        // A password or passkey was just checked; a single sign-on is as
        // fresh as the provider's own sign-in, which may be days old.
        const proven = account?.provider === "oidc" ? user.provenAt : token.signedInAt;
        if (typeof proven === "number") token.provenAt = proven;
        else delete token.provenAt;
        return token;
      }

      if (typeof token.id !== "string") return null;
      if (sessionOutlived(token)) return null;

      // "Sign out everywhere else" moving this session onto the account's
      // new version, with a proof only the server can make
      // (lib/session-keep.ts).
      if (trigger === "update") {
        const kept = keptVersion((session as { keepSession?: unknown } | undefined)?.keepSession, token.id);
        if (kept !== null) token.tokenVersion = kept;
      }

      const [current, signedOut] = await Promise.all([
        prisma.user.findUnique({
          where: { id: token.id },
          select: { tokenVersion: true },
        }),
        isSignedOut(sessionId(token)!),
      ]);
      // Deleted account: the row is gone, so the cookie must stop working.
      if (!current) return null;
      if (signedOut) return null;
      if (current.tokenVersion !== (token.tokenVersion ?? 0)) return null;

      return token;
    },
  },
};

/**
 * Set up for each request, for its session cookie: `__Host-` on https
 * (lib/session-cookie.ts). A page, a server action or a route that calls
 * auth() with nothing gets here with no request, and the request's
 * headers say instead.
 */
export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth(async (req) => {
  const https = req ? onHttps(req.headers, req.url) : onHttps(await headers());
  return { ...config, ...sessionCookieConfig(https) };
});
