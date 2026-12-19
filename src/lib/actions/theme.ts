"use server";

import { authOrUnavailable } from "@/lib/database-health";
import { prisma } from "@/lib/prisma";
import { parseThemeSetting, serializeThemeSetting } from "@/lib/themes";
import { parsePreferences } from "@/lib/preferences";
import { ownThemeRefs } from "@/lib/own-themes";

/**
 * Remember the picked theme on the user's account, so any browser they sign
 * in from gets it server-rendered on first paint. Takes a theme id or an
 * automatic "auto:<light>:<dark>" pair (see ThemeSetting). Signed-out picks
 * (the login page has the picker too) stay localStorage-only — deliberately
 * not requireUserId, which would throw.
 */
export async function saveTheme(value: string): Promise<void> {
  const session = await authOrUnavailable();
  if (!session?.user?.id) return;
  // The reader's own themes count too.
  const stored = typeof value === "string" && value.includes("own-")
    ? await prisma.user.findUnique({ where: { id: session.user.id }, select: { preferences: true } })
    : null;
  const setting = parseThemeSetting(value, ownThemeRefs(parsePreferences(stored?.preferences).ownThemes));
  if (!setting) return;

  await prisma.user.update({
    where: { id: session.user.id },
    data: { theme: serializeThemeSetting(setting) },
  });
}
