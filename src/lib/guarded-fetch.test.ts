import http from "node:http";
import type { AddressInfo } from "node:net";
import zlib from "node:zlib";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { fetchCatalogueJson, firstOf, guardedFetch, MAX_ANSWER_BYTES } from "./guarded-fetch";

/**
 * Every fetch the server makes on its own (covers, catalogues): redirects
 * checked hop by hop, one deadline for all of it, and a ceiling on what a
 * catalogue may answer, counted after unzipping.
 */

describe("guardedFetch", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("checks every redirect, and stops at one into the server's own network", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 302, headers: { Location: "http://127.0.0.1:8080/admin" } }));
    vi.stubGlobal("fetch", fetch);
    expect(await guardedFetch("https://93.184.215.14/search.json")).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("sends its own name and asks for the redirects itself", async () => {
    const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    await guardedFetch("https://93.184.215.14/a", { method: "HEAD" });
    const init = fetch.mock.calls[0][1]!;
    expect(init).toMatchObject({ method: "HEAD", redirect: "manual" });
    expect(new Headers(init.headers).get("user-agent")).toMatch(/^myreads\//);
  });
});

describe("fetchCatalogueJson", () => {
  afterEach(() => vi.unstubAllGlobals());
  const answer = (body: BodyInit | null, init?: ResponseInit) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, init)));

  it("reads an answer, and gives null for an error status", async () => {
    answer(JSON.stringify({ docs: [1, 2] }));
    expect(await fetchCatalogueJson("https://93.184.215.14/search.json")).toEqual({ docs: [1, 2] });
    answer("not found", { status: 404 });
    expect(await fetchCatalogueJson("https://93.184.215.14/isbn/1.json")).toBeNull();
  });

  it("counts an answer too big, one that isn't JSON or a refused redirect as the catalogue being down", async () => {
    answer(JSON.stringify({ docs: "x".repeat(MAX_ANSWER_BYTES) }));
    await expect(fetchCatalogueJson("https://93.184.215.14/a")).rejects.toThrow(/too big/);
    answer("<html>");
    await expect(fetchCatalogueJson("https://93.184.215.14/a")).rejects.toThrow();
    answer(null, { status: 301, headers: { Location: "http://169.254.169.254/latest/meta-data/" } });
    await expect(fetchCatalogueJson("https://93.184.215.14/a")).rejects.toThrow(/won't fetch/);
  });
});

// A real server, on this machine: the guard is told to allow it.
describe("against a real server", () => {
  let server: http.Server;
  let base: string;
  beforeAll(async () => {
    process.env.COVER_FETCH_ALLOW_PRIVATE = "true";
    server = http.createServer((req, res) => {
      if (req.url === "/bomb") {
        // 256 MB of spaces, zipped as it goes: a few hundred kilobytes on
        // the wire, and nothing much held here.
        res.writeHead(200, { "Content-Type": "application/json", "Content-Encoding": "gzip" });
        const zip = zlib.createGzip();
        zip.pipe(res);
        res.on("close", () => zip.destroy());
        const megabyte = Buffer.alloc(1024 * 1024, 0x20);
        let sent = 0;
        const pump = () => {
          while (sent < 256) {
            sent++;
            if (!zip.write(megabyte)) return void zip.once("drain", pump);
          }
          zip.end();
        };
        pump();
      } else if (req.url === "/drip") {
        // A byte every 200 ms, for ever.
        res.writeHead(200, { "Content-Type": "application/json" });
        res.write("[");
        const t = setInterval(() => res.write(" "), 200);
        res.on("close", () => clearInterval(t));
      } else if (req.url === "/slow-loop") {
        setTimeout(() => {
          res.writeHead(302, { Location: "/slow-loop" });
          res.end();
        }, 400);
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    delete process.env.COVER_FETCH_ALLOW_PRIVATE;
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  });

  it("stops unzipping an answer at the ceiling", async () => {
    const before = process.memoryUsage().rss;
    await expect(fetchCatalogueJson(`${base}/bomb`)).rejects.toThrow(/too big/);
    expect(process.memoryUsage().rss - before).toBeLessThan(48 * 1024 * 1024);
  });

  it("gives a server that sends its answer a byte at a time no more than the deadline", async () => {
    const started = Date.now();
    await expect(fetchCatalogueJson(`${base}/drip`, { timeoutMs: 1000 })).rejects.toMatchObject({ name: "TimeoutError" });
    expect(Date.now() - started).toBeLessThan(2500);
  });

  it("counts the deadline across redirects, not for each", async () => {
    const started = Date.now();
    // Each hop takes 400 ms, each under the deadline on its own: one
    // deadline of 1 s for all of them ends during the third.
    await expect(guardedFetch(`${base}/slow-loop`, { timeoutMs: 1000 })).rejects.toMatchObject({ name: "TimeoutError" });
    expect(Date.now() - started).toBeLessThan(1500);
  });
});

describe("firstOf", () => {
  it("takes the first few of a list, and nothing of anything else", () => {
    expect(firstOf([1, 2, 3], 2)).toEqual([1, 2]);
    expect(firstOf(undefined, 2)).toEqual([]);
    expect(firstOf("Frank Herbert", 2)).toEqual([]);
    expect(firstOf({ 0: "a", length: 1 }, 2)).toEqual([]);
  });
});
