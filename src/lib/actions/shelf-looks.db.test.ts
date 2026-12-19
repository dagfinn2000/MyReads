import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import JSZip from "jszip";
import { prisma } from "@/lib/prisma";

/**
 * A shelf's emoji and colour (lib/shelf-look.ts) against a real database:
 * made with a new shelf of either kind, changed later, kept apart from
 * other readers' shelves, carried through a merge, shown to a friend, and
 * through a backup and back.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId, name: "t" } } : null),
  signOut: async () => {},
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));

const { createShelf, renameShelf, saveShelfLook } = await import("@/lib/actions/shelves");
const { createSmartShelf, startSmartShelfDraft } = await import("@/lib/actions/smart-shelves");
const { GET: exportRoute } = await import("@/app/api/export/route");
const { importLibrary } = await import("@/lib/import");

let userId: string;
let otherUserId: string;

beforeEach(async () => {
  const stamp = `${Date.now()}-${Math.random()}`;
  const [a, b] = await Promise.all([
    prisma.user.create({ data: { username: `sl-${stamp}`, passwordHash: "x" } }),
    prisma.user.create({ data: { username: `sl2-${stamp}`, passwordHash: "x" } }),
  ]);
  userId = a.id;
  otherUserId = b.id;
  currentUserId = userId;
  jar.clear();
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } });
});

function formData(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

const lookOf = (name: string, owner = userId) =>
  prisma.shelf.findFirstOrThrow({ where: { userId: owner, name }, select: { emoji: true, colour: true } });

describe("a new shelf", () => {
  it("takes the emoji and colour chosen with its name", async () => {
    expect(await createShelf({}, formData({ name: "Dragons", emoji: "🐉", colour: "moss" }))).toEqual({
      success: true,
    });
    expect(await lookOf("Dragons")).toEqual({ emoji: "🐉", colour: "moss" });
  });

  it("is made without a look that won't do, rather than refused", async () => {
    await createShelf({}, formData({ name: "Odd", emoji: "dragons", colour: "#00ff00" }));
    await createShelf({}, formData({ name: "Plain", emoji: "", colour: "" }));
    await createShelf({}, formData({ name: "Bare" }));
    for (const name of ["Odd", "Plain", "Bare"]) {
      expect(await lookOf(name)).toEqual({ emoji: null, colour: null });
    }
  });

  it("smart, keeps the look chosen with its name until it's made", async () => {
    expect(await startSmartShelfDraft({ name: "Short", emoji: "⏳", colour: "ochre" })).toEqual({});
    const { id } = await createSmartShelf("Short", "pages=..300");
    expect(await prisma.smartShelf.findUniqueOrThrow({ where: { id }, select: { emoji: true, colour: true } }))
      .toEqual({ emoji: "⏳", colour: "ochre" });
  });

  it("smart, made under another name than the draft's, takes no look from it", async () => {
    await startSmartShelfDraft({ name: "Short", emoji: "⏳", colour: "ochre" });
    const { id } = await createSmartShelf("Long", "pages=500..");
    expect(await prisma.smartShelf.findUniqueOrThrow({ where: { id }, select: { emoji: true, colour: true } }))
      .toEqual({ emoji: null, colour: null });
  });
});

describe("changing a shelf's look", () => {
  it("changes either half, or both, on either kind", async () => {
    const shelf = await prisma.shelf.create({ data: { userId, name: "Sea" } });
    const smart = await prisma.smartShelf.create({ data: { userId, name: "Short", rules: "pages=..300" } });

    expect(await saveShelfLook(shelf.id, { emoji: "🌊", colour: "teal" })).toEqual({
      look: { emoji: "🌊", colour: "teal" },
    });
    // Only the colour: the emoji stays.
    expect(await saveShelfLook(shelf.id, { colour: "cornflower" })).toEqual({
      look: { emoji: "🌊", colour: "cornflower" },
    });
    // Back to none.
    expect(await saveShelfLook(shelf.id, { emoji: null, colour: null })).toEqual({
      look: { emoji: null, colour: null },
    });

    expect(await saveShelfLook(smart.id, { emoji: "⏳", colour: "plum" })).toEqual({
      look: { emoji: "⏳", colour: "plum" },
    });
    expect(await prisma.smartShelf.findUniqueOrThrow({ where: { id: smart.id } })).toMatchObject({
      emoji: "⏳",
      colour: "plum",
    });
  });

  it("takes an emoji that isn't one, or an unknown colour, as none", async () => {
    const shelf = await prisma.shelf.create({ data: { userId, name: "Sea", emoji: "🌊", colour: "teal" } });
    expect(await saveShelfLook(shelf.id, { emoji: "<script>", colour: "red; background: url(x)" })).toEqual({
      look: { emoji: null, colour: null },
    });
  });

  it("never reaches another reader's shelf", async () => {
    const theirs = await prisma.shelf.create({ data: { userId: otherUserId, name: "Mine" } });
    const theirSmart = await prisma.smartShelf.create({
      data: { userId: otherUserId, name: "Short", rules: "pages=..300" },
    });
    expect(await saveShelfLook(theirs.id, { emoji: "💀" })).toEqual({ error: "That shelf is gone." });
    expect(await saveShelfLook(theirSmart.id, { emoji: "💀" })).toEqual({ error: "That shelf is gone." });
    expect(await lookOf("Mine", otherUserId)).toEqual({ emoji: null, colour: null });
    expect(await saveShelfLook("", { emoji: "💀" })).toEqual({ error: "Shelf not found" });
  });

  it("needs someone signed in", async () => {
    const shelf = await prisma.shelf.create({ data: { userId, name: "Sea" } });
    currentUserId = null;
    await expect(saveShelfLook(shelf.id, { emoji: "🌊" })).rejects.toThrow();
  });
});

describe("merging shelves", () => {
  it("keeps the kept shelf's look, filling in what it lacks from the other", async () => {
    const a = await prisma.shelf.create({ data: { userId, name: "Dragons", emoji: "🐉" } });
    await prisma.shelf.create({ data: { userId, name: "Wyrms", colour: "rust", emoji: "🔥" } });
    expect(await renameShelf(a.id, "Wyrms")).toMatchObject({ merged: true });
    expect(await lookOf("Wyrms")).toEqual({ emoji: "🔥", colour: "rust" });

    const b = await prisma.shelf.create({ data: { userId, name: "Moss", emoji: "🌿", colour: "moss" } });
    await prisma.shelf.create({ data: { userId, name: "Green" } });
    await renameShelf(b.id, "Green");
    expect(await lookOf("Green")).toEqual({ emoji: "🌿", colour: "moss" });
  });

  it("keeps a renamed shelf's look", async () => {
    const shelf = await prisma.shelf.create({ data: { userId, name: "Sea", emoji: "🌊", colour: "teal" } });
    await renameShelf(shelf.id, "Ocean");
    expect(await lookOf("Ocean")).toEqual({ emoji: "🌊", colour: "teal" });
  });
});

describe("a backup", () => {
  it("keeps each shelf's look, and a restore brings it back", async () => {
    await prisma.shelf.create({ data: { userId, name: "Dragons", emoji: "🐉", colour: "moss" } });
    await prisma.shelf.create({ data: { userId, name: "Plain" } });
    await prisma.smartShelf.create({
      data: { userId, name: "Short", rules: "pages=..300", emoji: "⏳", colour: "ochre" },
    });

    const res = await exportRoute(new Request("http://localhost/api/export"));
    const zip = await JSZip.loadAsync(new Uint8Array(await res.arrayBuffer()));
    const payload = JSON.parse(await zip.file("library.json")!.async("string"));
    expect(payload.shelves.map(({ createdAt: _, ...s }: { createdAt: string }) => s)).toEqual([
      { name: "Dragons", emoji: "🐉", colour: "moss" },
      // No look, no fields: a backup reads as it did before.
      { name: "Plain" },
    ]);
    expect(payload.smartShelves).toEqual([{ name: "Short", rules: "pages=..300", emoji: "⏳", colour: "ochre" }]);

    // The other reader already has a Plain shelf with a look of its own,
    // which stays.
    await prisma.shelf.create({ data: { userId: otherUserId, name: "plain", emoji: "📘" } });
    await importLibrary(otherUserId, payload);
    const [shelves, smart] = await Promise.all([
      prisma.shelf.findMany({
        where: { userId: otherUserId },
        select: { name: true, emoji: true, colour: true },
        orderBy: { name: "asc" },
      }),
      prisma.smartShelf.findMany({ where: { userId: otherUserId }, select: { name: true, emoji: true, colour: true } }),
    ]);
    expect(shelves).toEqual([
      { name: "Dragons", emoji: "🐉", colour: "moss" },
      { name: "plain", emoji: "📘", colour: null },
    ]);
    expect(smart).toEqual([{ name: "Short", emoji: "⏳", colour: "ochre" }]);
  });

  it("drops a look that won't do, never the shelf", async () => {
    await importLibrary(otherUserId, {
      format: "myreads-export",
      version: 1,
      shelves: [
        { name: "Odd", emoji: "not one", colour: "neon" },
        { name: "Fine", emoji: "🌸", colour: "rose" },
      ],
      readingGoals: [],
      books: [],
      smartShelves: [{ name: "Short", rules: "pages=..300", emoji: 7, colour: ["x"] }],
    });
    expect(
      await prisma.shelf.findMany({
        where: { userId: otherUserId },
        select: { name: true, emoji: true, colour: true },
        orderBy: { name: "asc" },
      }),
    ).toEqual([
      { name: "Fine", emoji: "🌸", colour: "rose" },
      { name: "Odd", emoji: null, colour: null },
    ]);
    expect(await prisma.smartShelf.findMany({ where: { userId: otherUserId }, select: { emoji: true, colour: true } }))
      .toEqual([{ emoji: null, colour: null }]);
  });
});
