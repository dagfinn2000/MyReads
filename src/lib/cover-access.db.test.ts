import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { friendPair } from "@/lib/friends-rules";
import { prisma } from "@/lib/prisma";
import { mayViewUpload } from "@/lib/cover-access";

/**
 * Who may see a photo uploaded into the cover cache: whoever it belongs
 * to, and a friend who may see a book that has it. Anyone else signed in,
 * knowing its name, got it (mallory 200).
 */

let ann: string;
let bob: string;
let mallory: string;
const photo = `upload-${crypto.randomUUID()}.jpg`;
const url = `/api/covers/${photo}`;

beforeEach(async () => {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  [ann, bob, mallory] = (
    await Promise.all(
      ["ann", "bob", "mal"].map((n) => prisma.user.create({ data: { username: `ca${n}-${stamp}`, passwordHash: "x" } })),
    )
  ).map((u) => u.id);
  await prisma.friendship.create({ data: { ...friendPair(ann, bob), requestedById: ann, acceptedAt: new Date() } });
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [ann, bob, mallory] } } });
});

describe("mayViewUpload", () => {
  it("lets the reader who uploaded it see it, and nobody who only knows its name", async () => {
    expect(await mayViewUpload(ann, photo)).toBe(false); // nobody's: never uploaded here
    await prisma.coverUpload.create({ data: { filename: photo, userId: ann } });
    // Not kept on anything yet: the cover picker's preview, before saving.
    expect(await mayViewUpload(ann, photo)).toBe(true);
    expect(await mayViewUpload(bob, photo)).toBe(false);
    expect(await mayViewUpload(mallory, photo)).toBe(false);

    // Naming it on a book of your own, or behind your own pages, doesn't
    // make it yours to see.
    await prisma.book.create({ data: { userId: mallory, title: "Planted", coverUrl: url } });
    await prisma.user.update({ where: { id: mallory }, data: { preferences: { wallpaper: { url } } } });
    expect(await mayViewUpload(mallory, photo)).toBe(false);
  });

  it("lets a friend see it only on a book of the uploader's they may see", async () => {
    await prisma.coverUpload.create({ data: { filename: photo, userId: ann } });
    await prisma.user.update({ where: { id: ann }, data: { preferences: { wallpaper: { url } } } });
    // Behind her pages only: hers alone, friend or not.
    await prisma.user.update({ where: { id: ann }, data: { sharing: { library: true } } });
    expect(await mayViewUpload(bob, photo)).toBe(false);

    await prisma.book.create({ data: { userId: ann, title: "Shared", coverUrl: url } });
    expect(await mayViewUpload(bob, photo)).toBe(true);
    expect(await mayViewUpload(mallory, photo)).toBe(false);
    await prisma.user.update({ where: { id: ann }, data: { sharing: { library: false } } });
    expect(await mayViewUpload(bob, photo)).toBe(false);
  });

  it("lets each reader who had a photo before uploads were kept see it still", async () => {
    // A friend's copy of a book shared the file then.
    await prisma.coverUpload.createMany({ data: [{ filename: photo, userId: ann }, { filename: photo, userId: bob }] });
    expect(await mayViewUpload(ann, photo)).toBe(true);
    expect(await mayViewUpload(bob, photo)).toBe(true);
    expect(await mayViewUpload(mallory, photo)).toBe(false);
  });
});
