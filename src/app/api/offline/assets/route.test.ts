import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * GET /api/offline/assets: the list the service worker (public/sw.js)
 * keeps when it installs, so a saved page can start without a connection.
 * Every script and stylesheet of the build, as the browser asks for them,
 * and nothing else: no fonts or pictures (a page fetches only its own
 * theme's), and no other files that happen to sit in the folder.
 */

let root: string;

async function write(rel: string) {
  const file = path.join(root, ".next", "static", rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, "x");
}

/** The route as a fresh server loads it, run from `root`. */
async function get() {
  vi.resetModules();
  vi.spyOn(process, "cwd").mockReturnValue(root);
  const { GET } = await import("@/app/api/offline/assets/route");
  return GET();
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "offline-assets-"));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(root, { recursive: true, force: true });
});

describe("GET /api/offline/assets", () => {
  it("lists every script and stylesheet of the build, in order, and nothing else", async () => {
    for (const rel of [
      "chunks/app/page-1.js",
      "chunks/main.js",
      "css/app.css",
      "abc123/_buildManifest.js",
      "media/font.woff2",
      "media/picture.js",
      "chunks/app/page-1.js.map",
      "css/notes.txt",
    ]) {
      await write(rel);
    }
    const res = await get();
    expect(res.headers.get("cache-control")).toBe("no-store");
    const { files } = await res.json();
    expect(files).toEqual([
      "/_next/static/abc123/_buildManifest.js",
      "/_next/static/chunks/app/page-1.js",
      "/_next/static/chunks/main.js",
      "/_next/static/css/app.css",
    ]);
  });

  it("answers an empty list, not an error, when the build isn't there, and looks again next time", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect((await res.json()).files).toEqual([]);

    // The same server, once the files are there.
    await write("chunks/main.js");
    const { GET } = await import("@/app/api/offline/assets/route");
    expect((await (await GET()).json()).files).toEqual(["/_next/static/chunks/main.js"]);
  });
});
