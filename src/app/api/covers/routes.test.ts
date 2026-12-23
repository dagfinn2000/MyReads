import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The two cover routes. Serving (GET /api/covers/[filename]) reads only
 * image files inside the covers folder, whatever the name asks for, and
 * says what they are so a browser never guesses. Uploading (POST
 * /api/covers/upload) needs a session, keeps only real JPEG, PNG, GIF and
 * WebP files whatever the browser claims they are, names them itself, and
 * stops at 10 MB and at 60 an hour.
 */

// Who uploaded what, as the upload route keeps it (lib/cover-uploads.ts).
const uploads: { filename: string; userId: string }[] = [];
vi.mock("@/lib/prisma", () => ({
  prisma: { coverUpload: { create: async ({ data }: { data: (typeof uploads)[number] }) => uploads.push(data) } },
}));
let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
}));
// Whose photo it is is cover-access.db.test.ts's.
let mayView = true;
vi.mock("@/lib/cover-access", () => ({ mayViewUpload: async () => mayView }));

const { GET } = await import("@/app/api/covers/[filename]/route");
const { POST } = await import("@/app/api/covers/upload/route");
const { uploadLimiter } = await import("@/lib/rate-limit");

let dir: string;
let outside: string;
let png: Uint8Array<ArrayBuffer>;

const get = (filename: string, query = "") =>
  GET(new Request(`http://localhost/api/covers/${encodeURIComponent(filename)}${query}`), {
    params: Promise.resolve({ filename }),
  });

function upload(file: Blob | string | null, name = "cover.png") {
  const form = new FormData();
  if (typeof file === "string") form.set("file", file);
  else if (file !== null) form.set("file", file, name);
  return POST(new Request("http://localhost/api/covers/upload", { method: "POST", body: form }));
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "covers-route-"));
  outside = await fs.mkdtemp(path.join(os.tmpdir(), "covers-outside-"));
  process.env.COVERS_DIR = path.join(dir, "covers");
  await fs.mkdir(process.env.COVERS_DIR);
  png = new Uint8Array(await sharp({ create: { width: 400, height: 600, channels: 3, background: "#336699" } }).png().toBuffer());
  await fs.writeFile(path.join(process.env.COVERS_DIR, "book-abc.png"), png);
  await fs.writeFile(path.join(outside, "secret.png"), "not yours");
  currentUserId = `user-${Math.random()}`;
});

afterEach(async () => {
  delete process.env.COVERS_DIR;
  await fs.rm(dir, { recursive: true, force: true });
  await fs.rm(outside, { recursive: true, force: true });
});

describe("GET /api/covers/[filename]", () => {
  it("serves a reader's own photo only to a live session, but a catalogue cover to any that passed the proxy", async () => {
    await fs.writeFile(path.join(process.env.COVERS_DIR!, "upload-1234.png"), png);
    expect((await get("upload-1234.png")).status).toBe(200);
    // A session ended since (Sign out, a password change) still opens its
    // cookie, so the proxy lets it by; the full check doesn't.
    currentUserId = null;
    expect((await get("upload-1234.png")).status).toBe(404);
    expect((await get("upload-1234.png", "?w=160")).status).toBe(404);
    expect((await get("book-abc.png")).status).toBe(200);
  });

  it("serves a photo only to a reader whose it is, or a friend's they may see", async () => {
    await fs.writeFile(path.join(process.env.COVERS_DIR!, "upload-5678.png"), png);
    mayView = false;
    try {
      expect((await get("upload-5678.png")).status).toBe(404);
      expect((await get("upload-5678.png", "?w=160")).status).toBe(404);
      // A catalogue cover isn't anyone's.
      expect((await get("book-abc.png")).status).toBe(200);
    } finally {
      mayView = true;
    }
  });

  it("serves a cover with its type, kept privately and never sniffed", async () => {
    const res = await get("book-abc.png");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("private, max-age=31536000, immutable");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(Buffer.from(await res.arrayBuffer()).equals(png)).toBe(true);
  });

  it("serves a smaller WebP copy for a width the app asks for, and the cover for any other", async () => {
    const small = await get("book-abc.png", "?w=160");
    expect(small.headers.get("content-type")).toBe("image/webp");
    expect((await sharp(Buffer.from(await small.arrayBuffer())).metadata()).width).toBe(160);

    // Any width at all would let a visitor fill the disk with copies.
    const odd = await get("book-abc.png", "?w=161");
    expect(odd.headers.get("content-type")).toBe("image/png");
    expect(await fs.readdir(path.join(process.env.COVERS_DIR!, "thumbs"))).toEqual(["book-abc.png.160.webp"]);
  });

  it("reads nothing outside the covers folder, whatever the name says", async () => {
    const rel = path.relative(process.env.COVERS_DIR!, path.join(outside, "secret.png"));
    expect(rel.startsWith("..")).toBe(true);
    for (const name of [rel, `../${path.basename(outside)}/secret.png`, "/etc/passwd.png", "..\\secret.png"]) {
      const res = await get(name);
      expect(res.status).toBe(404);
      expect(await res.text()).not.toContain("not yours");
    }
  });

  it("serves only image files, and 404s for one that isn't there", async () => {
    await fs.writeFile(path.join(process.env.COVERS_DIR!, "notes.html"), "<script>alert(1)</script>");
    expect((await get("notes.html")).status).toBe(404);
    expect((await get("book-abc")).status).toBe(404);
    expect((await get("missing.png")).status).toBe(404);
    expect((await get("thumbs")).status).toBe(404);
  });
});

describe("POST /api/covers/upload", () => {
  it("keeps an image under a name of its own, with the extension its bytes call for", async () => {
    // Labelled a JPEG called evil.html by the browser; the bytes are a PNG.
    const res = await upload(new Blob([png], { type: "image/jpeg" }), "../../evil.html");
    expect(res.status).toBe(200);
    const { url } = await res.json();
    expect(url).toMatch(/^\/api\/covers\/upload-[0-9a-f-]{36}\.png$/);
    const saved = await fs.readFile(path.join(process.env.COVERS_DIR!, path.basename(url)));
    expect(saved.equals(png)).toBe(true);
    // Served back as the PNG it is.
    expect((await get(path.basename(url))).headers.get("content-type")).toBe("image/png");
  });

  it("keeps nothing a page of another site or origin sends", async () => {
    const before = await fs.readdir(process.env.COVERS_DIR!);
    const send = (headers: Record<string, string>) => {
      const form = new FormData();
      form.set("file", new Blob([png], { type: "image/png" }), "cover.png");
      return POST(new Request("http://books.example.com/api/covers/upload", { method: "POST", body: form, headers }));
    };
    expect((await send({ "sec-fetch-site": "same-site" })).status).toBe(403);
    expect((await send({ origin: "https://photos.example.com", host: "books.example.com" })).status).toBe(403);
    expect(await fs.readdir(process.env.COVERS_DIR!)).toEqual(before);
    // The cover picker's own upload.
    expect((await send({ "sec-fetch-site": "same-origin" })).status).toBe(200);
  });

  it("keeps the photo as the uploader's", async () => {
    currentUserId = "reader-1";
    const { url } = await (await upload(new Blob([png]), "cover.png")).json();
    expect(uploads.at(-1)).toEqual({ filename: url.slice("/api/covers/".length), userId: "reader-1" });
  });

  it("takes each of the four kinds", async () => {
    for (const format of ["jpeg", "gif", "webp"] as const) {
      const bytes = new Uint8Array(await sharp(png)[format]().toBuffer());
      const { url } = await (await upload(new Blob([bytes]), "x")).json();
      expect(url).toMatch(new RegExp(`\\.${format === "jpeg" ? "jpg" : format}$`));
    }
  });

  it("refuses anything that isn't one of them, whatever it's called", async () => {
    const before = await fs.readdir(process.env.COVERS_DIR!);
    for (const [body, type] of [
      ["<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>", "image/svg+xml"],
      ["<html><script>alert(1)</script></html>", "image/png"],
      ["GIF", "image/gif"],
    ]) {
      const res = await upload(new Blob([body], { type }), "cover.png");
      expect(res.status).toBe(400);
      expect((await res.json()).error).toMatch(/unsupported image type/i);
    }
    expect(await fs.readdir(process.env.COVERS_DIR!)).toEqual(before);
  });

  it("needs a file, and a session", async () => {
    expect((await upload(null)).status).toBe(400);
    expect((await upload("just text")).status).toBe(400);
    currentUserId = null;
    expect((await upload(new Blob([png]))).status).toBe(401);
  });

  it("stops at 10 MB without keeping anything", async () => {
    const justOver = await upload(new Blob([png, new Uint8Array(10 * 1024 * 1024)]));
    expect(justOver.status).toBe(400);
    expect((await justOver.json()).error).toMatch(/too large/i);
    // Far over isn't even read to the end.
    const farOver = await upload(new Blob([png, new Uint8Array(11 * 1024 * 1024)]));
    expect(farOver.status).toBe(413);
    expect(await fs.readdir(process.env.COVERS_DIR!)).toEqual(["book-abc.png"]);
  });

  // Pixels, not bytes, are what a picture costs to make smaller copies of.
  it("refuses a picture of more than 32 megapixels, however small the file, and takes a phone photo", async () => {
    const flat = async (width: number, height: number) =>
      new Uint8Array(await sharp({ create: { width, height, channels: 3, background: "#884422" } }).png().toBuffer());
    const res = await upload(new Blob([await flat(16000, 16000)]));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/too big \(over 32 megapixels\)/);
    expect(await fs.readdir(process.env.COVERS_DIR!)).toEqual(["book-abc.png"]);

    expect((await upload(new Blob([await flat(5712, 4284)]))).status).toBe(200); // 24 MP
  });

  it("takes 60 an hour from one account", async () => {
    for (let i = 0; i < 60; i++) uploadLimiter.hit(`upload:${currentUserId}`);
    const res = await upload(new Blob([png]));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("3600");
    // Someone else's budget is their own.
    currentUserId = `${currentUserId}-b`;
    expect((await upload(new Blob([png]))).status).toBe(200);
  });
});
