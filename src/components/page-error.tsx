"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { CloudCheck, CloudOff, DatabaseZap, RefreshCw, TriangleAlert } from "lucide-react";
import { isConnectionError, isStalePage, subscribeOnline } from "@/lib/outbox";
import { isDatabaseUnavailable } from "@/lib/save-failure";
import { useServerBack } from "@/lib/use-server-back";
import { Button } from "@/components/ui/button";

/**
 * What an error page says, for the app's pages (app/(app)/error.tsx) and
 * for everything else under the root layout (app/error.tsx): the sign-in
 * pages, and the app's own frame failing before its pages could.
 *
 * Four kinds, each with what the reader can do about it:
 * - No connection (offline, or nothing answered): nothing was saved; the
 *   pages that log reading still work. It asks until MyReads answers and
 *   then says so. One that answers at once wasn't the trouble (a mistake
 *   in a page's code looks the same as a lost connection), so that gets
 *   the last kind's words.
 * - The server was updated since the page opened, so the page can't talk to
 *   it any more: only a reload helps.
 * - The database isn't answering: the server says so with its error's
 *   digest (lib/database-health.ts); for a failure that doesn't say, the
 *   page asks /api/health. Nothing is lost, and it usually comes back.
 * - Anything else, with the digest to match in the server's log.
 *
 * The message is deliberately generic otherwise: `error.message` from a
 * server component is a digest in production, and anything more specific
 * risks printing query internals onto the page.
 */
export function PageError({
  error,
  reset,
  back,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  /** Where the second button goes. */
  back: { href: string; label: string };
}) {
  useEffect(() => {
    // Surfaces in `docker compose logs` next to the server-side stack trace,
    // so the digest below can be matched to the real error.
    console.error("Page error:", error);
  }, [error]);
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const toldDatabase = isDatabaseUnavailable(error);
  const stale = isStalePage(error);
  const lost = !online || (isConnectionError(error) && !stale);
  const server = useServerBack(lost ? error : null);
  const connection = lost && !(online && server === "answers");

  // An error that didn't say why: if the database is what's missing, say so.
  const [askedDatabase, setAskedDatabase] = useState<{ error: Error; down: boolean } | null>(null);
  useEffect(() => {
    if (toldDatabase || connection || stale) return;
    let cancelled = false;
    fetch("/api/health", { cache: "no-store" })
      .then((res) => !cancelled && setAskedDatabase({ error, down: res.status === 503 }))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [error, toldDatabase, connection, stale]);
  const databaseDown = toldDatabase || (askedDatabase?.error === error && askedDatabase.down);

  if (connection && online && server === "back") {
    return (
      <ErrorPanel
        icon={<CloudCheck className="size-10 text-muted-foreground/40" />}
        title="MyReads can be reached again."
        text="It couldn’t be a moment ago, so what you did last wasn’t saved."
      >
        <Button onClick={reset}>Carry on</Button>
      </ErrorPanel>
    );
  }

  if (connection) {
    return (
      <ErrorPanel
        icon={<CloudOff className="size-10 text-muted-foreground/40" />}
        title={online ? "MyReads can’t be reached." : "You’re offline."}
        text="That needs a connection, so nothing was saved. Pages you log reading on (Now reading, a book’s page) still work: what you log is kept on this device and sent once you’re back."
      >
        <Button onClick={reset}>Try again</Button>
        <Button asChild variant="outline">
          {/* A full load, which the saved copy answers. */}
          <a href="/reading">Now reading</a>
        </Button>
      </ErrorPanel>
    );
  }

  if (stale) {
    return (
      <ErrorPanel
        icon={<RefreshCw className="size-10 text-muted-foreground/40" />}
        title="MyReads was updated."
        text="This page is from before the update, so what you did last wasn’t saved. Reload it and try again."
      >
        <Button onClick={() => window.location.reload()}>Reload</Button>
      </ErrorPanel>
    );
  }

  if (databaseDown) {
    return (
      <ErrorPanel
        icon={<DatabaseZap className="size-10 text-muted-foreground/40" />}
        title="MyReads can’t reach its database."
        text="Your books are safe in it; the server just can’t read them right now. That usually means the database is restarting, and clears up on its own. If it doesn’t, check that the database is running."
      >
        {/* A full load: the page's own data has to be fetched again. */}
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </ErrorPanel>
    );
  }

  return (
    <ErrorPanel
      icon={<TriangleAlert className="size-10 text-muted-foreground/40" />}
      title="Something went wrong."
      text="MyReads hit a problem on the server and couldn’t finish. Your library is fine, and trying again often works."
      reference={error.digest}
    >
      <Button onClick={reset}>Try again</Button>
      <Button asChild variant="outline">
        <Link href={back.href}>{back.label}</Link>
      </Button>
    </ErrorPanel>
  );
}

function ErrorPanel({
  icon,
  title,
  text,
  reference,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  text: string;
  reference?: string;
  children: React.ReactNode;
}) {
  return (
    <div role="alert" className="flex flex-col items-center gap-4 rounded-lg border border-dashed px-4 py-16 text-center">
      {icon}
      <div className="grid gap-1">
        <p className="font-medium">{title}</p>
        <p className="max-w-prose text-sm text-muted-foreground">{text}</p>
        {reference && <p className="mt-1 font-mono text-xs text-muted-foreground/70">Reference: {reference}</p>}
      </div>
      <div className="flex gap-2">{children}</div>
    </div>
  );
}
