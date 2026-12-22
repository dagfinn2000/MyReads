import type { NextAuthConfig } from "next-auth";
import { sessionOutlived } from "@/lib/session-limit";

/**
 * Edge-safe half of the Auth.js configuration.
 *
 * The middleware runs on the Edge runtime where Prisma (and therefore the
 * Credentials `authorize` function) can't run, so this file must not import
 * anything Node-only. The full config in `auth.ts` spreads this object and
 * adds the Credentials provider.
 */
/** The pages of a password reset by email (lib/password-reset.ts). */
const PASSWORD_RESET_PAGES = new Set([
  "/forgot-password",
  "/reset-password",
  "/confirm-email",
  // And the monthly email's, opened from the inbox.
  "/confirm-monthly-email",
]);

export const authConfig = {
  pages: {
    signIn: "/login",
    // A sign-in that failed on the way (single sign-on's provider not
    // answering, say) comes back to the sign-in page, which says so,
    // rather than to Auth.js's own bare page.
    error: "/login",
  },
  // JWT sessions are the standard pairing with the Credentials provider
  // (database sessions require an adapter flow Credentials doesn't use),
  // and they let the middleware check auth without a DB round-trip.
  session: { strategy: "jwt" },
  providers: [], // filled in by auth.ts
  callbacks: {
    /**
     * Gatekeeper used by the middleware. Everything except the login and
     * registration pages requires a session.
     *
     * The auth pages are always allowed through, and deliberately so. This
     * callback only sees the decoded JWT — it cannot tell a live session from
     * one revoked by a password change or a deleted account, because Auth.js
     * does not run the DB-backed `jwt` callback here. Bouncing "logged in"
     * visitors from /login to /books therefore sent revoked sessions into a
     * loop: the page resolves the real session, finds nothing and sends the
     * client to /login, which this callback sent straight back to /books.
     *
     * Sending an already-signed-in visitor to the library is still done — by
     * the login page itself, which resolves the session properly and can tell
     * the difference.
     */
    authorized({ auth, request: { nextUrl } }) {
      const isAuthPage =
        nextUrl.pathname.startsWith("/login") ||
        nextUrl.pathname.startsWith("/register");

      if (isAuthPage) return true;
      // Forgotten passwords by email: asked for, and the emailed links
      // opened, by someone who may well not be signed in.
      if (PASSWORD_RESET_PAGES.has(nextUrl.pathname)) return true;
      // The page the service worker keeps to show offline: it holds nothing
      // private, and a redirect to /login would keep it from being saved.
      if (nextUrl.pathname === "/offline") return true;
      return !!auth?.user;
    },
    /** Persist the user id into the JWT at sign-in. Afterwards the proxy
     *  turns away a cookie past its 30 days (lib/session-limit.ts), which
     *  needs no database; whether it was signed out of is checked in
     *  auth.ts, where every page and action reads the session. */
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        return token;
      }
      return sessionOutlived(token) ? null : token;
    },
    /** Expose the user id on the session object (see types/next-auth.d.ts),
     *  and when this sign-in happened: an account with no password proves
     *  it's its owner by a recent sign-in (lib/sso-rules.ts). */
    session({ session, token }) {
      if (session.user && typeof token.id === "string") {
        session.user.id = token.id;
      }
      if (typeof token.signedInAt === "number") session.signedInAt = token.signedInAt;
      if (typeof token.provenAt === "number") session.provenAt = token.provenAt;
      return session;
    },
  },
} satisfies NextAuthConfig;
