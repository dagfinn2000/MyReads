import { beforeEach, describe, expect, it, vi } from "vitest";
import { DATABASE_UNAVAILABLE } from "@/lib/save-failure";

/**
 * A request that comes back without a session is either signed out or was
 * signed in while the database couldn't check it. Only the second may say
 * "the database isn't answering"; the first must stay a plain sign-out.
 */

const state = vi.hoisted(() => ({
  session: null as { user: { id: string } } | null,
  cookies: [] as { name: string }[],
  databaseUp: true,
  queries: 0,
}));

vi.mock("@/auth", () => ({ auth: async () => state.session }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => state.cookies }) }));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    $queryRaw: async () => {
      state.queries++;
      if (!state.databaseUp) throw new Error("connect ECONNREFUSED 127.0.0.1:5432");
      return [{ "?column?": 1 }];
    },
  },
}));

const { authOrUnavailable, noSessionResponse, sessionLostToDatabase } = await import("@/lib/database-health");

beforeEach(() => {
  state.session = null;
  state.cookies = [];
  state.databaseUp = true;
  state.queries = 0;
});

describe("authOrUnavailable", () => {
  it("answers a live session without asking the database", async () => {
    state.session = { user: { id: "u1" } };
    state.databaseUp = false;
    expect(await authOrUnavailable()).toEqual({ user: { id: "u1" } });
    expect(state.queries).toBe(0);
  });

  it("leaves a signed-out visitor signed out, without asking the database", async () => {
    state.databaseUp = false;
    expect(await authOrUnavailable()).toBeNull();
    expect(state.queries).toBe(0);
  });

  it("leaves a session that ended (signed out elsewhere) ended while the database answers", async () => {
    state.cookies = [{ name: "authjs.session-token" }];
    expect(await authOrUnavailable()).toBeNull();
    expect(state.queries).toBe(1);
  });

  it("throws the database error for a session the database couldn't check", async () => {
    state.cookies = [{ name: "__Secure-authjs.session-token.0" }, { name: "__Secure-authjs.session-token.1" }];
    state.databaseUp = false;
    await expect(authOrUnavailable()).rejects.toMatchObject({ digest: DATABASE_UNAVAILABLE });
    // Its name on https now (lib/session-cookie.ts).
    state.cookies = [{ name: "__Host-authjs.session-token" }];
    await expect(authOrUnavailable()).rejects.toMatchObject({ digest: DATABASE_UNAVAILABLE });
  });

  it("isn't fooled by other cookies", async () => {
    state.cookies = [{ name: "authjs.csrf-token" }, { name: "authjs.callback-url" }, { name: "myreads-theme" }];
    state.databaseUp = false;
    expect(await sessionLostToDatabase()).toBe(false);
    expect(state.queries).toBe(0);
  });
});

describe("noSessionResponse", () => {
  it("is a plain 401 for a visitor who isn't signed in", async () => {
    const res = await noSessionResponse();
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Unauthorized" });
  });

  it("is a 503 to try again later when the database is what's missing", async () => {
    state.cookies = [{ name: "authjs.session-token" }];
    state.databaseUp = false;
    const res = await noSessionResponse();
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBe("30");
    expect((await res.json()).error).toMatch(/can.t reach its database/);
  });
});
