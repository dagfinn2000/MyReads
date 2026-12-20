import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DARK_THEME_IDS,
  DEVICE_THEME_STORAGE_KEY,
  OWN_BACKGROUND_IDS,
  THEME_CLASS_PREFIX,
  THEME_INIT_SCRIPT,
  THEME_BACKGROUNDS,
  THEME_SCENES,
  THEME_CATEGORIES,
  THEME_STORAGE_KEY,
  THEMES,
  applyThemeSetting,
  parsePartThemes,
  parseThemeSetting,
  pageOf,
  sectionOf,
  serializeThemeSetting,
  syncPageTheme,
  themeLine,
  themesOfCategory,
} from "@/lib/themes";

describe("parseThemeSetting", () => {
  it("reads a fixed theme", () => {
    expect(parseThemeSetting("dracula")).toEqual({ kind: "fixed", id: "dracula" });
  });

  it("reads an automatic light/dark pair", () => {
    expect(parseThemeSetting("auto:sage:terminal")).toEqual({
      kind: "auto",
      light: "sage",
      dark: "terminal",
    });
  });

  it("refuses a theme retired in 2.x, whose saved choices a migration moved", () => {
    expect(parseThemeSetting("gruvbox")).toBeNull();
    expect(parseThemeSetting("auto:catppuccin-latte:dark")).toBeNull();
    // An id that happens to name an Object property is unknown too.
    expect(parseThemeSetting("constructor")).toBeNull();
  });

  it("refuses a pair that isn't one light and one dark theme", () => {
    expect(parseThemeSetting("auto:dark:dracula")).toBeNull();
    expect(parseThemeSetting("auto:terminal:sage")).toBeNull();
    expect(parseThemeSetting("auto:light")).toBeNull();
  });

  it("refuses unknown themes and nothing", () => {
    expect(parseThemeSetting("neon-pink")).toBeNull();
    expect(parseThemeSetting(null)).toBeNull();
  });

  it("round-trips through serializeThemeSetting", () => {
    for (const raw of ["light", "auto:light:dark", "auto:blossom:synthwave"]) {
      expect(serializeThemeSetting(parseThemeSetting(raw)!)).toBe(raw);
    }
  });
});

describe("THEMES", () => {
  const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
  // Light's colours are the :root block's, which also names
  // [data-theme="light"] (for a preview in Light inside another theme).
  const blocks = new Map(
    [...css.matchAll(/\[data-theme="([^"]+)"\]\s*\{([^}]*)\}/g)]
      .filter((m) => m[1] !== "light")
      .map((m) => [m[1], m[2]]),
  );
  const token = (body: string, name: string) =>
    body.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, "i"))?.[1].toLowerCase();

  it("has a palette in globals.css for every theme, and a theme for every palette", () => {
    const ids = THEMES.map((t) => t.id).filter((id) => id !== "light" && id !== "dark");
    expect([...blocks.keys()].sort()).toEqual([...ids].sort());
  });

  it("styles what's inside the page from the theme's class, never its attribute", () => {
    // `[data-theme="x"] .card` makes the browser look up from every element
    // to <html> for each such rule; `.theme-is-x .card` it skips at once on
    // every other theme (see THEME_CLASS_PREFIX). Blocks on <html> itself,
    // like the palettes, can keep the attribute.
    const reachesIn: string[] = [];
    for (const file of ["globals.css", "restyles.css"]) {
      const text = readFileSync(path.resolve(__dirname, "../app", file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const [, prelude] of text.matchAll(/([^{};]+)\{/g)) {
        for (const selector of prelude.split(",")) {
          const at = selector.indexOf("[data-theme=\"");
          if (at < 0) continue;
          // What follows the compound the attribute is in: anything means
          // the rule styles something inside <html>.
          const rest = selector.slice(at).replace(/^\[[^\]]*\]/, "").replace(/^(\([^)]*\)|[^\s>+~(])*/, "");
          if (rest.trim()) reachesIn.push(`${file}: ${selector.trim()}`);
        }
      }
    }
    expect(reachesIn).toEqual([]);
  });

  it("keeps each theme's class where the browser can skip it, never inside :is()", () => {
    // Chrome skips `.theme-is-x .card` at once on every other theme, but not
    // `:is(.theme-is-x, .theme-is-y) .card`: inside :is() the theme's class
    // is checked element by element, on every page, for every rule. Before
    // this was found, the theme rules wrapped so took most of the time the
    // Authors page spent styling (docs/PERFORMANCE.md). Write a list instead.
    const wrapped: string[] = [];
    for (const file of ["globals.css", "restyles.css"]) {
      const text = readFileSync(path.resolve(__dirname, "../app", file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const [, prelude] of text.matchAll(/([^{};]+)\{/g)) {
        if (/:(is|where)\(\s*\.theme-is-/.test(prelude)) wrapped.push(`${file}: ${prelude.trim()}`);
      }
    }
    expect(wrapped).toEqual([]);
  });

  it("never lists :has() with other selectors, which the build wraps in :is()", () => {
    // For the browsers the app is built for (Firefox before 121 hasn't
    // got :has()) the CSS minifier wraps a selector list holding :has() in
    // :is(), so one unknown selector can't drop the others. That hides the
    // theme's class from Chrome just as writing :is() would (above). A rule
    // of its own for each selector keeps it out.
    const listed: string[] = [];
    for (const file of ["globals.css", "restyles.css"]) {
      const text = readFileSync(path.resolve(__dirname, "../app", file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const [, prelude] of text.matchAll(/([^{};]+)\{/g)) {
        if (!prelude.includes(":has(")) continue;
        // A comma outside any brackets separates two selectors.
        let depth = 0;
        for (const ch of prelude) {
          if (ch === "(" || ch === "[") depth++;
          else if (ch === ")" || ch === "]") depth--;
          else if (ch === "," && depth === 0) {
            listed.push(`${file}: ${prelude.trim()}`);
            break;
          }
        }
      }
    }
    expect(listed).toEqual([]);
  });

  it("never asks :has() about the whole page or every page's <main>", () => {
    // Chrome asks a :has() again whenever something inside the element it
    // sits on might change its answer. On <html> (the theme's class) with a
    // descendant search, that was any link added anywhere, and the page
    // was restyled again and again as it loaded: Haiku's Authors page
    // restyled four times as many elements as Light. A theme's :has() on
    // <html> looks only at its children (`> body > …`); a page of its own
    // has `data-page` (themes.ts pageOf), and the sign-in pages' <main> the
    // `auth-main` class.
    const found: string[] = [];
    for (const file of ["globals.css", "restyles.css"]) {
      const text = readFileSync(path.resolve(__dirname, "../app", file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      for (const [, prelude] of text.matchAll(/([^{};]+)\{/g)) {
        if (/\.theme-is-[a-z0-9-]+(\[[^\]]*\])*:has\(\s*[^>\s]/.test(prelude)) found.push(`${file}: ${prelude.trim()}`);
        if (prelude.includes(".theme-is-") && /\bmain:has\(/.test(prelude)) found.push(`${file}: ${prelude.trim()}`);
      }
    }
    expect(found).toEqual([]);
  });

  it("draws each swatch (and the title bar) in the palette's own colours", () => {
    for (const t of THEMES) {
      const body = blocks.get(t.id);
      if (!body) continue;
      expect([token(body, "background"), token(body, "primary")], t.id).toEqual(t.swatch);
    }
  });

  it("keeps its own themes, the Silly set too, easy to read", () => {
    // Ported from dagfinn2000/dashify, keeping their own text colours:
    // these need 7:1 for text, as AAA does, not this app's 11:1. Everything
    // else they meet like the rest.
    const ported = new Set(["dracula", "everforest", "solarized-light"]);
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const c = parseInt(hex.slice(i, i + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (body: string, a: string, b: string) => {
      const [x, y] = [token(body, a)!, token(body, b)!].map(luminance).sort((p, q) => q - p);
      return (x + 0.05) / (y + 0.05);
    };
    for (const [id, body] of blocks) {
      expect(contrast(body, "foreground", "background"), `${id} text`).toBeGreaterThanOrEqual(ported.has(id) ? 7 : 11);
      expect(contrast(body, "muted-foreground", "muted"), `${id} muted text`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(body, "primary-foreground", "primary"), `${id} buttons`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(body, "primary", "background"), `${id} accent`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(body, "destructive", "card"), `${id} danger`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("keeps quiet text readable in the default light and dark themes", () => {
    // Plain greys in oklch, where a grey's luminance is its lightness cubed.
    const grey = (body: string, name: string) => {
      const l = Number(body.match(new RegExp(`--${name}:\\s*oklch\\(([\\d.]+) 0 0\\)`))?.[1]);
      return l ** 3;
    };
    const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    for (const selector of [':root,\n[data-theme="light"]', ".dark"]) {
      const body = css.match(new RegExp(`\\n${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`))![1];
      for (const surface of ["muted", "background", "card"]) {
        expect(ratio(grey(body, "muted-foreground"), grey(body, surface)), `${selector} on ${surface}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("shows a theme's page picture in its swatch too", () => {
    for (const [id, body] of blocks) {
      if (!body.includes("--page-gradient")) continue;
      expect(THEMES.find((t) => t.id === id)?.pattern, id).toBeTruthy();
    }
  });

  it("lets exactly the themes with a page picture cover the Background", () => {
    const pictured = [...blocks].filter(([, body]) => body.includes("--page-gradient"));
    expect([...OWN_BACKGROUND_IDS].sort()).toEqual(pictured.map(([id]) => id).sort());
  });

  it("finds every picture a theme names in public/themes", () => {
    const named = new Set<string>();
    for (const file of ["../app/globals.css", "../app/restyles.css", "themes.ts"]) {
      const text = readFileSync(path.resolve(__dirname, file), "utf8");
      for (const [, name] of text.matchAll(/\/themes\/([\w.-]+\.(?:svg|png|webp))/g)) named.add(name);
    }
    expect(named.size).toBeGreaterThan(10);
    for (const name of named) expect(existsSync(path.resolve(__dirname, "../../public/themes", name)), name).toBe(true);
  });

  it("draws Golden Gate's pictures with no filter left to run as the page paints", () => {
    // Its blurs ran again for every tile of every layer the picture is on,
    // each repaint, and picking the theme stalled for half a second.
    // scripts/golden-gate-pictures.mjs draws them once instead.
    const picture = readFileSync(path.resolve(__dirname, "../../public/themes/golden-gate.svg"), "utf8");
    expect(picture).not.toContain("<filter");
  });

  it("brings moving things of its own only over a picture of its own, and shows them only under itself", () => {
    // The scene takes the Background's place, which only a theme with its
    // own picture covers; globals.css shows it under that theme alone.
    const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");
    const withScenes = THEMES.filter((t) => t.scene);
    expect(withScenes.map((t) => t.id).sort()).toEqual(["birchwood", "wildwood"]);
    for (const t of withScenes) {
      expect(t.ownBackground, t.id).toBe(true);
      expect(THEME_SCENES[t.id]).toBe(t.scene);
      expect(css).toContain(`.theme-is-${t.id} .bg-scene[data-scene="${t.scene}"]`);
    }
  });

  it("moves the forests' fireflies and leaves only while animations may play", () => {
    const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    const moving = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(
      ([, selector, body]) => /\.bg-(firefly|falling-leaf)\b/.test(selector) && /(^|;|\s)animation:/.test(body),
    );
    expect(moving.length).toBe(2);
    for (const [, selector] of moving) {
      expect(selector).toContain(':not([data-motion="off"], [data-background-motion="still"])');
      // …and inside the block for devices that don't ask for less motion.
      const before = css.slice(0, css.indexOf(selector));
      expect(before.lastIndexOf("@media (prefers-reduced-motion: no-preference)")).toBeGreaterThan(before.lastIndexOf("}\n}"));
    }
  });

  it("draws the forests' pictures with no filter to run as the page paints", () => {
    const dir = path.resolve(__dirname, "../../public/themes");
    const forest = readdirSync(dir).filter((f) => /^(wildwood|birchwood)-.*\.svg$/.test(f));
    expect(forest.length).toBe(14);
    for (const f of forest) expect(readFileSync(path.join(dir, f), "utf8"), f).not.toContain("<filter");
  });

  it("moves each retired theme's saved choices to one of its own kind that exists", () => {
    // The 3.0 migration that rewrote saved settings, read back.
    const sql = readFileSync(
      path.resolve(__dirname, "../../prisma/migrations/20261209153000_update_old_settings/migration.sql"),
      "utf8",
    );
    const retired = Object.fromEntries([...sql.matchAll(/^  \('([a-z-]+)', '([a-z-]+)'\)/gm)].map((m) => [m[1], m[2]]));
    expect(Object.keys(retired)).toHaveLength(17);
    const retiredLights = new Set([
      "catppuccin-latte",
      "rose-pine-dawn",
      "selenized-light",
      "everforest-light",
      "kanagawa-lotus",
      "gruvbox-light",
      "apricot",
      "sea-glass",
      "contour",
      "leadlight",
    ]);
    for (const [old, replacement] of Object.entries(retired)) {
      expect(THEMES.some((t) => t.id === old), old).toBe(false);
      expect(blocks.has(old), old).toBe(false);
      const mode = THEMES.find((t) => t.id === replacement)?.mode;
      expect(mode, old).toBe(retiredLights.has(old) ? "light" : "dark");
    }
  });

  it("lists the Silly set last, each with a line about it", () => {
    const first = THEMES.findIndex((t) => t.silly);
    expect(first).toBeGreaterThan(0);
    expect(THEMES.slice(first).every((t) => t.silly)).toBe(true);
  });

  it("has as many dark themes as light ones, the Silly set aside", () => {
    const count = (mode: string) => THEMES.filter((t) => t.mode === mode && !t.silly).length;
    expect(count("dark")).toBe(count("light"));
  });

  it("sorts every theme into a kind, the Silly set into its own", () => {
    const kinds = THEME_CATEGORIES.map((c) => c.id);
    for (const t of THEMES) {
      expect(kinds, t.id).toContain(t.category);
      expect(t.category === "silly", t.id).toBe(!!t.silly);
    }
    // Each kind has themes, and the menu shows each theme exactly once.
    const shown = kinds.flatMap((kind) => themesOfCategory(THEMES, kind));
    for (const kind of kinds) expect(themesOfCategory(THEMES, kind).length, kind).toBeGreaterThan(0);
    expect(shown.map((t) => t.id).sort()).toEqual(THEMES.map((t) => t.id).sort());
    expect(THEME_CATEGORIES.at(-1)?.id).toBe("silly");
  });

  it("shows a kind's light themes before its dark ones", () => {
    for (const { id } of THEME_CATEGORIES) {
      const modes = themesOfCategory(THEMES, id).map((t) => t.mode);
      expect(modes.join(" "), id).toMatch(/^(light ?)*(dark ?)*$/);
    }
  });

  it("names the theme under the pointer, with its note", () => {
    expect(themeLine({ ...THEMES[0], note: undefined })).toBe("Light theme");
    expect(themeLine(THEMES.find((t) => t.id === "whiteprint")!)).toBe("Light theme · the light side of Blueprint");
    const silly = THEMES.find((t) => t.silly)!;
    expect(themeLine(silly)).toBe(silly.silly);
  });

  it("names the two colours of every colour pair, each pairing once", () => {
    const pairs = THEMES.filter((t) => t.category === "pairs");
    expect(pairs.length).toBeGreaterThanOrEqual(37);
    for (const t of pairs) expect(t.note, t.id).toMatch(/^[\w -]+ and [\w -]+$/);
    expect(new Set(pairs.map((t) => t.note)).size).toBe(pairs.length);
    expect(themeLine(THEMES.find((t) => t.id === "woodblock")!)).toBe("Dark theme · Prussian blue and vermilion");
  });

  it("keeps every trace of blue out of Night Light", () => {
    // Its palette, and the amber it gives the app's other colours.
    const rule = css.match(/\.theme-is-night-light \{([^}]*)\}/)?.[1] ?? "";
    const colours = [...(blocks.get("night-light") ?? "").matchAll(/#[0-9a-f]{6}\b/gi), ...rule.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0]);
    expect(colours.length).toBeGreaterThan(100);
    for (const c of colours) expect(c.slice(5).toLowerCase(), c).toBe("00");
  });

  it("gives the other side of a restyled theme every rule the first one has", () => {
    const pairs = [
      ["terminal", "terminal-light", "restyles.css"],
      ["blueprint", "whiteprint", "restyles.css"],
      ["newsprint", "newsprint-dark", "restyles.css"],
      ["notebook", "notebook-dark", "restyles.css"],
      ["e-paper", "e-paper-dark", "globals.css"],
    ];
    // Every selector in each file, read once.
    const all = new Map<string, string[]>();
    for (const file of new Set(pairs.map((p) => p[2]))) {
      const text = readFileSync(path.resolve(__dirname, "../app", file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      all.set(
        file,
        [...text.matchAll(/([^{};]+)\{/g)].flatMap((m) => m[1].split(",")).map((s) => s.trim()),
      );
    }
    for (const [first, second, file] of pairs) {
      const selectors = (id: string) => {
        const name = `theme-is-${id}(?![\\w-])|data-theme="${id}"`;
        const one = new RegExp(name);
        const every = new RegExp(name, "g");
        return all
          .get(file)!
          .filter((s) => one.test(s))
          .map((s) => s.replace(every, "X"));
      };
      const theirs = new Set(selectors(second));
      expect(theirs.size, second).toBeGreaterThan(5);
      // The second may have rules of its own (its colours), never fewer.
      expect(selectors(first).filter((s) => !theirs.has(s)), second).toEqual([]);
    }
  });
});

describe("sectionOf", () => {
  it("names the part of the app a path is in", () => {
    expect(sectionOf("/books")).toBe("library");
    expect(sectionOf("/books/new")).toBe("library");
    expect(sectionOf("/books/check")).toBe("library");
    expect(sectionOf("/books/tidy")).toBe("library");
    expect(sectionOf("/books/cm123")).toBe("book");
    expect(sectionOf("/books/cm123/edit")).toBe("book");
    expect(sectionOf("/series")).toBe("series");
    expect(sectionOf("/stats/year/2026")).toBe("stats");
    expect(sectionOf("/reading")).toBe("reading");
    expect(sectionOf("/account")).toBe("account");
    expect(sectionOf("/login")).toBe("");
    expect(sectionOf("/")).toBe("");
  });
});

describe("pageOf", () => {
  it("names the two library pages with a window title of their own", () => {
    expect(pageOf("/books/new")).toBe("new");
    expect(pageOf("/books/check")).toBe("check");
    expect(pageOf("/books")).toBe("");
    expect(pageOf("/books/tidy")).toBe("");
    expect(pageOf("/books/cm123")).toBe("");
    expect(pageOf("/books/new/x")).toBe("");
    expect(pageOf("/stats")).toBe("");
    expect(pageOf("/login")).toBe("");
  });
});

describe("parsePartThemes", () => {
  it("keeps the parts' themes that exist", () => {
    expect(
      parsePartThemes({ stats: "dracula", room: "auto:sage:terminal", quotes: "neon", nope: "dark" }),
    ).toEqual({ stats: "dracula", room: "auto:sage:terminal" });
  });

  it("drops a part on a theme retired in 2.x", () => {
    expect(parsePartThemes({ library: "kanagawa-lotus", room: "auto:apricot:obsidian", stats: "kraft" })).toEqual({
      stats: "kraft",
    });
  });

  it("reads anything else as no part themes", () => {
    expect(parsePartThemes(null)).toEqual({});
    expect(parsePartThemes(["dracula"])).toEqual({});
    expect(parsePartThemes("dracula")).toEqual({});
  });
});

/** Just enough of a page for the pre-paint script: <html>'s attributes
 *  and classes, localStorage, the colour scheme and the address. */
function fakePage({
  attrs = {},
  stored = {},
  path = "/books",
  search = "",
}: {
  attrs?: Record<string, string>;
  stored?: Record<string, string>;
  path?: string;
  search?: string;
}) {
  const html = new Map(Object.entries(attrs));
  const classes = new Set<string>();
  const storage = new Map(Object.entries(stored));
  const element = (map: Map<string, string>) => ({
    getAttribute: (name: string) => map.get(name) ?? null,
    setAttribute: (name: string, value: string) => void map.set(name, String(value)),
    removeAttribute: (name: string) => void map.delete(name),
  });
  const document = {
    documentElement: {
      ...element(html),
      get className() {
        return [...classes].join(" ");
      },
      classList: {
        toggle: (name: string, on: boolean) => void (on ? classes.add(name) : classes.delete(name)),
      },
    },
    querySelector: () => null,
    createElement: () => element(new Map()),
    head: { appendChild: () => {} },
  };
  const localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => void storage.set(key, value),
  };
  const window = { matchMedia: () => ({ matches: false, addEventListener: () => {} }) };
  return { document, localStorage, window, location: { pathname: path, search }, html, classes, storage };
}

function runInitScript(page: ReturnType<typeof fakePage>) {
  new Function("document", "localStorage", "window", "location", THEME_INIT_SCRIPT)(
    page.document,
    page.localStorage,
    page.window,
    page.location,
  );
}

describe("THEME_INIT_SCRIPT", () => {
  it("shows the account's theme, and remembers it for signed-out pages", () => {
    const page = fakePage({ attrs: { "data-theme": "dracula" } });
    runInitScript(page);
    expect(page.html.get("data-theme")).toBe("dracula");
    expect(page.html.get("data-theme-account")).toBe("dracula");
    expect(page.html.get("data-section")).toBe("library");
    expect(page.classes.has("dark")).toBe(true);
    expect(page.storage.get(THEME_STORAGE_KEY)).toBe("dracula");
  });

  it("names Add book as data-page before the first paint", () => {
    const page = fakePage({ attrs: { "data-theme": "haiku" }, path: "/books/new" });
    runInitScript(page);
    expect(page.html.get("data-page")).toBe("new");
    expect(page.html.get("data-section")).toBe("library");
  });

  it("shows this device's theme over the account's, which it leaves alone", () => {
    const page = fakePage({
      attrs: { "data-theme": "dracula" },
      stored: { [DEVICE_THEME_STORAGE_KEY]: "sage" },
    });
    runInitScript(page);
    expect(page.html.get("data-theme")).toBe("sage");
    expect(page.html.get("data-theme-device")).toBe("sage");
    expect(page.storage.get(THEME_STORAGE_KEY)).toBe("dracula");
    expect(page.classes.has("dark")).toBe(false);
  });

  it("keeps the class of the theme showing on <html>, and only that one", () => {
    const page = fakePage({
      attrs: { "data-theme": "dracula" },
      stored: { [DEVICE_THEME_STORAGE_KEY]: "sage" },
    });
    page.classes.add(`${THEME_CLASS_PREFIX}dracula`); // as the server sends it
    runInitScript(page);
    expect([...page.classes].filter((c) => c.startsWith(THEME_CLASS_PREFIX))).toEqual([
      `${THEME_CLASS_PREFIX}sage`,
    ]);
  });

  it("ignores a device theme that no longer exists", () => {
    const page = fakePage({
      attrs: { "data-theme": "dracula" },
      stored: { [DEVICE_THEME_STORAGE_KEY]: "auto:sage:neon" },
    });
    runInitScript(page);
    expect(page.html.get("data-theme")).toBe("dracula");
    expect(page.html.has("data-theme-device")).toBe(false);
  });

  it("shows a part's own theme on its pages, over the device's", () => {
    const attrs = {
      "data-theme": "dracula",
      "data-theme-parts": JSON.stringify({ stats: "auto:blossom:terminal", library: "lacquer" }),
    };
    const stored = { [DEVICE_THEME_STORAGE_KEY]: "sage" };

    const stats = fakePage({ attrs, stored, path: "/stats/year/2025" });
    runInitScript(stats);
    expect(stats.html.get("data-theme")).toBe("blossom");
    expect(stats.html.get("data-theme-auto")).toBe("blossom:terminal");

    const book = fakePage({ attrs, stored, path: "/books/cm123" });
    runInitScript(book);
    expect(book.html.get("data-section")).toBe("book");
    expect(book.html.get("data-theme")).toBe("lacquer");

    const quotes = fakePage({ attrs, stored, path: "/quotes" });
    runInitScript(quotes);
    expect(quotes.html.get("data-theme")).toBe("sage");
  });

  it("shows a shelf's own theme in the library on that shelf, over its part's", () => {
    const attrs = {
      "data-theme": "dracula",
      "data-theme-parts": JSON.stringify({ library: "lacquer" }),
      "data-shelf-themes": JSON.stringify({ "status:READ": "terminal", "shelf:abc": "sage" }),
    };
    const read = fakePage({ attrs, search: "?shelf=READ&sort=title" });
    runInitScript(read);
    expect(read.html.get("data-shelf")).toBe("status:READ");
    expect(read.html.get("data-theme")).toBe("terminal");

    const shelf = fakePage({ attrs, search: "?shelf=READ&shelfId=abc" });
    runInitScript(shelf);
    expect(shelf.html.get("data-theme")).toBe("sage");

    const other = fakePage({ attrs, search: "?shelf=WANT_TO_READ" });
    runInitScript(other);
    expect(other.html.get("data-theme")).toBe("lacquer");

    // A book's page opened from the shelf is the library's again.
    const book = fakePage({ attrs, path: "/books/cm123", search: "?shelf=READ" });
    runInitScript(book);
    expect(book.html.has("data-shelf")).toBe(false);
    expect(book.html.get("data-theme")).toBe("lacquer");
  });

  it("marks a theme that brings its own background, and only such a theme", () => {
    const pictured = fakePage({ attrs: { "data-theme": "blueprint" } });
    runInitScript(pictured);
    expect(pictured.html.has("data-own-background")).toBe(true);

    const plain = fakePage({ attrs: { "data-theme": "dracula", "data-own-background": "" } });
    runInitScript(plain);
    expect(plain.html.has("data-own-background")).toBe(false);
  });

  it("marks an own theme with a picture behind the page, and one without none", () => {
    const own = "own-glow0001,d,#101624,b own-flat0001,l,#f6f1e7";
    const glow = fakePage({ attrs: { "data-theme": "own-glow0001", "data-own-themes": own } });
    runInitScript(glow);
    expect(glow.html.get("data-theme")).toBe("own-glow0001");
    expect(glow.html.has("data-own-background")).toBe(true);
    expect(glow.classes.has("dark")).toBe(true);

    const flat = fakePage({ attrs: { "data-theme": "own-flat0001", "data-own-themes": own } });
    runInitScript(flat);
    expect(flat.html.get("data-theme")).toBe("own-flat0001");
    expect(flat.html.has("data-own-background")).toBe(false);
  });

  it("uses the remembered theme when signed out", () => {
    const page = fakePage({ stored: { [THEME_STORAGE_KEY]: "ember" }, path: "/login" });
    runInitScript(page);
    expect(page.html.get("data-theme")).toBe("ember");
    expect(page.html.has("data-section")).toBe(false);
  });

  it("passes over a theme kept in this browser that is no longer here", () => {
    const signedOut = fakePage({ stored: { [THEME_STORAGE_KEY]: "gruvbox" }, path: "/login" });
    runInitScript(signedOut);
    expect(signedOut.html.get("data-theme-account")).toBe("light");
    expect(signedOut.html.get("data-theme")).toBe("light");

    const device = fakePage({
      attrs: { "data-theme": "dracula" },
      stored: { [DEVICE_THEME_STORAGE_KEY]: "auto:apricot:obsidian" },
    });
    runInitScript(device);
    expect(device.html.has("data-theme-device")).toBe(false);
    expect(device.html.get("data-theme")).toBe("dracula");
  });
});

describe("applyThemeSetting", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A page showing `attrs`, with the frames still to come kept in a list. */
  function showing(attrs: Record<string, string>) {
    const page = fakePage({ attrs });
    const frames: (() => void)[] = [];
    vi.stubGlobal("document", page.document);
    vi.stubGlobal("window", page.window);
    vi.stubGlobal("requestAnimationFrame", (fn: () => void) => frames.push(fn));
    const nextFrame = () => frames.splice(0).forEach((fn) => fn());
    return { page, nextFrame };
  }
  const apply = (id: string) => applyThemeSetting(id, DARK_THEME_IDS, THEME_BACKGROUNDS, []);

  it("holds transitions off from one theme to another until the new one is styled", () => {
    const { page, nextFrame } = showing({ "data-theme": "light" });
    apply("dracula");
    expect(page.html.has("data-theme-changing")).toBe(true);
    nextFrame();
    // Still there for the frame that styles the new theme.
    expect(page.html.has("data-theme-changing")).toBe(true);
    nextFrame();
    expect(page.html.has("data-theme-changing")).toBe(false);
  });

  it("leaves transitions be when no theme was showing, or the same one is applied", () => {
    const first = showing({});
    apply("dracula");
    expect(first.page.html.has("data-theme-changing")).toBe(false);

    const same = showing({ "data-theme": "dracula" });
    apply("dracula");
    expect(same.page.html.has("data-theme-changing")).toBe(false);
  });
});

describe("syncPageTheme", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A page after its first load, which ThemeSync then looks after. */
  function loaded(attrs: Record<string, string>) {
    const page = fakePage({ attrs });
    runInitScript(page);
    vi.stubGlobal("document", page.document);
    vi.stubGlobal("window", page.window);
    syncPageTheme("/books", attrs["data-theme"], undefined);
    return page;
  }

  /** What the theme picker does for a theme picked for the account. */
  function pick(page: ReturnType<typeof fakePage>, id: string) {
    page.html.set("data-theme-account", id);
    page.html.set("data-theme", id);
  }

  it("keeps a theme picked since the first load as the reader moves between pages", () => {
    const page = loaded({ "data-theme": "blueprint" });
    pick(page, "dracula");
    // The layout isn't rendered again on a move, so it still says blueprint.
    syncPageTheme("/stats", "blueprint", "blueprint");
    expect(page.html.get("data-section")).toBe("stats");
    expect(page.html.get("data-theme-account")).toBe("dracula");
    expect(page.html.get("data-theme")).toBe("dracula");
    expect(page.classes.has("dark")).toBe(true);
    syncPageTheme("/books/cm123", "blueprint", "blueprint");
    expect(page.html.get("data-theme")).toBe("dracula");
  });

  it("names Add book and Check as data-page, and only while on them", () => {
    const page = loaded({ "data-theme": "haiku" });
    expect(page.html.has("data-page")).toBe(false);
    syncPageTheme("/books/new", "haiku", "haiku");
    expect(page.html.get("data-page")).toBe("new");
    expect(page.html.get("data-section")).toBe("library");
    syncPageTheme("/books/check", "haiku", "haiku");
    expect(page.html.get("data-page")).toBe("check");
    syncPageTheme("/books", "haiku", "haiku");
    expect(page.html.has("data-page")).toBe(false);
  });

  it("takes the account's theme when the server sends a new one", () => {
    // Picked on another device, then the layout rendered again here.
    const page = loaded({ "data-theme": "blueprint" });
    syncPageTheme("/books", "sage", "blueprint");
    expect(page.html.get("data-theme-account")).toBe("sage");
    expect(page.html.get("data-theme")).toBe("sage");
  });

  it("goes back to the picked theme after a part with a theme of its own", () => {
    const page = loaded({
      "data-theme": "blueprint",
      "data-theme-parts": JSON.stringify({ stats: "lacquer" }),
    });
    pick(page, "dracula");
    syncPageTheme("/stats", "blueprint", "blueprint");
    expect(page.html.get("data-theme")).toBe("lacquer");
    syncPageTheme("/quotes", "blueprint", "blueprint");
    expect(page.html.get("data-theme")).toBe("dracula");
  });

  it("moves the theme's class on <html> along with the theme", () => {
    const page = loaded({
      "data-theme": "blueprint",
      "data-theme-parts": JSON.stringify({ stats: "lacquer" }),
    });
    const themeClasses = () => [...page.classes].filter((c) => c.startsWith(THEME_CLASS_PREFIX));
    expect(themeClasses()).toEqual([`${THEME_CLASS_PREFIX}blueprint`]);
    syncPageTheme("/stats", "blueprint", "blueprint");
    expect(themeClasses()).toEqual([`${THEME_CLASS_PREFIX}lacquer`]);
    syncPageTheme("/quotes", "blueprint", "blueprint");
    expect(themeClasses()).toEqual([`${THEME_CLASS_PREFIX}blueprint`]);
  });

  it("leaves only the class of the theme it applies, whatever <html> had", () => {
    const page = loaded({
      "data-theme": "blueprint",
      "data-theme-parts": JSON.stringify({ stats: "lacquer" }),
    });
    // React writes the layout's classes over the page's when the account's
    // theme changes, so they needn't match `data-theme`.
    page.classes.add(`${THEME_CLASS_PREFIX}pinstripe`);
    page.classes.add(`${THEME_CLASS_PREFIX}sage`);
    syncPageTheme("/stats", "pinstripe", "blueprint");
    expect([...page.classes].filter((c) => c.startsWith(THEME_CLASS_PREFIX))).toEqual([
      `${THEME_CLASS_PREFIX}lacquer`,
    ]);
  });
});
