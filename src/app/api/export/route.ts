import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { noSessionResponse } from "@/lib/database-health";
import { buildBackupZip, recordBackupDownload } from "@/lib/backup-zip";
import { downloadBusyResponse, endsWith, startDownload } from "@/lib/one-download";
import { loadedAsSubresource, refusedResponse } from "@/lib/request-site";
import { pulledZip } from "@/lib/zip-download";

/**
 * GET /api/export — downloads the signed-in user's entire library as a zip
 * (library.json plus the cached covers; see lib/backup-zip.ts, which also
 * makes the nightly copies on the server).
 *
 * Once the client has read the whole zip, the account's `lastBackupAt` is
 * set, so the Backup card can say when the newest copy was made. A download
 * that fails or is cancelled part-way doesn't count.
 *
 * Not as a picture or the like (lib/request-site.ts): a book's cover, a
 * friend's included, could name this address, and every look at it would
 * build the whole backup and count as one.
 */
export async function GET(req: Request) {
  if (loadedAsSubresource(req.headers)) return refusedResponse(req);

  const session = await auth();
  if (!session?.user?.id) {
    return noSessionResponse();
  }
  const userId = session.user.id;

  // One backup at a time for a reader (lib/one-download.ts).
  const done = startDownload(userId, "backup");
  if (!done) return downloadBusyResponse();

  let body: ReadableStream<Uint8Array>;
  let fileName: string;
  try {
    const made = await buildBackupZip(userId);
    fileName = made.fileName;
    // Once the client has read every byte, the download counts.
    body = endsWith(pulledZip(made.stream, () => recordBackupDownload(userId)), done);
  } catch (err) {
    done();
    throw err;
  }

  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Cache-Control": "no-store",
    },
  });
}
