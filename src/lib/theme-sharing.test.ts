import { describe, expect, it } from "vitest";
import {
  BACKGROUND_KINDS,
  CARD_LOOKS,
  EXTRA_SLOTS,
  GRADIENT_DIRECTIONS,
  MAX_OWN_THEMES,
  OWN_CONTRASTS,
  OWN_THEME_ID,
  cleanThemeLook,
  parseOwnThemes,
  randomTheme,
  type OwnTheme,
} from "./own-themes";
import { lookShareCode } from "./looks";
import {
  MAX_FOUND,
  MAX_SHARED_TEXT,
  SHARE_CODE_TABLES,
  SHARE_PREFIX,
  addSharedThemes,
  canAdd,
  planImport,
  readSharedThemes,
  themeFile,
  themeFileName,
  themeShareCode,
  themeShareLink,
  wordList,
  type SharedTheme,
} from "./theme-sharing";

/** The first theme in some text. */
const readThemeShareCode = (text: string) => readSharedThemes(text).found[0]?.theme ?? null;

const theme = (over: Partial<OwnTheme> = {}): OwnTheme => ({
  id: "own-abcd1234",
  name: "Harbour",
  page: "#f6f1e7",
  card: "#fffdf8",
  text: "#2a2118",
  accent: "#9a3b2e",
  ...over,
});

const everything: SharedTheme = {
  name: "Night glass",
  page: "#101418",
  card: "#182028",
  text: "#eeeeee",
  accent: "#88ccff",
  contrast: "aa",
  glass: { clarity: 55, frost: true, menus: true, bar: false, edge: 70 },
  background: { kind: "gradient", colour: "#334455", strength: 80, direction: "middle" },
  corners: 18,
  cards: "floating",
  headingFont: "fraunces",
  bodyFont: "inter",
  more: Object.fromEntries(EXTRA_SLOTS.map((s, i) => [s, `#${(i * 1111111).toString(16).padStart(6, "0").slice(-6)}`])),
};

/** A code as the first versions wrote it. */
const oldCode = (version: 1 | 2, value: unknown) =>
  `MYREADS-THEME-${version}:` +
  Buffer.from(JSON.stringify(value)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** Numbers 0-1 from a seed, the same each run. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const sharedOf = ({ id: _id, ...rest }: OwnTheme): SharedTheme => rest;

describe("theme codes", () => {
  it("packs a theme into a short code that comes back the same", () => {
    const t = sharedOf(theme({ name: "Fjord – blå" }));
    const code = themeShareCode(t);
    expect(code).toMatch(/^MYREADS-THEME-3:[A-Za-z0-9_-]+$/);
    expect(code.length).toBeLessThan(65);
    expect(readThemeShareCode(code)).toEqual(t);
    expect(readSharedThemes(code)).toEqual({ found: [{ theme: t, from: null, dropped: [] }], problems: [] });
  });

  it("packs everything a theme brings, five times shorter than JSON", () => {
    const code = themeShareCode(everything);
    expect(readThemeShareCode(code)).toEqual({ ...cleanThemeLook(everything), name: "Night glass" });
    expect(code.length).toBeLessThan(200);
    expect(oldCode(2, everything).length).toBeGreaterThan(code.length * 3);
  });

  it("has a byte for every choice a theme has", () => {
    expect([...SHARE_CODE_TABLES.contrast].sort()).toEqual([...OWN_CONTRASTS].sort());
    expect([...SHARE_CODE_TABLES.slots].sort()).toEqual([...EXTRA_SLOTS].sort());
    expect([...SHARE_CODE_TABLES.kinds].sort()).toEqual([...BACKGROUND_KINDS].sort());
    expect([...SHARE_CODE_TABLES.directions].sort()).toEqual([...GRADIENT_DIRECTIONS].sort());
    expect([...SHARE_CODE_TABLES.cards].sort()).toEqual([...CARD_LOOKS].sort());
  });

  it("comes back the same for thousands of themes made at random", () => {
    const random = seeded(7);
    const pick = <T,>(list: readonly T[]) => list[Math.floor(random() * list.length)];
    const hex = () => "#" + Math.floor(random() * 0xffffff).toString(16).padStart(6, "0");
    for (let i = 0; i < 2000; i++) {
      const { name, ...colours } = randomTheme(random() < 0.5 ? "light" : "dark", random);
      const t: SharedTheme = { name: random() < 0.1 ? "名前 🌙 ".repeat(6) : name, ...colours };
      if (random() < 0.5) t.contrast = pick(OWN_CONTRASTS);
      if (random() < 0.5) t.more = Object.fromEntries(EXTRA_SLOTS.filter(() => random() < 0.4).map((s) => [s, hex()]));
      if (random() < 0.5) t.background = { kind: pick(BACKGROUND_KINDS), colour: hex(), strength: Math.round(random() * 100), direction: pick(GRADIENT_DIRECTIONS) };
      if (random() < 0.5) t.glass = { clarity: 10 + Math.round(random() * 80), frost: random() < 0.5, menus: random() < 0.5, bar: random() < 0.5, edge: Math.round(random() * 100) };
      if (random() < 0.5) t.corners = Math.round(random() * 28);
      if (random() < 0.5) t.cards = pick(CARD_LOOKS);
      if (random() < 0.3) t.headingFont = "fraunces";
      const back = readSharedThemes(themeShareCode(t));
      expect(back.problems).toEqual([]);
      expect(back.found[0].dropped).toEqual([]);
      expect(back.found[0].theme).toEqual({ ...cleanThemeLook(t), name: t.name.replace(/\s+/g, " ").trim() });
    }
  });

  it("still reads the codes the first versions wrote", () => {
    const four = oldCode(1, ["Harbour", "f6f1e7fffdf82a21189a3b2e"]);
    expect(readThemeShareCode(four)).toEqual(sharedOf(theme()));
    expect(readThemeShareCode(oldCode(2, everything))).toEqual({ ...cleanThemeLook(everything), name: "Night glass" });
    expect(readSharedThemes("MYREADS-THEME-1:bm9wZQ").found).toEqual([]);
    expect(readSharedThemes("MYREADS-THEME-2:bm9wZQ").problems).toEqual([
      "A theme’s code there is cut short or changed. Copy all of it again.",
    ]);
  });

  it("finds codes among words, split over lines, several at once, and in links", () => {
    const a = themeShareCode(sharedOf(theme()));
    const b = themeShareCode(everything);
    const read = (text: string) => readSharedThemes(text).found.map((f) => f.theme.name);
    expect(read(`try this:\n${a.slice(0, 20)}\n${a.slice(20)} !`)).toEqual(["Harbour"]);
    expect(read(`try this: ${a.slice(0, 30)}\n  ${a.slice(30)}\nand this one ${b}.`)).toEqual(["Harbour", "Night glass"]);
    expect(read(`${a}${b}`)).toEqual(["Harbour", "Night glass"]);
    expect(read(`${a} words after it`)).toEqual(["Harbour"]);
    const link = themeShareLink(everything, "https://books.example");
    expect(link).toMatch(/^https:\/\/books\.example\/account\?add-theme=MYREADS-THEME-3:[A-Za-z0-9_-]+#own-themes$/);
    expect(read(link)).toEqual(["Night glass"]);
    expect(read(link.replace("MYREADS-THEME-3:", "MYREADS-THEME-3%3A"))).toEqual(["Night glass"]);
  });

  it("says when a code is cut short, changed, or from a newer MyReads", () => {
    const code = themeShareCode(everything);
    const problems = (text: string) => readSharedThemes(text).problems;
    const broken = "A theme’s code there is cut short or changed. Copy all of it again.";
    expect(problems(code.slice(0, -6))).toEqual([broken]);
    const changed = code.slice(0, 30) + (code[30] === "A" ? "B" : "A") + code.slice(31);
    expect(problems(changed)).toEqual([broken]);
    expect(problems("MYREADS-THEME-9:AAAA")).toEqual(["A theme’s code from a newer MyReads. This server needs updating to read it."]);
    expect(problems("hello")).toEqual([
      "There’s no MyReads theme in that. A theme’s code starts with MYREADS-THEME, and a theme file ends in .json.",
    ]);
    expect(problems("   ")).toEqual([]);
  });

  it("takes what it knows from a newer code, and says something was left", () => {
    // A code with a tag (99) this version doesn't have, before the check byte.
    const bytes = [...Buffer.from(themeShareCode(sharedOf(theme())).slice(SHARE_PREFIX.length), "base64url")];
    bytes.pop();
    bytes.push(99, 2, 1, 2);
    // A card shadow (tag 7) this version doesn't have either.
    bytes.push(7, 1, 40);
    let crc = 0;
    for (const b of bytes) {
      crc ^= b;
      for (let k = 0; k < 8; k++) crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
    }
    bytes.push(crc);
    const read = readSharedThemes(SHARE_PREFIX + Buffer.from(bytes).toString("base64url"));
    expect(read.problems).toEqual([]);
    expect(read.found[0].theme).toEqual(sharedOf(theme()));
    expect(read.found[0].dropped).toEqual(["its card shadows", "something from a newer MyReads"]);
  });

  it("takes the themes a look's code wears", () => {
    const own = [theme({ id: "own-aaaa0001", name: "Moss" }), theme({ id: "own-aaaa0002", name: "Fern", page: "#101418" })];
    const code = lookShareCode({ name: "Green evening", theme: "auto:own-aaaa0001:own-aaaa0002", prefs: {}, ownThemes: own });
    const read = readSharedThemes(`look at this ${code}`);
    expect(read.found.map((f) => [f.theme.name, f.from])).toEqual([
      ["Moss", "the look “Green evening”"],
      ["Fern", "the look “Green evening”"],
    ]);
    const bare = lookShareCode({ name: "Plain", theme: "dracula", prefs: {}, ownThemes: [] });
    expect(readSharedThemes(bare).problems).toEqual([
      "That’s the code for a look, “Plain”, and it wears no themes of its own. Paste it into Looks.",
    ]);
  });
});

describe("theme files", () => {
  it("writes themes as a file that reads back the same", () => {
    const themes = [sharedOf(theme()), everything];
    const file = themeFile(themes);
    expect(JSON.parse(file)).toMatchObject({ kind: "myreads-themes", version: 1 });
    expect(JSON.parse(file).themes[0]).toEqual({ name: "Harbour", page: "#f6f1e7", card: "#fffdf8", text: "#2a2118", accent: "#9a3b2e" });
    const read = readSharedThemes(file, "mine.json");
    expect(read.problems).toEqual([]);
    expect(read.found.map((f) => f.theme)).toEqual([sharedOf(theme()), { ...cleanThemeLook(everything), name: "Night glass" }]);
    expect(read.found[0].from).toBe("mine.json");
  });

  it("names a file after its theme", () => {
    expect(themeFileName([sharedOf(theme({ name: "Fjord – blå" }))])).toBe("fjord-bla.myreads-theme.json");
    expect(themeFileName([sharedOf(theme({ name: "夜の図書館" }))])).toBe("夜の図書館.myreads-theme.json");
    expect(themeFileName([sharedOf(theme({ name: "!!!" }))])).toBe("theme.myreads-theme.json");
    expect(themeFileName([sharedOf(theme()), everything])).toBe("myreads-themes.json");
  });

  it("reads themes however they come: a list, one theme, preferences, a backup", () => {
    const t = sharedOf(theme());
    const names = (value: unknown) => readSharedThemes(JSON.stringify(value)).found.map((f) => f.theme.name);
    expect(names([t, everything])).toEqual(["Harbour", "Night glass"]);
    expect(names(t)).toEqual(["Harbour"]);
    expect(names({ ownThemes: [theme()] })).toEqual(["Harbour"]);
    expect(names({ preferences: { ownThemes: [theme()] } })).toEqual(["Harbour"]);
    expect(names({ format: 2, settings: { theme: "own-abcd1234", preferences: { ownThemes: [theme()] } } })).toEqual(["Harbour"]);
    expect(names([themeShareCode(everything)])).toEqual(["Night glass"]);
    expect(readSharedThemes("\uFEFF" + JSON.stringify([t])).found).toHaveLength(1);
  });

  it("takes what people write by hand", () => {
    const read = readSharedThemes(
      JSON.stringify({
        name: "  Hand   made ",
        page: "#FFF",
        card: "ffffff",
        text: "#222",
        accent: "#B03A2E",
        headingFont: "Fraunces",
        more: { muted: "#666" },
        background: { kind: "dots", colour: "#ABC", strength: 140 },
      }),
    );
    expect(read.problems).toEqual([]);
    expect(read.found[0]).toEqual({
      theme: {
        name: "Hand made",
        page: "#ffffff",
        card: "#ffffff",
        text: "#222222",
        accent: "#b03a2e",
        headingFont: "fraunces",
        more: { muted: "#666666" },
        background: { kind: "dots", colour: "#aabbcc", strength: 100 },
      },
      from: null,
      dropped: [],
    });
  });

  it("says what a theme brought that couldn't come along", () => {
    const read = readSharedThemes(
      JSON.stringify({
        ...theme(),
        contrast: "loud",
        more: { muted: "#666666", sparkle: "#ffffff", border: "grey" },
        background: { kind: "stars", colour: "#000000", strength: 20 },
        glass: true,
        corners: "round",
        cards: "wobbly",
        headingFont: "Comic Papyrus",
        bodyFont: 12,
        sparkles: true,
      }),
    );
    expect(read.found[0].theme).toEqual({ ...sharedOf(theme()), more: { muted: "#666666" } });
    expect(read.found[0].dropped).toEqual([
      "how readable it’s kept",
      "2 of its colours",
      "its background",
      "its glass",
      "its corners",
      "its card shadows",
      "its heading face (Comic Papyrus isn’t on this server)",
      "its text face",
      "something from a newer MyReads",
    ]);
  });

  it("says why a file or a theme in it can't be read", () => {
    const problems = (text: string, source: string | null = "x.json") => readSharedThemes(text, source).problems;
    expect(problems(JSON.stringify([{ name: "Pale", page: "#fff", card: "nope" }, 4]))).toEqual([
      "x.json: “Pale” can’t be added: its card, text and accent colours are missing or not like #f6f1e7.",
      "x.json: Theme 2 in it isn’t a theme.",
    ]);
    expect(problems(JSON.stringify({ books: [] }))).toEqual(["x.json: That isn’t a file of MyReads themes."]);
    expect(problems(JSON.stringify({ kind: "myreads-themes", version: 1, themes: [] }))).toEqual(["x.json: There are no themes in it."]);
    expect(problems("\u0089PNG\r\n\u001a\n...")).toEqual(["x.json: There’s no MyReads theme in it."]);
    expect(problems("x".repeat(MAX_SHARED_TEXT + 1))).toEqual(["x.json: That’s too big to be themes."]);
    expect(problems("{ not json", null)).toEqual([
      "There’s no MyReads theme in that. A theme’s code starts with MYREADS-THEME, and a theme file ends in .json.",
    ]);
  });

  it("reads no more than it should", () => {
    const many = Array.from({ length: MAX_FOUND + 5 }, (_, i) => ({ ...sharedOf(theme()), name: `T${i}` }));
    const read = readSharedThemes(JSON.stringify(many));
    expect(read.found).toHaveLength(MAX_FOUND);
    expect(read.problems).toEqual([`Only the first ${MAX_FOUND} themes were read.`]);
  });

  it("never throws, whatever it's given", () => {
    const random = seeded(3);
    const alphabet = "MYREADS-THEME-3:{}[]\"#,:abcdefABCDEF0123456789_- \n%";
    for (let i = 0; i < 3000; i++) {
      const text = Array.from({ length: Math.floor(random() * 80) }, () => alphabet[Math.floor(random() * alphabet.length)]).join("");
      expect(() => readSharedThemes(random() < 0.5 ? text : `MYREADS-THEME-3:${text}`)).not.toThrow();
    }
  });
});

describe("adding themes someone shared", () => {
  const mine = [theme(), theme({ id: "own-abcd1235", name: "Fjord", page: "#eef3ec" })];
  const found = (themes: SharedTheme[]) => readSharedThemes(themeFile(themes)).found;

  it("knows themes the reader has, themes sent twice, and names already taken", () => {
    const plan = planImport(
      found([
        { ...sharedOf(theme()), name: "Their harbour" },
        { ...sharedOf(theme()), name: "Harbour", accent: "#225588" },
        { ...sharedOf(theme()), name: "harbour", accent: "#225588" },
        { ...sharedOf(theme()), name: "Harbour", accent: "#552288" },
      ]),
      mine,
    );
    expect(plan.map((c) => [c.name, c.already, c.repeat, canAdd(c)])).toEqual([
      ["Their harbour", "Harbour", false, false],
      ["Harbour 2", null, false, true],
      ["harbour", null, true, false],
      ["Harbour 3", null, false, true],
    ]);
  });

  it("renames by what's picked", () => {
    const sent = found([
      { ...sharedOf(theme()), name: "Fjord", accent: "#225588" },
      { ...sharedOf(theme()), name: "Fjord", accent: "#552288" },
    ]);
    expect(planImport(sent, mine).map((c) => c.name)).toEqual(["Fjord 2", "Fjord 3"]);
    expect(planImport(sent, mine, new Set([1])).map((c) => c.name)).toEqual(["Fjord 2", "Fjord 2"]);
    const long = found([{ ...sharedOf(theme()), name: "A".repeat(40), accent: "#225588" }]);
    expect(planImport(long, [theme({ name: "A".repeat(40) })])[0].name).toBe("A".repeat(38) + " 2");
  });

  it("adds the picked ones after the reader's own, as many as there's room for", () => {
    const plan = planImport(found([{ ...sharedOf(theme()), name: "New", accent: "#225588" }, sharedOf(theme())]), mine);
    const { themes, added } = addSharedThemes(mine, plan);
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ name: "New", accent: "#225588" });
    expect(added[0].id).toMatch(OWN_THEME_ID);
    expect(themes).toEqual([...mine, added[0]]);
    expect(parseOwnThemes(themes)).toEqual(themes);

    const full = Array.from({ length: MAX_OWN_THEMES - 1 }, (_, i) => theme({ id: `own-full${String(i).padStart(4, "0")}`, name: `F${i}` }));
    const two = planImport(found([{ ...sharedOf(theme()), name: "One", accent: "#225588" }, { ...sharedOf(theme()), name: "Two", accent: "#552288" }]), full);
    expect(addSharedThemes(full, two).added.map((t) => t.name)).toEqual(["One"]);
  });

  it("lists things the way people say them", () => {
    expect(wordList([])).toBe("");
    expect(wordList(["a"])).toBe("a");
    expect(wordList(["a", "b"])).toBe("a and b");
    expect(wordList(["a", "b", "c"])).toBe("a, b and c");
  });
});
