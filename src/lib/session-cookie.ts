import type { NextAuthConfig } from "next-auth";

/**
 * The session cookie's name on https: `__Host-`, which a browser keeps
 * only for this one host, sent over https, for every path. Auth.js's own
 * `__Secure-` name allows a Domain, so a page on another host under the
 * same domain (a sibling subdomain, one taken over) could set a session
 * cookie of its own here: sign a reader in as the attacker, who then reads
 * whatever they log, or toss garbage to sign them out for good.
 *
 * Auth.js's CSRF cookie already has the prefix on https. Over http (a
 * home server with no TLS) neither prefix is possible, and the cookie
 * keeps its plain name.
 */
export const HOST_SESSION_COOKIE = "__Host-authjs.session-token";

/**
 * Whether readers open MyReads over https: AUTH_URL's protocol when it's
 * set, as Auth.js takes it, or else the one the request came in on, as a
 * proxy in front (or Next itself) says in x-forwarded-proto. Auth.js reads
 * the same header to tell, so the cookie it names and the one it looks
 * for always agree.
 */
export function onHttps(
  headers: Headers,
  requestUrl?: string,
  authUrl = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL,
): boolean {
  if (authUrl) {
    try {
      return new URL(authUrl).protocol === "https:";
    } catch {
      // not an address: go by the request
    }
  }
  const forwarded = headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (forwarded) return forwarded === "https";
  try {
    return requestUrl ? new URL(requestUrl).protocol === "https:" : false;
  } catch {
    return false;
  }
}

/** The cookie settings both Auth.js setups (auth.ts and proxy.ts) take
 *  for a request. */
export function sessionCookieConfig(https: boolean): Pick<NextAuthConfig, "useSecureCookies" | "cookies"> {
  if (!https) return { useSecureCookies: false };
  return {
    useSecureCookies: true,
    cookies: {
      sessionToken: {
        name: HOST_SESSION_COOKIE,
        options: { httpOnly: true, sameSite: "lax", path: "/", secure: true },
      },
    },
  };
}
