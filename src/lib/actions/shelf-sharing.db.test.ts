import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mayViewUpload } from "@/lib/cover-access";
import { prisma } from "@/lib/prisma";
import { friendPair } from "@/lib/friends-rules";

/**
 * Shared shelves: a friend sees a shelf shared with every friend or with
 * them, never one that's private, shared with someone else, or anyone's
 * once they stop being friends; a smart shelf shows what its rules pick
 * from the owner's library; a book opens only through something shared;
 * and taking a book copies its details, not the friend's reading.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
  signOut: async () => {},
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { setShelfSharing, addFriendBook } = await import("@/lib/actions/shelf-sharing");
const { removeFriend } = await import("@/lib/actions/friends");
const { friendByName } = await import("@/lib/friends");
const { sharedShelves, canSeeFriendBook } = await import("@/lib/shelf-sharing");

type U = { id: string; username: string };
let ann: U, bob: U, cat: U;

const as = (u: U) => {
  currentUserId = u.id;
};
const befriend = (a: U, b: U) =>
  prisma.friendship.create({ data: { ...friendPair(a.id, b.id), requestedById: a.id, acceptedAt: new Date() } });
const book = (owner: U, data: Record<string, unknown> = {}) =>
  prisma.book.create({
    data: { userId: owner.id, title: "A Book", authors: ["Some Author"], searchText: "a book some author", ...data },
  });
/** How `viewer` sees `owner`: as a friend, or not at all. */
const seen = async (viewer: U, owner: U) => (await friendByName(viewer.id, owner.username))!;

beforeEach(async () => {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  [ann, bob, cat] = await Promise.all(
    ["ann", "bob", "cat"].map((n) =>
      prisma.user.create({ data: { username: `ss${n}-${stamp}`, passwordHash: "x" }, select: { id: true, username: true } }),
    ),
  );
  await Promise.all([befriend(ann, bob), befriend(ann, cat)]);
  as(ann);
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [ann.id, bob.id, cat.id] } } });
});

describe("sharing a shelf", () => {
  it("shows it to every friend, chosen friends, or no one", async () => {
    const shelf = await prisma.shelf.create({ data: { userId: ann.id, name: "Favourites" } });
    expect(await sharedShelves(bob.id, ann)).toEqual([]);

    expect(await setShelfSharing(shelf.id, "FRIENDS")).toEqual({});
    expect((await sharedShelves(bob.id, ann)).map((s) => s.name)).toEqual(["Favourites"]);
    expect((await sharedShelves(cat.id, ann)).map((s) => s.name)).toEqual(["Favourites"]);

    // Chosen: only friends count, and only those chosen see it.
    const stranger = await prisma.user.create({ data: { username: `${bob.username}-x`, passwordHash: "x" } });
    await setShelfSharing(shelf.id, "CHOSEN", [bob.id, stranger.id, bob.id]);
    expect(await prisma.shelfShare.findMany({ where: { shelfId: shelf.id }, select: { friendId: true } })).toEqual([
      { friendId: bob.id },
    ]);
    expect((await sharedShelves(bob.id, ann)).length).toBe(1);
    expect(await sharedShelves(cat.id, ann)).toEqual([]);
    await prisma.user.delete({ where: { id: stranger.id } });

    // Chosen with no one is not shared.
    await setShelfSharing(shelf.id, "CHOSEN", []);
    expect((await prisma.shelf.findUniqueOrThrow({ where: { id: shelf.id } })).sharing).toBe("PRIVATE");
    expect(await sharedShelves(bob.id, ann)).toEqual([]);
  });

  it("refuses someone else's shelf", async () => {
    const theirs = await prisma.shelf.create({ data: { userId: bob.id, name: "Bob's" } });
    expect(await setShelfSharing(theirs.id, "FRIENDS")).toEqual({ error: "Shelf not found" });
    expect((await prisma.shelf.findUniqueOrThrow({ where: { id: theirs.id } })).sharing).toBe("PRIVATE");
  });

  it("shares a smart shelf as the books its rules pick from the owner's library", async () => {
    await book(ann, { title: "Short", pageCount: 100, searchText: "short" });
    await book(ann, { title: "Long", pageCount: 900, searchText: "long" });
    await book(bob, { title: "Bob's short", pageCount: 90, searchText: "bob's short" });
    const smart = await prisma.smartShelf.create({ data: { userId: ann.id, name: "Quick reads", rules: "pages=..200" } });
    await setShelfSharing(smart.id, "FRIENDS");
    const [shelf] = await sharedShelves(bob.id, ann);
    expect(shelf).toMatchObject({ name: "Quick reads", smart: true });
    const titles = (await prisma.book.findMany({ where: shelf.where, select: { title: true } })).map((b) => b.title);
    expect(titles).toEqual(["Short"]);
  });

  it("shows nothing on a smart shelf whose field, or the choice it asks for, is gone", async () => {
    const field = { id: "club", name: "Club", type: "choice", options: ["Yes", "Later"] };
    const keep = (customFields: object[]) =>
      prisma.user.update({ where: { id: ann.id }, data: { preferences: { customFields } } });
    await keep([field]);
    await book(ann, { title: "For the club", fields: { club: "Yes" } });
    const secret = await book(ann, { title: "Nobody's business" });
    const smart = await prisma.smartShelf.create({ data: { userId: ann.id, name: "Club", rules: "field=club%3DYes" } });
    await setShelfSharing(smart.id, "FRIENDS");
    const onIt = async () => {
      const [shelf] = await sharedShelves(bob.id, ann);
      return (await prisma.book.findMany({ where: shelf.where, select: { title: true } })).map((b) => b.title);
    };
    expect(await onIt()).toEqual(["For the club"]);

    await keep([{ ...field, options: ["Later"] }]);
    expect(await onIt()).toEqual([]);
    await keep([]);
    expect(await onIt()).toEqual([]);
    expect(await canSeeFriendBook(bob.id, await seen(bob, ann), secret.id)).toBe(false);
  });

  it("shows nothing on a smart shelf whose rules no longer filter anything", async () => {
    const read = await book(ann, { title: "Read one", status: "READ" });
    await book(ann, { title: "Secret" });
    // Saved by a version whose filters had other names, or edited by hand.
    for (const rules of ["status=READ", "", "foo=bar", "pages_to=250", "sort=title&dir=asc", "group=status"]) {
      const smart = await prisma.smartShelf.create({ data: { userId: ann.id, name: `Drifted ${rules}`, rules } });
      await setShelfSharing(smart.id, "FRIENDS");
    }
    const shelves = await sharedShelves(bob.id, ann);
    expect(shelves).toHaveLength(6);
    for (const shelf of shelves) expect(await prisma.book.count({ where: shelf.where })).toBe(0);
    expect(await canSeeFriendBook(bob.id, await seen(bob, ann), read.id)).toBe(false);
  });

  it("stops when the two stop being friends, and stays stopped if they're friends again", async () => {
    const shelf = await prisma.shelf.create({ data: { userId: ann.id, name: "For Bob" } });
    await setShelfSharing(shelf.id, "CHOSEN", [bob.id]);
    await removeFriend(bob.id);
    expect(await prisma.shelfShare.count({ where: { shelfId: shelf.id } })).toBe(0);
    await befriend(ann, bob);
    expect(await sharedShelves(bob.id, ann)).toEqual([]);
  });
});

describe("opening a friend's book", () => {
  it("only through what's shared", async () => {
    await prisma.user.update({ where: { id: ann.id }, data: { sharing: { reading: false } } });
    const onShelf = await book(ann, { title: "On a shelf" });
    const hidden = await book(ann, { title: "Hidden" });
    const shelf = await prisma.shelf.create({ data: { userId: ann.id, name: "Shared", books: { connect: { id: onShelf.id } } } });
    await setShelfSharing(shelf.id, "CHOSEN", [bob.id]);

    expect(await canSeeFriendBook(bob.id, await seen(bob, ann), onShelf.id)).toBe(true);
    expect(await canSeeFriendBook(bob.id, await seen(bob, ann), hidden.id)).toBe(false);
    expect(await canSeeFriendBook(cat.id, await seen(cat, ann), onShelf.id)).toBe(false);

    await prisma.user.update({ where: { id: ann.id }, data: { sharing: { reading: false, library: true } } });
    expect(await canSeeFriendBook(cat.id, await seen(cat, ann), hidden.id)).toBe(true);
    // Never someone else's book under the friend's name.
    const bobs = await book(bob);
    expect(await canSeeFriendBook(cat.id, await seen(cat, ann), bobs.id)).toBe(false);
  });

  it("shares the books being read and the last six finished with What I'm reading", async () => {
    const reading = await book(ann, { status: "READING" });
    const finished = [];
    for (let i = 0; i < 7; i++) {
      finished.push(await book(ann, { status: "READ", dateFinished: new Date(Date.UTC(2026, 0, 1 + i)) }));
    }
    const wanted = await book(ann, { status: "WANT_TO_READ" });
    const friend = await seen(bob, ann);
    expect(await canSeeFriendBook(bob.id, friend, reading.id)).toBe(true);
    expect(await canSeeFriendBook(bob.id, friend, finished[6].id)).toBe(true);
    expect(await canSeeFriendBook(bob.id, friend, finished[1].id)).toBe(true);
    expect(await canSeeFriendBook(bob.id, friend, finished[0].id)).toBe(false);
    expect(await canSeeFriendBook(bob.id, friend, wanted.id)).toBe(false);
  });

  it("shares every book finished on a known day with My year in review", async () => {
    await prisma.user.update({ where: { id: ann.id }, data: { sharing: { reading: false, year: true } } });
    const finished = await book(ann, { status: "READ", dateFinished: new Date(Date.UTC(2024, 4, 2)) });
    const undated = await book(ann, { status: "READ" });
    const reread = await book(ann, {
      status: "READING",
      reads: { create: { dateFinished: new Date(Date.UTC(2025, 1, 3)) } },
    });
    const stopped = await book(ann, { status: "DNF", dateFinished: new Date(Date.UTC(2026, 2, 1)) });
    const friend = await seen(bob, ann);
    expect(await canSeeFriendBook(bob.id, friend, finished.id)).toBe(true);
    expect(await canSeeFriendBook(bob.id, friend, reread.id)).toBe(true);
    expect(await canSeeFriendBook(bob.id, friend, undated.id)).toBe(false);
    expect(await canSeeFriendBook(bob.id, friend, stopped.id)).toBe(false);

    await prisma.user.update({ where: { id: ann.id }, data: { sharing: { reading: false, year: false } } });
    expect(await canSeeFriendBook(bob.id, await seen(bob, ann), finished.id)).toBe(false);
  });
});

describe("taking a friend's book", () => {
  it("copies its details as a book to read and to get, not the friend's reading", async () => {
    await prisma.user.update({ where: { id: bob.id }, data: { sharing: { library: true } } });
    const theirs = await book(bob, {
      title: "Piranesi",
      authors: ["Susanna Clarke"],
      isbn: "9781526622426",
      pageCount: 272,
      seriesName: null,
      status: "READ",
      rating: 9,
      review: "Loved it",
      currentPage: 272,
      tags: ["private"],
      coverUrl: "/api/covers/abc.jpg",
      recommendedBy: "Their sister",
    });
    const result = await addFriendBook(bob.username, theirs.id);
    expect(result.existing).toBeUndefined();
    const mine = await prisma.book.findUniqueOrThrow({ where: { id: result.id } });
    expect(mine).toMatchObject({
      userId: ann.id,
      title: "Piranesi",
      authors: ["Susanna Clarke"],
      isbn: "9781526622426",
      pageCount: 272,
      coverUrl: "/api/covers/abc.jpg",
      status: "WANT_TO_READ",
      ownership: "WISHLIST",
      rating: null,
      review: null,
      currentPage: null,
      tags: [],
      // The friend recommended it, not whoever recommended it to them.
      recommendedBy: bob.username,
    });
    expect(mine.searchText).toContain("piranesi");

    // Asking again finds the one already there.
    expect(await addFriendBook(bob.username, theirs.id)).toEqual({ id: mine.id, existing: true });
  });

  it("gives the copy a photo of its own when the friend's cover is one they took", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "covers-"));
    vi.stubEnv("COVERS_DIR", dir);
    try {
      const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
      const photo = `upload-${crypto.randomUUID()}.png`;
      await fs.writeFile(path.join(dir, photo), PNG);
      await prisma.coverUpload.create({ data: { filename: photo, userId: bob.id } });
      await prisma.user.update({ where: { id: bob.id }, data: { sharing: { library: true } } });
      const theirs = await book(bob, { title: "Photographed", coverUrl: `/api/covers/${photo}` });

      const mine = await prisma.book.findUniqueOrThrow({ where: { id: (await addFriendBook(bob.username, theirs.id)).id } });
      const copy = mine.coverUrl!.slice("/api/covers/".length);
      expect(copy).toMatch(/^upload-[0-9a-f-]{36}\.png$/);
      expect(copy).not.toBe(photo);
      expect(await fs.readFile(path.join(dir, copy))).toEqual(Buffer.from(PNG));
      expect(await prisma.coverUpload.findFirst({ where: { filename: copy } })).toMatchObject({ userId: ann.id });
      // Hers to see, whatever he shares from now on.
      await prisma.user.update({ where: { id: bob.id }, data: { sharing: { library: false } } });
      expect(await mayViewUpload(ann.id, copy)).toBe(true);
      expect(await mayViewUpload(ann.id, photo)).toBe(false);
    } finally {
      vi.unstubAllEnvs();
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it("refuses a book that isn't shared, or a stranger's", async () => {
    const theirs = await book(bob);
    expect(await addFriendBook(bob.username, theirs.id)).toEqual({ error: "Book not found" });
    await prisma.user.update({ where: { id: bob.id }, data: { sharing: { library: true } } });
    await removeFriend(bob.id);
    expect(await addFriendBook(bob.username, theirs.id)).toEqual({ error: "Book not found" });
    expect(await prisma.book.count({ where: { userId: ann.id } })).toBe(0);
  });
});
