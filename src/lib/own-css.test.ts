import { describe, expect, it } from "vitest";
import { keepOnServer, OWN_CSS_MAX, ownCssApplies, parseOwnCss, staysOnServer, styleText } from "@/lib/own-css";

describe("parseOwnCss", () => {
  it("keeps a string, and nothing else", () => {
    expect(parseOwnCss("h1 { color: teal; }")).toBe("h1 { color: teal; }");
    expect(parseOwnCss(42)).toBe("");
    expect(parseOwnCss(undefined)).toBe("");
  });

  it("keeps at most OWN_CSS_MAX characters", () => {
    expect(parseOwnCss("a".repeat(OWN_CSS_MAX + 50))).toHaveLength(OWN_CSS_MAX);
  });
});

describe("styleText", () => {
  it("can't close the style element", () => {
    const text = styleText('h1{} </style><script>alert(1)</script><style>');
    expect(text).not.toContain("<");
    expect(text).toContain("\\3C /style>");
  });

  it("leaves the rest of the CSS as it was", () => {
    const css = 'nav > a + a ~ b::after { content: "→"; }';
    expect(styleText(css)).toBe(css);
  });
});

describe("ownCssApplies", () => {
  it("applies everywhere but the Account page", () => {
    expect(ownCssApplies("/books", null)).toBe(true);
    expect(ownCssApplies("/stats/year/2026", null)).toBe(true);
    expect(ownCssApplies("/account", null)).toBe(false);
  });

  it("is skipped with ?css=off", () => {
    expect(ownCssApplies("/books", "off")).toBe(false);
    expect(ownCssApplies("/books", "on")).toBe(true);
  });
});

describe("keepOnServer", () => {
  const away = "https://listener.example/x";

  it("keeps addresses on this server, the page itself and data", () => {
    const css = [
      "body { background: url(/api/covers/a.jpg) }",
      "b { background-image: url('/x.png'), url(\"/y.png\") }",
      "i { filter: url(#blur) }",
      "a { background: url(data:image/png;base64,AAAA) }",
      "p { background: image-set('/a.png' 1x, url(/b.png) 2x) }",
      "q::before { content: 'https://listener.example' }",
    ].join("\n");
    expect(keepOnServer(css)).toBe(css);
  });

  it("takes out every address that leaves the server, however it's written", () => {
    const cases = [
      `a { background: url(${away}) }`,
      `a { background: url('${away}') }`,
      `a { background: URL("${away}") }`,
      `a { background: u\\72l(${away}) }`,
      `a { background: \\75 \\72 \\6c (${away}) }`,
      `a { background: url(//listener.example/x) }`,
      `a { background: url(/\\\\listener.example/x) }`,
      `a { background: url("/\\\\listener.example/x") }`,
      `a { background: url(" /\t/listener.example/x") }`,
      `a { background: url(\\68ttps://listener.example/x) }`,
      `a { background: url(listener.example/x) }`,
      `a { background: image-set("${away}" 1x) }`,
      `a { background: -webkit-image-set(url(${away}) 1x) }`,
      `a { background: image-set("/ok.png" 1x, "${away}" 2x) }`,
      `a { background: cross-fade(url(/ok.png), url(${away}) 50%) }`,
      `@font-face { font-family: X; src: url(${away}) format("woff2") }`,
      `input[value^="a"] { background: url(${away}?a) }`,
    ];
    for (const css of cases) {
      const kept = keepOnServer(css);
      expect(kept, css).not.toMatch(/listener|var\(--u\)/);
      expect(kept, css).toContain("none");
    }
  });

  it("takes out a loading function whose address is only known once the page is drawn", () => {
    for (const css of [
      `a { --u: "${away}"; background: image-set(var(--u) 1x) }`,
      "a { background: src(var(--u)) }",
      "a { background: image(env(--u)) }",
      "a { background: image-set(attr(data-u) 1x) }",
    ]) {
      expect(keepOnServer(css), css).not.toMatch(/\b(image-set|src|image)\(/);
    }
  });

  it("takes out @import, however it's written", () => {
    for (const css of [
      `@import url(${away});`,
      `@import "${away}" screen;`,
      `@IMPORT '${away}';`,
      `@\\69mport url("${away}") layer(x);`,
      `@import "/ok.css";`,
    ]) {
      expect(keepOnServer(`${css}\nh1 { color: teal }`), css).toBe("\nh1 { color: teal }");
    }
  });

  it("reads an escape in an address as the browser does", () => {
    // "\\l" is just "l": this address is a path on this server.
    expect(keepOnServer("a { background: url(/\\listener.example/x) }")).toContain("url(");
  });

  it("leaves comments, strings and other functions as they were", () => {
    const css = '/* url(https://listener.example) */ a::after { content: "url(https://x)"; color: rgb(1 2 3); width: calc(100% - var(--w)); }';
    expect(keepOnServer(css)).toBe(css);
  });

  it("goes through unclosed strings, comments and brackets without letting anything out", () => {
    for (const css of [`a { background: url(${away}`, `a { background: url("${away}`, `a { b: "x\n} c { background: url(${away}) }`, "/* open"]) {
      expect(keepOnServer(css)).not.toContain("listener");
    }
  });

  it("is applied to the stored value", () => {
    expect(parseOwnCss(`a { background: url(${away}) }`)).toBe("a { background: none }");
  });
});

describe("staysOnServer", () => {
  it("reads an address as the browser would", () => {
    expect(staysOnServer("/a")).toBe(true);
    expect(staysOnServer("  /a  ")).toBe(true);
    expect(staysOnServer("#f")).toBe(true);
    expect(staysOnServer("DATA:image/png,x")).toBe(true);
    expect(staysOnServer("")).toBe(true);
    expect(staysOnServer("//x.example")).toBe(false);
    expect(staysOnServer("/\\x.example")).toBe(false);
    expect(staysOnServer("/\n/x.example")).toBe(false);
    expect(staysOnServer("https://x.example")).toBe(false);
    expect(staysOnServer("x.png")).toBe(false);
    expect(staysOnServer("blob:https://x.example/1")).toBe(false);
  });
});
