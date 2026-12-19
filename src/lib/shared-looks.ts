import { LookAudience } from "@/lib/enums";
import { friendIds } from "@/lib/friends";
import { cleanLookName, type LookPrefs, type SavedLook, type SharedLook } from "@/lib/looks";
import { ownThemeRefs, parseOwnThemes, type OwnTheme } from "@/lib/own-themes";
import { cleanLookPrefs } from "@/lib/preferences";
import { prisma } from "@/lib/prisma";
import { parseThemeSetting, serializeThemeSetting, themeSettingIds } from "@/lib/themes";

/**
 * The Looks card's "Shared here": looks readers on this server have shared
 * with their friends or with everyone, to wear in one tap. Nothing leaves
 * the server; a shared look is a copy in the SharedLook table, made when
 * it's shared, carrying what a share code carries.
 */

export const LOOK_AUDIENCES = Object.values(LookAudience);
export type { LookAudience };

/** The most "Shared here" shows. */
export const SHARED_HERE_MAX = 60;

/** A look someone else shared, as the Looks card shows it. */
export type SharedHereLook = {
  id: string;
  name: string;
  /** The sharer's username. */
  by: string;
  /** The sharer is one of the reader's friends. */
  friend: boolean;
  /** How many readers have worn it from here. */
  copies: number;
  theme: string;
  prefs: Partial<LookPrefs>;
  /** The sharer's own themes the look wears. */
  ownThemes: OwnTheme[];
};

/** The reader's shares, by the look's id. */
export type MyLookShares = Record<string, LookAudience>;

export function isLookAudience(value: unknown): value is LookAudience {
  return typeof value === "string" && (LOOK_AUDIENCES as readonly string[]).includes(value);
}

/** What sharing `look` stores: its theme, settings and the reader's own
 *  themes it wears, as a share code carries them. */
export function lookSnapshot(look: SavedLook, ownThemes: OwnTheme[]): SharedLook {
  const setting = parseThemeSetting(look.theme, ownThemeRefs(ownThemes));
  const ids = setting ? themeSettingIds(setting) : [];
  return {
    name: look.name,
    theme: setting ? serializeThemeSetting(setting) : "",
    prefs: cleanLookPrefs(look.prefs),
    ownThemes: ownThemes.filter((t) => ids.includes(t.id)),
  };
}

/** A stored copy, checked again on the way out: a theme that no longer
 *  exists is dropped (the settings still go on), unknown settings too. */
export function readSnapshot(raw: unknown): Omit<SharedLook, "name"> & { ownThemes: OwnTheme[] } {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const ownThemes = parseOwnThemes(o.ownThemes).slice(0, 4);
  const setting = typeof o.theme === "string" ? parseThemeSetting(o.theme, ownThemeRefs(ownThemes)) : null;
  const ids = setting ? themeSettingIds(setting) : [];
  return {
    theme: setting ? serializeThemeSetting(setting) : "",
    prefs: cleanLookPrefs(o.prefs),
    ownThemes: ownThemes.filter((t) => ids.includes(t.id)),
  };
}

/** Whom a reader's shared looks reach, as a where clause: everyone's
 *  shared with everyone, and their friends' shared with friends; never
 *  their own. */
async function visibleTo(userId: string) {
  const friends = await friendIds(userId);
  return {
    friends: new Set(friends),
    where: {
      userId: { not: userId },
      OR: [
        { audience: LookAudience.EVERYONE },
        ...(friends.length > 0 ? [{ audience: LookAudience.FRIENDS, userId: { in: friends } }] : []),
      ],
    },
  };
}

/** The looks others have shared that this reader can wear: friends'
 *  first, then the most worn, then the newest. */
export async function sharedLooksFor(userId: string): Promise<SharedHereLook[]> {
  const { friends, where } = await visibleTo(userId);
  const rows = await prisma.sharedLook.findMany({
    where,
    select: {
      id: true,
      name: true,
      look: true,
      copies: true,
      userId: true,
      updatedAt: true,
      user: { select: { username: true } },
    },
    orderBy: [{ copies: "desc" }, { updatedAt: "desc" }],
    take: SHARED_HERE_MAX,
  });
  return rows
    .map((row) => ({
      id: row.id,
      name: cleanLookName(row.name),
      by: row.user.username,
      friend: friends.has(row.userId),
      copies: row.copies,
      ...readSnapshot(row.look),
    }))
    .sort((a, b) => Number(b.friend) - Number(a.friend));
}

/** Whether this reader can see the shared look `id`. */
export async function canSeeSharedLook(userId: string, id: string): Promise<boolean> {
  const { where } = await visibleTo(userId);
  return (await prisma.sharedLook.count({ where: { ...where, id } })) > 0;
}

/** Which of this reader's looks are shared, and with whom. */
export async function mySharedLooks(userId: string): Promise<MyLookShares> {
  const rows = await prisma.sharedLook.findMany({
    where: { userId },
    select: { lookId: true, audience: true },
  });
  return Object.fromEntries(rows.map((r) => [r.lookId, r.audience]));
}
