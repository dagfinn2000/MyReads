import { friendsOf } from "@/lib/friends";
import { uploadedBy } from "@/lib/cover-uploads";
import { prisma } from "@/lib/prisma";
import { canSeeFriendBook } from "@/lib/shelf-sharing";

/**
 * Whether a reader may see a photo uploaded into the cover cache
 * ("upload-…"): a cover they took of a book, or the photo behind their
 * pages, can be personal. The reader who uploaded it (CoverUpload), or a
 * friend of theirs who may see a book of theirs with it
 * (lib/shelf-sharing.ts); never the photo behind their pages. Knowing the
 * file's name isn't enough, and neither is putting it on a book of your
 * own: any signed-in reader who had it was shown the photo.
 */
export async function mayViewUpload(viewerId: string, filename: string): Promise<boolean> {
  const uploads = await prisma.coverUpload.findMany({ where: { filename }, select: { userId: true }, take: 20 });
  if (uploads.length === 0) return false;
  if (uploads.some((u) => u.userId === viewerId)) return true;

  const owners = (await friendsOf(viewerId)).filter((f) => uploads.some((u) => u.userId === f.id));
  if (owners.length === 0) return false;
  const theirs = await prisma.book.findMany({
    where: { userId: { in: owners.map((o) => o.id) }, coverUrl: `/api/covers/${filename}` },
    select: { id: true, userId: true },
    take: 20,
  });
  for (const book of theirs) {
    const owner = owners.find((o) => o.id === book.userId)!;
    if (await canSeeFriendBook(viewerId, owner, book.id)) return true;
  }
  return false;
}

/**
 * Of the photos these cover addresses name, the ones the reader may see
 * (mayViewUpload); for what goes in their backup or their email. Anything
 * that isn't an uploaded photo is left out of the answer.
 */
export async function viewableUploads(viewerId: string, filenames: string[]): Promise<Set<string>> {
  const uploads = filenames.filter((f) => f.startsWith("upload-"));
  const mine = await uploadedBy(viewerId, uploads);
  for (const name of uploads) {
    if (!mine.has(name) && (await mayViewUpload(viewerId, name))) mine.add(name);
  }
  return mine;
}
