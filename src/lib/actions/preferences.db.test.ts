import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OWN_THEME_NAME_MAX } from "@/lib/own-themes";
import { prisma } from "@/lib/prisma";

/**
 * The settings actions against a real database. Each one merges a few keys
 * into a JSON column with SQL, so the things worth pinning down are that a
 * save leaves the other keys alone, that only real settings get written,
 * and that saved views stay with their owner.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
  signOut: async () => {},
}));
const refreshed = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: () => {}, refresh: () => refreshed() }));

const { savePreferences } = await import("@/lib/actions/preferences");
const { rememberLibraryView, saveLibraryView, setShelfOwnView, setShelfTheme } = await import(
  "@/lib/actions/library-view"
);
const { saveView, deleteView } = await import("@/lib/actions/saved-views");
const { setReadingGoal } = await import("@/lib/actions/goals");
const { saveTheme } = await import("@/lib/actions/theme");

let userId: string;
let otherUserId: string;

beforeEach(async () => {
  const stamp = `${Date.now()}-${Math.random()}`;
  const [a, b] = await Promise.all([
    prisma.user.create({ data: { username: `prf-${stamp}`, passwordHash: "x" } }),
    prisma.user.create({ data: { username: `prf-oth-${stamp}`, passwordHash: "x" } }),
  ]);
  userId = a.id;
  otherUserId = b.id;
  currentUserId = userId;
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } });
});

async function storedShelfViews(id = userId) {
  return (await prisma.user.findUniqueOrThrow({ where: { id } })).shelfViews;
}

describe("a shelf's own look", () => {
  it("starts a shelf's own view as the view on screen, then changes only it", async () => {
    await saveLibraryView({ cardSize: "large", density: "roomy" });
    await setShelfOwnView("status:READ", true, { sort: "title", dir: "asc", evil: 1 } as Record<string, unknown>);
    const own = (await storedShelfViews()) as Record<string, { view: Record<string, unknown> }>;
    expect(own["status:READ"].view).toMatchObject({ cardSize: "large", density: "roomy", sort: "title", dir: "asc" });
    expect(own["status:READ"].view).not.toHaveProperty("cover3d");
    expect(own["status:READ"].view).not.toHaveProperty("evil");

    // On the shelf: its own view changes, the library's doesn't...
    await saveLibraryView({ layout: "list" }, "status:READ");
    await rememberLibraryView({ sort: "rating", dir: "desc" }, "status:READ");
    // ...but for 3D covers, which are drawn everywhere.
    await saveLibraryView({ cover3d: true, cardSize: "small" }, "status:READ");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect((user.shelfViews as Record<string, { view: object }>)["status:READ"].view).toMatchObject({
      layout: "list",
      sort: "rating",
      cardSize: "small",
    });
    expect(user.libraryView).toEqual({ cardSize: "large", density: "roomy", cover3d: true });

    // A shelf without one saves to the library, as before.
    await saveLibraryView({ layout: "list" }, "status:WANT_TO_READ");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).libraryView).toMatchObject({
      layout: "list",
    });
  });

  it("keeps a theme apart from the view, and forgets the shelf when both go", async () => {
    await setShelfTheme("shelf:abc", "terminal");
    await setShelfOwnView("shelf:abc", true);
    await setShelfOwnView("shelf:abc", false);
    expect(await storedShelfViews()).toEqual({ "shelf:abc": { theme: "terminal" } });
    await setShelfTheme("shelf:abc", null);
    expect(await storedShelfViews()).toEqual({});
  });

  it("only takes real shelves and themes the reader has", async () => {
    await setShelfTheme("status:all", "terminal");
    await setShelfTheme("shelf:abc", "no-such-theme");
    await setShelfTheme("shelf:abc", "own-nope0000");
    await setShelfOwnView("__proto__", true);
    expect(await storedShelfViews()).toBeNull();
    await savePreferences({ ownThemes: [{ id: "own-dark0001", name: "Ink", page: "#16181d", card: "#1f2229", text: "#ecebe8", accent: "#88b4ff" }] });
    await setShelfTheme("shelf:abc", "own-dark0001");
    expect(await storedShelfViews()).toEqual({ "shelf:abc": { theme: "own-dark0001" } });
  });

  it("leaves another account's shelves alone", async () => {
    currentUserId = otherUserId;
    await setShelfTheme("status:READ", "terminal");
    currentUserId = userId;
    expect(await storedShelfViews()).toBeNull();
    expect(await storedShelfViews(otherUserId)).toEqual({ "status:READ": { theme: "terminal" } });
  });
});

async function storedPreferences(id = userId) {
  return (await prisma.user.findUniqueOrThrow({ where: { id } })).preferences;
}

describe("own themes", () => {
  const light = { id: "own-light001", name: "Paper", page: "#f6f1e7", card: "#fffdf8", text: "#2a2118", accent: "#9a3b2e" };
  const dark = { id: "own-dark0001", name: "Ink", page: "#16181d", card: "#1f2229", text: "#ecebe8", accent: "#88b4ff" };

  it("lets the theme and the parts of the app wear one", async () => {
    await savePreferences({ ownThemes: [light, dark] });
    await savePreferences({ partThemes: { stats: "own-dark0001", room: "own-nope0000" } });
    await saveTheme("auto:own-light001:own-dark0001");
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.theme).toBe("auto:own-light001:own-dark0001");
    expect((user.preferences as Record<string, unknown>).partThemes).toEqual({ stats: "own-dark0001" });
    // One the reader doesn't have isn't taken.
    await saveTheme("own-nope0000");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).theme).toBe("auto:own-light001:own-dark0001");
  });

  it("stops wearing one that's deleted, everywhere", async () => {
    await savePreferences({ ownThemes: [light, dark] });
    await savePreferences({ partThemes: { stats: "own-dark0001", reading: "own-light001" } });
    await saveTheme("auto:own-light001:own-dark0001");
    await savePreferences({ ownThemes: [light] });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    // The pair keeps its light side; the dark side goes back to the default.
    expect(user.theme).toBe("auto:own-light001:dark");
    expect((user.preferences as Record<string, unknown>).partThemes).toEqual({ reading: "own-light001" });
    await saveTheme("own-light001");
    await savePreferences({ ownThemes: [] });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: userId } })).theme).toBeNull();
  });

  it("puts a theme that changes by itself right when one of its themes is deleted", async () => {
    const theme = async () => (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).theme;
    await savePreferences({ ownThemes: [light, dark] });
    await saveTheme("clock:own-light001:pebble:own-dark0001:own-dark0001");
    expect(await theme()).toBe("clock:own-light001:pebble:own-dark0001:own-dark0001");
    await savePreferences({ ownThemes: [light] });
    // Evening and night go back to the default dark theme.
    expect(await theme()).toBe("clock:own-light001:pebble:dark:dark");

    await savePreferences({ ownThemes: [light, dark] });
    await saveTheme("daily:own-dark0001,dracula,own-light001");
    await savePreferences({ ownThemes: [dark] });
    expect(await theme()).toBe("daily:own-dark0001,dracula");
    await savePreferences({ ownThemes: [] });
    expect(await theme()).toBe("dracula");
  });
});

describe("looks", () => {
  const own = { id: "own-light001", name: "Paper", page: "#f6f1e7", card: "#fffdf8", text: "#2a2118", accent: "#9a3b2e" };

  it("saves a look wearing one of the reader's own themes, and the settings it sets", async () => {
    await savePreferences({ ownThemes: [own] });
    await savePreferences({
      looks: [
        { id: "look-aaaa0001", name: " Paper days ", theme: "auto:own-light001:dark", prefs: { accent: "teal", dateFormat: "iso" } },
        { id: "look-aaaa0002", name: "Gone", theme: "own-nope0000", prefs: { coverArt: "marbled" } },
      ],
    } as unknown as Parameters<typeof savePreferences>[0]);
    expect(((await storedPreferences()) as Record<string, unknown>).looks).toEqual([
      { id: "look-aaaa0001", name: "Paper days", theme: "auto:own-light001:dark", prefs: { accent: "teal" } },
      { id: "look-aaaa0002", name: "Gone", theme: "", prefs: { coverArt: "marbled" } },
    ]);
  });
});

describe("savePreferences", () => {
  it("merges each save into what is already stored", async () => {
    await savePreferences({ dateFormat: "iso" });
    await savePreferences({ ratingStyle: "ten" });
    expect(await storedPreferences()).toEqual({ dateFormat: "iso", ratingStyle: "ten" });
  });

  it("writes only real settings, made valid", async () => {
    await savePreferences({
      textSize: "enormous",
      isAdmin: true,
    } as unknown as Parameters<typeof savePreferences>[0]);
    expect(await storedPreferences()).toEqual({ textSize: "normal" });
  });

  it("stores only the Find it at links that are safe, and every book-page card", async () => {
    await savePreferences({
      findLinks: [
        { name: "Sneaky", url: "javascript:alert(1)" },
        { name: " Library ", url: " https://lib.example/search?q={isbn} " },
        { name: "Unknown", url: "https://lib.example/?q={publisher}" },
      ],
      bookPageCards: ["quotes", "bogus"],
    } as unknown as Parameters<typeof savePreferences>[0]);
    expect(await storedPreferences()).toEqual({
      findLinks: [{ name: "Library", url: "https://lib.example/search?q={isbn}" }],
      bookPageCards: ["quotes", "shelves", "reading", "history", "lending", "characters", "words", "similar"],
    });
  });

  it("stores every top-bar link once, and only Series as a link to add", async () => {
    await savePreferences({
      navOrder: ["room", "admin", "room", { href: "javascript:alert(1)" }],
      shownNav: ["series", "library"],
    } as unknown as Parameters<typeof savePreferences>[0]);
    expect(await storedPreferences()).toEqual({
      navOrder: ["room", "library", "reading", "add", "check", "quotes", "stats", "series", "authors"],
      shownNav: ["series"],
    });
  });

  it("changes only the signed-in account", async () => {
    await savePreferences({ weekStart: "sunday" });
    expect(await storedPreferences(otherUserId)).toBeNull();
  });
});

describe("saveLibraryView", () => {
  it("keeps the sort when the display changes, and the other way round", async () => {
    await rememberLibraryView({ sort: "title", dir: "asc" });
    await saveLibraryView({ layout: "list", showRating: false });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.libraryView).toEqual({
      sort: "title",
      dir: "asc",
      layout: "list",
      showRating: false,
    });
  });
});

describe("what a library view save draws again", () => {
  it("draws the page again for the View menu, and nothing for the sort, which the address already holds", async () => {
    refreshed.mockClear();
    await rememberLibraryView({ sort: "title" });
    expect(refreshed).not.toHaveBeenCalled();
    await saveLibraryView({ layout: "list" });
    expect(refreshed).toHaveBeenCalledOnce();
    // Nothing worth saving, nothing to draw.
    await saveLibraryView({ nonsense: true } as never);
    expect(refreshed).toHaveBeenCalledOnce();
  });
});

describe("saved views", () => {
  it("stores the view's query in canonical form", async () => {
    const { id } = await saveView("Fantasy", "sort=title&tag=fantasy&limit=999");
    const view = await prisma.savedView.findUniqueOrThrow({ where: { id } });
    // No direction given: titles open A to Z, as the library would show them.
    expect(view.query).toBe("tag=fantasy&group=none&sort=title&dir=asc");
  });

  it("replaces a view saved again under the same name", async () => {
    const first = await saveView("Next up", "shelf=WANT_TO_READ");
    const second = await saveView("Next up", "shelf=READING");
    expect(second.id).toBe(first.id);
    const views = await prisma.savedView.findMany({ where: { userId } });
    expect(views).toHaveLength(1);
    expect(views[0].query).toContain("shelf=READING");
  });

  it("refuses an empty name", async () => {
    expect(await saveView("   ", "")).toHaveProperty("error");
    expect(await prisma.savedView.count({ where: { userId } })).toBe(0);
  });

  it("opens the plain library again when the default view is deleted", async () => {
    const { id } = await saveView("Next up", "shelf=WANT_TO_READ");
    await savePreferences({ defaultViewId: id, dateFormat: "iso" });

    await deleteView(id!);
    expect(await prisma.savedView.count({ where: { userId } })).toBe(0);
    expect(await storedPreferences()).toEqual({ defaultViewId: "", dateFormat: "iso" });
  });

  it("can't delete someone else's view", async () => {
    const theirs = await prisma.savedView.create({
      data: { userId: otherUserId, name: "Theirs", query: "group=none&sort=title&dir=asc" },
    });
    await deleteView(theirs.id);
    expect(await prisma.savedView.count({ where: { id: theirs.id } })).toBe(1);
  });
});

describe("setReadingGoal", () => {
  function goalForm(fields: Record<string, string>) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    return fd;
  }

  it("saves a pages goal that leaves out re-reads", async () => {
    await setReadingGoal(goalForm({ year: "2026", target: "8000", unit: "PAGES" }));
    const goal = await prisma.readingGoal.findFirstOrThrow({ where: { userId } });
    expect(goal).toMatchObject({ target: 8000, unit: "PAGES", countRereads: false });
  });

  it("falls back to a book count for an unknown unit", async () => {
    await setReadingGoal(
      goalForm({ year: "2026", target: "12", unit: "CHAPTERS", countRereads: "on" }),
    );
    const goal = await prisma.readingGoal.findFirstOrThrow({ where: { userId } });
    expect(goal).toMatchObject({ target: 12, unit: "BOOKS", countRereads: true });
  });
});

describe("text the database can't keep", () => {
  it("leaves out half an emoji that a length limit cut in two", async () => {
    const look = { page: "#16181d", card: "#1f2229", text: "#ecebe8", accent: "#88b4ff" };
    // The name is cut to its longest length, here in the middle of the wave.
    const name = "x".repeat(OWN_THEME_NAME_MAX - 1) + "🌊";
    await savePreferences({ ownThemes: [{ id: "own-dark0001", name, ...look }] });
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { preferences: true } });
    expect(user.preferences).toMatchObject({ ownThemes: [{ name: "x".repeat(OWN_THEME_NAME_MAX - 1) }] });
  });
});
