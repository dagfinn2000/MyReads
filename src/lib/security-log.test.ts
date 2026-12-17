import { afterEach, describe, expect, it, vi } from "vitest";
import { securityLine, securityLog, type SecurityDetails } from "@/lib/security-log";
import { serverErrorLine } from "@/lib/server-error-log";

const at = new Date("2026-12-17T12:00:00.000Z");

describe("securityLine", () => {
  it("is one JSON line with when, what, who and where", () => {
    const line = securityLine("sign-in-failed", { username: "dagny", ip: "203.0.113.9", method: "password", reason: "wrong password" }, at);
    expect(line).not.toContain("\n");
    expect(JSON.parse(line)).toEqual({
      time: "2026-12-17T12:00:00.000Z",
      level: "warn",
      kind: "security",
      event: "sign-in-failed",
      username: "dagny",
      ip: "203.0.113.9",
      method: "password",
      reason: "wrong password",
    });
    expect(JSON.parse(securityLine("sign-in", { userId: "u1" }, at)).level).toBe("info");
  });

  it("writes only its own fields, so no password, token or email can reach the log", () => {
    const sneaky = { userId: "u1", password: "hunter2hunter2hunter2", token: "eyJ…", email: "a@b.c" } as SecurityDetails;
    const record = JSON.parse(securityLine("password-changed", sneaky, at));
    expect(Object.keys(record).sort()).toEqual(["event", "kind", "level", "time", "userId"]);
    expect(securityLine("password-changed", sneaky, at)).not.toMatch(/hunter2|eyJ|a@b\.c/);
  });

  it("keeps a typed name to one short line", () => {
    const record = JSON.parse(securityLine("sign-in-failed", { username: `evil\n{"event":"sign-in"}${"x".repeat(500)}` }, at));
    expect(record.username).not.toContain("\n");
    expect(record.username.length).toBe(200);
    expect(record.event).toBe("sign-in-failed");
  });
});

describe("securityLog", () => {
  afterEach(() => vi.restoreAllMocks());

  it("writes failures as warnings and the rest as info", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    securityLog("sign-in-locked", { username: "dagny" });
    securityLog("sign-out", { userId: "u1" });
    expect(JSON.parse(warn.mock.calls[0][0]).event).toBe("sign-in-locked");
    expect(JSON.parse(log.mock.calls[0][0]).event).toBe("sign-out");
  });
});

describe("serverErrorLine", () => {
  const request = { path: "/api/email/unsubscribe?u=1&t=secret-key", method: "GET" };
  const context = { routePath: "/api/email/unsubscribe", routeType: "route" };

  it("names the route, digest and error, without the query string", () => {
    const error = Object.assign(new TypeError("boom"), { digest: "123456" });
    const record = JSON.parse(serverErrorLine(error, request, context, at)!);
    expect(record).toEqual({
      time: "2026-12-17T12:00:00.000Z",
      level: "error",
      kind: "server-error",
      method: "GET",
      path: "/api/email/unsubscribe",
      route: "/api/email/unsubscribe",
      routeType: "route",
      digest: "123456",
      error: "TypeError: boom",
    });
  });

  it("leaves out redirects and not-found, which aren't faults", () => {
    expect(serverErrorLine(Object.assign(new Error("NEXT_REDIRECT"), { digest: "NEXT_REDIRECT;replace;/login;307;" }), request, context)).toBeNull();
    expect(serverErrorLine(Object.assign(new Error("x"), { digest: "NEXT_HTTP_ERROR_FALLBACK;404" }), request, context)).toBeNull();
  });
});
