"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/actions/helpers";
import { cleanPreferencesPatch, parsePreferences, type Preferences } from "@/lib/preferences";
import { ownThemeRefs, type OwnTheme } from "@/lib/own-themes";
import { parsePartThemes, parseThemeSetting, repairThemeSetting, serializeThemeSetting } from "@/lib/themes";
import { forgetLostStatuses } from "@/lib/status-keys";
import { forgetLostFieldValues } from "@/lib/field-values";
import { forgetLostMoods } from "@/lib/mood-keys";
import { expectedSite } from "@/lib/passkeys";
import { storable } from "@/lib/storable-text";

/**
 * Saves some preferences on the account. Only the keys in `patch` change.
 *
 * The merge happens in the database (`||` on jsonb) rather than as a read,
 * merge and write here: the Preferences card saves every change as it's
 * made, and two quick changes would otherwise race, with the second write
 * putting back the value the first one just replaced.
 */
export async function savePreferences(patch: Partial<Preferences>): Promise<void> {
  const userId = await requireUserId();
  // Part themes, looks and favourites can name the reader's own themes,
  // which are checked against the ones stored when the patch doesn't bring
  // its own.
  const ownThemesSent = !!patch && typeof patch === "object" && "ownThemes" in patch;
  const namesThemes =
    !!patch && typeof patch === "object" && ("partThemes" in patch || "looks" in patch || "favouriteThemes" in patch);
  const stored =
    namesThemes && !ownThemesSent
      ? { ownThemes: await storedOwnThemes(userId) }
      : undefined;
  const clean = cleanPreferencesPatch(patch, stored);
  // Where the monthly email's links go is the server's to say: where the
  // reader has MyReads open as they set the email up.
  delete clean.emailSite;
  if ("monthlyEmail" in clean || "emailAddress" in clean) {
    const site = expectedSite(await headers())?.origin;
    if (site) clean.emailSite = site;
  }
  if (Object.keys(clean).length === 0) return;

  await prisma.$executeRaw`
    UPDATE "User"
    SET "preferences" = COALESCE("preferences", '{}'::jsonb) || ${JSON.stringify(storable(clean))}::jsonb
    WHERE "id" = ${userId}`;
  // A status of the reader's own that was removed takes its books back to
  // their built-in status.
  if (clean.customStatuses) await forgetLostStatuses(prisma, userId, clean.customStatuses);
  // Likewise a field removed, or an option taken off a choice field, takes
  // those values off the books.
  if (clean.customFields) await forgetLostFieldValues(prisma, userId, clean.customFields);
  // And a mood of the reader's own removed comes off its books.
  if (clean.customMoods) await forgetLostMoods(prisma, userId, clean.customMoods);
  // A theme of the reader's own deleted stops being the theme anywhere.
  if (clean.ownThemes) await forgetLostOwnThemes(userId, clean.ownThemes);
  // A look deleted is no longer shared.
  if (clean.looks) {
    await prisma.sharedLook.deleteMany({
      where: { userId, lookId: { notIn: clean.looks.map((l) => l.id) } },
    });
  }

  // Preferences show up on every page (dates, ratings, the nav, text size),
  // so the whole app is stale after a change.
  revalidatePath("/", "layout");
}

async function storedOwnThemes(userId: string): Promise<OwnTheme[]> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { preferences: true } });
  return parsePreferences(user?.preferences).ownThemes;
}

/**
 * After the reader's own themes changed: the account's theme, and any part
 * of the app's, that named one no longer there goes back to the default
 * (in an automatic pair, only that side does).
 */
async function forgetLostOwnThemes(userId: string, ownThemes: OwnTheme[]): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { theme: true, preferences: true },
  });
  if (!user) return;
  const refs = ownThemeRefs(ownThemes);
  const before = user.theme ? parseThemeSetting(user.theme, refs) : null;
  if (user.theme && (!before || serializeThemeSetting(before) !== user.theme)) {
    const setting = repairThemeSetting(user.theme, refs);
    await prisma.user.update({ where: { id: userId }, data: { theme: setting ? serializeThemeSetting(setting) : null } });
  }
  const raw = (user.preferences as Record<string, unknown> | null)?.partThemes;
  if (raw && typeof raw === "object") {
    const kept = parsePartThemes(raw, refs);
    if (Object.keys(kept).length !== Object.keys(raw).length) {
      await prisma.$executeRaw`
        UPDATE "User"
        SET "preferences" = COALESCE("preferences", '{}'::jsonb) || ${JSON.stringify({ partThemes: kept })}::jsonb
        WHERE "id" = ${userId}`;
    }
  }
}
