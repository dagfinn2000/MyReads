import { DefaultSession } from "next-auth";

// Auth.js's default session user has no `id`; ours always does (set in the
// session callback from the JWT).
declare module "next-auth" {
  interface Session {
    user: {
      id: string;
    } & DefaultSession["user"];
    /** When this session signed in, in seconds (lib/session-limit.ts). */
    signedInAt?: number;
    /** When the reader last proved themselves, in seconds: the sign-in
     *  for a password or passkey, the provider's own sign-in for single
     *  sign-on (lib/sso-rules.ts providerSignedInAt). */
    provenAt?: number;
  }

  // What `authorize` returns and the `jwt` callback receives at sign-in.
  interface User {
    tokenVersion?: number;
    /** This sign-in's own id, so Sign out can end it on the server
     *  (lib/session-ids.ts). Absent on tokens from before it existed. */
    sid?: string;
    /** When the reader signed in, in seconds; the session ends 30 days
     *  later (lib/session-limit.ts). */
    signedInAt?: number;
    /** For a single sign-on: when the provider says the reader signed in
     *  there (lib/sso-rules.ts providerSignedInAt), or null. */
    provenAt?: number | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    /** Snapshot of User.tokenVersion when this token was minted. Absent on
     *  tokens issued before the column existed — treated as 0. */
    tokenVersion?: number;
    /** This sign-in's own id, so Sign out can end it on the server
     *  (lib/session-ids.ts). Absent on tokens from before it existed. */
    sid?: string;
    /** When the reader signed in, in seconds; the session ends 30 days
     *  later (lib/session-limit.ts). */
    signedInAt?: number;
    /** When the reader last proved themselves, in seconds (Session). */
    provenAt?: number;
  }
}
