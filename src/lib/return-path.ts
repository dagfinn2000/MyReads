/**
 * Where to go once signed in: back to the page that asked for the sign-in.
 *
 * The proxy sends a signed-out visitor to /login?callbackUrl=<the page>, as
 * Auth.js does. That address comes from the visitor's own browser bar, so
 * only its path is kept: whatever site it names, the reader stays on this
 * one. (The proxy itself names the server by the address it listens on,
 * 0.0.0.0 in Docker, which no browser could open anyway.)
 *
 * Answers "/" for anything that isn't a page of the app: the sign-in pages
 * themselves, API routes, Next's own files, and a path starting with two
 * slashes, which a browser would read as another site.
 */
export function returnPath(raw: string | null | undefined): string {
  if (!raw) return "/";
  let url: URL;
  try {
    url = new URL(raw, "http://myreads.invalid");
  } catch {
    return "/";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "/";
  const path = url.pathname;
  if (!path.startsWith("/") || path.startsWith("//")) return "/";
  if (/^\/(?:login|register|offline|api|_next)(?:[/?#]|$)/.test(path)) return "/";
  return path + url.search + url.hash;
}

/** The sign-in page's address that comes back to `path` afterwards. */
export function signInHref(path: string): string {
  const back = returnPath(path);
  return back === "/" ? "/login" : `/login?callbackUrl=${encodeURIComponent(back)}`;
}
