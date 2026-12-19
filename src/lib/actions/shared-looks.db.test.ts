import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

/**
 * Shared looks against a real database: who sees a look shared with
 * friends or everyone, what a share stores, and that a look deleted or a
 * friend gone takes the share with it.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
  signOut: async () => {},
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, refresh: () => {} }));

const { shareLook, countLookWorn } = await import("@/lib/actions/shared-looks");
const { savePreferences } = await import("@/lib/actions/preferences");
const { sharedLooksFor, mySharedLooks } = await import("@/lib/shared-looks");

const harbour = { id: "own-abcd1234", name: "Harbour", page: "#0f1c24", card: "#162a35", text: "#e6eef2", accent: "#7cc4d8" };
const nights = { id: "look-aaaaaaaa", name: "Nights", theme: "own-abcd1234", prefs: { background: "stars" } };
const paper = { id: "look-bbbbbbbb", name: "Paper", theme: "sepia-light", prefs: { corners: "square" } };

let sharer: string;
let friend: string;
let stranger: string;

beforeEach(async () => {
  const stamp = `${Date.now()}-${Math.random()}`;
  const [a, b, c] = await Promise.all(
    ["sha", "fri", "str"].map((p) =>
      prisma.user.create({ data: { username: `${p}-${stamp}`, passwordHash: "x" } }),
    ),
  );
  sharer = a.id;
  friend = b.id;
  stranger = c.id;
  const [userAId, userBId] = [sharer, friend].sort();
  await prisma.friendship.create({ data: { userAId, userBId, requestedById: sharer, acceptedAt: new Date() } });
  currentUserId = sharer;
  await savePreferences({ ownThemes: [harbour], looks: [nights, paper] } as never);
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [sharer, friend, stranger] } } });
});

describe("sharing a look", () => {
  it("stores a copy with the own theme it wears", async () => {
    await shareLook(nights.id, "FRIENDS");
    const row = await prisma.sharedLook.findFirstOrThrow({ where: { userId: sharer } });
    expect(row).toMatchObject({ lookId: nights.id, name: "Nights", audience: "FRIENDS", copies: 0 });
    expect(row.look).toEqual({ name: "Nights", theme: "own-abcd1234", prefs: { background: "stars" }, ownThemes: [harbour] });
    expect(await mySharedLooks(sharer)).toEqual({ [nights.id]: "FRIENDS" });
  });

  it("shows friends' looks to friends, and everyone's to everyone, never one's own", async () => {
    await shareLook(nights.id, "FRIENDS");
    await shareLook(paper.id, "EVERYONE");
    expect((await sharedLooksFor(friend)).map((l) => [l.name, l.friend])).toEqual(
      expect.arrayContaining([
        ["Nights", true],
        ["Paper", true],
      ]),
    );
    expect((await sharedLooksFor(stranger)).map((l) => [l.name, l.friend])).toEqual([["Paper", false]]);
    expect(await sharedLooksFor(sharer)).toEqual([]);
    const seen = (await sharedLooksFor(friend)).find((l) => l.name === "Nights");
    expect(seen).toMatchObject({ theme: "own-abcd1234", ownThemes: [harbour], prefs: { background: "stars" } });
  });

  it("changes who sees it, stops, and only shares the reader's own looks", async () => {
    await shareLook(nights.id, "FRIENDS");
    await shareLook(nights.id, "EVERYONE");
    expect(await prisma.sharedLook.count({ where: { userId: sharer } })).toBe(1);
    expect((await sharedLooksFor(stranger)).map((l) => l.name)).toEqual(["Nights"]);
    await shareLook(nights.id, null);
    expect(await sharedLooksFor(stranger)).toEqual([]);

    await shareLook("look-zzzzzzzz", "EVERYONE");
    await shareLook(paper.id, "PRIVATE");
    await shareLook("not a look", "EVERYONE");
    currentUserId = friend;
    await shareLook(nights.id, "EVERYONE");
    expect(await prisma.sharedLook.count({ where: { userId: { in: [sharer, friend, stranger] } } })).toBe(0);
  });

  it("stops sharing a look the reader deletes", async () => {
    await shareLook(nights.id, "EVERYONE");
    await shareLook(paper.id, "EVERYONE");
    await savePreferences({ looks: [paper] } as never);
    expect((await prisma.sharedLook.findMany({ where: { userId: sharer } })).map((r) => r.name)).toEqual(["Paper"]);
  });

  it("stops showing a friends' look once they aren't friends", async () => {
    await shareLook(nights.id, "FRIENDS");
    await prisma.friendship.deleteMany({ where: { OR: [{ userAId: sharer }, { userBId: sharer }] } });
    expect(await sharedLooksFor(friend)).toEqual([]);
  });
});

describe("counting wears", () => {
  it("counts readers who can see it, never the sharer", async () => {
    await shareLook(nights.id, "FRIENDS");
    const { id } = await prisma.sharedLook.findFirstOrThrow({ where: { userId: sharer } });
    currentUserId = friend;
    await countLookWorn(id);
    currentUserId = stranger;
    await countLookWorn(id);
    currentUserId = sharer;
    await countLookWorn(id);
    expect((await prisma.sharedLook.findUniqueOrThrow({ where: { id } })).copies).toBe(1);
  });
});
