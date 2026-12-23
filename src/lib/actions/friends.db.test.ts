import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { friendPair } from "@/lib/friends-rules";
import { DEFAULT_SHARING } from "@/lib/sharing";

/**
 * Friends: one row per pair however it came about, a request is a yes only
 * from the one who was asked, a crossing request is a yes, removing works
 * from either side, invite links are the inviter's own and work once, and
 * the sharing switches keep what they don't change.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
  signOut: async () => {},
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const actions = await import("@/lib/actions/friends");
const { friendsOf, friendRequests, friendsBadge, usableInvite } = await import("@/lib/friends");

const areFriends = async (a: string, b: string) => (await friendsOf(a)).some((f) => f.id === b);

let ann: { id: string; username: string };
let bob: { id: string; username: string };
let cat: { id: string; username: string };

function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

const as = (user: { id: string }) => {
  currentUserId = user.id;
};
const ask = (username: string) => actions.sendFriendRequest({}, form({ username }));

beforeEach(async () => {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  [ann, bob, cat] = await Promise.all(
    ["ann", "bob", "cat"].map((n) =>
      prisma.user.create({ data: { username: `${n}-${stamp}`, passwordHash: "x" }, select: { id: true, username: true } }),
    ),
  );
  as(ann);
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [ann.id, bob.id, cat.id] } } });
});

describe("friend requests", () => {
  it("asks by username, any case, and waits for a yes from the one asked", async () => {
    expect(await ask(` ${bob.username.toUpperCase()} `)).toEqual({ success: true });
    expect(await areFriends(ann.id, bob.id)).toBe(false);
    expect((await friendRequests(ann.id)).outgoing.map((r) => r.username)).toEqual([bob.username]);
    expect((await friendRequests(bob.id)).incoming.map((r) => r.username)).toEqual([ann.username]);
    expect(await friendsBadge(bob.id)).toEqual({ show: true, waiting: 1 });
    expect(await friendsBadge(ann.id)).toEqual({ show: true, waiting: 0 });

    const [request] = (await friendRequests(bob.id)).incoming;
    // The one who asked can't say yes for the other.
    await actions.acceptFriendRequest(request.id);
    expect(await areFriends(ann.id, bob.id)).toBe(false);

    as(bob);
    await actions.acceptFriendRequest(request.id);
    expect(await areFriends(ann.id, bob.id)).toBe(true);
    expect((await friendsOf(bob.id)).map((f) => f.username)).toEqual([ann.username]);
  });

  it("refuses no one, oneself, a second request and a request to a friend", async () => {
    expect((await ask("no-such-reader-here")).error).toMatch(/No one is called/);
    expect((await ask(ann.username)).error).toBe("That’s you.");
    await ask(bob.username);
    expect((await ask(bob.username)).error).toMatch(/asked .* already/);
    await prisma.friendship.updateMany({ where: friendPair(ann.id, bob.id), data: { acceptedAt: new Date() } });
    expect((await ask(bob.username)).error).toMatch(/already friends/);
    expect(await prisma.friendship.count({ where: friendPair(ann.id, bob.id) })).toBe(1);
  });

  it("makes a request crossing one the other way a yes", async () => {
    await ask(bob.username);
    as(bob);
    expect(await ask(ann.username)).toEqual({ success: true });
    expect(await areFriends(ann.id, bob.id)).toBe(true);
    expect(await prisma.friendship.count({ where: friendPair(ann.id, bob.id) })).toBe(1);
  });

  it("lets either side say no, take a request back or stop being friends", async () => {
    await ask(bob.username);
    const [request] = (await friendRequests(ann.id)).outgoing;
    // Someone outside the pair can't touch it.
    as(cat);
    await actions.removeFriendship(request.id);
    expect(await prisma.friendship.count({ where: { id: request.id } })).toBe(1);

    as(bob);
    await actions.removeFriendship(request.id);
    expect(await prisma.friendship.count({ where: { id: request.id } })).toBe(0);

    as(ann);
    await ask(bob.username);
    as(bob);
    await ask(ann.username);
    expect(await areFriends(ann.id, bob.id)).toBe(true);
    await actions.removeFriend(ann.id);
    expect(await areFriends(ann.id, bob.id)).toBe(false);
    expect(await friendsBadge(bob.id)).toEqual({ show: false, waiting: 0 });
  });

  it("goes when either account does", async () => {
    await ask(bob.username);
    await prisma.user.delete({ where: { id: bob.id } });
    expect(await prisma.friendship.count({ where: { OR: [{ userAId: ann.id }, { userBId: ann.id }] } })).toBe(0);
    bob = await prisma.user.create({ data: { username: `${bob.username}-2`, passwordHash: "x" }, select: { id: true, username: true } });
  });
});

describe("invite links", () => {
  it("makes a link only its inviter can cancel", async () => {
    const { token } = await actions.createInvite();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await usableInvite(token))?.inviter).toBe(ann.username);

    as(bob);
    await actions.cancelInvite(token!);
    expect(await usableInvite(token)).not.toBeNull();
    as(ann);
    await actions.cancelInvite(token!);
    expect(await usableInvite(token)).toBeNull();
  });

  it("stops at ten unused links, and an expired one neither works nor counts", async () => {
    for (let i = 0; i < 10; i++) expect((await actions.createInvite()).token).toBeTruthy();
    expect((await actions.createInvite()).error).toMatch(/10 unused invite links/);
    const one = await prisma.invite.findFirstOrThrow({ where: { userId: ann.id } });
    await prisma.invite.update({ where: { id: one.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await usableInvite(one.id)).toBeNull();
    expect((await actions.createInvite()).token).toBeTruthy();
  });

  it("is turned off by DISABLE_INVITES", async () => {
    const { token } = await actions.createInvite();
    process.env.DISABLE_INVITES = "true";
    try {
      expect(await usableInvite(token)).toBeNull();
      expect((await actions.createInvite()).error).toMatch(/turned off/);
    } finally {
      delete process.env.DISABLE_INVITES;
    }
  });

  it("makes a signed-in reader who opens one a friend, once", async () => {
    const { token } = await actions.createInvite();
    expect((await actions.acceptInvite(token!)).error).toMatch(/your own invite link/);
    as(bob);
    expect(await actions.acceptInvite(token!)).toEqual({});
    expect(await areFriends(ann.id, bob.id)).toBe(true);
    as(cat);
    expect((await actions.acceptInvite(token!)).error).toMatch(/used, cancelled or has expired/);
  });

  it("works once when two readers open the same link at the same moment", async () => {
    const { token } = await actions.createInvite();
    // Each call reads its session as it starts, so the two run as bob and
    // cat side by side.
    as(bob);
    const byBob = actions.acceptInvite(token!);
    as(cat);
    const byCat = actions.acceptInvite(token!);
    const answers = await Promise.all([byBob, byCat]);

    const friends = (await friendsOf(ann.id)).map((f) => f.username);
    expect(friends).toHaveLength(1);
    expect(answers.filter((a) => !a.error)).toHaveLength(1);
    expect(answers.filter((a) => a.error).map((a) => a.error)).toEqual([
      expect.stringMatching(/used, cancelled or has expired/),
    ]);
    expect(await usableInvite(token)).toBeNull();
    // Whoever lost the race asked nothing of ann either.
    expect(await prisma.friendship.count({ where: { OR: [{ userAId: ann.id }, { userBId: ann.id }] } })).toBe(1);
  });

  it("leaves the link unused when the two are friends already", async () => {
    await ask(bob.username);
    as(bob);
    await ask(ann.username);
    as(ann);
    const { token } = await actions.createInvite();
    as(bob);
    expect((await actions.acceptInvite(token!)).error).toMatch(/already friends/);
    expect(await usableInvite(token)).not.toBeNull();
  });
});

describe("what friends can see", () => {
  it("turns one switch at a time and ignores what isn't a switch", async () => {
    await actions.setSharing("reading", false);
    const after = (await prisma.user.findUniqueOrThrow({ where: { id: ann.id } })).sharing;
    expect(after).toEqual({ ...DEFAULT_SHARING, reading: false });
    // @ts-expect-error: not a switch
    await actions.setSharing("passwordHash", true);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: ann.id } })).sharing).toEqual(after);
    expect((await friendsOf(bob.id)).length).toBe(0);
  });

  it("keeps every switch turned at the same moment", async () => {
    // Two tabs, or a phone and a computer: neither may put back what the
    // other just stopped sharing.
    for (let i = 0; i < 5; i++) {
      await prisma.user.update({
        where: { id: ann.id },
        data: { sharing: { reading: true, library: true, ratings: true, reviews: true, year: true } },
      });
      await Promise.all([
        actions.setSharing("reading", false),
        actions.setSharing("library", false),
        actions.setSharing("ratings", false),
        actions.setSharing("reviews", false),
        actions.setSharing("year", false),
      ]);
      expect((await prisma.user.findUniqueOrThrow({ where: { id: ann.id } })).sharing).toEqual({
        reading: false,
        library: false,
        ratings: false,
        reviews: false,
        year: false,
      });
    }
  });
});
