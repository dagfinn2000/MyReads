import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import JSZip from "jszip";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

/**
 * POST /api/import, the Restore button: a zip backup (library.json and the
 * covers beside it) or an older plain-JSON one, told apart by their bytes.
 * The covers come out of the zip into the covers folder, each read with a
 * ceiling, so a zip that lies about its sizes can't fill the memory; and
 * every way a file can be wrong is a 400 that says so, with nothing
 * written.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
  signOut: async () => undefined,
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const { POST } = await import("@/app/api/import/route");

let userId: string;
let dir: string;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

const restore = (body: BodyInit) => POST(new Request("http://localhost/api/import", { method: "POST", body }));

const library = (books: unknown[]) => ({ format: "myreads-export", version: 1, books });
const book = (title: string, over: Record<string, unknown> = {}) => ({
  title,
  authors: ["Ursula K. Le Guin"],
  status: "READ",
  ownership: "OWNED",
  format: "PHYSICAL",
  tags: [],
  shelves: [],
  quotes: [],
  reads: [],
  progress: [],
  ...over,
});

async function zipOf(files: Record<string, string | Uint8Array>) {
  const zip = new JSZip();
  for (const [name, data] of Object.entries(files)) zip.file(name, data);
  return new Uint8Array(await zip.generateAsync({ type: "uint8array" }));
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "import-route-"));
  process.env.COVERS_DIR = dir;
  const user = await prisma.user.create({
    data: { username: `imr-${Date.now()}-${Math.random()}`, passwordHash: "x" },
  });
  userId = user.id;
  currentUserId = userId;
});

afterEach(async () => {
  delete process.env.COVERS_DIR;
  await prisma.user.delete({ where: { id: userId } }).catch(() => {});
  await fs.rm(dir, { recursive: true, force: true });
});

describe("POST /api/import", () => {
  it("restores a zip backup with its covers", async () => {
    const zip = await zipOf({
      "library.json": JSON.stringify(
        library([
          book("A Wizard of Earthsea", { coverUrl: "/api/covers/earthsea.png" }),
          book("The Dispossessed", { coverUrl: "/api/covers/missing.png" }),
        ]),
      ),
      "covers/earthsea.png": PNG,
    });
    const res = await restore(zip);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ coversRestored: 1 });

    expect(new Uint8Array(await fs.readFile(path.join(dir, "earthsea.png")))).toEqual(PNG);
    const books = await prisma.book.findMany({ where: { userId }, orderBy: { title: "asc" }, select: { title: true, coverUrl: true } });
    expect(books).toEqual([
      { title: "A Wizard of Earthsea", coverUrl: "/api/covers/earthsea.png" },
      // A cover that wasn't in the zip is cleared, not left broken.
      { title: "The Dispossessed", coverUrl: null },
    ]);
  });

  it("restores an older plain-JSON backup", async () => {
    const res = await restore(JSON.stringify(library([book("The Lathe of Heaven")])));
    expect(res.status).toBe(200);
    expect(await prisma.book.count({ where: { userId } })).toBe(1);
  });

  it("writes nothing outside the covers folder, whatever the zip names", async () => {
    const zip = await zipOf({
      "library.json": JSON.stringify(library([book("Tehanu", { coverUrl: "/api/covers/../../escape.png" })])),
      "covers/../../escape.png": PNG,
      "escape.png": PNG,
    });
    expect((await restore(zip)).status).toBe(200);
    expect(await fs.readdir(dir)).toEqual([]);
    await expect(fs.access(path.join(dir, "..", "escape.png"))).rejects.toThrow();
  });

  it("leaves out a bundled cover bigger than an upload may be, and keeps the book", async () => {
    const huge = new Uint8Array(10 * 1024 * 1024 + 1);
    huge.set(PNG);
    const zip = await zipOf({
      "library.json": JSON.stringify(library([book("Always Coming Home", { coverUrl: "/api/covers/big.png" })])),
      "covers/big.png": huge,
    });
    expect((await restore(zip)).status).toBe(200);
    expect(await fs.readdir(dir)).toEqual([]);
    expect(await prisma.book.findFirstOrThrow({ where: { userId }, select: { coverUrl: true } })).toEqual({ coverUrl: null });
  });

  it("explains a file it can't restore, and restores nothing from it", async () => {
    const cases: [BodyInit, RegExp][] = [
      [await zipOf({ "notes.txt": "hello" }), /no library\.json/i],
      [await zipOf({ "library.json": "{not json" }), /library\.json is not valid JSON/],
      // A zip's opening bytes, then nothing a zip reader can follow.
      [new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4, 5, 6, 7, 8]), /not a readable zip/i],
      ["{not json", /not a valid JSON/i],
      [JSON.stringify({ format: "something-else", books: [] }), /./],
    ];
    for (const [body, message] of cases) {
      const res = await restore(body);
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(message);
    }
    expect(await prisma.book.count({ where: { userId } })).toBe(0);
  });

  it("needs a session", async () => {
    currentUserId = null;
    expect((await restore(JSON.stringify(library([book("Lavinia")])))).status).toBe(401);
    expect(await prisma.book.count({ where: { userId } })).toBe(0);
  });

  // The session cookie goes with a form another app on the same site posts
  // here (photos.example.com next to books.example.com); the browser says
  // where the request came from, and only MyReads' own pages are taken.
  it("restores nothing that a page of another site or origin sends", async () => {
    const body = JSON.stringify(library([book("Planted")]));
    const from = (headers: Record<string, string>) =>
      POST(new Request("http://books.example.com/api/import", { method: "POST", body, headers }));

    const planted: Record<string, string>[] = [
      { "sec-fetch-site": "same-site", origin: "https://photos.example.com" },
      { "sec-fetch-site": "cross-site", origin: "https://elsewhere.example" },
      // A browser too old to say Sec-Fetch-Site still says Origin.
      { origin: "https://photos.example.com", host: "books.example.com" },
    ];
    for (const headers of planted) {
      const res = await from(headers);
      expect(res.status).toBe(403);
    }
    expect(await prisma.book.count({ where: { userId } })).toBe(0);

    // The Restore button, and a script with the cookie, as before.
    expect((await from({ "sec-fetch-site": "same-origin", origin: "https://books.example.com" })).status).toBe(200);
    expect((await from({})).status).toBe(200);
    expect(await prisma.book.count({ where: { userId } })).toBe(1);
  });
});
