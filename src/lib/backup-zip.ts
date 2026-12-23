import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import type { Prisma } from "@prisma/client";
import JSZip from "jszip";
import { prisma } from "@/lib/prisma";
import { viewableUploads } from "@/lib/cover-access";
import { coverFilePath } from "@/lib/covers";
import { parsePreferences } from "@/lib/preferences";
import { ownThemeRefs } from "@/lib/own-themes";
import { parseShelfViews } from "@/lib/shelf-views";
import { BACKUP_FORMAT, BACKUP_VERSION } from "@/lib/backup-format";


/** A shelf's emoji and colour as a backup keeps them: only those it has. */
function lookOf({ emoji, colour }: { emoji: string | null; colour: string | null }) {
  return { ...(emoji && { emoji }), ...(colour && { colour }) };
}
/**
 * An account's backup zip, made in one place for the Download backup
 * button (/api/export) and the nightly copies on the server, so both are
 * the same file: `library.json` (every book with its shelf names, quotes,
 * notes, read history, reading log and lending records, every shelf, smart
 * shelves, reading goals, challenges, saved views, and the account's theme,
 * library view and preferences) plus `covers/<file>` for each locally cached cover
 * image, so a restore into a fresh instance brings the covers back too.
 *
 * `library.json` is in the backup format of lib/backup-format.ts,
 * described field by field in docs/BACKUP-FORMAT.md. A field added here
 * goes in that description too, and in lib/import.ts to be restored.
 */

export interface BackupZip {
  /**
   * The zip, generated as it's read. It starts paused: nothing is made
   * until the reader calls resume(), and pausing it after each chunk
   * keeps memory to what has been read so far.
   */
  stream: JSZip.JSZipStreamHelper<Uint8Array>;
  /** The download's name, "myreads-export-2026-10-20.zip". */
  fileName: string;
}

/** What a backup keeps of each book besides its own fields. */
const backupBookInclude = {
    shelves: { select: { name: true } },
    quotes: {
      select: { text: true, page: true, chapter: true, note: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    },
    notes: {
      select: { text: true, page: true, chapter: true, createdAt: true, updatedAt: true },
      orderBy: { createdAt: "asc" },
    },
    characters: {
      select: { name: true, note: true, page: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    },
    words: {
      select: { word: true, meaning: true, page: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    },
    reads: {
      select: {
        dateStarted: true,
        dateFinished: true,
        rating: true,
        note: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
    },
    progress: {
      select: { page: true, date: true, minutes: true },
      orderBy: [{ date: "asc" }, { page: "asc" }],
    },
    loans: {
      select: {
        borrower: true,
        lentAt: true,
        returnedAt: true,
        dueAt: true,
        note: true,
        createdAt: true,
      },
      orderBy: { lentAt: "asc" },
    },
  } satisfies Prisma.BookInclude;

/** Books read from the database at once while library.json is written. */
const BOOKS_PER_PAGE = 200;

/** Where the books go in library.json's outline. */
const BOOKS_GO_HERE = "\u0000books\u0000";

/**
 * library.json as `JSON.stringify(payload, null, 2)` would write it, in
 * pieces: the outline, with the account's books read a page at a time and
 * each written out as it comes, in the order they were added.
 */
async function* writeLibraryJson(userId: string, payload: Record<string, unknown>): AsyncGenerator<Buffer> {
  const outline = JSON.stringify(payload, null, 2);
  const marker = JSON.stringify(BOOKS_GO_HERE);
  const at = outline.indexOf(marker);
  yield Buffer.from(outline.slice(0, at));
  let after: string | undefined;
  let first = true;
  for (;;) {
    const page = await prisma.book.findMany({
      where: { userId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: backupBookInclude,
      take: BOOKS_PER_PAGE,
      ...(after && { cursor: { id: after }, skip: 1 }),
    });
    if (page.length === 0) break;
    const text = page
      .map(({ userId: _userId, searchText: _searchText, reviewSearchText: _reviewSearchText, fieldSearchText: _fieldSearchText, ...book }) => {
        const json = JSON.stringify({ ...book, shelves: book.shelves.map((s) => s.name) }, null, 2);
        return "\n    " + json.replace(/\n/g, "\n    ");
      })
      .join(",");
    yield Buffer.from((first ? "[" : ",") + text);
    first = false;
    after = page[page.length - 1].id;
    if (page.length < BOOKS_PER_PAGE) break;
  }
  yield Buffer.from((first ? "[]" : "\n  ]") + outline.slice(at + marker.length));
}

export async function buildBackupZip(userId: string): Promise<BackupZip> {
  const [bookCount, coverBooks, shelves, readingGoals, user, savedViews, challenges, smartShelves] =
    await Promise.all([
    prisma.book.count({ where: { userId } }),
    // Only the covers here; the books themselves are read a page at a time
    // as library.json is written (writeLibraryJson).
    prisma.book.findMany({
      where: { userId, coverUrl: { startsWith: "/api/covers/" } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { coverUrl: true },
    }),
    prisma.shelf.findMany({
      where: { userId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, createdAt: true, emoji: true, colour: true },
    }),
    prisma.readingGoal.findMany({
      where: { userId },
      orderBy: [{ year: "asc" }, { span: "asc" }],
      select: { year: true, span: true, unit: true, target: true, countRereads: true },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { username: true, theme: true, libraryView: true, shelfViews: true, preferences: true },
    }),
    prisma.savedView.findMany({
      where: { userId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, query: true },
    }),
    prisma.challenge.findMany({
      where: { userId },
      orderBy: [{ year: "asc" }, { createdAt: "asc" }],
      select: { name: true, year: true, target: true, query: true },
    }),
    prisma.smartShelf.findMany({
      where: { userId },
      orderBy: { name: "asc" },
      select: { id: true, name: true, rules: true, emoji: true, colour: true },
    }),
  ]);

  const prefs = parsePreferences(user?.preferences);
  // Preferences that list shelves or saved views by id go out by name too,
  // since ids don't survive a move.
  const shelfNames = new Map(shelves.map((s) => [s.id, s.name]));
  // Smart shelves share the shelf order and hiding, and challenges count
  // them too; names never repeat across the two kinds.
  const anyShelfNames = new Map([...shelfNames, ...smartShelves.map((s) => [s.id, s.name] as const)]);
  const viewNames = new Map(savedViews.map((v) => [v.id, v.name]));
  const namesOf = (ids: string[], names: Map<string, string>) =>
    ids.flatMap((id) => names.get(id) ?? []);

  const payload = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    // Read from the account rather than the session, so a copy made on
    // the server, with no one signed in, says the same.
    username: user?.username ?? null,
    counts: { books: bookCount, shelves: shelves.length },
    // Each with its emoji and colour, when it has them.
    shelves: shelves.map(({ id: _id, emoji, colour, ...shelf }) => ({ ...shelf, ...lookOf({ emoji, colour }) })),
    goals: readingGoals,
    // Challenges, with the shelf (of either kind) named like a saved view's.
    challenges: challenges.map((c) => {
      const shelfName = anyShelfNames.get(new URLSearchParams(c.query).get("shelfId") ?? "");
      return shelfName ? { ...c, shelfName } : c;
    }),
    // The account's own settings: theme, library view and Preferences. A
    // restore fills these in only where the account has none yet. The
    // default saved view, and the shelf and view orders, are kept by name.
    settings: {
      theme: user?.theme ?? null,
      libraryView: user?.libraryView ?? null,
      preferences: user?.preferences ?? null,
      defaultViewName: viewNames.get(prefs.defaultViewId) ?? null,
      shelfOrderNames: namesOf(prefs.shelfOrder, anyShelfNames),
      hiddenShelfNames: namesOf(prefs.hiddenShelves, anyShelfNames),
      savedViewOrderNames: namesOf(prefs.savedViewOrder, viewNames),
      // Status tabs and shelves with a view or theme of their own; a
      // shelf by name.
      shelfViews: Object.entries(parseShelfViews(user?.shelfViews, ownThemeRefs(prefs.ownThemes))).flatMap(
        ([scope, entry]): ({ scope: string } | { shelfName: string })[] => {
          if (!scope.startsWith("shelf:")) return [{ scope, ...entry }];
          const shelfName = anyShelfNames.get(scope.slice("shelf:".length));
          return shelfName ? [{ shelfName, ...entry }] : [];
        },
      ),
    },
    // A view kept to one shelf names it too, so a restore can point it at
    // that shelf's new id.
    savedViews: savedViews.map(({ name, query }) => {
      const shelfName = shelfNames.get(new URLSearchParams(query).get("shelfId") ?? "");
      return shelfName ? { name, query, shelfName } : { name, query };
    }),
    // Smart shelves, by name, with the shelf their rules keep to named too.
    smartShelves: smartShelves.map(({ name, rules, emoji, colour }) => {
      const shelfName = shelfNames.get(new URLSearchParams(rules).get("shelfId") ?? "");
      return { name, rules, ...(shelfName && { shelfName }), ...lookOf({ emoji, colour }) };
    }),
    // Filled in by writeLibraryJson, a page of books at a time.
    books: BOOKS_GO_HERE,
  };

  const zip = new JSZip();
  // Written as the zip reaches it, a page of books at a time: made whole,
  // the library and its text were held in memory at once (110 MB for
  // 10,000 books) on every download and every night.
  zip.file("library.json", Readable.from(writeLibraryJson(userId, payload)));

  // Bundle every locally cached cover. A missing file is not an error — the
  // book row simply exports without its image, exactly as before. Files are
  // looked for concurrently but added to the zip in book order, so the
  // archive layout stays deterministic. Each is read from disk only when
  // the zip reaches it: reading them all first held every cover in memory
  // at once (some 300 MB for a thousand photographed covers), on every
  // download and for every account each night.
  // The reader's own photo behind the pages is an uploaded picture too.
  const coverNames = [
    ...new Set([
      ...coverBooks.map((book) => path.basename(book.coverUrl!)),
      ...(prefs.wallpaper.url ? [path.basename(prefs.wallpaper.url)] : []),
    ]),
  ];
  // An uploaded photo only if the reader may see it (lib/cover-access.ts):
  // naming someone else's on a book of your own doesn't fetch it here.
  const photos = await viewableUploads(userId, coverNames);
  const present = await Promise.all(coverNames.map((filename) => isReadableFile(coverFilePath(filename))));
  coverNames.forEach((filename, i) => {
    if (!present[i]) return; // cover cache miss — skip
    if (filename.startsWith("upload-") && !photos.has(filename)) return;
    // Covers are already-compressed images; deflating again wastes CPU.
    zip.file(`covers/${filename}`, readWhenAsked(coverFilePath(filename)), { compression: "STORE" });
  });

  // Streamed rather than assembled in memory: generateAsync would hold the
  // entire archive — every cover image plus the JSON — as one buffer before
  // the first byte is written, which on a large library is the difference
  // between a backup and an out-of-memory kill on a small VPS.
  const stream = zip.generateInternalStream({
    type: "uint8array",
    compression: "DEFLATE",
  });

  const date = new Date().toISOString().slice(0, 10);
  return { stream, fileName: `myreads-export-${date}.zip` };
}

/** Whether `file` is a file this process can read. */
async function isReadableFile(file: string): Promise<boolean> {
  try {
    await fs.access(file, fsConstants.R_OK);
    return (await fs.stat(file)).isFile();
  } catch {
    return false;
  }
}

/**
 * A file's bytes as a stream that opens the file only once something reads
 * from it, which JSZip does when it reaches that entry, one at a time. A
 * file gone by then (deleted in between) reads as empty, which a restore
 * treats as a missing cover, rather than breaking the whole backup.
 */
function readWhenAsked(file: string): Readable {
  return Readable.from(
    (async function* () {
      let handle: fs.FileHandle;
      try {
        handle = await fs.open(file, "r");
      } catch {
        return;
      }
      try {
        for await (const chunk of handle.createReadStream()) yield chunk as Buffer;
      } finally {
        await handle.close().catch(() => {});
      }
    })(),
    { objectMode: false },
  );
}

/**
 * Records that the account has just downloaded a backup, for the Backup
 * card's date and the monthly reminder. Called once the whole file has
 * gone out. A failed write mustn't spoil a finished download, so it is
 * swallowed.
 */
export async function recordBackupDownload(userId: string): Promise<void> {
  await prisma.user
    .updateMany({ where: { id: userId }, data: { lastBackupAt: new Date() } })
    .catch(() => {});
}
