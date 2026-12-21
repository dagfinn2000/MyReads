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
async function sessionCookie(claims: Record<string, unknown>): Promise<string> {
  const { encode } = await import("@auth/core/jwt");
  const name = "authjs.session-token";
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
    expect(runs("/textures/paper.png")).toBe(true);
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
