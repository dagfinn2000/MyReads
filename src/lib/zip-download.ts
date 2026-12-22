import type JSZip from "jszip";

/**
 * A zip made as it is read, as a response body (/api/export, the notes
 * zip). Pulled, not pushed: each chunk pauses the zip until the client
 * reads again, so nothing is made ahead of it, memory stays at what has
 * been sent, and the end of the zip is only reached once the client has
 * read everything before it. `onRead` runs then, before the body ends.
 */
export function pulledZip(
  zipStream: JSZip.JSZipStreamHelper<Uint8Array>,
  onRead?: () => Promise<void>,
): ReadableStream<Uint8Array> {
  let cancelled = false;
  let ended = false;
  // The pull waiting on the next chunk, if any. The stream only pulls when
  // a read is waiting and nothing is queued.
  let waiting: (() => void) | null = null;
  const wake = () => {
    const resolve = waiting;
    waiting = null;
    resolve?.();
  };

  // The client has read the last chunk and asked for more: say so, then
  // end the stream. The client may have gone away while that was being
  // done, in which case the stream is already closed.
  const finish = async (controller: ReadableStreamDefaultController<Uint8Array>) => {
    await onRead?.();
    if (cancelled) return;
    try {
      controller.close();
    } catch {
      // already closed
    }
  };

  return new ReadableStream<Uint8Array>(
    {
      start(controller) {
        zipStream
          .on("data", (chunk: Uint8Array) => {
            zipStream.pause();
            if (cancelled) return;
            controller.enqueue(chunk);
            wake();
          })
          .on("error", (err: Error) => {
            if (cancelled) return;
            cancelled = true; // a broken zip is no download
            controller.error(err);
            wake();
          })
          .on("end", () => {
            ended = true;
            if (cancelled || !waiting) return;
            // A read is already waiting on an empty queue, so the client
            // has had every chunk.
            const resolve = waiting;
            waiting = null;
            void finish(controller).finally(resolve);
          });
      },
      pull(controller) {
        if (cancelled) return;
        if (ended) return finish(controller);
        return new Promise<void>((resolve) => {
          waiting = resolve;
          zipStream.resume();
        });
      },
      cancel() {
        // Client went away mid-download — stop generating.
        cancelled = true;
        zipStream.pause();
        wake();
      },
    },
    // Nothing is read ahead of the client.
    { highWaterMark: 0 },
  );
}
