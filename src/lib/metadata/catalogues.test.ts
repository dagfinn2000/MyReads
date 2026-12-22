import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * What the three catalogues answer, read into MyReads' own shape: Open
 * Library, Google Books and the National Library of Norway (nb.no). Each
 * answers in its own format, and a change there shows up here as books
 * with no author, no cover or the wrong ISBN, so their answers are stood
 * in for by recorded shapes and the reading is checked. Also: an outage is
 * told apart from "no matches", Google is never asked without a key, and
 * the cover picker gives every catalogue a fair share.
 */

// The catalogues' own names pass the guard without asking DNS; an address
// on the server's own network still meets the real guard.
vi.mock("@/lib/net-guard", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/net-guard")>();
  const { isIP } = await import("node:net");
  return {
    ...real,
    checkUrlAllowed: async (url: string) =>
      isIP(new URL(url).hostname.replace(/^\[|\]$/g, "")) ? real.checkUrlAllowed(url) : { ok: true },
  };
});

// Straight through: the database-backed cache is tested on its own.
vi.mock("@/lib/metadata/cache", () => ({
  cachedLookup: (_source: string, _query: string, fetcher: () => Promise<unknown>) => fetcher().catch(() => null),
}));

const { searchOpenLibrary, getOpenLibraryDetails, getOpenLibraryEdition } = await import("@/lib/metadata/openlibrary");
const { searchGoogleBooks, getGoogleBooksDetails } = await import("@/lib/metadata/googlebooks");
const { searchNb, getNbCoverByIsbn } = await import("@/lib/metadata/nb");
const { getCoverCandidates } = await import("@/lib/metadata");

type Answer = { status?: number; json?: unknown; headers?: Record<string, string> } | Error;
let routes: (url: URL, init?: RequestInit) => Answer;
const asked: { url: URL; init?: RequestInit }[] = [];

beforeEach(() => {
  asked.length = 0;
  delete process.env.GOOGLE_BOOKS_API_KEY;
  routes = () => ({ status: 404 });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      asked.push({ url, init });
      const a = routes(url, init);
      if (a instanceof Error) throw a;
      return new Response(a.json === undefined ? null : JSON.stringify(a.json), { status: a.status ?? 200, headers: a.headers });
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Open Library", () => {
  it("reads search results, preferring an ISBN-13 and skipping rows without a title", async () => {
    routes = () => ({
      json: {
        docs: [
          {
            key: "/works/OL45883W",
            title: "Dune",
            author_name: ["Frank Herbert"],
            isbn: ["0441013597", "9780441013593"],
            cover_i: 12345,
            first_publish_year: 1965,
            number_of_pages_median: 604,
            language: ["eng"],
          },
          { key: "/works/OL1W", author_name: ["No Title"] },
          { title: "Bare", language: ["eng", "fre"] },
        ],
      },
    });
    const results = await searchOpenLibrary("dune", 6);
    expect(results).toEqual([
      {
        title: "Dune",
        authors: ["Frank Herbert"],
        isbn: "9780441013593",
        coverUrl: "https://covers.openlibrary.org/b/id/12345-L.jpg",
        description: null,
        pageCount: 604,
        publishedDate: "1965",
        tags: [],
        openLibraryId: "OL45883W",
        language: "English",
        source: "openlibrary",
      },
      // A work in several languages says nothing about this edition's.
      expect.objectContaining({ title: "Bare", authors: [], isbn: null, coverUrl: null, openLibraryId: null, language: null }),
    ]);
    const { url, init } = asked[0];
    expect(url.origin + url.pathname).toBe("https://openlibrary.org/search.json");
    expect(url.searchParams.get("q")).toBe("dune");
    expect(url.searchParams.get("limit")).toBe("6");
    // Open Library asks clients to say who they are.
    expect(new Headers(init?.headers).get("user-agent")).toMatch(/myreads/);
  });

  it("tells an outage from no matches", async () => {
    routes = () => ({ json: {} });
    expect(await searchOpenLibrary("zzz")).toEqual([]);
    routes = () => ({ status: 503 });
    await expect(searchOpenLibrary("dune")).rejects.toThrow(/unavailable/i);
    routes = () => new TypeError("fetch failed");
    await expect(searchOpenLibrary("dune")).rejects.toThrow(/unavailable/i);
  });

  it("reads a work's description in either shape, keeping a few short, useful subjects", async () => {
    routes = () => ({
      json: {
        description: { type: "/type/text", value: "Spice and sand." },
        subjects: [
          "Science Fiction",
          "Accessible book",
          "Protected DAISY",
          "Reading Level-Grade 11",
          "A subject far too long to be any use as a tag",
          "Deserts",
          "Ecology",
          "Messiahs",
          "Politics",
          "Religion",
        ],
      },
    });
    expect(await getOpenLibraryDetails("OL45883W")).toEqual({
      description: "Spice and sand.",
      pageCount: null,
      tags: ["science fiction", "deserts", "ecology", "messiahs", "politics"],
      coverUrl: null,
    });
    // Its first cover that's still there, by id.
    routes = () => ({ json: { covers: [-1, 8231856, 99] } });
    expect((await getOpenLibraryDetails("OL45883W")).coverUrl).toBe("https://covers.openlibrary.org/b/id/8231856-L.jpg");
    routes = () => ({ json: { description: "Plain text." } });
    expect((await getOpenLibraryDetails("OL45883W")).description).toBe("Plain text.");
    routes = () => ({ status: 404 });
    expect(await getOpenLibraryDetails("OL0W")).toEqual({ description: null, pageCount: null, tags: [], coverUrl: null });
  });

  it("keeps a work id from reaching any other address", async () => {
    await getOpenLibraryDetails("../../authors/OL1A?x=1");
    expect(asked[0].url.origin).toBe("https://openlibrary.org");
    expect(asked[0].url.pathname).toBe("/works/..%2F..%2Fauthors%2FOL1A%3Fx%3D1.json");
  });

  it("reads one edition's own page count and its work, by ISBN", async () => {
    routes = (url) => (url.pathname === "/isbn/9780441013593.json" ? { json: { number_of_pages: 896, works: [{ key: "/works/OL45883W" }] } } : { status: 404 });
    const none = { language: null, translatedFrom: null, translators: [] };
    expect(await getOpenLibraryEdition("978-0-441-01359-3")).toEqual({ pageCount: 896, workId: "OL45883W", coverUrl: null, ...none });

    routes = () => ({ json: { number_of_pages: -3, works: [], covers: ["x", 0] } });
    expect(await getOpenLibraryEdition("9780441013593")).toEqual({ pageCount: null, workId: null, coverUrl: null, ...none });
    routes = () => ({ json: { number_of_pages: "lots", covers: [12] } });
    expect(await getOpenLibraryEdition("9780441013593")).toEqual({
      pageCount: null,
      workId: null,
      coverUrl: "https://covers.openlibrary.org/b/id/12-L.jpg",
      ...none,
    });
    // A translation: its language, the original's and who translated it.
    routes = () => ({
      json: {
        languages: [{ key: "/languages/eng" }],
        translated_from: [{ key: "/languages/jpn" }],
        contributors: [
          { role: "Translator", name: "Jay Rubin" },
          { role: "Cover art", name: "Someone Else" },
        ],
      },
    });
    expect(await getOpenLibraryEdition("9780441013593")).toMatchObject({
      language: "English",
      translatedFrom: "Japanese",
      translators: ["Jay Rubin"],
    });
    routes = () => ({ status: 404 });
    expect(await getOpenLibraryEdition("9780441013593")).toBeNull();

    asked.length = 0;
    expect(await getOpenLibraryEdition("not an isbn")).toBeNull();
    expect(asked).toEqual([]);
  });
});

describe("Google Books", () => {
  const volume = {
    volumeInfo: {
      title: "Dune",
      authors: ["Frank Herbert"],
      description: "A desert planet.",
      pageCount: 617,
      publishedDate: "2005-08-02",
      categories: ["Fiction", "Science Fiction", "Classics", "Space Opera", "Adventure", "Extra"],
      language: "en",
      industryIdentifiers: [
        { type: "ISBN_10", identifier: "0441013597" },
        { type: "ISBN_13", identifier: "9780441013593" },
      ],
      imageLinks: { thumbnail: "http://books.google.com/books/content?id=x&zoom=1" },
    },
  };

  it("isn't asked at all without an API key", async () => {
    expect(await searchGoogleBooks("dune")).toEqual([]);
    expect(await getGoogleBooksDetails({ isbn: "9780441013593" })).toBeNull();
    expect(asked).toEqual([]);
  });

  it("reads search results, with an https cover and the ISBN-13", async () => {
    process.env.GOOGLE_BOOKS_API_KEY = "key-123";
    routes = () => ({ json: { items: [volume, { volumeInfo: { authors: ["No title"] } }, {}] } });
    expect(await searchGoogleBooks("dune", 6)).toEqual([
      {
        title: "Dune",
        authors: ["Frank Herbert"],
        isbn: "9780441013593",
        coverUrl: "https://books.google.com/books/content?id=x&zoom=1",
        description: "A desert planet.",
        pageCount: 617,
        publishedDate: "2005-08-02",
        tags: ["fiction", "science fiction", "classics", "space opera", "adventure"],
        openLibraryId: null,
        language: "English",
        source: "googlebooks",
      },
    ]);
    expect(asked[0].url.searchParams.get("key")).toBe("key-123");
    expect(asked[0].url.searchParams.get("maxResults")).toBe("6");

    routes = () => ({ status: 403 });
    await expect(searchGoogleBooks("dune")).rejects.toThrow(/unavailable/i);
  });

  it("looks one book up by ISBN when it has one, else by title and author", async () => {
    process.env.GOOGLE_BOOKS_API_KEY = "key-123";
    routes = () => ({ json: { items: [volume] } });
    expect(await getGoogleBooksDetails({ isbn: "9780441013593", title: "Dune" })).toMatchObject({
      description: "A desert planet.",
      pageCount: 617,
      coverUrl: "https://books.google.com/books/content?id=x&zoom=1",
    });
    await getGoogleBooksDetails({ title: "Dune", author: "Frank Herbert" });
    await getGoogleBooksDetails({ title: "Dune" });
    expect(asked.map((a) => a.url.searchParams.get("q"))).toEqual([
      "isbn:9780441013593",
      'intitle:"Dune" inauthor:"Frank Herbert"',
      'intitle:"Dune"',
    ]);
    expect(await getGoogleBooksDetails({})).toBeNull();
    routes = () => ({ json: {} });
    expect(await getGoogleBooksDetails({ isbn: "9780441013593" })).toBeNull();
  });

  it("keeps quotes in a title from ending the phrase early", async () => {
    process.env.GOOGLE_BOOKS_API_KEY = "key-123";
    routes = () => ({ json: {} });
    await getGoogleBooksDetails({ title: '"Surely You\'re Joking, Mr. Feynman!"', author: 'Richard "Dick" Feynman' });
    expect(asked[0].url.searchParams.get("q")).toBe(
      'intitle:"Surely You\'re Joking, Mr. Feynman!" inauthor:"Richard Dick Feynman"',
    );
  });
});

describe("nb.no", () => {
  const item = (over: Record<string, unknown> = {}) => ({
    metadata: {
      title: "Snømannen",
      creators: ["Nesbø, Jo"],
      identifiers: { isbn13: ["9788203193538"], isbn10: ["8203193530"] },
      originInfo: { issued: "2007" },
      pageCount: 448,
      ...over,
    },
    _links: { thumbnail_large: { href: "https://www.nb.no/services/image/resolver/URN:NBN:no-nb_digibok_1/full/0,200/0/default.jpg" } },
  });

  it("reads books, turning \"Nesbø, Jo\" into \"Jo Nesbø\"", async () => {
    routes = () => ({
      json: {
        _embedded: {
          items: [
            item(),
            item({ creators: ["Jo Nesbø", "Hansen, Hans, jr.", "Solo"], identifiers: { isbn10: ["8203193530"] } }),
            { metadata: { creators: ["No title"] } },
          ],
        },
      },
    });
    const results = await searchNb("snømannen", 6);
    expect(results).toEqual([
      {
        title: "Snømannen",
        authors: ["Jo Nesbø"],
        isbn: "9788203193538",
        coverUrl: expect.stringContaining("nb.no"),
        description: null,
        pageCount: 448,
        publishedDate: "2007",
        tags: [],
        openLibraryId: null,
        source: "nb",
      },
      expect.objectContaining({ authors: ["Jo Nesbø", "Hansen, Hans, jr.", "Solo"], isbn: "8203193530" }),
    ]);
    expect(asked[0].url.searchParams.get("filter")).toBe("mediatype:bøker");
    expect(asked[0].url.searchParams.get("size")).toBe("6");

    routes = () => ({ status: 500 });
    await expect(searchNb("snømannen")).rejects.toThrow(/unavailable/i);
  });

  it("finds the cover of one edition by its ISBN", async () => {
    routes = () => ({ json: { _embedded: { items: [item()] } } });
    expect(await getNbCoverByIsbn("9788203193538")).toMatch(/nb\.no/);
    expect(asked[0].url.searchParams.get("q")).toBe("isbn:9788203193538");
    routes = () => ({ json: { _embedded: { items: [] } } });
    expect(await getNbCoverByIsbn("9788203193538")).toBeNull();
  });
});

describe("the cover picker", () => {
  const olDoc = (n: number) => ({ title: `OL ${n}`, cover_i: n });
  const gbItem = (n: number) => ({ volumeInfo: { title: `GB ${n}`, imageLinks: { thumbnail: `http://gb.example/${n}` } } });
  const nbItem = (n: number) => ({ metadata: { title: `NB ${n}` }, _links: { thumbnail_large: { href: `https://nb.example/${n}` } } });

  beforeEach(() => {
    process.env.GOOGLE_BOOKS_API_KEY = "key-123";
    routes = (url, init) => {
      if (url.hostname === "covers.openlibrary.org") return init?.method === "HEAD" ? { status: 200 } : { status: 404 };
      if (url.hostname === "openlibrary.org") return { json: { docs: [1, 2, 3, 4, 5, 6].map(olDoc) } };
      if (url.hostname === "www.googleapis.com") {
        return url.searchParams.get("q")!.startsWith("isbn:")
          ? { json: { items: [gbItem(99)] } }
          : { json: { items: [1, 2, 3, 4, 5, 6].map(gbItem) } };
      }
      if (url.hostname === "api.nb.no") {
        return url.searchParams.get("q")!.startsWith("isbn:")
          ? { json: { _embedded: { items: [nbItem(99)] } } }
          : { json: { _embedded: { items: [1, 2, 3].map(nbItem) } } };
      }
      return { status: 404 };
    };
  });

  it("puts each catalogue's own edition first, then takes turns, twelve at most", async () => {
    const covers = await getCoverCandidates({ isbn: "9780441013593", title: "Dune", author: "Frank Herbert" });
    expect(covers).toHaveLength(12);
    expect(covers.slice(0, 3)).toEqual([
      { url: "https://covers.openlibrary.org/b/isbn/9780441013593-L.jpg?default=false", source: "openlibrary" },
      { url: "https://gb.example/99", source: "googlebooks" },
      { url: "https://nb.example/99", source: "nb" },
    ]);
    // Taking turns, so nb.no's covers show although it found fewest.
    expect(covers.slice(3, 9).map((c) => c.source)).toEqual(["openlibrary", "googlebooks", "nb", "openlibrary", "googlebooks", "nb"]);
    expect(covers.filter((c) => c.source === "nb")).toHaveLength(4);
  });

  it("asks only the reader's catalogues, in their order", async () => {
    const covers = await getCoverCandidates({ isbn: "9780441013593", title: "Dune" }, ["nb", "openlibrary"]);
    expect(covers[0]).toEqual({ url: "https://nb.example/99", source: "nb" });
    expect(covers.some((c) => c.source === "googlebooks")).toBe(false);
    expect(asked.some((a) => a.url.hostname === "www.googleapis.com")).toBe(false);
  });

  it("gives what it can when catalogues fail, and nothing twice", async () => {
    const base = routes;
    routes = (url, init) => (url.hostname === "api.nb.no" ? new TypeError("fetch failed") : base(url, init));
    const covers = await getCoverCandidates({ title: "Dune" });
    expect(covers.every((c) => c.source !== "nb")).toBe(true);
    expect(new Set(covers.map((c) => c.url)).size).toBe(covers.length);
    expect(covers.length).toBeGreaterThan(0);
  });
});

describe("what a catalogue may answer", () => {
  it("follows a catalogue's redirect, but not into the server's own network", async () => {
    routes = (url) =>
      url.pathname === "/isbn/9780441013593.json"
        ? { status: 302, headers: { Location: "/books/OL1M.json" } }
        : url.pathname === "/books/OL1M.json"
          ? { json: { number_of_pages: 412 } }
          : { status: 404 };
    expect((await getOpenLibraryEdition("9780441013593"))?.pageCount).toBe(412);

    asked.length = 0;
    routes = (url) =>
      url.hostname === "openlibrary.org"
        ? { status: 302, headers: { Location: "http://127.0.0.1:2375/containers/json" } }
        : { json: [{ Id: "secret" }] };
    await expect(searchOpenLibrary("dune")).rejects.toThrow(/unavailable/);
    expect(asked.map((a) => a.url.hostname)).toEqual(["openlibrary.org"]);
  });

  it("keeps only as many books as were asked for, and a sensible number of authors", async () => {
    const many = Array.from({ length: 20_000 }, (_, i) => ({ key: `/works/OL${i}W`, title: `Book ${i}` }));
    routes = () => ({ json: { docs: many } });
    expect(await searchOpenLibrary("dune", 6)).toHaveLength(6);

    routes = () => ({ json: { docs: [{ title: "Crowded", author_name: Array.from({ length: 5000 }, (_, i) => `A${i}`) }] } });
    expect((await searchOpenLibrary("crowded"))[0].authors).toHaveLength(20);

    routes = () => ({ json: { _embedded: { items: Array.from({ length: 5000 }, () => ({ metadata: { title: "T" } })) } } });
    expect(await searchNb("t", 10)).toHaveLength(10);

    process.env.GOOGLE_BOOKS_API_KEY = "k";
    routes = () => ({ json: { items: Array.from({ length: 5000 }, () => ({ volumeInfo: { title: "T" } })) } });
    expect(await searchGoogleBooks("t", 10)).toHaveLength(10);
  });

  it("reads an answer that isn't the shape it should be as no books, not a crash", async () => {
    routes = () => ({ json: { docs: "lots" } });
    expect(await searchOpenLibrary("dune")).toEqual([]);
    routes = () => ({ json: { docs: [{ title: "Odd", author_name: "Frank Herbert" }] } });
    expect((await searchOpenLibrary("odd"))[0].authors).toEqual([]);
  });

  it("counts an answer over the ceiling as the catalogue being down", async () => {
    routes = () => ({ json: { docs: [{ title: "x".repeat(3 * 1024 * 1024) }] } });
    await expect(searchOpenLibrary("dune")).rejects.toThrow(/unavailable/);
  });
});
