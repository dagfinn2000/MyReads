/**
 * The reader's own CSS (Preferences > Your own CSS): added after the app's
 * own styles on every signed-in page (components/own-css.tsx). It's their
 * own account, so most CSS goes; these rules keep it inside its <style>
 * element, keep it from reaching any other server, and give a way back
 * from a mistake.
 *
 * Another server is out because CSS can tell it what is on the page: a
 * rule that matches an input's value or a title and loads a picture for
 * it sends the text away, a character at a time, to whoever planted the
 * CSS (a borrowed session can). So every address in it must start with
 * one "/" (this server), "#" (the page itself) or "data:" (no request at
 * all), and @import goes.
 */

/** The most characters kept. */
export const OWN_CSS_MAX = 20_000;

/** A stored value → the CSS to use: a string, at most OWN_CSS_MAX long,
 *  with nothing that reaches another server (keepOnServer). */
export function parseOwnCss(raw: unknown): string {
  return typeof raw === "string" ? keepOnServer(raw.slice(0, OWN_CSS_MAX)) : "";
}

/** Functions whose arguments are addresses the browser loads. */
const LOADS = new Set(["url", "src", "image", "image-set", "-webkit-image-set", "cross-fade", "-webkit-cross-fade"]);

const isHex = (c: string) => /^[0-9a-fA-F]$/.test(c);
const isNewline = (c: string) => c === "\n" || c === "\r" || c === "\f";
const isSpace = (c: string) => c === " " || c === "\t" || isNewline(c);
const isNameChar = (c: string) => /^[A-Za-z0-9_-]$/.test(c) || c.charCodeAt(0) >= 0x80;
const asciiLower = (s: string) => s.replace(/[A-Z]/g, (c) => c.toLowerCase());

/** The escape at `i` (a backslash): what it stands for and where it ends. */
function escapeAt(css: string, i: number): { value: string; end: number } {
  let j = i + 1;
  if (j >= css.length) return { value: "\ufffd", end: j };
  if (!isHex(css[j])) return { value: css[j], end: j + 1 };
  let hex = "";
  while (j < css.length && hex.length < 6 && isHex(css[j])) hex += css[j++];
  if (css[j] === "\r" && css[j + 1] === "\n") j += 2;
  else if (j < css.length && isSpace(css[j])) j++;
  const code = parseInt(hex, 16);
  const ok = code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
  return { value: ok ? String.fromCodePoint(code) : "\ufffd", end: j };
}

const startsEscape = (css: string, i: number) => css[i] === "\\" && i + 1 < css.length && !isNewline(css[i + 1]);

/** The name at `i`, escapes and all: as written, as meant, and its end. */
function nameAt(css: string, i: number): { meant: string; end: number } {
  let meant = "";
  let j = i;
  while (j < css.length) {
    if (startsEscape(css, j)) {
      const e = escapeAt(css, j);
      meant += e.value;
      j = e.end;
    } else if (isNameChar(css[j])) {
      meant += css[j++];
    } else break;
  }
  return { meant, end: j };
}

/** The string that opens at `i` (a quote): what it says and its end. */
function stringAt(css: string, i: number): { meant: string; end: number } {
  const quote = css[i];
  let meant = "";
  let j = i + 1;
  while (j < css.length && css[j] !== quote) {
    if (isNewline(css[j])) return { meant, end: j }; // unclosed: it ends here
    if (css[j] === "\\") {
      if (j + 1 >= css.length) return { meant, end: j + 1 };
      if (isNewline(css[j + 1])) {
        j += css[j + 1] === "\r" && css[j + 2] === "\n" ? 3 : 2;
        continue;
      }
      const e = escapeAt(css, j);
      meant += e.value;
      j = e.end;
    } else meant += css[j++];
  }
  return { meant, end: Math.min(j + 1, css.length) };
}

/** Where the block that opened just before `i` closes (after its ")"), with
 *  strings, comments and escapes skipped over, or the end of the CSS. */
function closeOf(css: string, i: number): number {
  let depth = 1;
  let j = i;
  while (j < css.length) {
    const c = css[j];
    if (c === "/" && css[j + 1] === "*") {
      const close = css.indexOf("*/", j + 2);
      j = close < 0 ? css.length : close + 2;
    } else if (c === '"' || c === "'") j = stringAt(css, j).end;
    else if (c === "\\") j += 2;
    else if (c === "(") {
      depth++;
      j++;
    } else if (c === ")") {
      if (--depth === 0) return j + 1;
      j++;
    } else j++;
  }
  return css.length;
}

/** Whether an address, as the browser would read it, stays on this server. */
export function staysOnServer(address: string): boolean {
  // The URL parser drops tabs and line breaks, trims controls and spaces,
  // and reads "\" as "/".
  const u = address.replace(/[\t\n\r]/g, "").replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$/g, "").replace(/\\/g, "/");
  if (u === "" || u.startsWith("#")) return true;
  if (/^data:/i.test(u)) return true;
  return u.startsWith("/") && !u.startsWith("//");
}

/** Every address in a loading function's arguments, as meant, or null when
 *  one can't be known before the page is drawn (var(), env(), attr()). */
function addressesIn(name: string, args: string): string[] | null {
  const found: string[] = [];
  let i = 0;
  let bare = "";
  while (i < args.length) {
    const c = args[i];
    if (c === "/" && args[i + 1] === "*") {
      const close = args.indexOf("*/", i + 2);
      i = close < 0 ? args.length : close + 2;
    } else if (c === '"' || c === "'") {
      const s = stringAt(args, i);
      found.push(s.meant);
      i = s.end;
    } else if (startsEscape(args, i) || isNameChar(c)) {
      const n = nameAt(args, i);
      if (args[n.end] === "(" && ["var", "env", "attr"].includes(asciiLower(n.meant))) return null;
      bare += n.meant;
      i = n.end;
    } else {
      bare += c;
      i++;
    }
  }
  // url(...) without quotes: the whole of it is the address.
  if ((name === "url" || name === "src") && found.length === 0) found.push(bare.trim());
  return found;
}

/**
 * The CSS with every loading function that leaves the server (url(),
 * image-set() and the like) put as `none`, and every @import taken out.
 * Escapes are read as the browser reads them, so `u\72l(` is url( too.
 */
export function keepOnServer(css: string): string {
  let out = "";
  let i = 0;
  while (i < css.length) {
    const c = css[i];
    if (c === "/" && css[i + 1] === "*") {
      const close = css.indexOf("*/", i + 2);
      const end = close < 0 ? css.length : close + 2;
      out += css.slice(i, end);
      i = end;
    } else if (c === '"' || c === "'") {
      const end = stringAt(css, i).end;
      out += css.slice(i, end);
      i = end;
    } else if (c === "@" && i + 1 < css.length && (startsEscape(css, i + 1) || isNameChar(css[i + 1]))) {
      const n = nameAt(css, i + 1);
      if (asciiLower(n.meant) === "import") {
        // Out, up to and with its ";".
        let j = n.end;
        while (j < css.length && css[j] !== ";") {
          if (css[j] === '"' || css[j] === "'") j = stringAt(css, j).end;
          else if (css[j] === "(") j = closeOf(css, j + 1);
          else if (css[j] === "\\") j += 2;
          else j++;
        }
        i = Math.min(j + 1, css.length);
      } else {
        out += css.slice(i, n.end);
        i = n.end;
      }
    } else if (startsEscape(css, i) || isNameChar(c)) {
      const n = nameAt(css, i);
      const name = asciiLower(n.meant);
      if (css[n.end] === "(" && LOADS.has(name)) {
        const end = closeOf(css, n.end + 1);
        const args = css.slice(n.end + 1, css[end - 1] === ")" ? end - 1 : end);
        const addresses = addressesIn(name, args);
        if (addresses && addresses.every(staysOnServer)) {
          // Kept, with anything inside it held to the same rule.
          out += css.slice(i, n.end + 1) + keepOnServer(args) + (css[end - 1] === ")" ? ")" : "");
        } else {
          out += "none";
        }
        i = end;
      } else {
        out += css.slice(i, n.end);
        i = n.end;
      }
    } else if (c === "\\") {
      out += css.slice(i, i + 2);
      i += 2;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/**
 * The CSS as it goes inside the <style> element: each "<" written as CSS's
 * own escape for it, `\3C `, which means "<" again wherever CSS has one (a
 * string, a url). Nothing typed can then close the element and carry on as
 * HTML.
 */
export function styleText(css: string): string {
  return css.replace(/</g, "\\3C ");
}

/**
 * Whether the CSS applies on this page. Not on the Account page, where it's
 * edited, so a mistake that hides or breaks a page can always be put right
 * there; and not with ?css=off on the address, for a look at any page
 * without it.
 */
export function ownCssApplies(pathname: string, cssParam: string | null): boolean {
  return pathname !== "/account" && !pathname.startsWith("/account/") && cssParam !== "off";
}
