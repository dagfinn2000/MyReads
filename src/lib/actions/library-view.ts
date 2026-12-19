"use server";

import { refresh } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/actions/helpers";
import { cleanLibraryViewPatch, parseLibraryView, type LibraryView } from "@/lib/library-view";
import { ownThemeRefs } from "@/lib/own-themes";
import { parsePreferences } from "@/lib/preferences";
import { cleanShelfViewPatch, isShelfScope } from "@/lib/shelf-views";
import { parseThemeSetting, serializeThemeSetting } from "@/lib/themes";

/**
 * Remember part of the library view on the account — the sort, or how the
 * cards look — so it survives navigating away and follows the user across
 * browsers. Only the fields given change: the filter bar saves sort changes
 * and the View menu saves display changes, and neither may undo the other.
 * The merge happens in the database for the same reason as savePreferences.
 * Invalid values are clamped back to defaults rather than erroring. Says
 * whether anything was written.
 */
async function writeLibraryView(
  patch: Partial<Record<keyof LibraryView, unknown>>,
  scope?: string,
): Promise<boolean> {
  const userId = await requireUserId();
  let clean = cleanLibraryViewPatch(patch);
  if (Object.keys(clean).length === 0) return false;
  // On a shelf with a view of its own, the change is the shelf's (but for
  // 3D covers, which are drawn everywhere). The shelf's view is checked
  // in the same statement, so turning it off meanwhile can't lose the
  // change: it then goes to the library.
  if (isShelfScope(scope)) {
    const { cover3d, ...rest } = clean;
    const shelfPart = cleanShelfViewPatch(rest);
    if (Object.keys(shelfPart).length > 0) {
      const written = await prisma.$executeRaw`
        UPDATE "User"
        SET "shelfViews" = jsonb_set(
          "shelfViews",
          ARRAY[${scope}, 'view'],
          ("shelfViews" -> ${scope} -> 'view') || ${JSON.stringify(shelfPart)}::jsonb
        )
        WHERE "id" = ${userId} AND jsonb_typeof("shelfViews" -> ${scope} -> 'view') = 'object'`;
      if (written > 0) {
        if (cover3d === undefined) return true;
        clean = { cover3d };
      }
    }
  }
  await prisma.$executeRaw`
    UPDATE "User"
    SET "libraryView" = COALESCE("libraryView", '{}'::jsonb) || ${JSON.stringify(clean)}::jsonb
    WHERE "id" = ${userId}`;
  return true;
}

/**
 * The filter bar's sort, direction and grouping. They are already in the
 * address the bar goes to, so nothing needs drawing again. Revalidating
 * here had the server draw the whole app again in this action's reply, the
 * library wait for that rather than its own navigation, and every link's
 * prefetch thrown away.
 */
export async function rememberLibraryView(
  patch: Partial<Record<keyof LibraryView, unknown>>,
  scope?: string,
): Promise<void> {
  await writeLibraryView(patch, scope);
}

/**
 * The View menu: the cards are drawn from the saved view, so this action's
 * reply brings the page drawn again (refresh(): the page's own data only,
 * prefetched links kept).
 */
export async function saveLibraryView(
  patch: Partial<Record<keyof LibraryView, unknown>>,
  scope?: string,
): Promise<void> {
  if (await writeLibraryView(patch, scope)) refresh();
}

/**
 * Gives a status tab or shelf a view of its own, or takes it away. A new
 * one starts as the view on screen (`current`, over the library's saved
 * one), so nothing moves until the reader changes something; without, the
 * shelf looks like the rest of the library again. Its theme is kept either
 * way.
 */
export async function setShelfOwnView(
  scope: string,
  on: boolean,
  current: Partial<Record<keyof LibraryView, unknown>> = {},
): Promise<void> {
  const userId = await requireUserId();
  if (!isShelfScope(scope)) return;
  if (on) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { libraryView: true } });
    const view = cleanShelfViewPatch({
      ...parseLibraryView(user?.libraryView),
      ...cleanLibraryViewPatch(current),
    });
    await prisma.$executeRaw`
      UPDATE "User"
      SET "shelfViews" = jsonb_set(
        COALESCE("shelfViews", '{}'::jsonb),
        ARRAY[${scope}],
        COALESCE("shelfViews" -> ${scope}, '{}'::jsonb) || jsonb_build_object('view', ${JSON.stringify(view)}::jsonb)
      )
      WHERE "id" = ${userId}`;
  } else {
    await prisma.$executeRaw`
      UPDATE "User"
      SET "shelfViews" = CASE
        WHEN ("shelfViews" -> ${scope}) - 'view' = '{}'::jsonb THEN "shelfViews" - ${scope}
        ELSE "shelfViews" #- ARRAY[${scope}, 'view']
      END
      WHERE "id" = ${userId} AND "shelfViews" ? ${scope}`;
  }
  refresh();
}

/**
 * The theme a status tab or shelf wears while it's on screen, or none
 * (null): the library's own. One of the reader's own themes is checked
 * against the ones the account keeps.
 */
export async function setShelfTheme(scope: string, setting: string | null): Promise<void> {
  const userId = await requireUserId();
  if (!isShelfScope(scope)) return;
  if (setting === null) {
    await prisma.$executeRaw`
      UPDATE "User"
      SET "shelfViews" = CASE
        WHEN ("shelfViews" -> ${scope}) - 'theme' = '{}'::jsonb THEN "shelfViews" - ${scope}
        ELSE "shelfViews" #- ARRAY[${scope}, 'theme']
      END
      WHERE "id" = ${userId} AND "shelfViews" ? ${scope}`;
  } else {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { preferences: true } });
    const own = ownThemeRefs(parsePreferences(user?.preferences).ownThemes);
    const theme = parseThemeSetting(setting, own);
    if (!theme) return;
    await prisma.$executeRaw`
      UPDATE "User"
      SET "shelfViews" = jsonb_set(
        COALESCE("shelfViews", '{}'::jsonb),
        ARRAY[${scope}],
        COALESCE("shelfViews" -> ${scope}, '{}'::jsonb) || jsonb_build_object('theme', ${serializeThemeSetting(theme)}::text)
      )
      WHERE "id" = ${userId}`;
  }
  refresh();
}
