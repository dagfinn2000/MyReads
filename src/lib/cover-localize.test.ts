import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CoverDownload } from "./covers";

/**
 * Cover downloads after a save take turns: a few for the whole server, two
 * for one reader, and a host that took too long isn't asked again for a
 * while. The downloads themselves are stood in for here, each finishing
 * when the test says.
 */

const updateMany = vi.fn(async (_args: unknown) => ({ count: 1 }));
vi.mock("@/lib/prisma", () => ({ prisma: { book: { updateMany: (a: unknown) => updateMany(a) } } }));

type Pending = { url: string; finish: (d: CoverDownload) => void };
const pending: Pending[] = [];
const started: string[] = [];
vi.mock("@/lib/covers", () => ({
  deleteCachedCover: async () => {},
  downloadCover: (url: string) =>
    new Promise<CoverDownload>((finish) => {
      started.push(url);
      pending.push({ url, finish });
    }),
}));

const { localizeCover, coverDownloadsNow, forgetSlowHosts, AT_ONCE, PER_READER, WAITING_PER_READER, SLOW_FOR_MS } =
  await import("./cover-localize");

const settle = () => new Promise((r) => setTimeout(r, 0));
/** Finishes the oldest running download. */
async function finishOne(d: CoverDownload = { url: "/api/covers/x.jpg", timedOut: false }) {
  pending.shift()!.finish(d);
  await settle();
}

beforeEach(() => {
  pending.length = 0;
  started.length = 0;
  updateMany.mockClear();
  forgetSlowHosts();
});
afterEach(async () => {
  vi.useRealTimers();
  while (pending.length) await finishOne({ url: null, timedOut: false });
});

describe("cover downloads take turns", () => {
  it("runs two of one reader's at a time, the rest in order", async () => {
    const all = Array.from({ length: 20 }, (_, i) => localizeCover(`b${i}`, `https://a${i}.example/c.jpg`, "mallory"));
    await settle();
    expect(started).toEqual(["https://a0.example/c.jpg", "https://a1.example/c.jpg"]);
    expect(coverDownloadsNow()).toMatchObject({ running: PER_READER, waiting: 18 });

    await finishOne();
    expect(started.at(-1)).toBe("https://a2.example/c.jpg");
    while (pending.length) await finishOne();
    await Promise.all(all);
    expect(started).toHaveLength(20);
    expect(updateMany).toHaveBeenCalledTimes(20);
    expect(coverDownloadsNow()).toMatchObject({ running: 0, waiting: 0 });
  });

  it("lets other readers in beside a busy one, up to the server's limit", async () => {
    const work = [
      ...Array.from({ length: 10 }, (_, i) => localizeCover(`m${i}`, `https://m${i}.example/c.jpg`, "mallory")),
      localizeCover("a", "https://covers.example/alice.jpg", "alice"),
      localizeCover("b", "https://covers.example/bob.jpg", "bob"),
      localizeCover("c", "https://covers.example/carol.jpg", "carol"),
    ];
    await settle();
    expect(coverDownloadsNow().running).toBe(AT_ONCE);
    expect(started).toEqual([
      "https://m0.example/c.jpg",
      "https://m1.example/c.jpg",
      "https://covers.example/alice.jpg",
      "https://covers.example/bob.jpg",
    ]);
    // Mallory's turns go to Mallory's next, in order; the others' to carol.
    await finishOne();
    expect(started.at(-1)).toBe("https://m2.example/c.jpg");
    pending.splice(1, 1)[0].finish({ url: null, timedOut: false }); // alice's
    await settle();
    expect(started.at(-1)).toBe("https://covers.example/carol.jpg");
    expect(coverDownloadsNow().running).toBe(AT_ONCE);
    while (pending.length) await finishOne();
    await Promise.all(work);
  });

  it("leaves a reader's covers past the waiting limit on the other site", async () => {
    const work = Array.from({ length: WAITING_PER_READER + PER_READER + 5 }, (_, i) =>
      localizeCover(`b${i}`, `https://h${i}.example/c.jpg`, "importer"),
    );
    await settle();
    expect(coverDownloadsNow()).toMatchObject({ running: PER_READER, waiting: WAITING_PER_READER });
    while (pending.length) await finishOne();
    await Promise.all(work);
    expect(started).toHaveLength(WAITING_PER_READER + PER_READER);
  });
});

describe("slow hosts and retries", () => {
  it("doesn't ask a host that took too long again for a while, nor retry it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const first = localizeCover("b1", "https://slow.example/1.jpg", "mallory");
    await settle();
    await finishOne({ url: null, timedOut: true });
    await first;
    expect(coverDownloadsNow().slowHosts).toBe(1);

    await localizeCover("b2", "https://slow.example/2.jpg", "mallory");
    await localizeCover("b3", "https://SLOW.example/3.jpg", "alice");
    expect(started).toEqual(["https://slow.example/1.jpg"]);

    vi.setSystemTime(Date.now() + SLOW_FOR_MS + 1);
    const later = localizeCover("b4", "https://slow.example/4.jpg", "mallory");
    await settle();
    expect(started.at(-1)).toBe("https://slow.example/4.jpg");
    await finishOne();
    await later;
  });

  it("skips a host found slow while its covers were waiting", async () => {
    const work = Array.from({ length: 6 }, (_, i) => localizeCover(`b${i}`, `https://slow.example/${i}.jpg`, "mallory"));
    await settle();
    expect(started).toHaveLength(PER_READER);
    await finishOne({ url: null, timedOut: true });
    await finishOne({ url: null, timedOut: true });
    await Promise.all(work);
    expect(started).toHaveLength(PER_READER);
  });

  it("doesn't retry another host's cover that failed", async () => {
    const one = localizeCover("b1", "https://covers.example/1.jpg", "alice");
    await settle();
    await finishOne({ url: null, timedOut: false });
    await one;
    expect(started).toHaveLength(1);
    expect(updateMany).not.toHaveBeenCalled();
  });

  it("retries Open Library's covers once, ten seconds later, outside the turns", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const ol = localizeCover("b1", "https://covers.openlibrary.org/b/id/1-L.jpg", "alice");
    await vi.advanceTimersByTimeAsync(0);
    pending.shift()!.finish({ url: null, timedOut: true });
    await vi.advanceTimersByTimeAsync(0);
    // Waiting for the retry holds no turn.
    expect(coverDownloadsNow().running).toBe(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(started).toHaveLength(2);
    pending.shift()!.finish({ url: "/api/covers/b1-abc.jpg", timedOut: false });
    await vi.advanceTimersByTimeAsync(0);
    await ol;
    expect(updateMany).toHaveBeenCalledWith({
      where: { id: "b1", coverUrl: "https://covers.openlibrary.org/b/id/1-L.jpg" },
      data: { coverUrl: "/api/covers/b1-abc.jpg" },
    });
    // Open Library isn't remembered as slow.
    expect(coverDownloadsNow().slowHosts).toBe(0);
  });
});
