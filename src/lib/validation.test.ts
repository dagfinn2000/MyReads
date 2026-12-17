import { describe, expect, it } from "vitest";
import {
  bookSchema,
  isAllowedCoverUrl,
  kindleQuotesSchema,
  loanSchema,
  passwordSchema,
  pastReadSchema,
  readingSchema,
  registerSchema,
} from "@/lib/validation";
import bcrypt from "bcryptjs";

const minimalForm = {
  title: "T",
  authors: "",
  tags: "",
  format: "PHYSICAL",
  ownership: "OWNED",
};

describe("bookSchema tags", () => {
  it("splits, trims, and lowercases the comma-separated field", () => {
    const parsed = bookSchema.parse({
      ...minimalForm,
      tags: " Fantasy , Sci-Fi ,",
    });
    expect(parsed.tags).toEqual(["fantasy", "sci-fi"]);
  });

  it("dedupes tags that collide after lowercasing", () => {
    // Metadata subjects often differ only in case — "Fiction, fiction"
    // must not land twice (duplicate React keys on the book page).
    const parsed = bookSchema.parse({
      ...minimalForm,
      tags: "Fiction, fiction, FICTION, fantasy",
    });
    expect(parsed.tags).toEqual(["fiction", "fantasy"]);
  });

  it("refuses a tag longer than bulk edit and a restore allow", () => {
    const fifty = "a".repeat(50);
    expect(bookSchema.parse({ ...minimalForm, tags: fifty }).tags).toEqual([fifty]);
    const long = bookSchema.safeParse({ ...minimalForm, tags: `ok, ${"a".repeat(51)}` });
    expect(long.error?.issues[0]?.message).toBe("Tags can be at most 50 characters.");
  });
});

describe("bookSchema isbn", () => {
  it("keeps it as the lookups compare it: no spaces or hyphens, a capital X", () => {
    expect(bookSchema.parse({ ...minimalForm, isbn: "0-8044-2957-x" }).isbn).toBe("080442957X");
    expect(bookSchema.parse({ ...minimalForm, isbn: " 978 0 13 468599 1 " }).isbn).toBe("9780134685991");
    expect(bookSchema.parse({ ...minimalForm, isbn: "" }).isbn).toBeNull();
  });
});

describe("bookSchema pageCount", () => {
  it("saves a blank count as not known", () => {
    expect(bookSchema.parse({ ...minimalForm, pageCount: "" }).pageCount).toBeNull();
    expect(bookSchema.parse({ ...minimalForm, pageCount: "320" }).pageCount).toBe(320);
  });

  it("reports a count out of range instead of emptying the field", () => {
    const huge = bookSchema.safeParse({ ...minimalForm, pageCount: "999999" });
    expect(huge.error?.issues[0]?.message).toBe("Pages must be at most 100,000");
    const zero = bookSchema.safeParse({ ...minimalForm, pageCount: "0" });
    expect(zero.error?.issues[0]?.message).toBe("Pages must be at least 1");
    const half = bookSchema.safeParse({ ...minimalForm, pageCount: "12.5" });
    expect(half.error?.issues[0]?.message).toBe("Pages must be a whole number");
  });
});

describe("isAllowedCoverUrl", () => {
  it("accepts local cache paths, http(s) URLs and an empty value", () => {
    for (const url of ["", "/api/covers/abc-1234.jpg", "https://covers.openlibrary.org/b/id/1-L.jpg", "HTTP://x.example/a.png"]) {
      expect(isAllowedCoverUrl(url), url).toBe(true);
    }
  });

  it("refuses other schemes and protocol-relative paths", () => {
    // `//host` and `/\host` start with "/" but browsers fetch them off-site.
    for (const url of ["javascript:alert(1)", "data:image/png;base64,AAAA", "//evil.example/x.jpg", "/\\evil.example/x.jpg", "ftp://x.example/a.jpg"]) {
      expect(isAllowedCoverUrl(url), url).toBe(false);
    }
  });

  it("refuses the app's other addresses, which a reader's browser would ask for with their session", () => {
    for (const url of [
      "/api/export",
      "/api/backups/myreads-backup-2026-12-01.zip",
      "/api/export/goodreads",
      "/books",
      "/api/covers/",
      "/api/covers/../export",
      "/api/covers/x/../../export",
      "/api/covers/..\\..\\export",
      "/api/coversx.jpg",
    ]) {
      expect(isAllowedCoverUrl(url), url).toBe(false);
    }
    // Every name the cover cache and uploads give, with or without a size.
    for (const url of ["/api/covers/upload-0b1e2f3a-1111-4222-8333-944455556666.webp", "/api/covers/cmj1abc-1a2b3c4d.png", "/api/covers/x.jpg?w=320"]) {
      expect(isAllowedCoverUrl(url), url).toBe(true);
    }
  });
});

describe("bookSchema seriesNumber", () => {
  it("saves a blank field as no number, not #0", () => {
    expect(bookSchema.parse({ ...minimalForm, seriesNumber: "" }).seriesNumber).toBeNull();
    expect(bookSchema.parse({ ...minimalForm, seriesNumber: "  " }).seriesNumber).toBeNull();
    expect(bookSchema.parse(minimalForm).seriesNumber).toBeUndefined();
  });

  it("keeps real numbers, including a deliberate 0 and halves", () => {
    expect(bookSchema.parse({ ...minimalForm, seriesNumber: "0" }).seriesNumber).toBe(0);
    expect(bookSchema.parse({ ...minimalForm, seriesNumber: "2.5" }).seriesNumber).toBe(2.5);
  });
});

describe("bookSchema lengthMinutes", () => {
  it("saves a blank length as not known", () => {
    expect(bookSchema.parse({ ...minimalForm, lengthMinutes: "" }).lengthMinutes).toBeNull();
    expect(bookSchema.parse(minimalForm).lengthMinutes).toBeUndefined();
    expect(bookSchema.parse({ ...minimalForm, lengthMinutes: "700" }).lengthMinutes).toBe(700);
  });

  it("reports a length out of range instead of dropping it", () => {
    const zero = bookSchema.safeParse({ ...minimalForm, lengthMinutes: "0" });
    expect(zero.error?.issues[0]?.message).toBe("Length must be at least 1 minute");
    const huge = bookSchema.safeParse({ ...minimalForm, lengthMinutes: "60001" });
    expect(huge.error?.issues[0]?.message).toBe("Length must be at most 1,000 hours");
  });
});

describe("reading dates", () => {
  const dayAfterTomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);

  it("refuses a finish date before the start date", () => {
    const res = readingSchema.safeParse({
      status: "READ",
      dateStarted: "2026-10-05",
      dateFinished: "2026-10-01",
    });
    expect(res.success).toBe(false);
    expect(res.error?.issues[0]?.message).toBe("Finish date is before the start date");
  });

  it("refuses dates in the future", () => {
    expect(readingSchema.safeParse({ status: "READ", dateFinished: dayAfterTomorrow }).success).toBe(false);
    expect(readingSchema.safeParse({ status: "READING", dateStarted: dayAfterTomorrow }).success).toBe(false);
  });

  it("accepts the same day for both, and either date alone", () => {
    expect(
      readingSchema.safeParse({ status: "READ", dateStarted: "2026-10-01", dateFinished: "2026-10-01" }).success,
    ).toBe(true);
    expect(readingSchema.safeParse({ status: "READ", dateFinished: "2019-05-01" }).success).toBe(true);
    expect(readingSchema.safeParse({ status: "READING", dateStarted: "", dateFinished: "" }).success).toBe(true);
  });

  it("applies the same rules to past reads", () => {
    expect(pastReadSchema.safeParse({ dateStarted: "2020-02-01", dateFinished: "2020-01-01" }).success).toBe(false);
    expect(pastReadSchema.safeParse({ dateFinished: "2019-05-01" }).success).toBe(true);
  });

  it("reads a ticked Don't remember box as true and a missing one as false", () => {
    expect(readingSchema.parse({ status: "READ", finishedUnknown: "on" }).finishedUnknown).toBe(true);
    expect(readingSchema.parse({ status: "READ" }).finishedUnknown).toBe(false);
    expect(readingSchema.parse({ status: "READ", finishedUnknown: "" }).finishedUnknown).toBe(false);
  });
});

describe("pastReadSchema note", () => {
  it("is trimmed", () => {
    expect(pastReadSchema.parse({ note: "  Read it aloud to the kids \n" }).note).toBe(
      "Read it aloud to the kids",
    );
  });

  it("is null when empty or only spaces", () => {
    expect(pastReadSchema.parse({ note: "" }).note).toBeNull();
    expect(pastReadSchema.parse({ note: "   \n " }).note).toBeNull();
  });

  it("is left undefined when not sent", () => {
    expect(pastReadSchema.parse({}).note).toBeUndefined();
  });

  it("refuses a note over 2000 characters", () => {
    expect(pastReadSchema.parse({ note: "x".repeat(2000) }).note).toHaveLength(2000);
    const res = pastReadSchema.safeParse({ note: "x".repeat(2001) });
    expect(res.success).toBe(false);
    expect(res.error?.issues[0]?.message).toBe("Keep the note to 2000 characters or fewer.");
  });

  it("still checks the dates when there is a note", () => {
    const res = pastReadSchema.safeParse({
      dateStarted: "2020-02-01",
      dateFinished: "2020-01-01",
      note: "Second time round",
    });
    expect(res.success).toBe(false);
  });
});

describe("kindleQuotesSchema", () => {
  const one = (text: string) => ({ text, page: null, note: null, addedAt: null });

  it("truncates a highlight over 5000 characters instead of rejecting the batch", () => {
    const res = kindleQuotesSchema.safeParse([one("a".repeat(6000)), one("short one")]);
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data[0].text).toHaveLength(5000);
      expect(res.data[1].text).toBe("short one");
    }
  });

  it("keeps a normal highlight as-is", () => {
    const res = kindleQuotesSchema.safeParse([one("  Fear is the mind-killer.  ")]);
    expect(res.success).toBe(true);
    if (res.success) expect(res.data[0].text).toBe("Fear is the mind-killer.");
  });

  it("still rejects an empty highlight", () => {
    const res = kindleQuotesSchema.safeParse([one("   ")]);
    expect(res.success).toBe(false);
  });
});

describe("loanSchema", () => {
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

  it("refuses a day it was lent that is still to come", () => {
    const later = loanSchema.safeParse({ borrower: "Kari", lentAt: day(5) });
    expect(later.error?.issues[0]?.message).toBe("You can’t have lent it on a day still to come.");
  });

  it("takes today and earlier days", () => {
    expect(loanSchema.safeParse({ borrower: "Kari", lentAt: day(0) }).success).toBe(true);
    expect(loanSchema.safeParse({ borrower: "Kari", lentAt: day(-30), dueAt: day(10) }).success).toBe(true);
    expect(loanSchema.safeParse({ borrower: "Kari", lentAt: "" }).success).toBe(true);
  });
});

describe("passwordSchema", () => {
  const ok = (p: string) => passwordSchema.safeParse(p).success;

  it("takes 15 to 72 plain characters, and no common or easy ones", () => {
    expect(ok("a short phrase")).toBe(false);
    expect(ok("a longer phrase")).toBe(true);
    const phrase = "the quiet library by the harbour where gulls cry and rain falls on tins";
    expect(phrase.length).toBe(71);
    expect(ok(`${phrase}s`)).toBe(true);
    expect(ok(`${phrase}s!`)).toBe(false);
    expect(ok("passwordpassword")).toBe(false);
    expect(ok("1234567890123456")).toBe(false);
  });

  it("keeps the username out of a new account's password", () => {
    const sign = (username: string, password: string) => registerSchema.safeParse({ username, password });
    expect(sign("gulls", "the quiet harbour gulls cry").error?.issues[0]?.message).toMatch(/username/);
    expect(sign("gulls", "the quiet harbour terns cry").success).toBe(true);
    // A password with problems of its own reports them once, not twice.
    expect(sign("gulls", "short").error?.issues).toHaveLength(1);
  });

  // bcrypt reads only the first 72 bytes, so a longer password would match
  // any other that starts the same way.
  it("counts letters like æ, ø and å, and emoji, as bcrypt does", () => {
    const long = "blåbærsyltetøy på brødskiva hver søndag før påske, år etter år, så klart";
    expect(long.length).toBeLessThanOrEqual(72);
    expect(new TextEncoder().encode(long).length).toBeGreaterThan(72);
    expect(bcrypt.compareSync(`${long.slice(0, 62)}, something else`, bcrypt.hashSync(long, 4))).toBe(true);
    expect(ok(long)).toBe(false);
    expect(passwordSchema.safeParse(long).error?.issues[0]?.message).toMatch(/æ, ø and å count as two/);

    const nordic = "blåbær på brød ved fjorden"; // 26 letters, 31 bytes
    expect(ok(`${nordic} ${nordic}`.slice(0, 50))).toBe(true);
    expect(ok("ø blåbærsyltetøy ved den grå fjorden før påske, år etter år, så klart")).toBe(false); // 83 bytes
    expect(ok("📚 bøker 🌧 regn ☕ te 🕯 lys 📚 bøker 🌧 regn ☕ te")).toBe(true);
    expect(ok("📚 bøker 🌧 regn ☕ te 🕯 lys 📚 bøker 🌧 regn ☕ te 🕯 lys")).toBe(false);
  });
});
