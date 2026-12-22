import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { readBodyCapped } from "@/lib/capped-read";
import { COVER_WIDTHS } from "@/lib/cover-src";
import { sniffImageKind } from "@/lib/image-type";
import { checkUrlAllowed, guardedDispatcher, type GuardedInit } from "@/lib/net-guard";
import { prisma } from "@/lib/prisma";

/**
 * Local cover-image cache. When a book is saved with a remote cover URL the
 * image is downloaded here once and served from /api/covers/<file> from then
 * on, so the library never depends on (or hammers) covers.openlibrary.org.
 *
 * In Docker this directory is a named volume (COVERS_DIR=/app/data/covers).
 */
export function coversDir(): string {
  return (
    process.env.COVERS_DIR ||
    path.join(/* turbopackIgnore: true */ process.cwd(), "data", "covers")
  );
}

/**
 * Where the cached cover `filename` lives on disk. Every read and write in
 * the cache goes through here so the build's file tracer is told once, in
 * one place, that these paths are only known at runtime. Without the hint
 * it can't tell what they point at and copies project files into the
 * standalone bundle (and so the Docker image) to be safe.
 */
export function coverFilePath(filename: string): string {
  return path.join(/* turbopackIgnore: true */ coversDir(), filename);
}

/**
 * Whether `bytes` more can go in the covers folder and still leave the
 * disk some room: 1 GB, or a twentieth of a disk smaller than 20 GB. The
 * database usually shares the disk, and a full disk stops it. Asked before
 * every file a reader's request writes there; true when the disk can't
 * say (a file system without statfs).
 */
export async function roomForCover(bytes: number): Promise<boolean> {
  try {
    await fs.mkdir(coversDir(), { recursive: true });
    const disk = await fs.statfs(coversDir());
    const free = disk.bavail * disk.bsize;
    const keep = Math.min(1024 ** 3, (disk.blocks * disk.bsize) / 20);
    return free - bytes >= keep;
  } catch {
    return true;
  }
}

/** Where a cover's smaller copies are kept: thumbs/ beside the covers. */
function thumbPath(filename: string, width: number): string {
  return coverFilePath(path.join("thumbs", `${filename}.${width}.webp`));
}

/**
 * A copy of the cached cover `filename`, `width` pixels wide (or as wide as
 * the cover, if that is less), as WebP: made the first time it is asked for
 * and kept in thumbs/ (see lib/cover-src.ts for why). sharp comes with
 * Next.js, which puts it in the standalone build for its own images; it is
 * loaded only here, on first use. Null when the copy can't be made (sharp
 * missing, a file it can't read): the caller then serves the cover itself.
 */
export async function coverThumbnail(filename: string, width: number): Promise<Buffer | null> {
  const out = thumbPath(filename, width);
  try {
    return await fs.readFile(out);
  } catch {
    // not made yet
  }
  try {
    const { default: sharp } = await import("sharp");
    const buf = await sharp(await fs.readFile(coverFilePath(filename)))
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: 78 })
      .toBuffer();
    // Written under a name of its own and moved into place, so a request
    // arriving meanwhile never reads half a file.
    await fs.mkdir(path.dirname(out), { recursive: true });
    const temp = `${out}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    await fs.writeFile(temp, buf);
    await fs.rename(temp, out).catch(() => fs.unlink(temp).catch(() => {}));
    return buf;
  } catch {
    return null;
  }
}

/** Deletes a cached cover, its smaller copies and its colour. */
async function unlinkCover(filename: string) {
  await prisma.coverColour.deleteMany({ where: { file: filename } }).catch(() => {});
  await Promise.all(
    [coverFilePath(filename), ...COVER_WIDTHS.map((w) => thumbPath(filename, w))].map((p) =>
      fs.unlink(p).catch(() => {
        // already gone — fine
      }),
    ),
  );
}

/** What a cover download must say it is (and then also be: see below). */
const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"]);

/** Hard ceiling on a downloaded cover. Book covers are tens to hundreds of
 *  KB; anything past this is a mistake or an attempt to exhaust memory. */
const MAX_COVER_BYTES = 5 * 1024 * 1024;

/** Redirect hops to follow. Open Library covers redirect to archive.org, so
 *  some redirection is required; an unbounded chain is not. */
const MAX_REDIRECTS = 3;

/**
 * Fetches `url`, following redirects one hop at a time and re-checking every
 * destination against the SSRF guard. `redirect: "follow"` would let a public
 * URL bounce the request to 169.254.169.254 or a LAN host, so each hop has to
 * be validated on its own — checking only the URL the user typed is not
 * enough.
 */
async function guardedFetch(url: string): Promise<Response | null> {
  let target = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const allowed = await checkUrlAllowed(target);
    if (!allowed.ok) return null;

    const init: GuardedInit = {
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
      headers: { "User-Agent": "myreads/1.0 (self-hosted personal library)" },
      // Connects only to an address the guard allows, whatever DNS says
      // between the check above and the connection.
      dispatcher: guardedDispatcher(),
    };
    const res = await fetch(target, init);

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      await res.body?.cancel().catch(() => {});
      if (!location) return null;
      target = new URL(location, target).toString();
      continue;
    }
    return res;
  }
  return null; // too many redirects
}

/**
 * Downloads `remoteUrl` into the cover cache and returns the app-relative
 * URL it will be served from, or null if anything failed (bad status, not an
 * image, timeout, blocked address, oversized). Failure is non-fatal by
 * design — the caller keeps the remote URL as-is.
 *
 * The filename embeds a content hash so a changed cover gets a *new* URL —
 * required for correctness, because /api/covers serves with
 * `Cache-Control: immutable` and browsers never refetch a cached URL.
 */
export async function cacheCoverImage(
  remoteUrl: string,
  bookId: string,
): Promise<string | null> {
  try {
    const res = await guardedFetch(remoteUrl);
    if (!res || !res.ok) {
      await res?.body?.cancel().catch(() => {});
      return null;
    }

    const mime = (res.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!IMAGE_MIMES.has(mime)) {
      await res.body?.cancel().catch(() => {});
      return null;
    }

    const buf = await readBodyCapped(res, MAX_COVER_BYTES);
    if (!buf) return null;
    // Open Library serves a tiny placeholder for missing covers; skip those.
    if (buf.length < 500) return null;
    // The bytes decide what was downloaded, as for an upload: the other
    // server's Content-Type is only its word, so anything that isn't
    // really an image stays out of the cache, and an image labelled as
    // another kind is kept under its own.
    const kind = sniffImageKind(buf);
    if (!kind) return null;

    const dir = coversDir();
    await fs.mkdir(dir, { recursive: true });
    const hash = crypto.createHash("sha1").update(buf).digest("hex").slice(0, 8);
    const filename = `${bookId}-${hash}.${kind}`;
    await fs.writeFile(coverFilePath(filename), buf);
    return `/api/covers/${filename}`;
  } catch {
    return null;
  }
}

/**
 * The pictures readers have as the photo behind their pages (Preferences ›
 * Background, preferences.wallpaper), which are uploaded into the cover
 * cache too: "/api/covers/<file>" each. scripts/prune-covers.mjs asks the
 * same.
 */
async function photosBehindPages(): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ url: string }[]>`
    SELECT "preferences"->'wallpaper'->>'url' AS url FROM "User"
    WHERE "preferences"->'wallpaper'->>'url' LIKE '/api/covers/%'`;
  return rows.map((r) => r.url);
}

/**
 * Removes a cached cover file, if `coverUrl` points into the cache and no
 * book, and nobody's photo behind the pages, uses it any more. Call it after the row that held `coverUrl` has been
 * changed or deleted.
 *
 * coverUrl is only a string: the book form accepts any local path, and a
 * restored backup keeps the path it had. So two books, even two accounts'
 * books, can name the same file, and deleting it for one would break the
 * other's cover (or let one account delete another's). When in doubt the
 * file stays; `npm run covers:prune` clears what nothing points at.
 */
export async function deleteCachedCover(coverUrl: string | null | undefined) {
  if (!coverUrl?.startsWith("/api/covers/")) return;
  const filename = path.basename(coverUrl);
  try {
    // A book in Recently deleted keeps its cover until it goes for good.
    const [books, binned, photos] = await Promise.all([
      prisma.book.count({ where: { coverUrl: { contains: filename } } }),
      prisma.deletedBook.count({ where: { coverUrl: { contains: filename } } }),
      photosBehindPages(),
    ]);
    if (books + binned > 0 || photos.some((url) => path.basename(url) === filename)) return;
  } catch {
    return; // can't tell — keep the file
  }
  await unlinkCover(filename);
}

/**
 * deleteCachedCover for many books at once (bulk delete). One look at every
 * cached cover still in use, instead of a search of every book per cover,
 * which for thousands of books is thousands of full scans. The rule is the
 * same: a file any book (or entry in Recently deleted, or photo behind the
 * pages) still names stays.
 */
export async function deleteCachedCovers(coverUrls: (string | null | undefined)[]) {
  const filenames = new Set(
    coverUrls
      .filter((url): url is string => !!url?.startsWith("/api/covers/"))
      .map((url) => path.basename(url)),
  );
  if (filenames.size === 0) return;

  const stillUsed = new Set<string>();
  try {
    // A book in Recently deleted keeps its cover until it goes for good.
    const [books, binned, photos] = await Promise.all([
      prisma.book.findMany({
        where: { coverUrl: { contains: "/api/covers/" } },
        select: { coverUrl: true },
      }),
      prisma.deletedBook.findMany({
        where: { coverUrl: { contains: "/api/covers/" } },
        select: { coverUrl: true },
      }),
      photosBehindPages(),
    ]);
    const rows = [...books, ...binned, ...photos.map((coverUrl) => ({ coverUrl }))];
    for (const { coverUrl } of rows) {
      if (!coverUrl) continue;
      stillUsed.add(path.basename(coverUrl));
      // A full address or one with a query string still names the file.
      const named = /\/api\/covers\/([^/?#]+)/.exec(coverUrl)?.[1];
      if (named) stillUsed.add(named);
    }
  } catch {
    return; // can't tell — keep them all
  }

  for (const filename of filenames) {
    if (stillUsed.has(filename)) continue;
    await unlinkCover(filename);
  }
}
