import { describe, expect, it } from "vitest";
import {
  LAST_USED_EVERY_MS,
  bearerKey,
  hashApiKey,
  looksLikeApiKey,
  makeApiKey,
  shouldTouch,
} from "@/lib/api-keys";

describe("makeApiKey", () => {
  it("makes a long random key, its start and its hash", async () => {
    const a = await makeApiKey();
    const b = await makeApiKey();
    expect(a.key).toMatch(/^mr_[A-Za-z0-9_-]{43}$/);
    expect(a.key).not.toBe(b.key);
    expect(a.start).toBe(a.key.slice(0, 7));
    expect(a.hash).toBe(await hashApiKey(a.key));
    expect(a.hash).not.toBe(b.hash);
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(looksLikeApiKey(a.key)).toBe(true);
  });
});

describe("looksLikeApiKey", () => {
  it("turns away anything not shaped like a key before any lookup", () => {
    expect(looksLikeApiKey("")).toBe(false);
    expect(looksLikeApiKey("mr_short")).toBe(false);
    expect(looksLikeApiKey(`xx_${"a".repeat(43)}`)).toBe(false);
    expect(looksLikeApiKey(`mr_${"a".repeat(44)}`)).toBe(false);
    expect(looksLikeApiKey(`mr_${"a".repeat(42)}=`)).toBe(false);
  });
});

describe("bearerKey", () => {
  const h = (value?: string) => new Headers(value === undefined ? {} : { authorization: value });

  it("reads the key from a Bearer header, whatever the scheme's case", () => {
    expect(bearerKey(h("Bearer mr_abc"))).toBe("mr_abc");
    expect(bearerKey(h("bearer mr_abc"))).toBe("mr_abc");
    expect(bearerKey(h("  BEARER   mr_abc  "))).toBe("mr_abc");
  });

  it("gives nothing for another scheme, no key or more than one word", () => {
    expect(bearerKey(h())).toBeNull();
    expect(bearerKey(h("Basic dXNlcjpwYXNz"))).toBeNull();
    expect(bearerKey(h("Bearer"))).toBeNull();
    expect(bearerKey(h("Bearer a b"))).toBeNull();
  });
});

describe("shouldTouch", () => {
  it("writes the first use, then not again for a few minutes", () => {
    const id = `key-${Math.random()}`;
    const t = 1_800_000_000_000;
    expect(shouldTouch(id, null, t)).toBe(true);
    expect(shouldTouch(id, null, t + 1000)).toBe(false);
    expect(shouldTouch(id, null, t + LAST_USED_EVERY_MS)).toBe(true);
  });

  it("goes by the stored time after a restart", () => {
    const id = `key-${Math.random()}`;
    const t = 1_800_000_000_000;
    expect(shouldTouch(id, new Date(t - 1000), t)).toBe(false);
    expect(shouldTouch(id, new Date(t - LAST_USED_EVERY_MS), t)).toBe(true);
  });
});
