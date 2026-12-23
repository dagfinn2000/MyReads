import { describe, expect, it } from "vitest";
import { HOST_SESSION_COOKIE, onHttps, sessionCookieConfig } from "@/lib/session-cookie";

/**
 * The session cookie's name (lib/session-cookie.ts): `__Host-` on https,
 * so a page on a sibling host under the same domain can't set one here.
 */
const h = (proto?: string) => new Headers(proto ? { "x-forwarded-proto": proto } : {});

describe("onHttps", () => {
  it("goes by AUTH_URL when it's set", () => {
    expect(onHttps(h("http"), "http://x/", "https://books.example.com")).toBe(true);
    expect(onHttps(h("https"), "https://x/", "http://192.168.1.5:3000")).toBe(false);
  });

  it("goes by what the proxy says the request came in on, then by the request", () => {
    expect(onHttps(h("https"), "http://x/", "")).toBe(true);
    expect(onHttps(h("HTTPS, http"), undefined, "")).toBe(true);
    expect(onHttps(h("http"), "https://x/", "")).toBe(false);
    expect(onHttps(h(), "https://x/", "")).toBe(true);
    expect(onHttps(h(), "http://x/", "")).toBe(false);
    expect(onHttps(h(), undefined, "")).toBe(false);
    expect(onHttps(h("https"), undefined, "not an address")).toBe(true);
  });
});

describe("sessionCookieConfig", () => {
  it("locks the session cookie to this host on https", () => {
    expect(sessionCookieConfig(true)).toEqual({
      useSecureCookies: true,
      cookies: {
        sessionToken: {
          name: HOST_SESSION_COOKIE,
          options: { httpOnly: true, sameSite: "lax", path: "/", secure: true },
        },
      },
    });
    expect(HOST_SESSION_COOKIE).toBe("__Host-authjs.session-token");
  });

  it("keeps the plain cookie over http, where no prefix is possible", () => {
    expect(sessionCookieConfig(false)).toEqual({ useSecureCookies: false });
  });
});
