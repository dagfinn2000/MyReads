import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Session } from "next-auth";
import { authOrUnavailable } from "@/lib/database-health";
import { prisma } from "@/lib/prisma";
import { parseLibraryView, type LibraryView } from "@/lib/library-view";
import { ownThemeRefs } from "@/lib/own-themes";
import { parseShelfViews, type ShelfViews } from "@/lib/shelf-views";
import { signInHref } from "@/lib/return-path";
import {
  DEFAULT_PREFERENCES,
  parsePreferences,
  serverTimeZone,
  type Preferences,
} from "@/lib/preferences";

/**
 * The session, resolved once per request.
 *
 * auth() runs the `jwt` callback in auth.ts, which reads the user row to
 * check `tokenVersion`. The page, the top bar and getCurrentUser below each
 * asked for the session, so every page render made that same query three
 * times. Pages and server components call this instead; server actions and
 * API routes resolve the session once anyway and keep calling auth().
 *
 * A session the database couldn't check throws instead of reading as
 * signed out (lib/database-health.ts): pages show the error page, which says
 * the database isn't answering, rather than sending the reader to sign in.
 */
export const getSession = cache(() => authOrUnavailable());

/**
 * The signed-in user, for a page. The proxy sends anyone signed out to
 * sign in before a page renders; a session revoked since (auth.ts) still
 * reaches the page, empty, and goes there from here, to come back to this
 * page afterwards (the proxy names it in `x-return-path`).
 */
export async function signedInUser(): Promise<Session["user"]> {
  const session = await getSession();
  if (!session?.user?.id) redirect(signInHref(await askedPage()));
  return session.user;
}

/** The page this request asked for, as the proxy saw it; "/" outside a
 *  request (tests). */
async function askedPage(): Promise<string> {
  try {
    return (await headers()).get("x-return-path") ?? "/";
  } catch {
    return "/";
  }
}

/**
 * The signed-in user's id plus the bits the shell needs, fetched once per
 * request.
 *
 * Rendering any page previously resolved the session twice — once in the root
 * layout to look up the theme, once in the page itself — and issued a
 * separate query for the theme on top. React's `cache` memoizes per request,
 * so the layout and the page now share one session resolution and one row
 * read.
 *
 * That also absorbs the cost of session revocation: the `jwt` callback reads
 * the user row to check `tokenVersion`, and folding the theme and
 * preferences into the same request-scoped lookup keeps a page render at one
 * user query rather than three.
 */
export const getCurrentUser = cache(
  async (): Promise<{
    id: string;
    theme: string | null;
    /** As stored: `timeZone` is "" until the reader's zone is known. */
    preferences: Preferences;
    /** For the 3D covers switch, which the root layout applies everywhere. */
    libraryView: LibraryView;
    /** Status tabs and shelves with a view or theme of their own; the
     *  layout gives the pre-paint script their themes. */
    shelfViews: ShelfViews;
    /** For the backup reminder the shell shows. */
    lastBackupAt: Date | null;
  } | null> => {
    const session = await getSession();
    if (!session?.user?.id) return null;

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        theme: true,
        preferences: true,
        libraryView: true,
        shelfViews: true,
        lastBackupAt: true,
      },
    });
    if (!user) return null;
    const preferences = parsePreferences(user.preferences);
    return {
      ...user,
      preferences,
      libraryView: parseLibraryView(user.libraryView),
      shelfViews: parseShelfViews(user.shelfViews, ownThemeRefs(preferences.ownThemes)),
    };
  },
);

/**
 * The signed-in user's preferences, ready to use: defaults when signed out,
 * and `timeZone` always set — to the server's zone until the reader's own
 * is known — so date code never has to handle "no zone".
 */
export const getPreferences = cache(async (): Promise<Preferences> => {
  const prefs = (await getCurrentUser())?.preferences ?? DEFAULT_PREFERENCES;
  return { ...prefs, timeZone: prefs.timeZone || serverTimeZone() };
});
