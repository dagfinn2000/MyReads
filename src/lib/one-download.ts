import { NextResponse } from "next/server";

/**
 * Files made on the fly as they're downloaded (a backup, the notes zip,
 * the Goodreads CSV): one of each kind at a time for each reader. Each is
 * seconds of the server's one thread for a big library, and twenty
 * backups at once from one reader held every other page for 3 s.
 *
 * A second download of the same kind while one is still being made is
 * refused rather than queued: how fast it goes is up to the client, which
 * may read slowly or not at all, and the first one is what the reader
 * asked for. There is no limit for the whole server for the same reason:
 * downloads that are never read would hold it for everyone. A server is
 * one Node process (docs/SECURITY-MODEL.md), so this is all in memory.
 */

export type DownloadKind = "backup" | "notes" | "goodreads";

const shared = globalThis as unknown as { downloadsMaking?: Set<string> };
const making: Set<string> = (shared.downloadsMaking ??= new Set());

/**
 * Takes the reader's turn for a `kind` of download: a function that gives
 * it back (call it when the file ends, fails or is cancelled; more calls
 * do nothing), or null while one of that kind is still being made.
 */
export function startDownload(userId: string, kind: DownloadKind): (() => void) | null {
  const key = `${kind}\u0000${userId}`;
  if (making.has(key)) return null;
  making.add(key);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    making.delete(key);
  };
}

/** The answer while the reader's last download of that kind is still being made. */
export function downloadBusyResponse(): NextResponse {
  return NextResponse.json(
    { error: "That file is still being made for your last download. Wait for it to finish, then try again." },
    { status: 429, headers: { "Retry-After": "10", "Cache-Control": "no-store" } },
  );
}

/**
 * `body` with `done` called once when it ends: read to the end, failed, or
 * cancelled by the client.
 */
export function endsWith(body: ReadableStream<Uint8Array>, done: () => void): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          const { value, done: ended } = await reader.read();
          if (ended) {
            done();
            controller.close();
          } else {
            controller.enqueue(value);
          }
        } catch (err) {
          done();
          controller.error(err);
        }
      },
      async cancel(reason) {
        done();
        await reader.cancel(reason);
      },
    },
    { highWaterMark: 0 },
  );
}
