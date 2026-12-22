import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
const { registrationMode, setupCode, setupCodeMatches } = await import("@/lib/registration");
const { setupCode: commandSetupCode } = await import("../../scripts/myreads.mjs");

afterEach(() => {
  delete process.env.REGISTRATION;
  delete process.env.DISABLE_REGISTRATION;
});

describe("registrationMode", () => {
  it("takes only the first account unless told otherwise", () => {
    expect(registrationMode()).toBe("first");
    process.env.REGISTRATION = "something else";
    expect(registrationMode()).toBe("first");
    process.env.DISABLE_REGISTRATION = "false";
    expect(registrationMode()).toBe("first");
  });

  it("reads open and closed, in any case", () => {
    process.env.REGISTRATION = " Open ";
    expect(registrationMode()).toBe("open");
    process.env.REGISTRATION = "CLOSED";
    expect(registrationMode()).toBe("closed");
  });

  it("is closed by the older DISABLE_REGISTRATION=true, whatever REGISTRATION says", () => {
    process.env.REGISTRATION = "open";
    process.env.DISABLE_REGISTRATION = "true";
    expect(registrationMode()).toBe("closed");
  });
});

describe("setupCode", () => {
  const secret = "a server's own secret, long enough to be one";

  it("is sixteen hexadecimal digits in fours, the same each time, and another for another secret", () => {
    const code = setupCode(secret)!;
    expect(code).toMatch(/^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/);
    expect(setupCode(secret)).toBe(code);
    expect(setupCode(`${secret}!`)).not.toBe(code);
    expect(setupCode("")).toBeNull();
  });

  it("is the one the myreads command shows", () => {
    expect(commandSetupCode(secret)).toBe(setupCode(secret));
  });

  it("takes the code however it was typed, and nothing else", () => {
    const code = setupCode(secret)!;
    for (const typed of [code, code.toUpperCase(), code.replace(/-/g, ""), ` ${code.replace(/-/g, " ")} `]) {
      expect(setupCodeMatches(typed, secret), typed).toBe(true);
    }
    for (const typed of [undefined, null, 42, "", code.slice(0, -1), `${code}0`, setupCode(`${secret}!`), "x".repeat(200)]) {
      expect(setupCodeMatches(typed, secret), String(typed)).toBe(false);
    }
    expect(setupCodeMatches(code, "")).toBe(false);
  });
});
