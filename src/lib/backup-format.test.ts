import { describe, expect, it } from "vitest";
import { BACKUP_FORMAT, BACKUP_VERSION, readBackup } from "@/lib/backup-format";

describe("readBackup", () => {
  it("takes the current version as it is", () => {
    const payload = { format: BACKUP_FORMAT, version: BACKUP_VERSION, goals: [], books: [{ title: "A" }] };
    expect(readBackup(payload)).toEqual({ payload });
  });

  it("reads a version-1 backup as version 2", () => {
    const read = readBackup({
      format: "myreads-export",
      version: 1,
      exportedAt: "2026-11-01T10:00:00.000Z",
      readingGoals: [{ year: 2026, target: 24, countRereads: true }],
      pageGoals: [{ year: 2025, target: 9000 }],
      moreGoals: [{ year: 2026, target: 20, unit: "DAYS", span: "MONTH", countRereads: false }],
      settings: { theme: "dracula", preferences: { importTags: false, motion: "calm" } },
      books: [
        { title: "Wanted", owned: false },
        { title: "Kept", owned: true },
        { title: "Borrowed", owned: false, ownership: "BORROWED" },
        { title: "New", ownership: "GIVEN_AWAY" },
        "not a book",
      ],
    });
    expect(read).toEqual({
      payload: {
        format: "myreads-export",
        version: 2,
        exportedAt: "2026-11-01T10:00:00.000Z",
        goals: [
          { year: 2026, target: 24, countRereads: true, unit: "BOOKS", span: "YEAR" },
          { year: 2025, target: 9000, unit: "PAGES", span: "YEAR" },
          { year: 2026, target: 20, unit: "DAYS", span: "MONTH", countRereads: false },
        ],
        settings: { theme: "dracula", preferences: { importTagsMode: "off", motion: "calm" } },
        books: [
          { title: "Wanted", ownership: "WISHLIST" },
          { title: "Kept" },
          { title: "Borrowed", ownership: "BORROWED" },
          { title: "New", ownership: "GIVEN_AWAY" },
          "not a book",
        ],
      },
    });
  });

  it("keeps a version-1 tag setting that already had three choices", () => {
    const read = readBackup({
      format: "myreads-export",
      version: 1,
      settings: { preferences: { importTags: false, importTagsMode: "known" } },
      books: [],
    });
    expect(read).toMatchObject({ payload: { settings: { preferences: { importTagsMode: "known" } } } });
    expect(read).not.toHaveProperty("payload.settings.preferences.importTags");
  });

  it("reads a version-1 backup with lists missing or the wrong shape", () => {
    expect(readBackup({ format: "myreads-export", version: 1, readingGoals: "x", settings: null })).toEqual({
      payload: { format: "myreads-export", version: 2, goals: [], settings: null, books: [] },
    });
  });

  it("says a backup from a newer MyReads needs this server updated", () => {
    expect(readBackup({ format: "myreads-export", version: 3, books: [] })).toEqual({
      error: "This backup was made by a newer MyReads (backup format 3). Update this server to restore it.",
    });
  });

  it("refuses anything that isn't a MyReads backup", () => {
    for (const raw of [null, 42, [], {}, { format: "goodreads", version: 1 }, { format: "myreads-export" }]) {
      expect(readBackup(raw), JSON.stringify(raw)).toHaveProperty("error");
    }
    expect(readBackup({ format: "myreads-export", version: 0 })).toHaveProperty("error");
    expect(readBackup({ format: "myreads-export", version: "2" })).toHaveProperty("error");
    expect(readBackup({ format: "myreads-export", version: 2.5 })).toHaveProperty("error");
  });
});
