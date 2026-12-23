import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchServer, type ServerState } from "@/lib/use-server-back";

/** What says "MyReads can't be reached" must stop saying it once it can. */
describe("watchServer", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** Watches a server that gives `answers`, the last one for good. */
  function watch(...answers: boolean[]) {
    const states: ServerState[] = [];
    const ask = vi.fn(async () => (answers.length > 1 ? answers.shift()! : answers[0]));
    return { states, ask, stop: watchServer((s) => states.push(s), ask) };
  }

  it("keeps asking a server that's down until it's back, then stops", async () => {
    const { states, ask } = watch(false, false, true);
    await vi.advanceTimersByTimeAsync(6_000);
    expect(states).toEqual(["down"]);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(states).toEqual(["down", "back"]);
    expect(ask).toHaveBeenCalledTimes(3);
  });

  it("tells a server that answers at once from one that came back", async () => {
    const { states, ask } = watch(true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(states).toEqual(["answers"]);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("asks no more once stopped", async () => {
    const { states, ask, stop } = watch(false);
    await vi.advanceTimersByTimeAsync(0);
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(states).toEqual(["down"]);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
