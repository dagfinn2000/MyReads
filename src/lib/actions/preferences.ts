"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { requireUserId } from "@/lib/actions/helpers";
import { cleanPreferencesPatch, parsePreferences, type Preferences } from "@/lib/preferences";
import { keepUnseenItems, ownListsIn, type KnownItems } from "@/lib/own-lists";
import { ownThemeRefs, type OwnTheme } from "@/lib/own-themes";
import { parsePartThemes, parseThemeSetting, repairThemeSetting, serializeThemeSetting } from "@/lib/themes";
import { forgetLostStatuses } from "@/lib/status-keys";
import { forgetLostFieldValues } from "@/lib/field-values";
import { forgetLostMoods } from "@/lib/mood-keys";
import { expectedSite } from "@/lib/passkeys";
import { storable } from "@/lib/storable-text";
import { actionIp } from "@/lib/action-ip";
import { securityLog } from "@/lib/security-log";

/**
 * Saves some preferences on the account. Only the keys in `patch` change.
 *
 * The merge happens in the database (`||` on jsonb) rather than as a read,
 * merge and write here: the Preferences card saves every change as it's
 * made, and two quick changes would otherwise race, with the second write
 * putting back the value the first one just replaced.
 *
 * The lists of things the reader made (their fields, statuses, moods,
 * themes, looks) are saved whole, so `known` says which items the page had:
 * one added since, somewhere else, is kept rather than taken away along
 * with its value on every book (lib/own-lists.ts).
 */
export async function savePreferences(patch: Partial<Preferences>, known?: KnownItems): Promise<void> {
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
  // And whether its address is confirmed: only the link sent to it says.
  delete clean.emailConfirmed;
  if ("monthlyEmail" in clean || "emailAddress" in clean) {
    const site = expectedSite(await headers())?.origin;
    if (site) clean.emailSite = site;
  }
  if (Object.keys(clean).length === 0) return;

  const lists = ownListsIn(clean);
  await prisma.$transaction(
    async (tx) => {
      if (lists.length > 0) {
        // Held until the end, so a list saved on another device at this
        // moment waits, then sees this one. NO KEY: books can still be added.
        const [row] = await tx.$queryRaw<{ preferences: unknown }[]>`
          SELECT "preferences" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
        const raw = (row?.preferences ?? {}) as Record<string, unknown>;
        // Looks name themes of the reader's own, so those are settled first.
        for (const list of lists.sort((a, b) => Number(b === "ownThemes") - Number(a === "ownThemes"))) {
          const ids = known && typeof known === "object" ? known[list] : undefined;
          if (!Array.isArray(ids)) continue;
          const merged = { [list]: keepUnseenItems(list, raw[list], clean[list], ids) };
          const ownThemes = clean.ownThemes ?? parsePreferences(raw).ownThemes;
          Object.assign(clean, cleanPreferencesPatch(merged, { ownThemes }));
        }
      }
      await tx.$executeRaw`
        UPDATE "User"
        SET "preferences" = COALESCE("preferences", '{}'::jsonb) || ${JSON.stringify(storable(clean))}::jsonb
        WHERE "id" = ${userId}`;
      // A status of the reader's own that was removed takes its books back
      // to their built-in status.
      if (clean.customStatuses) await forgetLostStatuses(tx, userId, clean.customStatuses);
      // Likewise a field removed, or an option taken off a choice field,
      // takes those values off the books.
      if (clean.customFields) await forgetLostFieldValues(tx, userId, clean.customFields);
      // And a mood of the reader's own removed comes off its books.
      if (clean.customMoods) await forgetLostMoods(tx, userId, clean.customMoods);
    },
    // Room for a field's value on thousands of books.
    { timeout: 60_000 },
  );
  // A theme of the reader's own deleted stops being the theme anywhere.
  if (clean.ownThemes) await forgetLostOwnThemes(userId, clean.ownThemes);
  // A look deleted is no longer shared.
  if (clean.looks) {
    await prisma.sharedLook.deleteMany({
      where: { userId, lookId: { notIn: clean.looks.map((l) => l.id) } },
    });
  }

  // Where the monthly email goes and the reader's own CSS can each carry
  // what's in the library away (lib/secure-account.ts): logged, never
  // with the address or the CSS itself.
  if (clean.emailAddress || clean.ownCss !== undefined) {
    const ip = await actionIp();
    if (clean.emailAddress) securityLog("monthly-email-set", { userId, ip });
    if (clean.ownCss !== undefined) securityLog("own-css-changed", { userId, ip });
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
