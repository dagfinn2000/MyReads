import JSZip from "jszip";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { ReadingStatus } from "@/lib/enums";

/**
 * GET /api/notes/markdown: one book's notes and quotes as a Markdown file,
 * or every book that has any as a zip. Only the signed-in reader's own
 * books, never another's (a 404, as for a book that isn't there); every
 * book that has notes gets its own file, also when two share a title; and
 * a title can't put anything into the download's headers.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
}));

const { GET } = await import("@/app/api/notes/markdown/route");

let userId: string;
let otherId: string;

const get = (query = "") => GET(new NextRequest(`http://localhost/api/notes/markdown${query}`));

async function book(
  title: string,
  owner = userId,
  notes: string[] = [],
  quotes: string[] = [],
  authors = ["Frank Herbert"],
) {
  return prisma.book.create({
    data: {
      userId: owner,
      title,
      authors,
      searchText: title.toLowerCase(),
      status: ReadingStatus.READING,
      notes: { create: notes.map((text, i) => ({ text, page: i + 1 })) },
      quotes: { create: quotes.map((text) => ({ text })) },
    },
  });
}

beforeEach(async () => {
  const stamp = `${Date.now()}-${Math.random()}`;
  const [a, b] = await Promise.all([
    prisma.user.create({ data: { username: `md-${stamp}`, passwordHash: "x" } }),
    prisma.user.create({ data: { username: `md-other-${stamp}`, passwordHash: "x" } }),
  ]);
  userId = a.id;
  otherId = b.id;
  currentUserId = userId;
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [userId, otherId] } } });
});

describe("GET /api/notes/markdown", () => {
  it("needs a session", async () => {
    currentUserId = null;
    expect((await get()).status).toBe(401);
  });

  // A page naming this address in an <img> would zip every note on every look.
  it("isn't served as a picture, a script or a stylesheet", async () => {
    await book("Dune", userId, ["The spice must flow"]);
    for (const dest of ["image", "script", "style"]) {
      const res = await GET(new NextRequest("http://localhost/api/notes/markdown", { headers: { "sec-fetch-dest": dest } }));
      expect(res.status, dest).toBe(403);
    }
    // The card's download link.
    const link = await GET(new NextRequest("http://localhost/api/notes/markdown", { headers: { "sec-fetch-dest": "document" } }));
    expect(link.status).toBe(200);
  });

  it("gives one book's notes and quotes as a Markdown file", async () => {
    const dune = await book("Dune", userId, ["The spice must flow"], ["Fear is the mind-killer."]);
    const res = await get(`?book=${dune.id}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-disposition")).toBe(
      `attachment; filename="Dune - Frank Herbert.md"; filename*=UTF-8''Dune%20-%20Frank%20Herbert.md`,
    );
    const text = await res.text();
    expect(text).toContain("The spice must flow");
    expect(text).toContain("Fear is the mind-killer.");
  });

  it("won't give another reader's book, the same as one that isn't there", async () => {
    const theirs = await book("Their diary", otherId, ["private thoughts"]);
    const res = await get(`?book=${theirs.id}`);
    expect(res.status).toBe(404);
    expect(await res.text()).not.toContain("private thoughts");
    expect((await get("?book=no-such-book")).status).toBe(404);
  });

  it("keeps a title from adding to the download's headers", async () => {
    const odd = await book('Ærlig talt: "Nei"\r\nSet-Cookie: x=1', userId, ["note"]);
    const res = await get(`?book=${odd.id}`);
    const header = res.headers.get("content-disposition")!;
    expect(header).not.toMatch(/[\r\n]/);
    expect(header).toMatch(/^attachment; filename="[\x20-\x7e]+"; filename\*=UTF-8''[\w%.()*'!~-]+$/);
    expect(res.headers.get("set-cookie")).toBeNull();
    // The name as typed survives in the UTF-8 form.
    expect(decodeURIComponent(header.split("UTF-8''")[1])).toMatch(/^Ærlig talt/);
  });

  it("zips every book of the reader's that has notes or quotes, a file each, also when titles clash", async () => {
    // No author, so the files are "Dune.md", "Dune.md" and "Dune (2).md".
    await book("Dune", userId, ["first copy"], [], []);
    await book("Dune", userId, [], ["second copy"], []);
    await book("Dune (2)", userId, ["a book called Dune (2)"], [], []);
    await book("Emma", userId); // nothing in it
    await book("Dune", otherId, ["someone else's"]);

    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    expect(res.headers.get("content-disposition")).toMatch(/filename="myreads-notes-\d{4}-\d\d-\d\d\.zip"/);

    const zip = await JSZip.loadAsync(await res.arrayBuffer());
    const files = Object.values(zip.files).filter((f) => !f.dir);
    expect(files).toHaveLength(3);
    const bodies = await Promise.all(files.map((f) => f.async("string")));
    for (const text of ["first copy", "second copy", "a book called Dune (2)"]) {
      expect(bodies.filter((b) => b.includes(text))).toHaveLength(1);
    }
    expect(bodies.join()).not.toContain("someone else's");
    for (const f of files) expect(f.name).toMatch(/^MyReads notes\/[^/]+\.md$/);
  });

  it("writes every book's own notes when they take several pages to read", async () => {
    for (let i = 0; i < 230; i++) {
      await book(`Book ${String(i).padStart(3, "0")}`, userId, [`note of book ${i}`], i % 3 === 0 ? [`quote of book ${i}`] : []);
    }
    const zip = await JSZip.loadAsync(await (await get()).arrayBuffer());
    const files = Object.values(zip.files).filter((f) => !f.dir);
    expect(files).toHaveLength(230);
    for (const f of files) {
      const i = Number(f.name.match(/Book (\d{3})/)![1]);
      const text = await f.async("string");
      expect(text).toContain(`note of book ${i}`);
      expect(text.includes(`quote of book ${i}`)).toBe(i % 3 === 0);
      expect(text).not.toMatch(new RegExp(`note of book (?!${i}\\b)\\d+`));
    }
  });
});
