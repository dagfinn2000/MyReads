import { describe, expect, it } from "vitest";
import { limitAddress, withoutPort } from "@/lib/ip-address";

describe("withoutPort", () => {
  it("leaves the port and brackets some proxies add off", () => {
    expect(withoutPort("203.0.113.9:51234")).toBe("203.0.113.9");
    expect(withoutPort("[2001:db8::1]:443")).toBe("2001:db8::1");
    expect(withoutPort("[2001:db8::1]")).toBe("2001:db8::1");
  });

  it("keeps anything else as it is", () => {
    for (const a of ["203.0.113.9", "2001:db8::1", "2001:db8::1:443", "unknown", ""]) expect(withoutPort(a)).toBe(a);
  });
});

describe("limitAddress", () => {
  it("counts every address of one /64 as one, however it's written", () => {
    const one = limitAddress("2001:db8:1:2::1");
    expect(one).toBe("2001:db8:1:2::/64");
    expect(limitAddress("2001:DB8:1:2:ffff:ffff:ffff:ffff")).toBe(one);
    expect(limitAddress("2001:0db8:0001:0002:0:0:0:9%eth0")).toBe(one);
    expect(limitAddress("2001:db8:1:3::1")).not.toBe(one);
  });

  it("counts an IPv4 address as itself, in either form", () => {
    expect(limitAddress("203.0.113.9")).toBe("203.0.113.9");
    expect(limitAddress("::ffff:203.0.113.9")).toBe("203.0.113.9");
    expect(limitAddress("::ffff:cb00:7109")).toBe("203.0.113.9");
  });

  it("counts what isn't an address as it is", () => {
    for (const a of ["unknown", "proxy.internal", "1:2:3", "a:b"]) expect(limitAddress(a)).toBe(a);
  });
});
