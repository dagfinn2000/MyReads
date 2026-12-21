import { describe, expect, it } from "vitest";
import {
  BOOK_PAGE_CARDS,
  HIDEABLE_STATS,
  STATS_CARD_LABELS,
  DEFAULT_PREFERENCES,
  MAX_FIND_LINKS,
  MAX_TAG_RULES,
  NAV_ITEMS,
  START_PAGES,
  START_PAGE_PATHS,
  cleanPreferencesPatch,
  findLinkError,
  isValidTimeZone,
  normalizeRuleTag,
  parsePreferences,
} from "@/lib/preferences";

describe("parsePreferences", () => {
  it("gives the defaults for nothing stored", () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences("nonsense")).toEqual(DEFAULT_PREFERENCES);
  });

  it("keeps valid values and defaults the rest", () => {
    const prefs = parsePreferences({
      dateFormat: "iso",
      ratingStyle: "ten",
      weekStart: "fortnight", // not a value
      newBookStatus: "READING",
      importTagsMode: "some", // not a value
    });
    expect(prefs.dateFormat).toBe("iso");
    expect(prefs.ratingStyle).toBe("ten");
    expect(prefs.weekStart).toBe("monday");
    expect(prefs.newBookStatus).toBe("READING");
    expect(prefs.importTagsMode).toBe("all");
  });

  it("keeps known list entries once, in the order given", () => {
    const prefs = parsePreferences({
      catalogues: ["nb", "bogus", "openlibrary", "nb"],
      hiddenStats: ["quote", "quote", "goal", 7],
    });
    expect(prefs.catalogues).toEqual(["nb", "openlibrary"]);
    expect(prefs.hiddenStats).toEqual(["quote", "goal"]);
  });

  it("searches every catalogue rather than none", () => {
    expect(parsePreferences({ catalogues: [] }).catalogues).toEqual(
      DEFAULT_PREFERENCES.catalogues,
    );
  });

  it("keeps the appearance settings and defaults unknown ones", () => {
    expect(parsePreferences({ motion: "off" }).motion).toBe("off");
    expect(parsePreferences({ motion: "wobbly" }).motion).toBe("on");
    expect(parsePreferences({ celebration: "fireworks" }).celebration).toBe("fireworks");
    expect(parsePreferences({ celebration: "off" }).celebration).toBe("off");
    expect(parsePreferences({ celebration: "balloons" }).celebration).toBe("confetti");
    expect(parsePreferences({}).celebration).toBe("confetti");
    expect(parsePreferences({ coverTilt: "off" }).coverTilt).toBe("off");
    expect(parsePreferences({ coverTilt: "wobbly" }).coverTilt).toBe("on");
    expect(parsePreferences({}).progressRibbon).toBe("crimson");
    expect(parsePreferences({ progressRibbon: "bar" }).progressRibbon).toBe("bar");
    expect(parsePreferences({ progressRibbon: "plaid" }).progressRibbon).toBe("crimson");
    expect(parsePreferences({}).shelfWear).toBe("on");
    expect(parsePreferences({}).bookOpening).toBe("open");
    expect(parsePreferences({ bookOpening: "fly" }).bookOpening).toBe("fly");
    expect(parsePreferences({ bookOpening: "sideways" }).bookOpening).toBe("open");
    expect(parsePreferences({}).timeOfDay).toBe("on");
    expect(parsePreferences({ timeOfDay: "off" }).timeOfDay).toBe("off");
    expect(parsePreferences({ timeOfDay: "sideways" }).timeOfDay).toBe("on");
    expect(parsePreferences({}).weather).toBe("off");
    expect(parsePreferences({ weather: "on" }).weather).toBe("on");
    expect(parsePreferences({ weather: "hail" }).weather).toBe("off");
    expect(parsePreferences({}).weatherPlace).toBeNull();
    expect(parsePreferences({ weatherPlace: { name: "Bergen", lat: 60.39, lon: 5.32 } }).weatherPlace).toEqual({
      name: "Bergen",
      lat: 60.4,
      lon: 5.3,
    });
    expect(parsePreferences({ weatherPlace: { name: "Bergen" } }).weatherPlace).toBeNull();
    expect(parsePreferences({}).mutedSounds).toEqual([]);
    expect(parsePreferences({ mutedSounds: ["shelved", "rated", "rated", "honk"] }).mutedSounds).toEqual([
      "shelved",
      "rated",
    ]);
    expect(parsePreferences({}).upNextLook).toBe("pile");
    expect(parsePreferences({ upNextLook: "covers" }).upNextLook).toBe("covers");
    expect(parsePreferences({ upNextLook: "sideways" }).upNextLook).toBe("pile");
    expect(parsePreferences({}).finishPages).toBe("on");
    expect(parsePreferences({ finishPages: "off" }).finishPages).toBe("off");
    expect(parsePreferences({ finishPages: "sideways" }).finishPages).toBe("on");
    expect(parsePreferences({}).spineFill).toBe("on");
    expect(parsePreferences({ spineFill: "off" }).spineFill).toBe("off");
    expect(parsePreferences({ spineFill: "sideways" }).spineFill).toBe("on");
    expect(parsePreferences({}).inkStats).toBe("on");
    expect(parsePreferences({ inkStats: "off" }).inkStats).toBe("off");
    expect(parsePreferences({ inkStats: "sideways" }).inkStats).toBe("on");
    expect(parsePreferences({}).pageChange).toBe("turn");
    expect(parsePreferences({ pageChange: "fade" }).pageChange).toBe("fade");
    expect(parsePreferences({ pageChange: "slide" }).pageChange).toBe("turn");
    expect(parsePreferences({ shelfWear: "off" }).shelfWear).toBe("off");
    expect(parsePreferences({ shelfWear: "dusty" }).shelfWear).toBe("on");
    expect(parsePreferences({}).roomCandle).toBe(true);
    expect(parsePreferences({ roomCandle: false }).roomCandle).toBe(false);
    expect(parsePreferences({ roomCandle: "lit" }).roomCandle).toBe(true);
    expect(parsePreferences({}).dogEars).toBe("on");
    expect(parsePreferences({}).giltEdges).toBe("on");
    expect(parsePreferences({ giltEdges: "off" }).giltEdges).toBe("off");
    expect(parsePreferences({ giltEdges: "silver" }).giltEdges).toBe("on");
    expect(parsePreferences({}).starFinish).toBe("plain");
    expect(parsePreferences({ starFinish: "gilt" }).starFinish).toBe("gilt");
    expect(parsePreferences({ starFinish: "silver" }).starFinish).toBe("plain");
    expect(parsePreferences({}).waxSeal).toBe("off");
    expect(parsePreferences({ waxSeal: "green" }).waxSeal).toBe("green");
    expect(parsePreferences({ waxSeal: "purple" }).waxSeal).toBe("off");
    expect(parsePreferences({}).coverTone).toBe("full");
    expect(parsePreferences({ coverTone: "soft" }).coverTone).toBe("soft");
    expect(parsePreferences({ coverTone: "sepia" }).coverTone).toBe("full");
    expect(parsePreferences({}).dividers).toBe("ornament");
    expect(parsePreferences({ dividers: "plain" }).dividers).toBe("plain");
    expect(parsePreferences({ dividers: "fleuron" }).dividers).toBe("ornament");
    expect(parsePreferences({}).rowEdges).toBe("fade");
    expect(parsePreferences({ rowEdges: "cut" }).rowEdges).toBe("cut");
    expect(parsePreferences({ rowEdges: "blur" }).rowEdges).toBe("fade");
    expect(parsePreferences({}).ownWords).toBe("printed");
    expect(parsePreferences({ ownWords: "pencil" }).ownWords).toBe("pencil");
    expect(parsePreferences({ ownWords: "ink" }).ownWords).toBe("ink");
    expect(parsePreferences({ ownWords: "crayon" }).ownWords).toBe("printed");
    expect(parsePreferences({}).writingPaper).toBe("lined");
    expect(parsePreferences({ writingPaper: "plain" }).writingPaper).toBe("plain");
    expect(parsePreferences({ writingPaper: "graph" }).writingPaper).toBe("lined");
    expect(parsePreferences({}).spacing).toBe("calm");
    expect(parsePreferences({ spacing: "compact" }).spacing).toBe("compact");
    expect(parsePreferences({ spacing: "airy" }).spacing).toBe("calm");
    expect(parsePreferences({}).rollingNumbers).toBe("on");
    expect(parsePreferences({ rollingNumbers: "off" }).rollingNumbers).toBe("off");
    expect(parsePreferences({ rollingNumbers: "spin" }).rollingNumbers).toBe("on");
    expect(parsePreferences({}).cardGlide).toBe("on");
    expect(parsePreferences({ cardGlide: "off" }).cardGlide).toBe("off");
    expect(parsePreferences({ cardGlide: "bounce" }).cardGlide).toBe("on");
    expect(parsePreferences({}).tabChange).toBe("fade");
    expect(parsePreferences({ tabChange: "off" }).tabChange).toBe("off");
    expect(parsePreferences({ tabChange: "slide" }).tabChange).toBe("fade");
    expect(parsePreferences({ dogEars: "off" }).dogEars).toBe("off");
    expect(parsePreferences({ dogEars: "folded" }).dogEars).toBe("on");
    expect(parsePreferences({}).coverShadows).toBe("soft");
    expect(parsePreferences({ coverShadows: "off" }).coverShadows).toBe("off");
    expect(parsePreferences({ coverShadows: "deep" }).coverShadows).toBe("soft");
    expect(parsePreferences({ coverArt: "plain" }).coverArt).toBe("plain");
    expect(parsePreferences({ coverArt: "cloth" }).coverArt).toBe("cloth");
    expect(parsePreferences({ coverArt: 3 }).coverArt).toBe("drawn");
    expect(parsePreferences({ accent: "teal" }).accent).toBe("teal");
    expect(parsePreferences({ accent: "season" }).accent).toBe("season");
    expect(parsePreferences({ accent: "book" }).accent).toBe("book");
    expect(parsePreferences({ accent: "#ff0000" }).accent).toBe("theme");
    // Headings were sans, serif (Literata) or rounded (Nunito) before there
    // were more faces; long text sans or serif (the device's).
    expect(parsePreferences({ headingFont: "serif" }).headingFont).toBe("literata");
    expect(parsePreferences({ headingFont: "rounded" }).headingFont).toBe("nunito");
    expect(parsePreferences({ headingFont: "sans" }).headingFont).toBe("theme");
    expect(parsePreferences({ headingFont: "cinzel" }).headingFont).toBe("cinzel");
    expect(parsePreferences({ longTextFont: "serif" }).longTextFont).toBe("device-serif");
    expect(parsePreferences({ longTextFont: "sans" }).longTextFont).toBe("theme");
    expect(parsePreferences({ longTextFont: "eb-garamond" }).longTextFont).toBe("eb-garamond");
    // Display faces are for headings only.
    expect(parsePreferences({ longTextFont: "cinzel" }).longTextFont).toBe("theme");
    expect(parsePreferences({ bodyFont: "cinzel" }).bodyFont).toBe("theme");
    expect(parsePreferences({}).bodyFont).toBe("theme");
    expect(parsePreferences({ bodyFont: "lexend" }).bodyFont).toBe("lexend");
    expect(parsePreferences({ bodyFont: "Comic Sans" }).bodyFont).toBe("theme");
    expect(parsePreferences({ typography: "bookish" }).typography).toBe("bookish");
    expect(parsePreferences({ typography: "fancy" }).typography).toBe("plain");
    expect(parsePreferences({ headingFont: "Comic Sans" }).headingFont).toBe("theme");
    expect(parsePreferences({ corners: "square" }).corners).toBe("square");
    expect(parsePreferences({ corners: "0px" }).corners).toBe("rounded");
    expect(parsePreferences({ background: "dots" }).background).toBe("dots");
    expect(parsePreferences({ background: "books" }).background).toBe("books");
    expect(parsePreferences({ background: "url(x)" }).background).toBe("plain");
    expect(parsePreferences({ background: "aurora" }).background).toBe("aurora");
    expect(parsePreferences({ background: "ripples" }).background).toBe("ripples");
    expect(parsePreferences({ background: "snow" }).background).toBe("snow");
    expect(parsePreferences({ background: "sky" }).background).toBe("sky");
    expect(parsePreferences({}).backgroundMotion).toBe("moving");
    expect(parsePreferences({ backgroundMotion: "still" }).backgroundMotion).toBe("still");
    expect(parsePreferences({ backgroundMotion: false }).backgroundMotion).toBe("moving");
    expect(parsePreferences({ cardStyle: "frosted" }).cardStyle).toBe("frosted");
    expect(parsePreferences({ cardStyle: "glass" }).cardStyle).toBe("raised");
    expect(parsePreferences({ bookBackdrop: "plain" }).bookBackdrop).toBe("plain");
    expect(parsePreferences({ bookBackdrop: true }).bookBackdrop).toBe("cover");
  });

  it("drops a time zone the runtime doesn't know", () => {
    expect(parsePreferences({ timeZone: "Europe/Oslo" }).timeZone).toBe("Europe/Oslo");
    expect(parsePreferences({ timeZone: "Mars/Olympus" }).timeZone).toBe("");
  });
});

describe("parsePreferences: the newer settings", () => {
  it("defaults each one", () => {
    const prefs = parsePreferences({});
    expect(prefs).toMatchObject({
      importTagsMode: "all",
      tagRenames: [],
      tagSkips: [],
      addedAsReadFinished: "today",
      afterAdd: "open",
      pickOnlyHave: false,
      pickNextInSeries: false,
      quickLogSteps: "10-25",
      ebookUnit: "page",
      audiobookUnit: "page",
      paceFrom: "read",
      navOrder: [...NAV_ITEMS],
      shownNav: [],
      bookPageCards: [...BOOK_PAGE_CARDS],
      hiddenBookPageCards: [],
      bookDescription: "full",
      shelvesCard: "all",
      findLinks: [],
      searchAlsoIn: [],
      shelfOrder: [],
      hiddenShelves: [],
      savedViewOrder: [],
      hiddenStatusTabs: [],
      statsPagesRead: "finished",
      statsStoppedBooks: "none",
      statsAudiobooks: "full",
      statsPeriod: "all",
      statsBreakdown: "library",
      quotesOrder: "newest",
      quotesGroupByBook: false,
      backupReminder: "off",
    });
  });

  it("keeps valid choices and defaults invalid ones", () => {
    const valid = parsePreferences({
      addedAsReadFinished: "undated",
      afterAdd: "another",
      quickLogSteps: "5pct",
      ebookUnit: "percent",
      audiobookUnit: "time",
      paceFrom: "14d",
      bookDescription: "clamp",
      shelvesCard: "mine",
      statsPagesRead: "logged",
      statsStoppedBooks: "pages",
      statsAudiobooks: "out",
      statsPeriod: "30d",
      statsBreakdown: "period",
      quotesOrder: "shuffle",
      backupReminder: "monthly",
      pickOnlyHave: true,
      pickNextInSeries: true,
      quotesGroupByBook: true,
    });
    expect(valid).toMatchObject({
      addedAsReadFinished: "undated",
      afterAdd: "another",
      quickLogSteps: "5pct",
      ebookUnit: "percent",
      audiobookUnit: "time",
      paceFrom: "14d",
      bookDescription: "clamp",
      shelvesCard: "mine",
      statsPagesRead: "logged",
      statsStoppedBooks: "pages",
      statsAudiobooks: "out",
      statsPeriod: "30d",
      statsBreakdown: "period",
      quotesOrder: "shuffle",
      backupReminder: "monthly",
      pickOnlyHave: true,
      pickNextInSeries: true,
      quotesGroupByBook: true,
    });

    const invalid = parsePreferences({
      ebookUnit: "time", // audiobooks only
      paceFrom: "30d",
      quotesOrder: "random",
      backupReminder: "weekly",
      pickOnlyHave: "yes",
      statsPeriod: 2024,
    });
    expect(invalid.ebookUnit).toBe("page");
    expect(invalid.paceFrom).toBe("read");
    expect(invalid.quotesOrder).toBe("newest");
    expect(invalid.backupReminder).toBe("off");
    expect(invalid.pickOnlyHave).toBe(false);
    expect(invalid.statsPeriod).toBe("all");
  });

  it("leaves the 2.x importTags switch to the migration that replaced it", () => {
    expect(parsePreferences({ importTags: false }).importTagsMode).toBe("all");
    expect(parsePreferences({ importTagsMode: "off" }).importTagsMode).toBe("off");
  });

  it("offers Now reading as a start page and a top-bar link", () => {
    expect(START_PAGES).toContain("reading");
    expect(START_PAGE_PATHS.reading).toBe("/reading");
    expect(parsePreferences({ startPage: "reading" }).startPage).toBe("reading");
    expect(parsePreferences({ hiddenNav: ["reading", "quotes"] }).hiddenNav).toEqual([
      "reading",
      "quotes",
    ]);
  });

  it("always lists every Stats card once, in the reader's order", () => {
    expect(parsePreferences({}).statsOrder).toEqual([...HIDEABLE_STATS]);
    expect(parsePreferences({ statsOrder: ["quote", "bogus", "goal", "quote"] }).statsOrder).toEqual([
      "quote",
      "goal",
      ...HIDEABLE_STATS.filter((c) => c !== "quote" && c !== "goal"),
    ]);
    expect(parsePreferences({ statsOrder: "goal" }).statsOrder).toEqual([...HIDEABLE_STATS]);
    expect(Object.keys(STATS_CARD_LABELS).sort()).toEqual([...HIDEABLE_STATS].sort());
  });

  it("keeps the reader's own accent colour only as a colour code", () => {
    expect(parsePreferences({}).ownAccent).toBe("");
    expect(parsePreferences({ ownAccent: "#3B6EA5" }).ownAccent).toBe("#3b6ea5");
    expect(parsePreferences({ ownAccent: "3b6ea5" }).ownAccent).toBe("");
    expect(parsePreferences({ ownAccent: "red; background: url(x)" }).ownAccent).toBe("");
    expect(parsePreferences({ accent: "own" }).accent).toBe("own");
    expect(parsePreferences({ background: "photo" }).background).toBe("photo");
  });

  it("keeps a photo behind the pages only from this server's uploads", () => {
    const url = "/api/covers/upload-0b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d.jpg";
    expect(parsePreferences({}).wallpaper).toEqual({ url: "", blur: 6, dim: 20, position: "center", low: 0, high: 255 });
    expect(
      parsePreferences({ wallpaper: { url, blur: 30, dim: -5, position: "top", low: 40.4, high: 300 } }).wallpaper,
    ).toEqual({ url, blur: 24, dim: 0, position: "top", low: 40, high: 255 });
    for (const bad of [
      "https://example.com/a.jpg",
      "/api/covers/book1.jpg",
      `${url}?x=1`,
      '/api/covers/upload-0b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d.jpg")',
      "/api/covers/upload-0b3c4d5e-6f70-4a1b-8c2d-3e4f5a6b7c8d.svg",
    ]) {
      expect(parsePreferences({ wallpaper: { url: bad } }).wallpaper.url, bad).toBe("");
    }
    expect(parsePreferences({ wallpaper: { url, position: "left", blur: "x" } }).wallpaper).toMatchObject({
      position: "center",
      blur: 6,
    });
    expect(parsePreferences({ wallpaper: [url] }).wallpaper.url).toBe("");
  });

  it("always lists every book-page card once", () => {
    expect(parsePreferences({ bookPageCards: ["quotes", "bogus", "quotes"] }).bookPageCards).toEqual(
      ["quotes", "shelves", "reading", "history", "lending", "characters", "words", "similar"],
    );
    // A stored order from before More like this gets it at the end.
    expect(
      parsePreferences({ bookPageCards: ["lending", "history", "reading", "shelves", "quotes"] })
        .bookPageCards,
    ).toEqual(["lending", "history", "reading", "shelves", "quotes", "characters", "words", "similar"]);
    expect(parsePreferences({ bookPageCards: "quotes" }).bookPageCards).toEqual([
      ...BOOK_PAGE_CARDS,
    ]);
    expect(parsePreferences({ hiddenBookPageCards: ["quotes", "nope"] }).hiddenBookPageCards).toEqual(
      ["quotes"],
    );
  });

  it("always lists every top-bar link once, in the order saved", () => {
    expect(parsePreferences({}).navOrder).toEqual([...NAV_ITEMS]);
    expect(parsePreferences({ navOrder: "stats" }).navOrder).toEqual([...NAV_ITEMS]);
    // Unknown links go, a repeat keeps its first place, and the links the
    // order leaves out follow in the bar's own order.
    expect(
      parsePreferences({ navOrder: ["stats", "bogus", 7, "library", "stats", "series"] }).navOrder,
    ).toEqual(["stats", "library", "series", "reading", "add", "check", "quotes", "room", "authors"]);
    const reversed = [...NAV_ITEMS].reverse();
    expect(parsePreferences({ navOrder: reversed }).navOrder).toEqual(reversed);
  });

  it("has keyboard shortcuts on unless they were turned off", () => {
    expect(parsePreferences({}).keyboardShortcuts).toBe(true);
    expect(parsePreferences({ keyboardShortcuts: false }).keyboardShortcuts).toBe(false);
    expect(parsePreferences({ keyboardShortcuts: "no" }).keyboardShortcuts).toBe(true);
  });

  it("keeps part themes that exist, and the reader's own CSS", () => {
    const prefs = parsePreferences({
      partThemes: { stats: "dracula", room: "no-such-theme" },
      ownCss: "h1 { color: teal; }",
    });
    expect(prefs.partThemes).toEqual({ stats: "dracula" });
    expect(prefs.ownCss).toBe("h1 { color: teal; }");
    expect(parsePreferences({}).partThemes).toEqual({});
    expect(parsePreferences({ ownCss: { evil: true } }).ownCss).toBe("");
  });

  it("has sounds off, and quiet, until chosen", () => {
    expect(parsePreferences({}).sounds).toBe("off");
    expect(parsePreferences({}).soundVolume).toBe("quiet");
    const prefs = parsePreferences({ sounds: "on", soundVolume: "loud" });
    expect([prefs.sounds, prefs.soundVolume]).toEqual(["on", "loud"]);
    expect(parsePreferences({ sounds: true, soundVolume: 11 }).sounds).toBe("off");
  });

  it("leaves Series out of the bar until it is turned on", () => {
    expect(parsePreferences({}).shownNav).toEqual([]);
    expect(parsePreferences({ shownNav: ["series", "series", "room", "x"] }).shownNav).toEqual([
      "series",
    ]);
    // Nor can a link that always shows be hidden.
    expect(parsePreferences({ hiddenNav: ["series", "library", "check"] }).hiddenNav).toEqual([
      "check",
    ]);
  });

  it("reads a huge restored link list in one pass", () => {
    const junk = Array.from({ length: 200_000 }, (_, i) => (i % 2 ? "quotes" : `x${i}`));
    const started = performance.now();
    const prefs = parsePreferences({ navOrder: junk, hiddenNav: junk, shownNav: junk });
    expect(performance.now() - started).toBeLessThan(1000);
    expect(prefs.navOrder[0]).toBe("quotes");
    expect(prefs.hiddenNav).toEqual(["quotes"]);
    expect(prefs.shownNav).toEqual([]);
  });

  it("keeps known search fields", () => {
    expect(parsePreferences({ searchAlsoIn: ["review", "notes", "tags", "tags"] }).searchAlsoIn).toEqual(
      ["review", "tags"],
    );
    expect(parsePreferences({ searchAlsoIn: "tags" }).searchAlsoIn).toEqual([]);
  });

  it("keeps id lists to ids, once each, up to the cap", () => {
    const prefs = parsePreferences({
      shelfOrder: ["cma1", "cma2", "cma1", 7, "has space", "x".repeat(65), ""],
      hiddenShelves: "cma1",
      savedViewOrder: ["v_1", "v-2"],
    });
    expect(prefs.shelfOrder).toEqual(["cma1", "cma2"]);
    expect(prefs.hiddenShelves).toEqual([]);
    expect(prefs.savedViewOrder).toEqual(["v_1", "v-2"]);
    const many = Array.from({ length: 600 }, (_, i) => `id${i}`);
    expect(parsePreferences({ shelfOrder: many }).shelfOrder).toEqual(many.slice(0, 500));
  });

  it("never hides every status tab", () => {
    expect(parsePreferences({ hiddenStatusTabs: ["DNF", "BOGUS"] }).hiddenStatusTabs).toEqual([
      "DNF",
    ]);
    const all = ["WANT_TO_READ", "READING", "READ", "DNF"];
    expect(parsePreferences({ hiddenStatusTabs: all }).hiddenStatusTabs).toEqual([]);
    expect(cleanPreferencesPatch({ hiddenStatusTabs: all })).toEqual({ hiddenStatusTabs: [] });
  });

  it("keeps valid Find it at links, trimmed, up to the cap", () => {
    const good = { name: " Library ", url: " https://example.org/search?q={isbn} " };
    const prefs = parsePreferences({
      findLinks: [
        good,
        { name: "Plain", url: "http://example.org" },
        { name: "Script", url: "javascript:alert(1)" },
        { name: "Odd", url: "https://example.org/{publisher}" },
        { name: "Brace", url: "https://example.org/{isbn" },
        { name: "", url: "https://example.org" },
        { name: "x".repeat(41), url: "https://example.org" },
        { name: "Long", url: `https://example.org/${"a".repeat(500)}` },
        { name: 5, url: null },
        [["nested"]],
        "https://example.org",
      ],
    });
    expect(prefs.findLinks).toEqual([
      { name: "Library", url: "https://example.org/search?q={isbn}" },
    ]);
    const seven = Array.from({ length: 7 }, (_, i) => ({
      name: `Shop ${i}`,
      url: `https://shop${i}.example/{title}`,
    }));
    expect(parsePreferences({ findLinks: seven }).findLinks).toHaveLength(MAX_FIND_LINKS);
  });

  it("explains what's wrong with a Find it at link", () => {
    expect(findLinkError("", "https://a.example")).toBe("Give the link a name.");
    expect(findLinkError("A", "")).toBe("Add the link.");
    expect(findLinkError("A", "ftp://a.example")).toBe("Links must start with https://.");
    expect(findLinkError("A", "https://a.example/{year}")).toBe(
      "Only {isbn}, {title} and {author} can be filled in.",
    );
    expect(findLinkError("A", "https://user:pw@a.example")).toBe("That isn’t a web address.");
    expect(findLinkError("A", "https://a.example/s?t={title}&a={author}")).toBeNull();
  });

  it("normalises tag rules, newest rule winning", () => {
    expect(normalizeRuleTag("  Science Fiction ")).toBe("science fiction");
    expect(normalizeRuleTag("a, b")).toBeNull();
    expect(normalizeRuleTag("x".repeat(51))).toBeNull();
    expect(normalizeRuleTag(3)).toBeNull();

    const prefs = parsePreferences({
      tagRenames: [
        { from: "Science Fiction", to: "sci-fi" },
        { from: "fantasy", to: "Fantasy" }, // same tag either way
        { from: "science fiction", to: "sf" },
        { from: "x", to: 4 },
        "nope",
      ],
      tagSkips: ["Fiction", "fiction", " ", "general"],
    });
    expect(prefs.tagRenames).toEqual([{ from: "science fiction", to: "sf" }]);
    expect(prefs.tagSkips).toEqual(["fiction", "general"]);

    const many = Array.from({ length: MAX_TAG_RULES + 5 }, (_, i) => `t${i}`);
    const capped = parsePreferences({ tagSkips: many }).tagSkips;
    expect(capped).toHaveLength(MAX_TAG_RULES);
    expect(capped.at(-1)).toBe(`t${MAX_TAG_RULES + 4}`);
  });
});

describe("parsePreferences: the reading room", () => {
  it("keeps a chosen style and colours, and defaults anything else", () => {
    const prefs = parsePreferences({
      roomStyle: "elven",
      roomWalls: "sage",
      roomWood: "plywood", // not a value
      roomFabric: "teal",
      roomHanging: "stag",
    });
    expect(prefs.roomStyle).toBe("elven");
    expect(prefs.roomWalls).toBe("sage");
    expect(prefs.roomWood).toBe("style");
    expect(prefs.roomFabric).toBe("teal");
    expect(prefs.roomHanging).toBe("stag");
    expect(parsePreferences({ roomStyle: "igloo" }).roomStyle).toBe("cottage");
  });

  it("keeps the fireside's pieces, and the old ones for anything unknown", () => {
    const prefs = parsePreferences({ roomFireplace: "marble", roomChair: "throne", roomRug: "none", roomLamp: "arc" });
    expect([prefs.roomFireplace, prefs.roomChair, prefs.roomRug, prefs.roomLamp]).toEqual(["marble", "throne", "none", "arc"]);
    const plain = parsePreferences({ roomFireplace: "volcano", roomChair: 3 });
    expect([plain.roomFireplace, plain.roomChair, plain.roomRug, plain.roomLamp]).toEqual([
      "stone",
      "wingback",
      "fringed",
      "standard",
    ]);
  });

  it("keeps the bookcases' design and ornaments, and the old ones for anything unknown", () => {
    const prefs = parsePreferences({ roomBookcase: "gothic", roomOrnaments: "plenty" });
    expect([prefs.roomBookcase, prefs.roomOrnaments]).toEqual(["gothic", "plenty"]);
    const plain = parsePreferences({ roomBookcase: "crate", roomOrnaments: true });
    expect([plain.roomBookcase, plain.roomOrnaments]).toEqual(["classic", "some"]);
  });

  it("keeps the pictures on the walls, and bare walls for anything unknown", () => {
    expect(parsePreferences({ roomPictures: "portraits" }).roomPictures).toBe("portraits");
    expect(parsePreferences({ roomPictures: "posters" }).roomPictures).toBe("none");
  });

  it("keeps the season outside, and summer for anything unknown", () => {
    expect(parsePreferences({ roomSeason: "winter" }).roomSeason).toBe("winter");
    expect(parsePreferences({ roomSeason: "calendar" }).roomSeason).toBe("calendar");
    expect(parsePreferences({ roomSeason: "monsoon" }).roomSeason).toBe("summer");
    expect(parsePreferences({}).roomSeason).toBe("summer");
  });

  it("keeps one sound place for each piece of furniture", () => {
    const prefs = parsePreferences({
      roomLayout: [
        { kind: "hearth", floor: 1, slot: 0 },
        { kind: "hearth", floor: 0, slot: 2 }, // a second place for it
        { kind: "case", floor: 0, slot: 1 }, // bookcases don't move
        { kind: "plant", floor: -1, slot: 0 },
        { kind: "clock", floor: 0, slot: 1.5 },
        { kind: "seat", floor: 2, slot: 3 },
        "junk",
      ],
      roomAway: ["plant", "hearth", "ladder", "ladder"],
    });
    expect(prefs.roomLayout).toEqual([
      { kind: "hearth", floor: 1, slot: 0 },
      { kind: "seat", floor: 2, slot: 3 },
    ]);
    expect(prefs.roomAway).toEqual(["plant", "ladder"]);
    expect(parsePreferences({ roomLayout: "nope" }).roomLayout).toEqual([]);
  });

  it("keeps the rooms added, in order, and furniture put in them", () => {
    const prefs = parsePreferences({
      roomRooms: ["music", "dungeon", "kitchen", "music"],
      roomLayout: [
        { kind: "piano", floor: 2, slot: 0, room: "kitchen" },
        { kind: "plant", floor: 1, slot: 1, room: "dungeon" },
      ],
      roomAway: ["harp"],
    });
    expect(prefs.roomRooms).toEqual(["music", "kitchen"]);
    expect(prefs.roomLayout).toEqual([
      { kind: "piano", floor: 2, slot: 0, room: "kitchen" },
      { kind: "plant", floor: 1, slot: 1 },
    ]);
    expect(prefs.roomAway).toEqual(["harp"]);
    expect(parsePreferences({}).roomRooms).toEqual([]);
  });

  it("keeps the furniture added from the catalogue, and where it was moved", () => {
    const prefs = parsePreferences({
      roomExtras: ["dog", "unicorn", "sofa", "dog"],
      roomLayout: [{ kind: "sofa", floor: 0, slot: 1, room: "spare" }],
    });
    expect(prefs.roomExtras).toEqual(["dog", "sofa"]);
    expect(prefs.roomLayout).toEqual([{ kind: "sofa", floor: 0, slot: 1, room: "spare" }]);
    expect(parsePreferences({}).roomExtras).toEqual([]);
  });

  it("keeps the wallpaper, floor and ceiling, and each added room's own", () => {
    const prefs = parsePreferences({
      roomPaper: "damask",
      roomFloor: "lino", // not a value
      roomCeiling: "fairylights",
      roomOwn: {
        bedroom: { walls: "rose", paper: "flowers", floor: "carpet" },
        music: { walls: "puce", paper: "trellis" }, // a colour that isn't one, and no floor
        kitchen: { walls: "style", paper: "style", floor: "style" }, // just like the house
        dungeon: { walls: "charcoal" }, // not a room
        studio: "sage",
      },
    });
    expect(prefs.roomPaper).toBe("damask");
    expect(prefs.roomFloor).toBe("style");
    expect(prefs.roomCeiling).toBe("fairylights");
    expect(prefs.roomOwn).toEqual({
      bedroom: { walls: "rose", paper: "flowers", floor: "carpet" },
      music: { walls: "style", paper: "trellis", floor: "style" },
    });
    expect(parsePreferences({ roomOwn: ["bedroom"] }).roomOwn).toEqual({});
    const plain = parsePreferences({});
    expect([plain.roomPaper, plain.roomFloor, plain.roomCeiling, plain.roomOwn]).toEqual(["style", "style", "none", {}]);
  });

  it("keeps which rooms go next to the one before, the windows and the garden", () => {
    const prefs = parsePreferences({
      roomBeside: ["kitchen", "attic", "kitchen", "music"],
      roomWindows: "leaded",
      roomClimber: "kudzu", // not a value
      roomGarden: ["trees", "pond", "flowers", "trees"],
    });
    expect(prefs.roomBeside).toEqual(["kitchen", "music"]);
    expect(prefs.roomWindows).toBe("leaded");
    expect(prefs.roomClimber).toBe("none");
    expect(prefs.roomGarden).toEqual(["trees", "flowers"]);
    const plain = parsePreferences({});
    expect([plain.roomBeside, plain.roomWindows, plain.roomClimber, plain.roomGarden]).toEqual([[], "none", "none", []]);
  });
});

describe("parsePreferences: the avatar", () => {
  it("keeps a chosen look and whether it's shown", () => {
    const prefs = parsePreferences({
      avatarShown: false,
      avatar: { hair: "afro", hat: "crown", eyes: "nope", body: "broad" },
    });
    expect(prefs.avatarShown).toBe(false);
    expect(prefs.avatar).toEqual({ ...parsePreferences({}).avatar, hair: "afro", hat: "crown", body: "broad" });
  });

  it("starts everyone with the same little reader, shown", () => {
    const prefs = parsePreferences({ avatar: "junk" });
    expect(prefs.avatarShown).toBe(true);
    expect(prefs.avatar).toEqual(parsePreferences({}).avatar);
    expect(prefs.avatarLooks).toEqual([]);
  });

  it("keeps the pet and the coats, defaulting anything unknown", () => {
    const prefs = parsePreferences({ avatarPet: "dragon", roomCat: "calico", roomDog: "golden" });
    expect([prefs.avatarPet, prefs.roomCat, prefs.roomDog]).toEqual(["dragon", "calico", "golden"]);
    const odd = parsePreferences({ avatarPet: "unicorn", roomCat: "plaid", roomDog: 3 });
    expect([odd.avatarPet, odd.roomCat, odd.roomDog]).toEqual(["none", "ginger", "brown"]);
  });

  it("keeps saved looks, made whole", () => {
    const prefs = parsePreferences({ avatarLooks: [{ hair: "mullet", mobility: "wheelchair" }, 7] });
    expect(prefs.avatarLooks).toEqual([{ ...parsePreferences({}).avatar, hair: "mullet", mobility: "wheelchair" }]);
    expect(cleanPreferencesPatch({ avatarLooks: [{ held: "wand" }] }).avatarLooks).toEqual([
      { ...parsePreferences({}).avatar, held: "wand" },
    ]);
  });
});

describe("isValidTimeZone", () => {
  it("accepts IANA zones and UTC", () => {
    expect(isValidTimeZone("America/New_York")).toBe(true);
    expect(isValidTimeZone("UTC")).toBe(true);
  });

  it("rejects empty and unknown zones", () => {
    expect(isValidTimeZone("")).toBe(false);
    expect(isValidTimeZone("Nowhere/Special")).toBe(false);
  });
});

describe("cleanPreferencesPatch", () => {
  it("keeps only the keys sent, made valid", () => {
    expect(cleanPreferencesPatch({ dateFormat: "iso", textSize: "huge" })).toEqual({
      dateFormat: "iso",
      textSize: "normal",
    });
  });

  it("drops keys that aren't preferences", () => {
    expect(cleanPreferencesPatch({ isAdmin: true, theme: "dark" })).toEqual({});
    // Replaced by importTagsMode; a stale tab sending it changes nothing.
    expect(cleanPreferencesPatch({ importTags: false })).toEqual({});
  });

  it("cleans the newer settings the same way", () => {
    expect(
      cleanPreferencesPatch({ quotesOrder: "book", paceFrom: "1y", findLinks: [{ name: "A" }] }),
    ).toEqual({ quotesOrder: "book", paceFrom: "read", findLinks: [] });
  });

  it("returns nothing for a non-object", () => {
    expect(cleanPreferencesPatch(null)).toEqual({});
    expect(cleanPreferencesPatch("dateFormat=iso")).toEqual({});
  });
});
