/** The addresses with a file's name that MyReads answers here: covers and
 *  backups by name, the pictures in public/textures, and Next's own. */
const FILE_FOLDERS = /^\/(?:api\/covers\/|api\/backups\/|textures\/|_next\/)/;
const FILE_ENDING = /\.[A-Za-z0-9]{1,10}$/;

/**
 * Whether `pathname` ends like a file's name (/books/x.css) but isn't one
 * MyReads serves. Pages and API routes would otherwise answer such an
 * address as if it weren't there (/books/x.css as the book "x.css"), with
 * the reader's page and a renewed session cookie, and a proxy in front
 * that caches by extension (nginx's `location ~* \.css$` with
 * proxy_ignore_headers, say) would keep that and hand it, cookie and all,
 * to the next person to ask. Every page and route MyReads has names
 * nothing with an extension, so these are a 404, sent before the session
 * is looked at. Read as a proxy reads it: decoded, so x%2Ecss is x.css.
 */
export function looksLikeStrayFile(pathname: string): boolean {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // Not decodable: tested as it came.
  }
  return FILE_ENDING.test(path) && !FILE_FOLDERS.test(path);
}

/**
 * Whether `pathname` is a file MyReads serves by name (a cover, a backup):
 * the proxy sends these without the renewed session cookie a page gets.
 * A proxy in front that caches by extension and ignores Set-Cookie would
 * otherwise keep the cookie with the picture and hand both to the next
 * reader who asks for it.
 */
export function isFileByName(pathname: string): boolean {
  return FILE_ENDING.test(pathname) && FILE_FOLDERS.test(pathname);
}
