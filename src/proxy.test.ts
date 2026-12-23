import { describe, expect, it } from "vitest";
import { NextRequest, type NextFetchEvent } from "next/server";

/**
 * The proxy: signed-out visitors go to /login (an API request gets a
 * 401), and every page it lets
 * through gets a Content-Security-Policy with a nonce of its own, which
 * Next also sees on the request (to mark its scripts) along with x-nonce
 * (for the root layout's pre-paint script).
 */

process.env.AUTH_SECRET ??= "test-secret-for-the-proxy-test-only-32b";
process.env.AUTH_TRUST_HOST = "true";
const { default: proxy, config } = await import("@/proxy");

// Next sets x-forwarded-proto on every request; without it Auth.js takes
// the address for https and looks for the __Secure- cookie instead.
const visit = (path: string, cookie?: string) =>
  proxy(
    new NextRequest(`http://localhost:3000${path}`, cookie ? { headers: { cookie, "x-forwarded-proto": "http" } } : undefined),
    {} as NextFetchEvent,
  );

/** A session cookie as Auth.js makes one, with these claims. */
async function sessionCookie(claims: Record<string, unknown>, name = "authjs.session-token"): Promise<string> {
  const { encode } = await import("@auth/core/jwt");
  const value = await encode({ token: { id: "u1", sub: "u1", ...claims }, secret: process.env.AUTH_SECRET!, salt: name });
  return `${name}=${value}`;
}
const secondsAgo = (days: number) => Math.floor(Date.now() / 1000) - days * 86_400;

describe("proxy", () => {
  it("gives a page it lets through a policy with a fresh nonce, on the response and the request", async () => {
    const [a, b] = [await visit("/login"), await visit("/offline")];
    for (const res of [a, b]) {
      const policy = res.headers.get("content-security-policy") ?? "";
      const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
      expect(nonce).toBeTruthy();
      expect(res.headers.get("x-middleware-next")).toBe("1");
      // What Next hands on to the page as the request's own headers.
      expect(res.headers.get("x-middleware-request-content-security-policy")).toBe(policy);
      expect(res.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
    }
    expect(a.headers.get("content-security-policy")).not.toBe(b.headers.get("content-security-policy"));
  });

  it("tells the page which page was asked for, never a client's own say", async () => {
    const page = await visit("/stats?period=year&_rsc=abc1", await sessionCookie({ sid: "s1", signedInAt: secondsAgo(1) }));
    expect(page.headers.get("x-middleware-next")).toBe("1");
    expect(page.headers.get("x-middleware-request-x-return-path")).toBe("/stats?period=year");
    const forged = await proxy(
      new NextRequest("http://localhost:3000/books", {
        headers: {
          cookie: await sessionCookie({ sid: "s1", signedInAt: secondsAgo(1) }),
          "x-forwarded-proto": "http",
          "x-return-path": "//evil.example",
        },
      }),
      {} as NextFetchEvent,
    );
    expect(forged.headers.get("x-middleware-request-x-return-path")).toBe("/books");
  });

  it("takes the session cookie only under its __Host- name on https", async () => {
    const overHttps = async (cookie: string) =>
      proxy(
        new NextRequest("http://localhost:3000/books", { headers: { cookie, "x-forwarded-proto": "https" } }),
        {} as NextFetchEvent,
      );
    const claims = { sid: "s1", signedInAt: secondsAgo(1) };
    const locked = await overHttps(await sessionCookie(claims, "__Host-authjs.session-token"));
    expect(locked.headers.get("x-middleware-next")).toBe("1");
    // One a sibling host could set, with a Domain, isn't read at all.
    for (const name of ["__Secure-authjs.session-token", "authjs.session-token"]) {
      const page = await overHttps(await sessionCookie(claims, name));
      expect(page.status).toBe(307);
      expect(new URL(page.headers.get("location")!).pathname).toBe("/login");
    }
  });

  it("still sends a signed-out visitor to /login", async () => {
    const page = await visit("/books");
    expect(page.status).toBe(307);
    expect(new URL(page.headers.get("location")!).pathname).toBe("/login");
  });

  it("turns away a session 30 days after its sign-in, and one from before sessions had ids", async () => {
    const fresh = await visit("/books", await sessionCookie({ sid: "s1", signedInAt: secondsAgo(29) }));
    expect(fresh.headers.get("x-middleware-next")).toBe("1");
    for (const claims of [{ sid: "s1", signedInAt: secondsAgo(31) }, {}]) {
      const page = await visit("/books", await sessionCookie(claims));
      expect(page.status).toBe(307);
      expect(new URL(page.headers.get("location")!).pathname).toBe("/login");
    }
  });

  it("answers a signed-out API request with 401, not the sign-in page", async () => {
    for (const path of ["/api/quick-find?q=a", "/api/export", "/api/covers/a.jpg"]) {
      const api = await visit(path);
      expect(api.status, path).toBe(401);
      expect(api.headers.get("location")).toBeNull();
      expect(api.headers.get("content-security-policy")).toBeNull();
      expect(await api.json()).toEqual({ error: "Unauthorized" });
    }
  });

  it("leaves the font files alone, which browsers keep for good", () => {
    // As Next reads the matcher: the whole path, from its first slash.
    const runs = (path: string) => config.matcher.some((m) => new RegExp(`^${m}$`).test(path));
    expect(runs("/fonts/lato/latin-normal-400.918b7dc3e2.woff2")).toBe(false);
    expect(runs("/fonts/all.css")).toBe(false);
    expect(runs("/themes/golden-gate.svg")).toBe(false);
    expect(runs("/books")).toBe(true);
    // Nor the background textures, which went out with a renewed session
    // cookie that a proxy caching by extension could keep.
    expect(runs("/textures/paper.png")).toBe(false);
  });

  it("lets search engines read robots.txt, which asks them to stay away", () => {
    const runs = (path: string) => config.matcher.some((m) => new RegExp(`^${m}$`).test(path));
    expect(runs("/robots.txt")).toBe(false);
    expect(runs("/robots.txt/x")).toBe(true);
  });

  it("leaves the API under /api/v1 to check its own keys", () => {
    const runs = (path: string) => config.matcher.some((m) => new RegExp(`^${m}$`).test(path));
    expect(runs("/api/v1/stats")).toBe(false);
    expect(runs("/api/v1/books/abc/progress")).toBe(false);
    expect(runs("/api/v10/stats")).toBe(true);
    expect(runs("/api/export")).toBe(true);
  });

  it("leaves the reading calendar to check the key in its address", () => {
    const runs = (path: string) => config.matcher.some((m) => new RegExp(`^${m}$`).test(path));
    expect(runs("/api/calendar/cal_abc.ics")).toBe(false);
    expect(runs("/api/calendars")).toBe(true);
  });
});

// A proxy in front that caches by extension would keep a page answered at
// /books/x.css, with its renewed session cookie, for the next person.
describe("addresses that look like files", () => {
  it("answers 404, with no cookie and nothing kept, for a page or route with a file's name", async () => {
    const cookie = await sessionCookie({ sid: "s1", signedInAt: secondsAgo(1) });
    for (const path of ["/books/x.css", "/books.json", "/stats/year/2026.js", "/api/export.css", "/books/x%2Ecss", "/books/x;.png", "/x.CSS"]) {
      const res = await visit(path, cookie);
      expect(res.status, path).toBe(404);
      expect(res.headers.get("cache-control"), path).toBe("no-store");
      expect(res.headers.getSetCookie(), path).toEqual([]);
    }
  });

  it("sends a cover or a backup without the renewed session cookie a page gets", async () => {
    const cookie = await sessionCookie({ sid: "s1", signedInAt: secondsAgo(1) });
    const page = await visit("/books", cookie);
    expect(page.headers.getSetCookie().some((c) => c.startsWith("authjs.session-token="))).toBe(true);
    for (const path of ["/api/covers/book-1234abcd.png", "/api/backups/myreads-backup-2026-12-01.zip"]) {
      const res = await visit(path, cookie);
      expect(res.headers.get("x-middleware-next"), path).toBe("1");
      expect(res.headers.getSetCookie(), path).toEqual([]);
    }
  });

  it("lets through the files MyReads does serve, and pages", async () => {
    const { looksLikeStrayFile } = await import("@/lib/stray-file");
    for (const path of ["/api/covers/abc-1234.jpg", "/api/backups/myreads-backup-2026-12-01.zip", "/textures/glint.svg", "/_next/static/chunks/main.js", "/books/cm1abc", "/friends/ann", "/authors/J.%20R.%20R.%20Tolkien", "/books/"]) {
      expect(looksLikeStrayFile(path), path).toBe(false);
    }
  });
});
