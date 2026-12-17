import { describe, expect, it } from "vitest";
import robots from "./robots";

describe("robots.txt", () => {
  it("asks every crawler to stay away from the whole server", () => {
    expect(robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });
});
