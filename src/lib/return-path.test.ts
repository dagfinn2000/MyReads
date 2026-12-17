import { describe, expect, it } from "vitest";
import { returnPath, signInHref } from "./return-path";

describe("returnPath", () => {
  it("goes back to the page that asked for the sign-in", () => {
    expect(returnPath("/books/abc")).toBe("/books/abc");
    expect(returnPath("/stats?range=year#goal")).toBe("/stats?range=year#goal");
    expect(returnPath("/friends?invite=t0k3n")).toBe("/friends?invite=t0k3n");
  });

  it("keeps only the path of a whole address, whichever site it names", () => {
    // What the proxy sends: the server's own listening address.
    expect(returnPath("http://0.0.0.0:3000/books/abc?view=spines")).toBe("/books/abc?view=spines");
    expect(returnPath("https://evil.example/account")).toBe("/account");
  });

  it("never sends the reader to another site", () => {
    for (const raw of [
      "//evil.example/books",
      "/\\evil.example/books",
      "\\\\evil.example",
      "http://myreads.example//evil.example/books",
      "javascript:alert(1)",
      "data:text/html,hi",
      "mailto:someone@example.test",
    ]) {
      const back = returnPath(raw);
      expect(back.startsWith("/"), raw).toBe(true);
      expect(back.startsWith("//"), raw).toBe(false);
      expect(new URL(back, "https://myreads.example").origin, raw).toBe("https://myreads.example");
    }
  });

  it("answers the library for no address or one that isn't a page", () => {
    for (const raw of [null, undefined, "", "/login", "/login?callbackUrl=/books", "/register?invite=x", "/api/export", "/_next/static/x.js", "/offline"]) {
      expect(returnPath(raw), String(raw)).toBe("/");
    }
    // Only those exact sections, not pages that start with the same letters.
    expect(returnPath("/apiary")).toBe("/apiary");
    expect(returnPath("/books/login")).toBe("/books/login");
  });
});

describe("signInHref", () => {
  it("asks the sign-in page to come back", () => {
    expect(signInHref("/friends?invite=a b")).toBe("/login?callbackUrl=%2Ffriends%3Finvite%3Da%2520b");
    expect(returnPath(new URL(signInHref("/friends?invite=t0k3n"), "http://x").searchParams.get("callbackUrl"))).toBe(
      "/friends?invite=t0k3n",
    );
  });

  it("is plain /login when there is nowhere to come back to", () => {
    expect(signInHref("/")).toBe("/login");
    expect(signInHref("/login")).toBe("/login");
  });
});
