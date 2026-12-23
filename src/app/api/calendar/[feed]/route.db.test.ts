import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookOwnership, ReadingStatus } from "@/lib/enums";
import { prisma } from "@/lib/prisma";

/**
 * The reading calendar: a link made from Plan ahead, read by a calendar app
 * with no session. Only the key in the address says whose it is, so a
 * wrong one, an old one or one turned off finds nothing, and a right one
 * finds only its own reader's days.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
  signOut: async () => {},
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { GET } = await import("@/app/api/calendar/[feed]/route");
const { makeCalendarLink, setCalendarPlan, turnOffCalendarLink } = await import("@/lib/actions/calendar-feed");

let userId: string;
let otherId: string;

const get = (path: string, ip = "203.0.113.9") => {
  const feed = path.split("/").pop()!;
  return GET(
    new NextRequest(`http://books.test${path}`, { headers: { "x-forwarded-for": ip } }),
    { params: Promise.resolve({ feed }) },
  );
};

const book = (owner: string, title: string, extra: Record<string, unknown> = {}) =>
  prisma.book.create({
    data: { userId: owner, title, searchText: title.toLowerCase(), ...extra },
  });

const PASSWORD = "quiet harbour lantern dusk 77";
const passwordHash = bcrypt.hashSync(PASSWORD, 4);

/** A new link's path, made with the password as the page asks for it. */
const link = async () => {
  const made = await makeCalendarLink(PASSWORD);
  if (!made.path) throw new Error(made.error);
  return made.path;
};

beforeEach(async () => {
  const stamp = `${Date.now()}-${Math.random()}`;
  const prefs = { timeZone: "UTC", planPace: 50 };
  const [a, b] = await Promise.all([
    prisma.user.create({ data: { username: `cal-${stamp}`, passwordHash, preferences: prefs } }),
    prisma.user.create({ data: { username: `cal-other-${stamp}`, passwordHash, preferences: prefs } }),
  ]);
  userId = a.id;
  otherId = b.id;
  currentUserId = userId;
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
});

describe("the reading calendar", () => {
  it("holds Finish by days, books due back, books lent out and the plan", async () => {
    await book(userId, "Emma, Again", {
      status: ReadingStatus.READING,
      pageCount: 200,
      currentPage: 100,
      finishBy: new Date("2099-01-10T00:00:00Z"),
    });
    await book(userId, "Library Book", {
      status: ReadingStatus.WANT_TO_READ,
      ownership: BookOwnership.BORROWED,
      borrowedFrom: "the library",
      finishBy: new Date("2099-02-01T00:00:00Z"),
      pageCount: 50,
      upNextRank: 1,
    });
    const lent = await book(userId, "Dune", { status: ReadingStatus.READ });
    await prisma.loan.create({ data: { bookId: lent.id, borrower: "Anna", dueAt: new Date("2099-03-01T00:00:00Z") } });
    await prisma.loan.create({ data: { bookId: lent.id, borrower: "Old", returnedAt: new Date(), dueAt: new Date("2099-03-02T00:00:00Z") } });
    await book(otherId, "Not Mine", { status: ReadingStatus.READING, finishBy: new Date("2099-01-05T00:00:00Z") });

    const path = await link();
    expect(path).toMatch(/^\/api\/calendar\/cal_[A-Za-z0-9_-]{43}\.ics$/);
    const res = await get(path);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    const text = await res.text();
    expect(text).toContain("SUMMARY:Finish Emma\\, Again");
    expect(text).toContain("DTSTART;VALUE=DATE:20990110");
    expect(text).toContain("SUMMARY:Return Library Book to the library");
    expect(text).toContain("SUMMARY:Dune due back from Anna");
    expect(text).not.toContain("Old");
    expect(text).not.toContain("Not Mine");
    // The plan: 100 pages left, then 50, at 50 a day.
    expect(text).toContain("SUMMARY:Reading Emma\\, Again");
    expect(text).toContain("SUMMARY:Reading Library Book");
    expect(text).toMatch(/URL:http:\/\/books\.test\/books\/\w+/);

    const feed = await prisma.calendarFeed.findUniqueOrThrow({ where: { userId } });
    expect(feed.lastUsedAt).not.toBeNull();
  });

  it("leaves the plan out when asked", async () => {
    await book(userId, "Emma", { status: ReadingStatus.READING, pageCount: 200, finishBy: new Date("2099-01-10T00:00:00Z") });
    const path = await link();
    await setCalendarPlan(false);
    const text = await (await get(path)).text();
    expect(text).toContain("SUMMARY:Finish Emma");
    expect(text).not.toContain("SUMMARY:Reading Emma");
  });

  it("stops the old link when a new one is made, and every link when turned off", async () => {
    const first = { path: await link() };
    const second = { path: await link() };
    expect(second.path).not.toBe(first.path);
    expect((await get(first.path, "203.0.113.20")).status).toBe(404);
    expect((await get(second.path, "203.0.113.20")).status).toBe(200);
    expect(await prisma.calendarFeed.count({ where: { userId } })).toBe(1);

    await turnOffCalendarLink();
    expect((await get(second.path, "203.0.113.20")).status).toBe(404);
    expect(await prisma.calendarFeed.count({ where: { userId } })).toBe(0);
  });

  it("finds nothing for a key that isn't one", async () => {
    const res = await get("/api/calendar/cal_nope.ics", "203.0.113.30");
    expect(res.status).toBe(404);
    expect(await res.text()).toContain("no longer works");
  });

  it("needs a signed-in reader to make a link", async () => {
    currentUserId = null;
    await expect(makeCalendarLink(PASSWORD)).rejects.toThrow();
  });

  it("is made only with the password: a session alone can't make one", async () => {
    expect(await makeCalendarLink("")).toEqual({ error: "Enter your password first." });
    expect(await makeCalendarLink("not the password at all")).toEqual({ error: "Current password is incorrect" });
    expect(await prisma.calendarFeed.count({ where: { userId } })).toBe(0);
  });
});
