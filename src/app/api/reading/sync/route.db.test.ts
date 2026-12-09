import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { ReadingStatus } from "@/lib/enums";

/**
 * POST /api/reading/sync, the door reading saved offline comes back
 * through (lib/outbox.ts sends, lib/reading-sync.ts writes). Before any
 * of it is written: a session is needed, the body must say it's JSON (a
 * form on another site can't send that without asking first), and a body
 * too big to be an outbox is refused without being read whole.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
  signOut: async () => undefined,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const { POST } = await import("@/app/api/reading/sync/route");

let userId: string;
let bookId: string;

function send(body: BodyInit | null, contentType = "application/json") {
  return POST(
    new Request("http://localhost/api/reading/sync", {
      method: "POST",
      headers: contentType ? { "content-type": contentType } : {},
      body,
    }),
  );
}

const logItem = (id: string, page: number) => ({
  kind: "log",
  id,
  bookId,
  page,
  day: new Date().toISOString().slice(0, 10),
  at: Date.now() - 60_000,
});

beforeEach(async () => {
  const user = await prisma.user.create({
    data: { username: `syncroute-${Date.now()}-${Math.random()}`, passwordHash: "x" },
  });
  userId = user.id;
  currentUserId = userId;
  const book = await prisma.book.create({
    data: {
      userId,
      title: "Middlemarch",
      searchText: "middlemarch",
      pageCount: 800,
      status: ReadingStatus.READING,
      dateStarted: new Date(Date.now() - 7 * 86_400_000),
    },
  });
  bookId = book.id;
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: userId } });
});

describe("POST /api/reading/sync", () => {
  it("writes what the outbox sends, once however often it's sent", async () => {
    const body = JSON.stringify({ items: [logItem("route-test-id-0000000001", 120)] });
    const first = await send(body);
    expect(first.status).toBe(200);
    expect(first.headers.get("cache-control")).toBe("no-store");
    expect((await first.json()).results).toMatchObject([{ id: "route-test-id-0000000001", ok: true }]);

    const again = await send(body);
    expect((await again.json()).results).toMatchObject([{ ok: true }]);
    // (Besides the page-0 mark a first log puts at the day the book was started.)
    expect(await prisma.progressEntry.findMany({ where: { bookId, page: { gt: 0 } }, select: { page: true, clientId: true } }))
      .toEqual([{ page: 120, clientId: "route-test-id-0000000001" }]);
  });

  it("needs a session", async () => {
    currentUserId = null;
    const res = await send(JSON.stringify({ items: [logItem("route-test-id-0000000002", 50)] }));
    expect(res.status).toBe(401);
    expect(await prisma.progressEntry.count({ where: { bookId } })).toBe(0);
  });

  it("takes JSON only, so a form on another site can't post reading here", async () => {
    const body = JSON.stringify({ items: [logItem("route-test-id-0000000003", 50)] });
    for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data; boundary=x", ""]) {
      expect((await send(body, type)).status).toBe(415);
    }
    expect(await prisma.progressEntry.count({ where: { bookId } })).toBe(0);
  });

  it("refuses a body too big to be an outbox, and one that isn't JSON", async () => {
    expect((await send("x".repeat(100_001))).status).toBe(413);
    // Many-byte characters count toward the same ceiling.
    expect((await send("ø".repeat(150_001))).status).toBe(413);
    expect((await send("{not json")).status).toBe(400);
  });

  it("answers 400 for JSON that isn't a list of items", async () => {
    for (const body of ["{}", "[]", '{"items":"no"}', "null"]) {
      const res = await send(body);
      expect(res.status).toBe(400);
      expect(await res.json()).toHaveProperty("error");
    }
  });

  it("won't write to another reader's book", async () => {
    const other = await prisma.user.create({
      data: { username: `syncroute-o-${Date.now()}-${Math.random()}`, passwordHash: "x" },
    });
    try {
      currentUserId = other.id;
      const res = await send(JSON.stringify({ items: [logItem("route-test-id-0000000004", 300)] }));
      expect(res.status).toBe(200);
      expect((await res.json()).results).toMatchObject([{ ok: false }]);
      expect(await prisma.progressEntry.count({ where: { bookId } })).toBe(0);
    } finally {
      await prisma.user.delete({ where: { id: other.id } });
    }
  });
});
