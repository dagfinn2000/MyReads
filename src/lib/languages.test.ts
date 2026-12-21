import { describe, expect, it } from "vitest";
import {
  COMMON_LANGUAGES,
  countLanguages,
  isTranslated,
  joinNames,
  languageFromCode,
  languageSummary,
  peopleList,
  tidyLanguage,
  translationLine,
  usesLanguages,
} from "@/lib/languages";

describe("languageFromCode", () => {
  it("names the codes the catalogues use", () => {
    expect(languageFromCode("en")).toBe("English");
    expect(languageFromCode("eng")).toBe("English");
    expect(languageFromCode("/languages/fre")).toBe("French");
    expect(languageFromCode("ger")).toBe("German");
    expect(languageFromCode("nob")).toBe("Norwegian Bokmål");
    expect(languageFromCode("JPN")).toBe("Japanese");
  });

  it("gives nothing for unknown, mixed or undetermined codes", () => {
    expect(languageFromCode("und")).toBeNull();
    expect(languageFromCode("mul")).toBeNull();
    expect(languageFromCode("xyz")).toBeNull();
    expect(languageFromCode("not a code")).toBeNull();
    expect(languageFromCode("")).toBeNull();
    expect(languageFromCode(null)).toBeNull();
  });
});

describe("tidyLanguage", () => {
  it("spells a language the way the reader already does", () => {
    expect(tidyLanguage("norwegian", ["Norwegian"])).toBe("Norwegian");
    expect(tidyLanguage("  old   norse ", ["Old Norse"])).toBe("Old Norse");
  });

  it("falls back on the usual spellings, then a capital letter", () => {
    expect(tidyLanguage("english")).toBe("English");
    expect(tidyLanguage("NORWEGIAN")).toBe("Norwegian");
    expect(tidyLanguage("klingon")).toBe("Klingon");
    expect(tidyLanguage("SAMI")).toBe("Sami");
  });

  it("turns a catalogue code into its name", () => {
    expect(tidyLanguage("de")).toBe("German");
    expect(tidyLanguage("ger")).toBe("German");
  });

  it("leaves an empty box empty and keeps a name short", () => {
    expect(tidyLanguage("  ")).toBeNull();
    expect(tidyLanguage(null)).toBeNull();
    expect(tidyLanguage("x".repeat(100))!.length).toBe(60);
  });

  it("offers the usual languages A to Z", () => {
    expect(COMMON_LANGUAGES).toContain("Norwegian");
    expect(COMMON_LANGUAGES).toContain("Japanese");
    expect([...COMMON_LANGUAGES].sort((a, b) => a.localeCompare(b, "en"))).toEqual(COMMON_LANGUAGES);
  });
});

describe("peopleList", () => {
  it("splits, tidies and keeps each name once", () => {
    expect(peopleList(" Jay Rubin,  Philip  Gabriel , jay rubin,,")).toEqual(["Jay Rubin", "Philip Gabriel"]);
    expect(peopleList(["Ann Goldstein"])).toEqual(["Ann Goldstein"]);
    expect(peopleList(null)).toEqual([]);
    expect(peopleList(Array.from({ length: 20 }, (_, i) => `Name ${i}`))).toHaveLength(10);
  });
});

describe("translationLine", () => {
  it("says what it was translated from and by whom", () => {
    expect(translationLine({ translatedFrom: "Japanese", translators: ["Jay Rubin"] })).toBe(
      "Translated from Japanese by Jay Rubin",
    );
    expect(translationLine({ translatedFrom: "Japanese", translators: [] })).toBe("Translated from Japanese");
    expect(translationLine({ translatedFrom: null, translators: ["A", "B", "C"] })).toBe("Translated by A, B and C");
    expect(translationLine({ translatedFrom: null, translators: [] })).toBeNull();
  });

  it("joins names", () => {
    expect(joinNames([])).toBe("");
    expect(joinNames(["A"])).toBe("A");
    expect(joinNames(["A", "B"])).toBe("A and B");
  });
});

describe("languageSummary", () => {
  const book = (language: string | null, translatedFrom: string | null = null, translators: string[] = []) => ({
    language,
    translatedFrom,
    translators,
  });

  it("counts languages, translations and the translators read most", () => {
    const s = languageSummary([
      book("English", "Japanese", ["Jay Rubin"]),
      book("English", "Japanese", ["Jay Rubin"]),
      book("English", "French", ["Lydia Davis"]),
      book("Norwegian"),
      book("English"),
      book(null),
    ]);
    expect(s.languages).toEqual([
      { language: "English", count: 4 },
      { language: "Norwegian", count: 1 },
    ]);
    expect(s.total).toBe(6);
    expect(s.translated).toBe(3);
    expect(s.from).toEqual([
      { language: "Japanese", count: 2 },
      { language: "French", count: 1 },
    ]);
    expect(s.translators).toEqual([{ name: "Jay Rubin", count: 2 }]);
  });

  it("knows when a reader uses languages at all", () => {
    expect(usesLanguages([book(null)])).toBe(false);
    expect(usesLanguages([book(null, null, ["Someone"])])).toBe(true);
    expect(usesLanguages([book("English")])).toBe(true);
    expect(isTranslated(book("English", "Japanese"))).toBe(true);
    expect(countLanguages([])).toEqual([]);
  });
});
