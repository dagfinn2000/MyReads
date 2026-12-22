import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { coverFilePath, coversDir, roomForCover } from "@/lib/covers";
import { sniffImageKind } from "@/lib/image-type";
import { prisma } from "@/lib/prisma";

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * Photos readers upload into the cover cache ("upload-…" files) and who
 * uploaded each (CoverUpload): a cover they took of a book, or the photo
 * behind their pages. lib/cover-access.ts decides who else is shown one.
 */

/** The photo a cover address names, or null for anything else (a
 *  catalogue cover, a link to another site, no cover). */
export function uploadName(coverUrl: string | null | undefined): string | null {
  const named = /^\/api\/covers\/(upload-[A-Za-z0-9._-]+)$/.exec(coverUrl ?? "")?.[1];
  return named ? path.basename(named) : null;
}

/** A new, unguessable name for a photo of this kind. */
export function newUploadName(ext: string): string {
  return `upload-${crypto.randomUUID()}.${ext}`;
}

/** Writes a photo into the cover cache as the reader's; its address. */
export async function saveUpload(db: Db, userId: string, bytes: Uint8Array, ext: string): Promise<string> {
  await fs.mkdir(coversDir(), { recursive: true });
  const filename = newUploadName(ext);
  await fs.writeFile(coverFilePath(filename), bytes);
  await db.coverUpload.create({ data: { filename, userId } });
  return `/api/covers/${filename}`;
}

/**
 * The cover a reader's own copy of someone else's book gets (a friend's
 * book taken or lent): a photo of the friend's becomes a photo of the
 * reader's own, so it stays theirs to see whatever the friend shares
 * later, and goes when the friend deletes theirs. Anything else is kept as
 * it is; a photo that can't be copied leaves the copy with no cover.
 */
export async function coverForCopy(db: Db, userId: string, coverUrl: string | null): Promise<string | null> {
  const name = uploadName(coverUrl);
  if (!name) return coverUrl;
  try {
    const bytes = await fs.readFile(coverFilePath(name));
    const ext = sniffImageKind(bytes);
    if (!ext || !(await roomForCover(bytes.length))) return null;
    return await saveUpload(db, userId, bytes, ext);
  } catch {
    return null;
  }
}

/** Of these photos, the ones the reader uploaded. */
export async function uploadedBy(userId: string, filenames: string[]): Promise<Set<string>> {
  if (filenames.length === 0) return new Set();
  const rows = await prisma.coverUpload.findMany({
    where: { userId, filename: { in: filenames } },
    select: { filename: true },
  });
  return new Set(rows.map((r) => r.filename));
}

/** Every photo the reader uploaded, as cover addresses. */
export async function uploadsOf(userId: string): Promise<string[]> {
  const rows = await prisma.coverUpload.findMany({ where: { userId }, select: { filename: true } });
  return rows.map((r) => `/api/covers/${r.filename}`);
}
