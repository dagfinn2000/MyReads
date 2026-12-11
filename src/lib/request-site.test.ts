import { describe, expect, it } from "vitest";
import { fromAnotherSite, loadedAsSubresource } from "@/lib/request-site";

/**
 * Telling MyReads' own pages from another app's (lib/request-site.ts): by
 * Sec-Fetch-Site when the browser sends it, else by Origin against the
 * address asked for. A request with neither (a script, curl) is taken.
 */

const h = (headers: Record<string, string>) => new Headers(headers);

describe("fromAnotherSite", () => {
  it("takes the app's own pages, the reader's own address bar and scripts", () => {
    expect(fromAnotherSite(h({ "sec-fetch-site": "same-origin" }))).toBe(false);
    expect(fromAnotherSite(h({ "sec-fetch-site": "none" }))).toBe(false);
    expect(fromAnotherSite(h({}))).toBe(false);
    expect(fromAnotherSite(h({ host: "books.example.com" }))).toBe(false);
  });

  it("refuses a page of another site, or of another origin on the same site", () => {
    expect(fromAnotherSite(h({ "sec-fetch-site": "cross-site" }))).toBe(true);
    expect(fromAnotherSite(h({ "sec-fetch-site": "same-site" }))).toBe(true);
    // The browser's word wins over an Origin that looks right.
    expect(
      fromAnotherSite(h({ "sec-fetch-site": "same-site", origin: "https://books.example.com", host: "books.example.com" })),
    ).toBe(true);
  });

  it("goes by Origin when the browser doesn't say Sec-Fetch-Site", () => {
    expect(fromAnotherSite(h({ origin: "https://books.example.com", host: "books.example.com" }))).toBe(false);
    expect(fromAnotherSite(h({ origin: "http://localhost:3000", host: "localhost:3000" }))).toBe(false);
    expect(fromAnotherSite(h({ origin: "https://BOOKS.example.com", host: "books.example.com" }))).toBe(false);
    // Behind a proxy that names the address it was asked for.
    expect(
      fromAnotherSite(h({ origin: "https://books.example.com", "x-forwarded-host": "books.example.com", host: "app:3000" })),
    ).toBe(false);

    expect(fromAnotherSite(h({ origin: "https://photos.example.com", host: "books.example.com" }))).toBe(true);
    expect(fromAnotherSite(h({ origin: "http://localhost:8080", host: "localhost:3000" }))).toBe(true);
    expect(fromAnotherSite(h({ origin: "null", host: "books.example.com" }))).toBe(true);
    expect(fromAnotherSite(h({ origin: "https://books.example.com" }))).toBe(true);
  });
});

describe("loadedAsSubresource", () => {
  it("refuses a picture, a script, a stylesheet and the like", () => {
    for (const dest of ["image", "style", "script", "font", "audio", "video", "track", "object", "embed", "IMAGE"]) {
      expect(loadedAsSubresource(h({ "sec-fetch-dest": dest })), dest).toBe(true);
    }
  });

  it("takes a link opened or downloaded, the app's own fetches, and scripts", () => {
    for (const dest of ["document", "empty", "iframe"]) {
      expect(loadedAsSubresource(h({ "sec-fetch-dest": dest })), dest).toBe(false);
    }
    expect(loadedAsSubresource(h({}))).toBe(false);
  });
});
