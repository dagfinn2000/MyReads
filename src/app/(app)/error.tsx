"use client";

import { PageError } from "@/components/page-error";

/**
 * Error boundary for the authenticated pages. Without one, a failed query
 * drops the visitor onto Next's default error screen, which looks nothing
 * like the app and offers no way back. What it says is in PageError.
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <PageError error={error} reset={reset} back={{ href: "/books", label: "Back to library" }} />;
}
