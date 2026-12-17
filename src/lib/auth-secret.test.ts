import { afterEach, describe, expect, it } from "vitest";
import { authSecretProblem, requireAuthSecret } from "@/lib/auth-secret";

describe("authSecretProblem", () => {
  it("refuses a missing or empty secret", () => {
    expect(authSecretProblem(undefined)).toMatch(/not set/);
    expect(authSecretProblem("")).toMatch(/not set/);
    expect(authSecretProblem("   ")).toMatch(/not set/);
  });

  it("refuses the example values this project has printed", () => {
    for (const value of [
      "generate-a-random-32-byte-base64-string",
      "GENERATE-A-RANDOM-32-BYTE-BASE64-STRING",
      " build-time-dummy-secret ",
      "ci-secret-for-the-compose-check",
      "change-me-to-something-random",
      "please-replace-me-with-something-long-and-random",
      "my-placeholder-secret-for-this-server-xyz",
    ]) {
      expect(authSecretProblem(value), value).toMatch(/example value/);
    }
  });

  it("refuses a secret under 32 characters", () => {
    expect(authSecretProblem("Zx8pQ2vN7rT4kL9mW3sY6bH1cJ5fD0g")).toMatch(/31 characters long/);
  });

  it("refuses a long value that is only a pattern", () => {
    expect(authSecretProblem("a".repeat(64))).toMatch(/simple pattern/);
    expect(authSecretProblem("12".repeat(30))).toMatch(/simple pattern/);
  });

  it("accepts what openssl rand -base64 32 makes", () => {
    expect(authSecretProblem("Zx8pQ2vN7rT4kL9mW3sY6bH1cJ5fD0gA+e/uRiOoPq=")).toBeNull();
    expect(authSecretProblem("3q2+7wABRERVZnd4eXp7fH1+f4CBgoOEhYaHiImKi4w=")).toBeNull();
  });
});

describe("requireAuthSecret", () => {
  const saved = process.env.AUTH_SECRET;
  afterEach(() => {
    if (saved === undefined) delete process.env.AUTH_SECRET;
    else process.env.AUTH_SECRET = saved;
  });

  it("throws rather than sign with an empty key", () => {
    delete process.env.AUTH_SECRET;
    expect(() => requireAuthSecret()).toThrow(/not set/);
    process.env.AUTH_SECRET = "";
    expect(() => requireAuthSecret()).toThrow(/not set/);
  });

  it("returns the secret when there is one", () => {
    process.env.AUTH_SECRET = "Zx8pQ2vN7rT4kL9mW3sY6bH1cJ5fD0gA+e/uRiOoPq=";
    expect(requireAuthSecret()).toBe("Zx8pQ2vN7rT4kL9mW3sY6bH1cJ5fD0gA+e/uRiOoPq=");
  });
});
