import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The three /api/metadata routes the add-a-book flow calls (search,
 * details of a pick, cover candidates). Each asks outside catalogues on the
 * server's behalf, so each needs a session (or the server is an open proxy)
 * and spends from one budget per account: 90 lookups a minute across all
 * three, so one busy tab can't spend another account's or flood the
 * catalogues. Each asks the reader's own catalogues, in their order.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
}));
vi.mock("@/lib/current-user", () => ({
  getPreferences: async () => ({ catalogues: ["nb", "openlibrary"] }),
}));
const searchBooks = vi.fn();
const getBookDetails = vi.fn();
const getCoverCandidates = vi.fn();
vi.mock("@/lib/metadata", async () => {
  const { CataloguesUnreachableError } = await vi.importActual<typeof import("@/lib/metadata")>("@/lib/metadata");
  return {
    CataloguesUnreachableError,
    searchBooks: (...a: unknown[]) => searchBooks(...a),
    getBookDetails: (...a: unknown[]) => getBookDetails(...a),
    getCoverCandidates: (...a: unknown[]) => getCoverCandidates(...a),
  };
});

const search = (await import("@/app/api/metadata/search/route")).GET;
const details = (await import("@/app/api/metadata/details/route")).GET;
const covers = (await import("@/app/api/metadata/covers/route")).GET;
const { CataloguesUnreachableError } = await import("@/lib/metadata");
const { METADATA_LOOKUPS_PER_MINUTE } = await import("@/lib/rate-limit");

const req = (path: string) => new Request(`http://localhost${path}`);

beforeEach(() => {
  currentUserId = `reader-${Math.random()}`;
  searchBooks.mockReset().mockResolvedValue([{ title: "Dune" }]);
  getBookDetails.mockReset().mockResolvedValue({ description: "Sand." });
  getCoverCandidates.mockReset().mockResolvedValue([{ url: "https://x/1.jpg", source: "nb" }]);
});

describe("/api/metadata", () => {
  it("needs a session, and asks no catalogue without one", async () => {
    currentUserId = null;
    for (const res of [
      await search(req("/api/metadata/search?q=dune")),
      await details(req("/api/metadata/details?isbn=9780441013593")),
      await covers(req("/api/metadata/covers?title=Dune")),
    ]) {
      expect(res.status).toBe(401);
    }
    expect(searchBooks).not.toHaveBeenCalled();
    expect(getBookDetails).not.toHaveBeenCalled();
    expect(getCoverCandidates).not.toHaveBeenCalled();
  });

  it("searches the reader's catalogues, in their order, for three letters or more", async () => {
    const res = await search(req("/api/metadata/search?q=%20dune%20"));
    expect(await res.json()).toEqual({ results: [{ title: "Dune" }] });
    expect(searchBooks).toHaveBeenCalledWith("dune", ["nb", "openlibrary"]);

    for (const q of ["", "?q=", "?q=du", "?q=%20%20du%20"]) {
      expect(await (await search(req(`/api/metadata/search${q}`))).json()).toEqual({ results: [] });
    }
    expect(searchBooks).toHaveBeenCalledTimes(1);
  });

  it("says when no catalogue could be reached, rather than \"no matches\"", async () => {
    searchBooks.mockRejectedValue(new CataloguesUnreachableError());
    const res = await search(req("/api/metadata/search?q=dune"));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ results: [], error: "Couldn’t reach the book catalogues" });

    // Anything else is a real fault, not an outage to paper over.
    searchBooks.mockRejectedValue(new Error("bug"));
    await expect(search(req("/api/metadata/search?q=dune"))).rejects.toThrow("bug");
  });

  it("gets a pick's details from what the search gave", async () => {
    const res = await details(req("/api/metadata/details?olid=OL45883W&isbn=9780441013593&title=Dune&author=Frank%20Herbert"));
    expect(await res.json()).toEqual({ details: { description: "Sand." } });
    expect(getBookDetails).toHaveBeenCalledWith(
      { openLibraryId: "OL45883W", isbn: "9780441013593", title: "Dune", author: "Frank Herbert" },
      ["nb", "openlibrary"],
    );
  });

  it("finds covers by ISBN as typed on a barcode or by title, and asks nothing with neither", async () => {
    await covers(req("/api/metadata/covers?isbn=978-0 441-01359-3&title=%20Dune%20&author="));
    expect(getCoverCandidates).toHaveBeenCalledWith({ isbn: "9780441013593", title: "Dune", author: null }, ["nb", "openlibrary"]);

    const none = await covers(req("/api/metadata/covers?isbn=%20-%20&title=%20"));
    expect(await none.json()).toEqual({ covers: [] });
    expect(getCoverCandidates).toHaveBeenCalledTimes(1);
  });

  it("spends one budget across all three, per account", async () => {
    const routes = [
      () => search(req("/api/metadata/search?q=dune")),
      () => details(req("/api/metadata/details?isbn=9780441013593")),
      () => covers(req("/api/metadata/covers?title=Dune")),
    ];
    for (let i = 0; i < METADATA_LOOKUPS_PER_MINUTE; i++) expect((await routes[i % 3]()).status).toBe(200);
    for (const route of routes) {
      const res = await route();
      expect(res.status).toBe(429);
      expect(res.headers.get("retry-after")).toBe("60");
    }
    const asked = searchBooks.mock.calls.length + getBookDetails.mock.calls.length + getCoverCandidates.mock.calls.length;
    expect(asked).toBe(METADATA_LOOKUPS_PER_MINUTE);

    currentUserId = `${currentUserId}-someone-else`;
    expect((await routes[0]()).status).toBe(200);
  });
});
