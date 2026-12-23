import bcrypt from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { dayKey } from "@/lib/dates";
import { serverTimeZone } from "@/lib/preferences";

/**
 * The API under /api/v1 against a real database: keys made and deleted on
 * the Account page (lib/actions/api-keys.ts), what a key may do
 * (lib/api-v1.ts), and each address's answer (docs/API.md).
 */

let session: { user: { id: string }; signedInAt?: number } | null = null;
vi.mock("@/auth", () => ({ auth: async () => session }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const { createApiKey, deleteApiKey } = await import("@/lib/actions/api-keys");
const { apiKeyLimiter, apiUseLimiter } = await import("@/lib/rate-limit");
const { MAX_API_KEYS } = await import("@/lib/api-keys");
const me = await import("@/app/api/v1/me/route");
const stats = await import("@/app/api/v1/stats/route");
const reading = await import("@/app/api/v1/reading/route");
const books = await import("@/app/api/v1/books/route");
const oneBook = await import("@/app/api/v1/books/[id]/route");
const progress = await import("@/app/api/v1/books/[id]/progress/route");

const PASSWORD = "correct horse battery";
const passwordHash = bcrypt.hashSync(PASSWORD, 4);
const made: string[] = [];
let userId: string;
let username: string;

beforeEach(async () => {
  const stamp = `${Date.now()}${Math.round(Math.random() * 1e6)}`;
  username = `api${stamp}`;
  const user = await prisma.user.create({ data: { username, passwordHash } });
  userId = user.id;
  made.push(userId);
  session = { user: { id: userId } };
  // Each test starts with no failures counted against the test's address.
  apiKeyLimiter.clear("api-key:ip:unknown");
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: made.splice(0) } } });
});

async function newKey(canWrite = false, name = "Homepage"): Promise<string> {
  const res = await createApiKey({ name, canWrite, password: PASSWORD });
  if (!res.made) throw new Error(res.error);
  return res.made.key;
}

function call(path: string, key: string | null, init: RequestInit = {}): Request {
  const headers = new Headers(init.headers);
  if (key) headers.set("authorization", `Bearer ${key}`);
  return new Request(`http://localhost${path}`, { ...init, headers });
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe("making and deleting keys", () => {
  it("asks for the password, keeps only a hash, and logs it", async () => {
    const wrong = await createApiKey({ name: "Homepage", canWrite: false, password: "nope" });
    expect(wrong.error).toBe("Current password is incorrect");
    const missing = await createApiKey({ name: "Homepage", canWrite: false, password: "" });
    expect(missing.error).toBe("Enter your password first.");
    const unnamed = await createApiKey({ name: "  ", canWrite: false, password: PASSWORD });
    expect(unnamed.error).toBe("Give the key a name");

    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const key = await newKey(true);
    const line = log.mock.calls.map((c) => String(c[0])).find((l) => l.includes('"api-key-created"'));
    log.mockRestore();
    expect(line).toContain('"method":"read and log reading"');
    expect(line).not.toContain(key);

    const rows = await prisma.apiKey.findMany({ where: { userId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "Homepage", start: key.slice(0, 7), canWrite: true });
    expect(JSON.stringify(rows)).not.toContain(key);
  });

  it("stops at the most keys an account can have", async () => {
    const { makeApiKey } = await import("@/lib/api-keys");
    const keys = await Promise.all(Array.from({ length: MAX_API_KEYS }, () => makeApiKey()));
    await prisma.apiKey.createMany({
      data: keys.map((k, i) => ({ userId, name: `k${i}`, start: k.start, hash: k.hash })),
    });
    const res = await createApiKey({ name: "One more", canWrite: false, password: PASSWORD });
    expect(res.error).toMatch(/can have 20 API keys/);
  });

  it("a deleted key stops working at once, and only its owner can delete it", async () => {
    const key = await newKey();
    const row = await prisma.apiKey.findFirstOrThrow({ where: { userId } });

    // Someone else's session can't delete it.
    const other = await prisma.user.create({ data: { username: `${username}x`, passwordHash } });
    made.push(other.id);
    session = { user: { id: other.id } };
    await deleteApiKey(row.id, PASSWORD);
    expect((await me.GET(call("/api/v1/me", key))).status).toBe(200);

    // Its owner's session alone isn't enough either: deleting asks for the
    // password, as making one does.
    session = { user: { id: userId } };
    expect(await deleteApiKey(row.id, "")).toEqual({ error: "Enter your password first." });
    expect((await me.GET(call("/api/v1/me", key))).status).toBe(200);
    expect(await deleteApiKey(row.id, PASSWORD)).toEqual({});
    const res = await me.GET(call("/api/v1/me", key));
    expect(res.status).toBe(401);
  });
});

describe("what a key may do", () => {
  it("needs a key, and turns away one that isn't the server's", async () => {
    const none = await me.GET(call("/api/v1/me", null));
    expect(none.status).toBe(401);
    expect((await none.json()).error).toMatch(/Authorization: Bearer/);

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const bad = await me.GET(call("/api/v1/me", `mr_${"x".repeat(43)}`));
    expect(bad.status).toBe(401);
    expect(warn.mock.calls.some((c) => String(c[0]).includes('"api-key-refused"'))).toBe(true);
    warn.mockRestore();
  });

  it("ignores the session cookie: only a key will do", async () => {
    const res = await me.GET(call("/api/v1/me", null, { headers: { cookie: "authjs.session-token=abc" } }));
    expect(res.status).toBe(401);
  });

  it("slows down an address after many wrong keys", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (let i = 0; i < 20; i++) await me.GET(call("/api/v1/me", "mr_wrong"));
    warn.mockRestore();
    const key = await newKey();
    const res = await me.GET(call("/api/v1/me", key));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("900");
  });

  it("limits how often one key can ask", async () => {
    const key = await newKey();
    const row = await prisma.apiKey.findFirstOrThrow({ where: { userId } });
    for (let i = 0; i < 120; i++) apiUseLimiter.hit(`api-use:${row.id}`);
    const res = await me.GET(call("/api/v1/me", key));
    expect(res.status).toBe(429);
    apiUseLimiter.clear(`api-use:${row.id}`);
  });

  it("says whose key it is, and notes when it was last used", async () => {
    const key = await newKey(false, "Home Assistant");
    const res = await me.GET(call("/api/v1/me", key));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ username, key: { name: "Home Assistant", canWrite: false } });
    // The note is written after the answer, without holding it up: wait
    // for it rather than for a set time, which a busy CI runner outlasted.
    let row = await prisma.apiKey.findFirstOrThrow({ where: { userId } });
    for (let i = 0; i < 40 && !row.lastUsedAt; i++) {
      await new Promise((r) => setTimeout(r, 50));
      row = await prisma.apiKey.findFirstOrThrow({ where: { userId } });
    }
    expect(row.lastUsedAt).not.toBeNull();
  });
});

describe("reading the library", () => {
  async function library() {
    const now = new Date();
    const year = now.getUTCFullYear();
    const started = new Date(Date.UTC(year, 0, 2));
    const [current, finished] = await Promise.all([
      prisma.book.create({
        data: {
          userId,
          title: "Middlemarch",
          authors: ["George Eliot"],
          status: "READING",
          pageCount: 800,
          currentPage: 200,
          dateStarted: started,
        },
      }),
      prisma.book.create({
        data: {
          userId,
          title: "Dune",
          authors: ["Frank Herbert"],
          status: "READ",
          pageCount: 600,
          currentPage: 600,
          rating: 9,
          dateStarted: started,
          dateFinished: started,
          createdAt: new Date(now.getTime() - 60_000),
        },
      }),
      prisma.book.create({ data: { userId, title: "Emma", authors: ["Jane Austen"], createdAt: new Date(now.getTime() - 120_000) } }),
      prisma.book.create({
        data: { userId, title: "Ulysses", authors: ["James Joyce"], status: "DNF", createdAt: new Date(now.getTime() - 180_000) },
      }),
    ]);
    // 200 pages of Middlemarch read today: page 0 when it started, then 200.
    await prisma.progressEntry.createMany({
      data: [
        { bookId: current.id, page: 0, date: started },
        { bookId: current.id, page: 200, date: now, minutes: 45 },
      ],
    });
    await prisma.readingGoal.create({ data: { userId, year, target: 4, unit: "BOOKS" } });
    return { current, finished, year };
  }

  it("gives the dashboard numbers, counted as the Stats page counts them", async () => {
    const { year } = await library();
    const key = await newKey();
    const res = await stats.GET(call("/api/v1/stats", key));
    expect(res.status).toBe(200);
    const body = await res.json();
    const today = dayKey(new Date(), serverTimeZone());
    expect(body.today).toEqual({ day: today, pages: 200, minutes: 45, read: true });
    expect(body.streak.current).toBe(1);
    expect(body.library).toEqual({ books: 4, wantToRead: 1, reading: 1, read: 1, stopped: 1 });
    expect(body.year).toMatchObject({ year, books: 1, goal: { target: 4, unit: "books", done: 1, percent: 25 } });
    expect(typeof body.year.goal.pace).toBe("string");
    expect(typeof body.year.goal.paceText).toBe("string");
    expect(body.month.month).toBe(today.slice(0, 7));
  });

  it("lists the books being read, with how far along each is", async () => {
    const { current } = await library();
    const key = await newKey();
    const body = await (await reading.GET(call("/api/v1/reading", key))).json();
    expect(body.books).toHaveLength(1);
    expect(body.books[0]).toMatchObject({
      id: current.id,
      title: "Middlemarch",
      authors: ["George Eliot"],
      status: "reading",
      format: "physical",
      pageCount: 800,
      currentPage: 200,
      percent: 25,
      progress: "200 of 800 · 25%",
      lastRead: dayKey(new Date(), serverTimeZone()),
    });
  });

  it("pages through the library, newest first, by status", async () => {
    await library();
    const key = await newKey();
    const all = await (await books.GET(call("/api/v1/books?limit=2", key))).json();
    expect(all.total).toBe(4);
    expect(all.books.map((b: { title: string }) => b.title)).toEqual(["Middlemarch", "Dune"]);
    const next = await (await books.GET(call("/api/v1/books?limit=2&offset=2", key))).json();
    expect(next.books.map((b: { title: string }) => b.title)).toEqual(["Emma", "Ulysses"]);

    const read = await (await books.GET(call("/api/v1/books?status=read", key))).json();
    expect(read.total).toBe(1);
    expect(read.books[0]).toMatchObject({ title: "Dune", status: "read", percent: 100, rating: 4.5 });

    expect((await books.GET(call("/api/v1/books?status=finished", key))).status).toBe(400);
    expect((await books.GET(call("/api/v1/books?limit=500", key))).status).toBe(400);
    expect((await books.GET(call("/api/v1/books?offset=-1", key))).status).toBe(400);
  });

  it("gives one book, and nobody else's", async () => {
    const { finished } = await library();
    const key = await newKey();
    const res = await oneBook.GET(call(`/api/v1/books/${finished.id}`, key), params(finished.id));
    expect((await res.json()).book).toMatchObject({ title: "Dune", started: expect.any(String) });

    const other = await prisma.user.create({ data: { username: `${username}o`, passwordHash } });
    made.push(other.id);
    const theirs = await prisma.book.create({ data: { userId: other.id, title: "Private", authors: [] } });
    const refused = await oneBook.GET(call(`/api/v1/books/${theirs.id}`, key), params(theirs.id));
    expect(refused.status).toBe(404);
  });
});

describe("logging reading", () => {
  async function readingBook() {
    return prisma.book.create({
      data: { userId, title: "Middlemarch", authors: [], status: "READING", pageCount: 800, dateStarted: new Date(Date.UTC(2026, 0, 2)) },
    });
  }
  const post = (id: string, key: string | null, body: unknown, type = "application/json") =>
    progress.POST(
      call(`/api/v1/books/${id}/progress`, key, {
        method: "POST",
        headers: { "content-type": type },
        body: JSON.stringify(body),
      }),
      params(id),
    );

  it("needs a key that can log reading", async () => {
    const book = await readingBook();
    const res = await post(book.id, await newKey(false), { page: 10 });
    expect(res.status).toBe(403);
    expect((await res.json()).error).toMatch(/can only read/);
  });

  it("logs a page or a percent, with the time it took", async () => {
    const book = await readingBook();
    const key = await newKey(true);
    const first = await post(book.id, key, { page: 120, minutes: 30 });
    expect(first.status).toBe(200);
    const body = await first.json();
    expect(body.message).toMatch(/page 120/i);
    expect(body.book).toMatchObject({ currentPage: 120, percent: 15 });

    const second = await (await post(book.id, key, { percent: 50 })).json();
    expect(second.book.currentPage).toBe(400);
    const entries = await prisma.progressEntry.findMany({ where: { bookId: book.id }, orderBy: { page: "asc" } });
    expect(entries.map((e) => [e.page, e.minutes])).toEqual([
      [0, null],
      [120, 30],
      [400, null],
    ]);
  });

  it("says why it can't log", async () => {
    const book = await readingBook();
    const key = await newKey(true);
    expect((await post(book.id, key, { page: 9000 })).status).toBe(400);
    expect((await post(book.id, key, {})).status).toBe(400);
    expect((await post(book.id, key, { page: 1, percent: 2 })).status).toBe(400);
    expect((await post(book.id, key, { page: 10 }, "text/plain")).status).toBe(415);
    expect((await post("no-such-book", key, { page: 10 })).status).toBe(404);

    const wanted = await prisma.book.create({ data: { userId, title: "Emma", authors: [] } });
    const res = await post(wanted.id, key, { page: 10 });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/Currently Reading/);
  });
});
