import { describe, expect, it } from "vitest";
import { downloadBusyResponse, endsWith, startDownload } from "@/lib/one-download";

/**
 * One download of each kind at a time for a reader: a second one is
 * refused until the first ends, however it ends.
 */

const chunks = (...parts: string[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) controller.enqueue(new TextEncoder().encode(part));
      controller.close();
    },
  });

describe("startDownload", () => {
  it("refuses a second of the same kind for the same reader until the first is given back", () => {
    const first = startDownload("r1", "backup");
    expect(first).not.toBeNull();
    expect(startDownload("r1", "backup")).toBeNull();
    // Other kinds and other readers aren't held up.
    const notes = startDownload("r1", "notes");
    const other = startDownload("r2", "backup");
    expect(notes).not.toBeNull();
    expect(other).not.toBeNull();
    first!();
    first!(); // a second call gives nothing more back
    const again = startDownload("r1", "backup");
    expect(again).not.toBeNull();
    expect(startDownload("r1", "backup")).toBeNull();
    for (const done of [again, notes, other]) done!();
  });

  it("says why, and when to try again", async () => {
    const res = downloadBusyResponse();
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("10");
    expect((await res.json()).error).toMatch(/still being made/);
  });
});

describe("endsWith", () => {
  it("passes every byte on and ends the turn when the body ends", async () => {
    let ended = 0;
    const body = endsWith(chunks("a", "b", "c"), () => ended++);
    expect(ended).toBe(0);
    expect(await new Response(body).text()).toBe("abc");
    expect(ended).toBe(1);
  });

  it("ends the turn when the client goes away", async () => {
    let ended = 0;
    const body = endsWith(chunks("a", "b"), () => ended++);
    const reader = body.getReader();
    await reader.read();
    await reader.cancel();
    expect(ended).toBe(1);
  });

  it("ends the turn when the file fails part-way", async () => {
    let ended = 0;
    const broken = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error("disk gone"));
      },
    });
    const body = endsWith(broken, () => ended++);
    await expect(new Response(body).text()).rejects.toThrow("disk gone");
    expect(ended).toBe(1);
  });
});
