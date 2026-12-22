import JSZip from "jszip";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { noSessionResponse } from "@/lib/database-health";
import { readBodyCapped, readZipEntryCapped } from "@/lib/capped-read";
import { importLibrary, type CoverFileReader } from "@/lib/import";
import { clientIp, restoreLimiter } from "@/lib/rate-limit";
import {
  busyMessage,
  LIBRARY_JSON_MAX_BYTES,
  takeRestoreTurn,
  tooManyJsonValues,
  ZIP_MAX_ENTRIES,
  zipEntriesAtMost,
} from "@/lib/restore-limits";
import { fromAnotherSite, refusedResponse } from "@/lib/request-site";
import { securityLog } from "@/lib/security-log";

// A library backup with a thousand bundled cover images lands comfortably
// under this. Lowered from 500 MB deliberately: the zip has to be held in
// memory to be read at all (JSZip needs the whole buffer), so this ceiling
// is really "how much RAM a restore may claim", and 500 MB is more than most
// self-hosted boxes can spare. Raising it means giving the container more
// memory to match.
const MAX_BYTES = 200 * 1024 * 1024;

/** A bundled cover is at most what an upload may be (downloads are less). */
const MAX_COVER_BYTES = 10 * 1024 * 1024;

/**
 * Covers a restore may write, all told: a little more than the zip that
 * brought them. Images hardly shrink in a zip, so a real backup's covers
 * take about the zip's own size on the disk; a "cover" of zeros shrinks
 * a thousandfold, and 200 of them filled 200 MB from a 0.2 MB zip.
 */
const coverBudget = (zipBytes: number) => Math.ceil(zipBytes * 1.25);

const tooBusy = (why: "account" | "server") =>
  NextResponse.json({ error: busyMessage(why) }, { status: 429, headers: { "Retry-After": "60" } });

const JSON_TOO_LARGE = `library.json is too large (max ${LIBRARY_JSON_MAX_BYTES / 1024 / 1024} MB unpacked)`;
const JSON_TOO_BUSY = "library.json holds more than a backup can";

/** library.json's text, read as JSON once it has passed the limits. */
function parseLibrary(text: Uint8Array): { payload: unknown } | { error: string; status: number } {
  if (text.length > LIBRARY_JSON_MAX_BYTES) return { error: JSON_TOO_LARGE, status: 413 };
  if (tooManyJsonValues(text)) return { error: JSON_TOO_BUSY, status: 413 };
  try {
    return { payload: JSON.parse(new TextDecoder().decode(text)) };
  } catch {
    return { error: "Not valid JSON", status: 400 };
  }
}

/** Zip local-file-header magic: "PK\x03\x04". */
function isZip(bytes: Uint8Array): boolean {
  return (
    bytes.length > 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

/**
 * POST /api/import — restores a MyReads backup into the signed-in user's
 * library: the backup zip (library.json + bundled cover images) or its
 * library.json alone, told apart by content. Merge semantics with
 * duplicate skipping; see lib/import.ts. Part of the stable API
 * (docs/API.md).
 */
export async function POST(req: Request) {
  // Only from MyReads' own Restore button (or a script): a page of another
  // app on the same site would otherwise send the reader's cookie with a
  // form of its own, and add books and settings to their library.
  if (fromAnotherSite(req.headers)) return refusedResponse(req);

  const session = await auth();
  if (!session?.user?.id) {
    return noSessionResponse();
  }
  const userId = session.user.id;

  // Counted and taken before the body is read, so neither a stream of
  // restores nor two at once costs the server the memory to read them.
  const limitKey = `restore:${userId}`;
  if (restoreLimiter.blocked(limitKey)) {
    return NextResponse.json(
      { error: "Too many restores. Try again in an hour." },
      { status: 429, headers: { "Retry-After": "3600" } },
    );
  }
  const turn = takeRestoreTurn(userId, { big: true });
  if (typeof turn === "string") return tooBusy(turn);
  restoreLimiter.hit(limitKey);
  try {
    return await restore(req, userId);
  } finally {
    turn.release();
  }
}

async function restore(req: Request, userId: string): Promise<Response> {
  // Refused at the declared size, or as soon as the body passes it, rather
  // than after reading all of it into memory.
  const bytes = await readBodyCapped(req, MAX_BYTES);
  if (!bytes) {
    return NextResponse.json({ error: "File too large (max 200 MB)" }, { status: 413 });
  }

  let payload: unknown;
  let getCoverFile: CoverFileReader | undefined;

  if (isZip(bytes)) {
    // JSZip keeps an object for every file it finds, so a zip of a
    // million empty files would fill the memory before any is read.
    if (zipEntriesAtMost(bytes) > ZIP_MAX_ENTRIES) {
      return NextResponse.json({ error: "The zip holds more files than a backup can" }, { status: 413 });
    }
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(bytes);
    } catch {
      return NextResponse.json({ error: "Not a readable zip file" }, { status: 400 });
    }
    const library = zip.file("library.json");
    if (!library) {
      return NextResponse.json(
        { error: "Zip contains no library.json — not a MyReads backup" },
        { status: 400 },
      );
    }
    // Unpacked with a ceiling: the sizes a zip declares can lie, and a
    // tiny zip can unpack to gigabytes.
    let text: Buffer | null;
    try {
      text = await readZipEntryCapped(library, LIBRARY_JSON_MAX_BYTES);
    } catch {
      return NextResponse.json({ error: "Not a readable zip file" }, { status: 400 });
    }
    if (!text) return NextResponse.json({ error: JSON_TOO_LARGE }, { status: 413 });
    const parsed = parseLibrary(text);
    if ("error" in parsed) {
      const error = parsed.status === 400 ? "library.json is not valid JSON" : parsed.error;
      return NextResponse.json({ error }, { status: parsed.status });
    }
    payload = parsed.payload;
    let budget = coverBudget(bytes.length);
    getCoverFile = async (filename) => {
      const entry = zip.file(`covers/${filename}`);
      if (!entry || budget <= 0) return null;
      // Set aside before reading, since books are restored ten at a time,
      // and what the cover didn't use given back after.
      const cap = Math.min(MAX_COVER_BYTES, budget);
      budget -= cap;
      let data: Buffer | null = null;
      try {
        data = await readZipEntryCapped(entry, cap);
        return data;
      } finally {
        budget += cap - (data?.length ?? 0);
      }
    };
  } else {
    const parsed = parseLibrary(bytes);
    if ("error" in parsed) {
      const error = parsed.status === 400 ? "Not a valid JSON file" : parsed.error;
      return NextResponse.json({ error }, { status: parsed.status });
    }
    payload = parsed.payload;
  }

  const result = await importLibrary(userId, payload, getCoverFile);
  if ("error" in result) {
    return NextResponse.json(result, { status: 400 });
  }
  securityLog("backup-restored", { userId, ip: clientIp(req.headers) });
  return NextResponse.json(result);
}
