import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { friendPair } from "@/lib/friends-rules";
import { prisma } from "@/lib/prisma";

/**
 * Lists with a cap, filled by requests sent all at once. Each action
 * counted first and added after, so a burst each saw room: 10 invites
 * became 70, 50 saved views 87, 20 friend requests 29. Counted and added
 * under a lock on the reader's list (lib/list-lock.ts), the cap holds.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId, name: "t" } } : null),
  signOut: async () => {},
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
}));

const { saveView } = await import("@/lib/actions/saved-views");
const { sendFriendRequest, createInvite } = await import("@/lib/actions/friends");
const { createSmartShelf } = await import("@/lib/actions/smart-shelves");
const { createApiKey } = await import("@/lib/actions/api-keys");
const { askToBorrow } = await import("@/lib/actions/borrowing");
const { addToUpNext } = await import("@/lib/actions/up-next");
const { savePushDevice } = await import("@/lib/push-devices");
const { MAX_SAVED_VIEWS } = await import("@/lib/saved-views");
const { INVITE_MAX, PENDING_REQUESTS_MAX } = await import("@/lib/friends-rules");
const { MAX_SMART_SHELVES } = await import("@/lib/smart-shelves");
const { MAX_API_KEYS } = await import("@/lib/api-keys");
const { BORROW_ASKS_MAX } = await import("@/lib/friend-loans");
const { UP_NEXT_MAX } = await import("@/lib/page-limits");
const { MAX_PUSH_DEVICES } = await import("@/lib/reminders");

const PASSWORD = "a long enough password for this";
const passwordHash = bcrypt.hashSync(PASSWORD, 4);

let stamp: string;
let me: { id: string; username: string };
const made: string[] = [];

async function user(name: string) {
  const u = await prisma.user.create({
    data: { username: `cap${name}-${stamp}`, passwordHash, sharing: { library: true } },
    select: { id: true, username: true },
  });
  made.push(u.id);
  return u;
}

/** `n` copies of `run`, all sent before any answers. */
const atOnce = <T>(n: number, run: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => run(i)));

beforeEach(async () => {
  stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  me = await user("me");
  currentUserId = me.id;
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: made.splice(0) } } });
});

describe("a burst of adds stops at the cap", () => {
  it("saved views", async () => {
    await prisma.savedView.createMany({
      data: Array.from({ length: MAX_SAVED_VIEWS - 5 }, (_, i) => ({ userId: me.id, name: `v${i}`, query: "" })),
    });
    const answers = await atOnce(20, (i) => saveView(`new ${i}`, "shelf=READING"));
    expect(answers.filter((a) => a.id)).toHaveLength(5);
    expect(await prisma.savedView.count({ where: { userId: me.id } })).toBe(MAX_SAVED_VIEWS);
  });

  it("friend requests", async () => {
    const others = await Promise.all(Array.from({ length: PENDING_REQUESTS_MAX + 10 }, (_, i) => user(`o${i}`)));
    const form = (username: string) => {
      const f = new FormData();
      f.set("username", username);
      return f;
    };
    const answers = await atOnce(others.length, (i) => sendFriendRequest({}, form(others[i].username)));
    expect(answers.filter((a) => a.success)).toHaveLength(PENDING_REQUESTS_MAX);
    expect(await prisma.friendship.count({ where: { requestedById: me.id } })).toBe(PENDING_REQUESTS_MAX);
  });

  it("invite links", async () => {
    const answers = await atOnce(INVITE_MAX * 4, () => createInvite());
    expect(answers.filter((a) => a.token)).toHaveLength(INVITE_MAX);
    expect(await prisma.invite.count({ where: { userId: me.id } })).toBe(INVITE_MAX);
  });

  it("smart shelves", async () => {
    await prisma.smartShelf.createMany({
      data: Array.from({ length: MAX_SMART_SHELVES - 3 }, (_, i) => ({ userId: me.id, name: `s${i}`, rules: "tag=a" })),
    });
    const answers = await atOnce(12, (i) => createSmartShelf(`new ${i}`, "tag=sci-fi"));
    expect(answers.filter((a) => "id" in a && a.id)).toHaveLength(3);
    expect(await prisma.smartShelf.count({ where: { userId: me.id } })).toBe(MAX_SMART_SHELVES);
  });

  it("API keys", async () => {
    await prisma.apiKey.createMany({
      data: Array.from({ length: MAX_API_KEYS - 2 }, (_, i) => ({
        userId: me.id,
        name: `k${i}`,
        start: `s${i}`,
        hash: crypto.randomBytes(32).toString("hex"),
      })),
    });
    const answers = await atOnce(8, (i) => createApiKey({ name: `new ${i}`, canWrite: false, password: PASSWORD }));
    expect(answers.filter((a) => a.made)).toHaveLength(2);
    expect(await prisma.apiKey.count({ where: { userId: me.id } })).toBe(MAX_API_KEYS);
  });

  it("asks to borrow", async () => {
    const friend = await user("friend");
    await prisma.friendship.create({
      data: { ...friendPair(me.id, friend.id), requestedById: me.id, acceptedAt: new Date() },
    });
    await prisma.book.createMany({
      data: Array.from({ length: BORROW_ASKS_MAX + 10 }, (_, i) => ({
        userId: friend.id,
        title: `Book ${i}`,
        authors: ["A"],
        ownership: "OWNED" as const,
      })),
    });
    const books = await prisma.book.findMany({ where: { userId: friend.id }, select: { id: true } });
    const answers = await atOnce(books.length, (i) => askToBorrow(friend.username, books[i].id));
    expect(answers.filter((a) => !a.error)).toHaveLength(BORROW_ASKS_MAX);
    expect(await prisma.borrowRequest.count({ where: { requesterId: me.id } })).toBe(BORROW_ASKS_MAX);
  });

  it("Up next, each book in a place of its own", async () => {
    await prisma.book.createMany({
      data: Array.from({ length: UP_NEXT_MAX + 5 }, (_, i) => ({
        userId: me.id,
        title: `Book ${i}`,
        authors: ["A"],
        status: "WANT_TO_READ" as const,
        upNextRank: i < UP_NEXT_MAX - 5 ? i + 1 : null,
      })),
    });
    const off = await prisma.book.findMany({ where: { userId: me.id, upNextRank: null }, select: { id: true } });
    const answers = await atOnce(off.length, (i) => addToUpNext(off[i].id));
    expect(answers.filter((a) => !a.error)).toHaveLength(5);
    const ranks = await prisma.book.findMany({
      where: { userId: me.id, upNextRank: { not: null } },
      select: { upNextRank: true },
    });
    expect(ranks).toHaveLength(UP_NEXT_MAX);
    expect(new Set(ranks.map((r) => r.upNextRank)).size).toBe(UP_NEXT_MAX);
  });

  it("browsers taking reminders", async () => {
    const subscription = () => {
      const ecdh = crypto.createECDH("prime256v1");
      ecdh.generateKeys();
      return {
        endpoint: `https://203.0.113.7/push/${crypto.randomUUID()}`,
        keys: {
          p256dh: ecdh.getPublicKey().toString("base64url"),
          auth: crypto.randomBytes(16).toString("base64url"),
        },
      };
    };
    const answers = await atOnce(MAX_PUSH_DEVICES + 6, () => savePushDevice(me.id, subscription(), "Firefox"));
    expect(answers.filter((a) => !a.error)).toHaveLength(MAX_PUSH_DEVICES);
    expect(await prisma.pushDevice.count({ where: { userId: me.id } })).toBe(MAX_PUSH_DEVICES);
  });
});
