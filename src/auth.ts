import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { authConfig } from "@/auth.config";
import { clientIp, loginLimiter } from "@/lib/rate-limit";
import { passkeySignIn } from "@/lib/passkey-sign-in";
import { keptVersion } from "@/lib/session-keep";
import { isSignedOut, recordSignOut } from "@/lib/session-ids";
import { newSessionClaims, sessionId, sessionOutlived } from "@/lib/session-limit";
import { securityLog } from "@/lib/security-log";

const credentialsSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
});

/** Thrown when a username or IP has burned through its failed-attempt
 *  budget. The `code` surfaces in the client `signIn` response so the login
 *  page can say "slow down" instead of "wrong password". */
class RateLimited extends CredentialsSignin {
  code = "rate-limited";
}

/**
 * Full Auth.js setup (Node runtime): the edge-safe base config plus the
 * Credentials provider that checks username/password against the database.
 */
export const { handlers, auth, signIn, signOut, unstable_update } = NextAuth({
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
        const ipKey = `login:ip:${ip}`;
        if (loginLimiter.blocked(userKey) || loginLimiter.blocked(ipKey)) {
          securityLog("sign-in-locked", { username, ip, method: "password" });
          throw new RateLimited();
        }

        const user = await prisma.user.findUnique({ where: { username } });
        // Compare against a real hash even for unknown users, so response
        // timing doesn't reveal whether the username exists.
        const valid = await bcrypt.compare(
          parsed.data.password,
          user?.passwordHash ??
            // cost-12 hash of a random throwaway string
            "$2b$12$ZIgPF.pZ5kI2j99acoA77etRoBI8rt0AYAxOK8wKk52ZBwSHqA2Ky",
        );

        if (!user || !valid) {
          loginLimiter.hit(userKey);
          loginLimiter.hit(ipKey);
          securityLog("sign-in-failed", {
            username,
            ip,
            method: "password",
            reason: user ? "wrong password" : "no such account",
          });
          return null;
        }

        loginLimiter.clear(userKey);
        loginLimiter.clear(ipKey);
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
        const ipKey = `login:ip:${ip}`;
        if (loginLimiter.blocked(ipKey)) {
          securityLog("sign-in-locked", { ip, method: "passkey" });
          throw new RateLimited();
        }
        const user = await passkeySignIn(credentials?.response, request.headers);
        if (!user) {
          loginLimiter.hit(ipKey);
          securityLog("sign-in-failed", { ip, method: "passkey" });
          return null;
        }
        securityLog("sign-in", { userId: user.id, username: user.username, ip, method: "passkey" });
        return { id: user.id, name: user.username, tokenVersion: user.tokenVersion };
      },
    }),
  ],
  events: {
    /** Sign out ends the session on the server, not only in this browser
     *  (lib/session-ids.ts). With JWT sessions Auth.js hands over the
     *  cookie's token. */
    async signOut(message) {
      const token = "token" in message ? message.token : null;
      await recordSignOut(token);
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
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.tokenVersion = user.tokenVersion ?? 0;
        Object.assign(token, newSessionClaims());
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
});
