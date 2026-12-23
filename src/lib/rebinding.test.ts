import dns from "node:dns/promises";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const { downloadCover } = await import("./covers");
const cacheCoverImage = async (url: string, bookId: string) => (await downloadCover(url, bookId)).url;
const { sendPush, generateVapidKeys } = await import("./web-push");

/**
 * DNS rebinding: the guard asks where a host is and is told a public
 * address, then the download asks again a moment later and is told one on
 * the server's own network. Here the guard's question (dns/promises) gets a
 * public answer, while the connection looks "localhost" up for real and
 * finds a server on this machine, standing in for a router, a NAS or a
 * camera on the reader's network.
 */

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(1000, 7)]);

describe("downloads go only where the guard allows", () => {
  let dir: string;
  let server: http.Server;
  let port: number;
  let hits = 0;

  beforeAll(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "covers-rebind-"));
    process.env.COVERS_DIR = dir;
    server = http.createServer((req, res) => {
      hits++;
      if (req.method === "POST") {
        res.writeHead(201).end();
        return;
      }
      res.writeHead(200, { "Content-Type": "image/png" }).end(PNG);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = (server.address() as AddressInfo).port;
  });
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.COVER_FETCH_ALLOW_PRIVATE;
    hits = 0;
  });
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    delete process.env.COVERS_DIR;
    await fs.rm(dir, { recursive: true, force: true });
  });

  /** The guard's lookup says every host is somewhere public. */
  function rebind() {
    vi.spyOn(dns, "lookup").mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ] as any);
  }

  it("doesn't fetch a cover from an address DNS changed after the check", async () => {
    rebind();
    expect(await cacheCoverImage(`http://localhost:${port}/snapshot.png`, "rebound")).toBeNull();
    expect(hits).toBe(0);
    expect(await fs.readdir(dir)).toEqual([]);
  });

  it("doesn't send a push to an address DNS changed after the check", async () => {
    rebind();
    const browser = await pushSubscription();
    const sent = sendPush(
      { endpoint: `http://localhost:${port}/push`, ...browser },
      "{}",
      { keys: generateVapidKeys(), subject: "mailto:me@example.com" },
    );
    await expect(sent).rejects.toThrow();
    expect(hits).toBe(0);
  });

  it("still downloads over a real connection where the address is allowed", async () => {
    // The same server, with private addresses allowed on purpose.
    process.env.COVER_FETCH_ALLOW_PRIVATE = "true";
    expect(await cacheCoverImage(`http://localhost:${port}/cover.png`, "lan")).toMatch(
      /^\/api\/covers\/lan-[0-9a-f]{8}\.png$/,
    );
    const browser = await pushSubscription();
    const sent = await sendPush(
      { endpoint: `http://localhost:${port}/push`, ...browser },
      "{}",
      { keys: generateVapidKeys(), subject: "mailto:me@example.com" },
    );
    expect(sent).toEqual({ outcome: "sent", status: 201 });
    expect(hits).toBe(2);
  });
});

/** A browser's push keys: an ECDH P-256 public key and a 16-byte secret. */
async function pushSubscription(): Promise<{ p256dh: string; auth: string }> {
  const { createECDH, randomBytes } = await import("node:crypto");
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    p256dh: ecdh.getPublicKey().toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
  };
}
