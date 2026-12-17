/**
 * One JSON line for each error a request ran into (Next's onRequestError,
 * instrumentation.ts), beside Next's own printout, so a log collector can
 * count and find them: when, which address and route, and the digest a
 * reader's error page shows. The query string is left off, since some
 * links carry a key in it (the monthly email's stop link).
 */
export function serverErrorLine(
  error: unknown,
  request: { path: string; method: string },
  context: { routePath: string; routeType: string },
  now = new Date(),
): string | null {
  const digest = (error as { digest?: unknown } | null)?.digest;
  // Redirects and "not found" travel as errors, but aren't faults.
  if (typeof digest === "string" && /^NEXT_(REDIRECT|HTTP_ERROR_FALLBACK|NOT_FOUND)/.test(digest)) return null;
  const what = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return JSON.stringify({
    time: now.toISOString(),
    level: "error",
    kind: "server-error",
    method: request.method,
    path: request.path.split("?")[0],
    route: context.routePath,
    routeType: context.routeType,
    ...(typeof digest === "string" ? { digest } : {}),
    error: what.slice(0, 500),
  });
}
