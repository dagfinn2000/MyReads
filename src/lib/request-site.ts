import { NextResponse } from "next/server";
import { clientIp } from "@/lib/rate-limit";
import { securityLog } from "@/lib/security-log";

/**
 * Where a request to one of the app's own addresses came from, as the
 * browser tells it, for the API routes that change something or do a lot
 * of work for the session's account.
 *
 * The session cookie is SameSite=Lax, so a page on another *site* never
 * sends it with a POST or an image. A page on the same site but another
 * origin does, though: another app on a neighbouring subdomain
 * (photos.example.com next to books.example.com), or a page on the same
 * host on another port. Server actions are checked for that by Next.js
 * itself, which compares Origin with Host; these routes did no check of
 * their own.
 *
 * Requests that come without these headers (curl, scripts using the API in
 * docs/API.md, browsers too old to send them) are taken as before: what a
 * browser sends is what's checked.
 */

/** Sec-Fetch-Site values for a request made by this site's own pages, or
 *  by the reader themselves (typed into the address bar, a bookmark). */
const OWN = new Set(["same-origin", "none"]);

/**
 * True when a browser says the request comes from a page of another site or
 * origin. Sec-Fetch-Site when the browser sends it (every current one does),
 * else Origin compared with the address asked for, the check Next.js makes
 * for server actions: the host the proxy says (X-Forwarded-Host), or the
 * Host header.
 */
export function fromAnotherSite(headers: Headers): boolean {
  const site = headers.get("sec-fetch-site");
  if (site) return !OWN.has(site.toLowerCase());

  const origin = headers.get("origin");
  if (!origin) return false;
  let from: string;
  try {
    from = new URL(origin).host.toLowerCase();
  } catch {
    // "null": a sandboxed frame, a file, a page that hides where it is.
    return true;
  }
  const hosts = [headers.get("x-forwarded-host")?.split(",")[0], headers.get("host")]
    .map((h) => h?.trim().toLowerCase())
    .filter(Boolean);
  return !hosts.includes(from);
}

/** Sec-Fetch-Dest values for something a page loads into itself rather
 *  than something the reader opens or downloads. */
const SUBRESOURCES = new Set([
  "image",
  "audio",
  "video",
  "track",
  "style",
  "script",
  "font",
  "object",
  "embed",
]);

/**
 * True when the browser asks for the address as a picture, a script, a
 * stylesheet or the like, which a download never is: a link to a backup,
 * opened or downloaded, comes as a "document", and the app's own fetches as
 * "empty". A cover pointing at /api/export would otherwise build the whole
 * backup on every look, and count it as the reader's latest backup.
 */
export function loadedAsSubresource(headers: Headers): boolean {
  const dest = headers.get("sec-fetch-dest");
  return !!dest && SUBRESOURCES.has(dest.toLowerCase());
}

/** The answer to a request one of these checks refused, which goes in the
 *  security log (lib/security-log.ts) when the request is given. */
export function refusedResponse(req?: Request): NextResponse {
  if (req) {
    securityLog("cross-site-refused", { ip: clientIp(req.headers), path: new URL(req.url).pathname });
  }
  return NextResponse.json(
    { error: "This address only answers MyReads' own pages." },
    { status: 403, headers: { "Cache-Control": "no-store" } },
  );
}
