import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));
const { registrationMode } = await import("@/lib/registration");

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
