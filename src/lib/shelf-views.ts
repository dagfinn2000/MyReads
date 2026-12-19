import {
  DEFAULT_LIBRARY_VIEW,
  cleanLibraryViewPatch,
  parseLibraryView,
  type LibraryView,
} from "@/lib/library-view";
import { ReadingStatus } from "@/lib/enums";
import type { OwnThemeRef } from "@/lib/own-themes";
import { parseThemeSetting, serializeThemeSetting, shelfScopeOf } from "@/lib/themes";

/**
 * Status tabs and shelves with a look of their own (`User.shelfViews`):
 * a view (layout, cover size, what cards show, sort and grouping) kept for
 * that shelf alone, a theme it wears while it's on screen, or both. Each
 * goes by its key, as `shelfScopeOf` makes it from the library's address:
 * "status:READ", "status:READ:<own status key>" or "shelf:<id>" (a shelf
 * of either kind). All is the library itself, whose view is the account's
 * (`User.libraryView`).
 */
export type ShelfView = {
  /** Present: the shelf keeps its own view, over the library's. */
  view?: Partial<LibraryView>;
  /** A theme setting (lib/themes.ts), worn by the library on this shelf. */
  theme?: string;
};
export type ShelfViews = Record<string, ShelfView>;

/** More than anyone has shelves for; it only stops a runaway client. */
export const MAX_SHELF_VIEWS = 200;

/** What a shelf's own view keeps: all of a view but 3D covers, which the
 *  whole app draws (on <html>) and so stay the account's. */
export const SHELF_VIEW_KEYS = (Object.keys(DEFAULT_LIBRARY_VIEW) as (keyof LibraryView)[]).filter(
  (k) => k !== "cover3d",
);

const SCOPE = new RegExp(
  `^(status:(${Object.values(ReadingStatus).join("|")})(:[a-z0-9]{1,16})?|shelf:[A-Za-z0-9_-]{1,64})$`,
);

/** True for a key a shelf view can have. */
export function isShelfScope(value: unknown): value is string {
  return typeof value === "string" && SCOPE.test(value);
}

/** The library's shelf as a key, from its parsed filters; "" for All. */
export function shelfScope(filters: { shelf: string; statusKey: string; shelfId: string }): string {
  const params = new URLSearchParams();
  if (filters.shelf) params.set("shelf", filters.shelf);
  if (filters.statusKey) params.set("statusKey", filters.statusKey);
  if (filters.shelfId) params.set("shelfId", filters.shelfId);
  return shelfScopeOf(params.toString());
}

/** Only the keys a shelf view keeps, each made valid. */
export function cleanShelfViewPatch(patch: unknown): Partial<LibraryView> {
  const clean = cleanLibraryViewPatch(patch);
  delete clean.cover3d;
  return clean;
}

/** Stored JSON → shelf views, each checked: a key that isn't one, a view's
 *  unknown fields and a theme since gone (an own theme deleted) are
 *  dropped, and a shelf left with nothing is too. */
export function parseShelfViews(raw: unknown, own: OwnThemeRef[] = []): ShelfViews {
  const out: ShelfViews = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  let count = 0;
  for (const [scope, value] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= MAX_SHELF_VIEWS) break;
    if (!isShelfScope(scope) || !value || typeof value !== "object" || Array.isArray(value)) continue;
    const entry = value as Record<string, unknown>;
    const next: ShelfView = {};
    if (entry.view && typeof entry.view === "object" && !Array.isArray(entry.view)) {
      next.view = cleanShelfViewPatch(entry.view);
    }
    const theme = typeof entry.theme === "string" ? parseThemeSetting(entry.theme, own) : null;
    if (theme) next.theme = serializeThemeSetting(theme);
    if (next.view || next.theme) {
      out[scope] = next;
      count++;
    }
  }
  return out;
}

/** The view a shelf shows: its own over the library's, or the library's. */
export function shelfViewOf(library: LibraryView, entry: ShelfView | undefined): LibraryView {
  if (!entry?.view) return library;
  return parseLibraryView({ ...library, ...entry.view, cover3d: library.cover3d });
}

/** The shelves' themes, for `data-shelf-themes` on <html>; undefined
 *  when no shelf has one. */
export function shelfThemesAttribute(views: ShelfViews): string | undefined {
  const themes = Object.fromEntries(
    Object.entries(views).flatMap(([scope, v]) => (v.theme ? [[scope, v.theme]] : [])),
  );
  return Object.keys(themes).length > 0 ? JSON.stringify(themes) : undefined;
}

/** The scopes with a view of their own, for the library's links. */
export function ownViewScopes(views: ShelfViews): string[] {
  return Object.keys(views).filter((scope) => views[scope].view);
}

/**
 * What a link from one shelf of the library to another keeps of the sort
 * and grouping: a link to a shelf with its own view drops them, so the
 * shelf opens its own way; one from such a shelf to another takes the
 * library's; between two shelves without, they're kept, as before.
 */
export type ShelfLinkViews = {
  /** The shelf on screen. */
  current: string;
  /** Shelves with a view of their own. */
  own: string[];
  /** The library's own sort and grouping. */
  library: { group: string; sort: string; dir: string };
};

/** `params`, a link's query, made right for the shelf it goes to. */
export function shelfLinkParams(params: URLSearchParams, views: ShelfLinkViews | undefined): void {
  if (!views) return;
  const target = shelfScopeOf(params.toString());
  if (target === views.current) return;
  if (views.own.includes(target)) {
    params.delete("group");
    params.delete("sort");
    params.delete("dir");
  } else if (views.own.includes(views.current)) {
    params.set("group", views.library.group);
    params.set("sort", views.library.sort);
    params.set("dir", views.library.dir);
  }
}

/** A deleted shelf's view and theme go with it. */
export async function forgetShelfView(
  tx: { $executeRaw: (query: TemplateStringsArray, ...values: unknown[]) => Promise<number> },
  userId: string,
  shelfId: string,
): Promise<void> {
  const scope = `shelf:${shelfId}`;
  await tx.$executeRaw`
    UPDATE "User" SET "shelfViews" = "shelfViews" - ${scope}
    WHERE "id" = ${userId} AND "shelfViews" ? ${scope}`;
}
