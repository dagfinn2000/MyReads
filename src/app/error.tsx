"use client";

import { PageError } from "@/components/page-error";

/**
 * Error boundary for everything under the root layout that the app's own
 * boundary doesn't cover: the sign-in pages, and the app's frame
 * (app/(app)/layout.tsx) failing before its page could, as it does when the
 * database isn't answering. It shows inside the root layout, so the theme
 * still applies; global-error.tsx is left for the root layout itself.
 */
export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main" className="mx-auto grid min-h-[80vh] max-w-2xl content-center px-4 py-10">
      <PageError error={error} reset={reset} back={{ href: "/", label: "Start page" }} />
    </main>
  );
}
