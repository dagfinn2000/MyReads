import crypto from "node:crypto";

/**
 * Single sign-on through the server's own identity provider (Authentik,
 * Authelia, Pocket ID, Keycloak, Zitadel, or any other OpenID Connect
 * provider): the settings, and the rules that need no database. The
 * sign-in itself is in lib/sso.ts and auth.ts.
 *
 *   OIDC_ISSUER         the provider's address, e.g. https://auth.example.com/application/o/myreads/
 *   OIDC_CLIENT_ID      what the provider calls MyReads
 *   OIDC_CLIENT_SECRET  and its secret
 *   OIDC_NAME           what the button says after "Sign in with", e.g. Authentik
 *   OIDC_NEW_ACCOUNTS   on (default): someone the provider lets in who has no
 *                       account here gets one; off: only accounts linked on
 *                       the Account page can sign in this way
 */

export interface SsoConfig {
  issuer: string;
  clientId: string;
  clientSecret: string;
  /** The provider's name for the buttons ("Sign in with Authentik"). */
  name: string;
  newAccounts: boolean;
}

/** Single sign-on's settings, or null when it isn't set up (any of the
 *  three needed settings missing, or an issuer that isn't a web address). */
export function ssoConfig(env: Record<string, string | undefined> = process.env): SsoConfig | null {
  const issuer = env.OIDC_ISSUER?.trim();
  const clientId = env.OIDC_CLIENT_ID?.trim();
  const clientSecret = env.OIDC_CLIENT_SECRET?.trim();
  if (!issuer || !clientId || !clientSecret) return null;
  try {
    const url = new URL(issuer);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  } catch {
    return null;
  }
  const name = env.OIDC_NAME?.trim().slice(0, 40) || "single sign-on";
  const newAccounts = !["off", "false", "no", "0"].includes(env.OIDC_NEW_ACCOUNTS?.trim().toLowerCase() ?? "");
  return { issuer, clientId, clientSecret, name, newAccounts };
}

/** The same issuer however the provider and the setting write it: a
 *  trailing slash is the only difference allowed. */
export function sameIssuer(a: string, b: string): boolean {
  return a.replace(/\/+$/, "") === b.replace(/\/+$/, "");
}

/** What MyReads usernames may be (lib/validation.ts registerSchema). */
const USERNAME = /^[a-z0-9._-]{3,32}$/;

/**
 * The username a new account made by single sign-on gets: the provider's
 * username for the person, else the part of their email address before
 * the @, else their name, made to fit MyReads' rules (3 to 32 letters,
 * digits and . _ -, in lower case). Null when nothing usable is left.
 */
export function usernameFromProfile(profile: Record<string, unknown>): string | null {
  const email = typeof profile.email === "string" ? profile.email.split("@")[0] : null;
  for (const candidate of [profile.preferred_username, email, profile.nickname, profile.name]) {
    if (typeof candidate !== "string") continue;
    const name = candidate
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, ".")
      .replace(/[^a-z0-9._-]/g, "")
      .replace(/^[._-]+|[._-]+$/g, "")
      .slice(0, 32);
    if (USERNAME.test(name)) return name;
  }
  return null;
}

/** What the Account page shows the identity as: the email address, else
 *  the username at the provider. */
export function identityLabel(profile: Record<string, unknown>): string | null {
  for (const value of [profile.email, profile.preferred_username, profile.name]) {
    if (typeof value === "string" && value.trim()) return value.trim().slice(0, 200);
  }
  return null;
}

/**
 * Linking an identity to an account that is already signed in: the
 * Account page sets a cookie holding this proof, made with AUTH_SECRET,
 * then sends the reader to the provider. When the provider sends them
 * back, the identity is linked to the account the proof names.
 *
 * The proof holds a random `flow` that only the sign-in the Link button
 * starts carries (`?linked=<flow>` on where it comes back to, linkFlowIn).
 * Any other sign-in started in the browser takes the proof away
 * (api/auth/[...nextauth]/route.ts), as does any sign-in that finishes and
 * Sign out, so someone else signing in on a shared computer can't finish
 * a link the last person started and end up inside their account. It
 * lasts five minutes at most.
 */
export const LINK_COOKIE = "myreads-sso-link";
const LINK_LIFETIME_MS = 5 * 60_000;

function sign(text: string): string | null {
  const secret = process.env.AUTH_SECRET;
  if (!secret) return null;
  return crypto.createHmac("sha256", secret).update(`sso-link:${text}`).digest("base64url");
}

/** A new link's random flow: 16 bytes, base64url. */
export function newLinkFlow(): string {
  return crypto.randomBytes(16).toString("base64url");
}

const FLOW = /^[A-Za-z0-9_-]{22}$/;

export function linkProof(userId: string, flow: string, now = Date.now()): string | null {
  if (!FLOW.test(flow)) return null;
  const text = `${userId}.${now + LINK_LIFETIME_MS}.${flow}`;
  const sig = sign(text);
  return sig ? `${text}.${sig}` : null;
}

/** The account and flow a link proof names, or null for one that's
 *  wrong, made with another secret, or out of date. */
export function linkProofParts(proof: unknown, now = Date.now()): { userId: string; flow: string } | null {
  if (typeof proof !== "string" || proof.length > 300) return null;
  const cut = proof.lastIndexOf(".");
  if (cut <= 0) return null;
  const text = proof.slice(0, cut);
  const expected = sign(text);
  if (!expected) return null;
  const given = Buffer.from(proof.slice(cut + 1));
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, Buffer.from(expected))) return null;
  const [userId, expires, flow] = text.split(".");
  return userId && Number(expires) > now && flow && FLOW.test(flow) ? { userId, flow } : null;
}

/** The account a link proof names (linkProofParts). */
export function linkProofUser(proof: unknown, now = Date.now()): string | null {
  return linkProofParts(proof, now)?.userId ?? null;
}

/** Where a link comes back to, carrying its flow. */
export function linkedPath(flow: string): string {
  return `/account?linked=${flow}#single-sign-on`;
}

/** The flow in where a sign-in comes back to (its callbackUrl), or null. */
export function linkFlowIn(callbackUrl: unknown): string | null {
  if (typeof callbackUrl !== "string" || callbackUrl.length > 2000) return null;
  try {
    const flow = new URL(callbackUrl, "http://myreads.invalid").searchParams.get("linked");
    return flow && FLOW.test(flow) ? flow : null;
  } catch {
    return null;
  }
}

/**
 * When the reader last proved themselves at the provider (the ID token's
 * auth_time, in seconds), or null when it doesn't say. A single sign-on
 * is only as fresh as that: a provider still signed in from yesterday
 * signs in again without asking anything.
 */
export function providerSignedInAt(idToken: unknown, nowMs = Date.now()): number | null {
  if (typeof idToken !== "string" || idToken.length > 20_000) return null;
  const part = idToken.split(".")[1];
  if (!part) return null;
  try {
    const claims = JSON.parse(Buffer.from(part, "base64url").toString("utf8")) as { auth_time?: unknown };
    const at = claims.auth_time;
    if (typeof at !== "number" || !Number.isFinite(at) || at > nowMs / 1000 + 60) return null;
    return Math.floor(at);
  } catch {
    return null;
  }
}

/**
 * An account that single sign-on made has no password: its passwordHash
 * is empty. It proves it's the owner at the keyboard (for changing a
 * password, adding a passkey, deleting the account) by having signed in
 * within the last ten minutes, where others type their password. For a
 * single sign-on that's when the provider says the reader signed in
 * there (providerSignedInAt), not when MyReads was told: the session's
 * `provenAt` (auth.ts).
 */
export const NO_PASSWORD = "";
export const FRESH_SIGN_IN_SECONDS = 10 * 60;

export function hasPassword(user: { passwordHash: string }): boolean {
  return user.passwordHash !== NO_PASSWORD;
}

/** Whether a session proven at `signedInAt` (seconds; the session's
 *  `provenAt`) counts as just signed in. */
export function signedInRecently(signedInAt: unknown, nowMs = Date.now()): boolean {
  if (typeof signedInAt !== "number" || !Number.isFinite(signedInAt)) return false;
  const age = nowMs / 1000 - signedInAt;
  return age >= -60 && age <= FRESH_SIGN_IN_SECONDS;
}

/** Why a single sign-on didn't sign anyone in, as the sign-in page's
 *  `?sso=` says it. */
export type SsoRefusal =
  | "not-linked"
  | "name-taken"
  | "no-name"
  | "linked-elsewhere"
  | "already-linked"
  | "too-many";

/** What the sign-in page (or the Account page, for a link) says for each. */
export function ssoRefusalText(code: string | null | undefined, providerName: string): string | null {
  switch (code) {
    case "not-linked":
      return `Your ${providerName} account isn't linked to an account here. Sign in with your password, then link it on the Account page, under Signing in.`;
    case "name-taken":
      return `There's already an account here with your ${providerName} username. If it's yours, sign in with its password, then link ${providerName} on the Account page, under Signing in.`;
    case "no-name":
      return `${providerName} didn't say a username MyReads can use (3 to 32 letters, digits and . _ -). Ask whoever runs this server.`;
    case "linked-elsewhere":
      return `That ${providerName} account is already linked to another account here.`;
    case "already-linked":
      return `This account is already linked to a ${providerName} account. Unlink it first.`;
    case "too-many":
      return `Too many new accounts have been made from where you are. Try again in an hour.`;
    case "failed":
      return `Signing in with ${providerName} didn't work. Try again, or ask whoever runs this server to check its log.`;
    default:
      return null;
  }
}
