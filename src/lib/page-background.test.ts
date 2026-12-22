import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { everyMinute } from "@/lib/page-background";

describe("everyMinute", () => {
  const page = Object.assign(new EventTarget(), { visibilityState: "visible" });
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("document", page);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("runs at once and every minute after, until stopped", () => {
    const update = vi.fn();
    const stop = everyMinute(update);
    expect(update).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(120_000);
    expect(update).toHaveBeenCalledTimes(3);
    stop();
    vi.advanceTimersByTime(120_000);
    page.dispatchEvent(new Event("visibilitychange"));
    expect(update).toHaveBeenCalledTimes(3);
  });

  it("waits for the first minute on a page that is right already, but not on a tab come back to", () => {
    const update = vi.fn();
    const stop = everyMinute(update, false);
    expect(update).not.toHaveBeenCalled();
    page.dispatchEvent(new Event("visibilitychange"));
    expect(update).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(update).toHaveBeenCalledTimes(2);
    stop();
  });
});
