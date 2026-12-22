import { describe, expect, it } from "vitest";
import { inStatsTurn, statsTurnsNow, STATS_AT_ONCE } from "@/lib/stats-turns";

/**
 * Stats loads take turns: one at a time for each library, STATS_AT_ONCE on
 * the server, and a reader's burst waits behind itself, not in front of
 * other readers.
 */

const tick = () => new Promise((r) => setImmediate(r));
const later = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("inStatsTurn", () => {
  it("runs one load at a time for a library, in order", async () => {
    const log: string[] = [];
    const load = (name: string) =>
      inStatsTurn("lib-a", async () => {
        log.push(`start ${name}`);
        await later(10);
        log.push(`end ${name}`);
        return name;
      });
    expect(await Promise.all([load("1"), load("2"), load("3")])).toEqual(["1", "2", "3"]);
    expect(log).toEqual(["start 1", "end 1", "start 2", "end 2", "start 3", "end 3"]);
  });

  it("lets another library in while one reader's burst waits", async () => {
    expect(STATS_AT_ONCE).toBeGreaterThanOrEqual(2);
    const order: string[] = [];
    const load = (library: string, name: string, ms: number) =>
      inStatsTurn(library, async () => {
        order.push(name);
        await later(ms);
      });
    const burst = Array.from({ length: 5 }, (_, i) => load("big", `big ${i}`, 20));
    await tick();
    const other = load("small", "small", 1);
    await other;
    // The small library's load ran before most of the burst.
    expect(order.indexOf("small")).toBeLessThanOrEqual(1);
    await Promise.all(burst);
  });

  it("holds no more than STATS_AT_ONCE loads at once", async () => {
    let running = 0;
    let most = 0;
    await Promise.all(
      Array.from({ length: 8 }, (_, i) =>
        inStatsTurn(`lib-${i}`, async () => {
          running++;
          most = Math.max(most, running);
          await later(5);
          running--;
        }),
      ),
    );
    expect(most).toBe(STATS_AT_ONCE);
  });

  it("goes on after a load that fails, and leaves nothing behind", async () => {
    await expect(inStatsTurn("lib-f", async () => Promise.reject(new Error("db down")))).rejects.toThrow("db down");
    expect(await inStatsTurn("lib-f", async () => "next")).toBe("next");
    await tick();
    await tick();
    expect(statsTurnsNow()).toEqual({ running: 0, waiting: 0, libraries: 0 });
  });

  it("runs a load inside a turn at once, as part of that turn", async () => {
    const log: string[] = [];
    const page = (name: string) =>
      inStatsTurn("lib-p", async () => {
        log.push(`page ${name}`);
        await inStatsTurn("lib-p", async () => {
          await later(5);
          log.push(`load ${name}`);
        });
        await later(5);
        log.push(`counted ${name}`);
      });
    await Promise.all([page("1"), page("2")]);
    expect(log).toEqual(["page 1", "load 1", "counted 1", "page 2", "load 2", "counted 2"]);
  });

  it("never waits on itself, even with every slot taken", async () => {
    const hold = Array.from({ length: STATS_AT_ONCE }, (_, i) =>
      inStatsTurn(`busy-${i}`, () => later(30)),
    );
    await tick();
    const done = await inStatsTurn("busy-0-friend", async () => "ok");
    expect(done).toBe("ok");
    await Promise.all(hold);
    const nested = await Promise.race([
      inStatsTurn("outer", () => inStatsTurn("other", async () => "inner")),
      later(500).then(() => "stuck"),
    ]);
    expect(nested).toBe("inner");
  });
});
