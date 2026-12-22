import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Starting any sign-in but the one the Link button started takes away the
 * proof of a link started in this browser, so the next person to sign in
 * on a shared computer can't finish it (M4 of the 2026-12-22 test).
 */

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    has: (name: string) => jar.has(name),
    delete: (name: string) => void jar.delete(name),
  }),
}));
const handled: string[] = [];
vi.mock("@/auth", () => ({
  handlers: {
    GET: async (req: Request) => (handled.push(`GET ${new URL(req.url).pathname}`), new Response("ok")),
    POST: async (req: Request) => {
      // Auth.js can still read the form after the check did.
      const form = await req.formData();
      handled.push(`POST ${new URL(req.url).pathname} ${form.get("callbackUrl")}`);
      return new Response("ok");
    },
  },
}));

process.env.AUTH_SECRET = "a-test-secret-that-is-long-enough-for-this";
const { GET, POST } = await import("@/app/api/auth/[...nextauth]/route");
const { LINK_COOKIE, linkProof, linkedPath, newLinkFlow } = await import("@/lib/sso-rules");

const flow = newLinkFlow();
const post = (path: string, callbackUrl?: string) =>
  POST(
    new Request(`http://books.test${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ csrfToken: "x", ...(callbackUrl !== undefined && { callbackUrl }) }),
    }) as never,
  );

beforeEach(() => {
  jar.clear();
  handled.length = 0;
  jar.set(LINK_COOKIE, linkProof("alice", flow)!);
});

describe("a link started in this browser", () => {
  it("is kept for the sign-in the Link button started", async () => {
    await post("/api/auth/signin/oidc", `http://books.test${linkedPath(flow)}`);
    expect(jar.has(LINK_COOKIE)).toBe(true);
    expect(handled).toEqual([`POST /api/auth/signin/oidc http://books.test${linkedPath(flow)}`]);
  });

  it("goes with any other sign-in started, with or without a place to come back to", async () => {
    await post("/api/auth/signin/oidc", "http://books.test/");
    expect(jar.has(LINK_COOKIE)).toBe(false);

    jar.set(LINK_COOKIE, linkProof("alice", flow)!);
    await post("/api/auth/signin/oidc");
    expect(jar.has(LINK_COOKIE)).toBe(false);

    jar.set(LINK_COOKIE, linkProof("alice", flow)!);
    await post("/api/auth/signin/oidc", `/account?linked=${newLinkFlow()}`);
    expect(jar.has(LINK_COOKIE)).toBe(false);

    jar.set(LINK_COOKIE, linkProof("alice", flow)!);
    await GET(new Request("http://books.test/api/auth/signin/oidc?callbackUrl=/") as never);
    expect(jar.has(LINK_COOKIE)).toBe(false);
  });

  it("goes when the proof isn't one", async () => {
    jar.set(LINK_COOKIE, "forged");
    await post("/api/auth/signin/oidc", linkedPath(flow));
    expect(jar.has(LINK_COOKIE)).toBe(false);
  });

  it("isn't touched by Auth.js's other addresses", async () => {
    await GET(new Request("http://books.test/api/auth/session") as never);
    await post("/api/auth/callback/oidc", "http://books.test/");
    expect(jar.has(LINK_COOKIE)).toBe(true);
  });
});
