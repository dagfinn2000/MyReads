import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const { cacheCoverImage } = await import("./covers");

/**
 * Downloading a cover into the cache (cacheCoverImage): the bytes decide
 * what it is, whatever the other server's Content-Type says. The address is
 * a public literal, so the SSRF guard passes it without asking DNS.
 */

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(1000, 7)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1000, 7)]);
const HTML = Buffer.from(`<!DOCTYPE html><script>alert(1)</script>${" ".repeat(1000)}`);

function serve(body: Buffer, type: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(new Uint8Array(body), { status: 200, headers: { "Content-Type": type } })),
  );
}

describe("cacheCoverImage", () => {
  let dir: string;
  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "covers-"));
    process.env.COVERS_DIR = dir;
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    delete process.env.COVERS_DIR;
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("keeps a real image under the kind its bytes are", async () => {
    serve(JPEG, "image/jpeg");
    const jpg = await cacheCoverImage("https://93.184.215.14/a.jpg", "book1");
    expect(jpg).toMatch(/^\/api\/covers\/book1-[0-9a-f]{8}\.jpg$/);
    expect(await fs.readFile(path.join(dir, path.basename(jpg!)))).toEqual(JPEG);

    // A PNG sent as a JPEG is still a PNG.
    serve(PNG, "image/jpeg");
    expect(await cacheCoverImage("https://93.184.215.14/b.jpg", "book2")).toMatch(/\.png$/);
  });

  it("keeps out what isn't an image, whatever it's labelled", async () => {
    serve(HTML, "image/gif");
    expect(await cacheCoverImage("https://93.184.215.14/c.gif", "book3")).toBeNull();
    serve(PNG, "text/html");
    expect(await cacheCoverImage("https://93.184.215.14/d.png", "book4")).toBeNull();
    expect((await fs.readdir(dir)).filter((f) => f.startsWith("book3") || f.startsWith("book4"))).toEqual([]);
  });

  /** A server answering by address: an image, a redirect, or anything. */
  function serveRoutes(routes: Record<string, () => Response>) {
    const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
      const route = routes[url];
      if (!route) throw new Error(`unexpected fetch of ${url}`);
      return route();
    });
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }
  const image = () => new Response(new Uint8Array(PNG), { headers: { "Content-Type": "image/png" } });
  const redirect = (to: string) => () => new Response(null, { status: 302, headers: { Location: to } });

  it("won't fetch from the server's own network", async () => {
    const fetch = serveRoutes({});
    for (const url of [
      "http://127.0.0.1/cover.png",
      "http://169.254.169.254/latest/meta-data/",
      "http://192.168.1.1/admin.png",
      "http://[::1]/cover.png",
      "http://[::ffff:7f00:1]/cover.png",
      "file:///etc/passwd",
    ]) {
      expect(await cacheCoverImage(url, "local"), url).toBeNull();
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  // A public address can answer with a redirect to a private one; each
  // hop is checked, not only the first.
  it("checks every redirect, and stops at one into the server's own network", async () => {
    const fetch = serveRoutes({
      "https://93.184.215.14/a.png": redirect("http://169.254.169.254/latest/meta-data/"),
    });
    expect(await cacheCoverImage("https://93.184.215.14/a.png", "rebound")).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1]).toMatchObject({ redirect: "manual" });
  });

  it("follows up to three redirects to a public image, relative ones too, and no more", async () => {
    serveRoutes({
      "https://93.184.215.14/1": redirect("/2"),
      "https://93.184.215.14/2": redirect("https://93.184.215.15/3"),
      "https://93.184.215.15/3": redirect("4"),
      "https://93.184.215.15/4": image,
    });
    expect(await cacheCoverImage("https://93.184.215.14/1", "hops")).toMatch(/^\/api\/covers\/hops-[0-9a-f]{8}\.png$/);

    serveRoutes({
      "https://93.184.215.14/1": redirect("/2"),
      "https://93.184.215.14/2": redirect("/3"),
      "https://93.184.215.14/3": redirect("/4"),
      "https://93.184.215.14/4": redirect("/5"),
      "https://93.184.215.14/5": image,
    });
    expect(await cacheCoverImage("https://93.184.215.14/1", "loop")).toBeNull();
    serveRoutes({ "https://93.184.215.14/1": () => new Response(null, { status: 301 }) });
    expect(await cacheCoverImage("https://93.184.215.14/1", "nowhere")).toBeNull();
  });

  it("keeps nothing for an error, Open Library's tiny placeholder, or a picture over 5 MB", async () => {
    serveRoutes({ "https://93.184.215.14/x.png": () => new Response("gone", { status: 404 }) });
    expect(await cacheCoverImage("https://93.184.215.14/x.png", "missing")).toBeNull();

    serveRoutes({ "https://93.184.215.14/x.png": () => new Response(new Uint8Array(PNG.subarray(0, 100)), { headers: { "Content-Type": "image/png" } }) });
    expect(await cacheCoverImage("https://93.184.215.14/x.png", "tiny")).toBeNull();

    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
    serveRoutes({ "https://93.184.215.14/x.png": () => new Response(new Uint8Array(big), { headers: { "Content-Type": "image/png" } }) });
    expect(await cacheCoverImage("https://93.184.215.14/x.png", "huge")).toBeNull();

    serveRoutes({ "https://93.184.215.14/x.png": () => { throw new TypeError("fetch failed"); } });
    expect(await cacheCoverImage("https://93.184.215.14/x.png", "down")).toBeNull();

    expect((await fs.readdir(dir)).filter((f) => /^(missing|tiny|huge|down)-/.test(f))).toEqual([]);
  });
});
