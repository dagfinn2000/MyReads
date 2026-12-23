import NextAuth from "next-auth";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { authConfig } from "@/auth.config";
import { onHttps, sessionCookieConfig } from "@/lib/session-cookie";
import { makeNonce, pagePolicy } from "@/lib/csp";
import { isFileByName, looksLikeStrayFile } from "@/lib/stray-file";

/**
 * Route protection (Next 16 `proxy` convention — the old middleware.ts,
 * renamed). Runs on the Node runtime, but keeps using only the lean config —
 * the `authorized` callback in auth.config.ts decides who gets through
 * without a database round-trip.
 *
 * Note for session revocation: a token revoked via `tokenVersion` (see
 * auth.ts) still passes this layer — measured: with the lean config a revoked
 * cookie reaches the page handler. It is stopped one layer in, where every
 * page calls `auth()` — which does run the DB-backed `jwt` callback — and
 * redirects to /login; API routes do their own `auth()` check and return 401.
 * An API request with no session at all gets that 401 here.
 * Keeping the DB out of the proxy is deliberate: it runs on every matched
 * request, and the check it would duplicate already happens where the data
 * is actually read.
 */
// The same session cookie as auth.ts takes (lib/session-cookie.ts).
const authProxy = NextAuth((req) => ({
  ...authConfig,
  ...sessionCookieConfig(req ? onHttps(req.headers, req.url) : false),
})).auth as unknown as (
  req: NextRequest,
  ev: NextFetchEvent,
) => Promise<Response>;

/**
 * And every page gets its Content-Security-Policy here (lib/csp.ts), with a
 * nonce of its own: Next marks its inline scripts with the nonce it finds
 * in the policy on the request, and the root layout marks the theme's
 * pre-paint script with `x-nonce`. API routes keep the headers they set
 * themselves (the monthly email's pages send stricter ones).
 */
export default async function proxy(req: NextRequest, ev: NextFetchEvent): Promise<Response> {
  if (looksLikeStrayFile(req.nextUrl.pathname)) {
    return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const res = await authProxy(req, ev);
  const api = req.nextUrl.pathname.startsWith("/api/");
  // An API request without a session is told so, as the routes themselves
  // tell one whose session was revoked (docs/API.md), rather than sent to
  // the sign-in page.
  if (api && res.headers.get("location")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  // A cover or a backup goes without the renewed session cookie
  // (lib/stray-file.ts): the session still works, and is renewed by pages.
  if (isFileByName(req.nextUrl.pathname)) res.headers.delete("set-cookie");
  // A redirect to /login renders nothing here, and an API route isn't a page.
  if (res.headers.get("x-middleware-next") !== "1" || api) return res;

  const nonce = makeNonce();
  const policy = pagePolicy(nonce);
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("content-security-policy", policy);
  requestHeaders.set("x-nonce", nonce);
  // The page asked for, so a page that finds its session ended (signed out
  // elsewhere, say) can send the reader back to it after signing in again
  // (lib/current-user.ts). Set here, so a client can't choose it; a
  // client-side navigation's `_rsc` key isn't part of the page.
  const asked = req.nextUrl.clone();
  asked.searchParams.delete("_rsc");
  requestHeaders.set("x-return-path", asked.pathname + asked.search);
  const page = NextResponse.next({ request: { headers: requestHeaders } });
  // The session cookie, when the auth layer renewed it.
  for (const cookie of res.headers.getSetCookie()) page.headers.append("set-cookie", cookie);
  page.headers.set("Content-Security-Policy", policy);
  return page;
}

export const config = {
  // Protect everything except:
  //  - Auth.js's own endpoints and the registration endpoint
  //  - restoring a backup and uploading a cover, which check the session
  //    themselves (and against the database, so a revoked one is refused).
  //    A request the proxy sees has its body copied into memory first, and
  //    cut off at 10 MB: a bigger backup reached the restore as a broken zip.
  //    Only the upload address itself is left out, not the cover files whose
  //    names begin "upload-", which still need a session.
  //  - Next.js internals and static assets
  //  - the PWA manifest and app icons (fetched without credentials on install)
  //  - the pictures of the themes that bring their own (public/themes), which
  //    the sign-in pages show too
  //  - the background textures in public/textures, which hold nothing
  //    private either: through here they went out with the reader's
  //    renewed session cookie, which a proxy that caches by extension
  //    could keep and hand on
  //  - the font files in public/fonts, which hold nothing private, and
  //    which a browser keeps for good (next.config.ts): a redirect to /login
  //    kept in their place would never go away
  //  - the monthly email's "Stop these emails" link, which is opened from
  //    a mail app with no session and checks a key of its own instead
  //  - the health check, which says only whether the database answers and
  //    is asked by the sign-in page and by monitors without a session
  //  - the API under /api/v1, which takes API keys rather than the session
  //    cookie and checks them itself (lib/api-v1.ts)
  //  - the reading calendar under /api/calendar, read by calendar apps
  //    with no session, which checks the key in its own address
  //    (app/api/calendar/[feed]/route.ts)
  //  - robots.txt, which asks search engines to stay away (app/robots.ts)
  //    and is read by them without a session
  //  - the service worker, which a redirect to /login would keep from
  //    installing, and the list of the build's files it keeps: neither
  //    holds anything private. (The page it shows
  //    offline is let through by auth.config.ts instead, so it gets its
  //    Content-Security-Policy here like every other page.)
  matcher: [
    "/((?!api/auth|api/register|api/import$|api/covers/upload$|api/offline/assets$|api/email/unsubscribe$|api/health$|api/v1/|api/calendar/|_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest|robots.txt$|apple-icon.png|icons/|themes/|textures/|fonts/|sw.js$).*)",
  ],
};
