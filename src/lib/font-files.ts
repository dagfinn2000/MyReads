import FILES from "./font-files.json";
import { fontById, type FontPicks } from "./fonts";

/**
 * The faces that come in public/fonts/ (lib/fonts.ts `google`), as the root
 * layout hands them to a page: the @font-face rules of the ones picked,
 * and the file each starts with, which the page asks for straight away.
 * No other page carries a rule for any of them, so a hundred faces cost a
 * page nothing until one is picked. scripts/download-fonts.mjs writes
 * font-files.json.
 */
interface FaceFiles {
  css: string;
  preload: string;
  licence: string;
}

const BY_ID: Record<string, FaceFiles | undefined> = FILES;

/** Whether a face's files are in public/fonts. */
export function hasFontFiles(id: string): boolean {
  return BY_ID[id] !== undefined;
}

/** The picked faces that come in public/fonts: their rules, one face once,
 *  and the files to preload. */
export function pickedFontFiles(picks: FontPicks): { css: string; preloads: string[] } {
  const ids = new Set(
    [picks.bodyFont, picks.headingFont, picks.longTextFont].filter((id) => fontById(id)?.google && BY_ID[id]),
  );
  const faces = [...ids].map((id) => BY_ID[id]!);
  return { css: faces.map((f) => f.css).join("\n"), preloads: faces.map((f) => f.preload) };
}
