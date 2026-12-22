import { Suspense } from "react";
import { BackupReminder } from "@/components/backup-reminder";
import { CardHeights } from "@/components/card-heights";
import { CoverTilt } from "@/components/cover-tilt";
import { StickerSprite } from "@/components/cover-stickers";
import { KeyboardShortcuts } from "@/components/keyboard-shortcuts";
import { LookUndo } from "@/components/look-undo";
import { Wallpaper } from "@/components/wallpaper";
import { Nav } from "@/components/nav";
import { NavigationProgress } from "@/components/navigation-progress";
import { OfflineProvider } from "@/components/offline-provider";
import { OwnCss } from "@/components/own-css";
import { PreferencesProvider } from "@/components/preferences-provider";
import { QuickFind } from "@/components/quick-find";
import { SaveFailedNotice } from "@/components/save-failed-notice";
import { ScrollRowFocus } from "@/components/scroll-row-focus";
import { SoundUnlock } from "@/components/sounds";
import { ThemeSync } from "@/components/theme-sync";
import { buildId } from "@/lib/build-id";
import { getCurrentUser, getPreferences } from "@/lib/current-user";
import { START_PAGE_PATHS } from "@/lib/preferences";
import { parseThemeSetting, serializeThemeSetting } from "@/lib/themes";
import { ownThemeRefs } from "@/lib/own-themes";

/** Shared shell for all authenticated pages: top nav + centered content,
 *  the keyboard shortcuts, which only show when ? asks for them, and quick
 *  find, which shows for Ctrl+K or the top bar's magnifier. Last,
 *  the reader's own CSS, after everything else. Around it all, what keeps
 *  the app going offline (components/offline-provider.tsx). */
export default async function AppLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [user, prefs] = await Promise.all([getCurrentUser(), getPreferences()]);
  const theme = parseThemeSetting(user?.theme, ownThemeRefs(prefs.ownThemes));

  return (
    <PreferencesProvider
      value={prefs}
      detectTimeZone={!!user && user.preferences.timeZone === ""}
    >
      <OfflineProvider
        userId={user?.id ?? ""}
        swVersion={buildId()}
        startPath={START_PAGE_PATHS[prefs.startPage]}
      >
        {/* The reader's own photo behind the pages, when chosen. */}
        <Wallpaper />
        {/* The stickers covers can wear, drawn once (cover-stickers.tsx). */}
        <StickerSprite />
        {/* The first Tab stop: straight past the top bar to the page. */}
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <Nav />
        {/* A thin bar while a slow page is on its way. */}
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        {/* A long list is where it was when gone back to. */}
        <CardHeights />
        <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 outline-none">
          <BackupReminder />
          {children}
        </main>
        <KeyboardShortcuts />
        <QuickFind />
        <SaveFailedNotice />
        <LookUndo />
        <SoundUnlock />
        <CoverTilt />
        <ScrollRowFocus />
        <ThemeSync
          account={theme ? serializeThemeSetting(theme) : null}
          parts={JSON.stringify(prefs.partThemes)}
        />
        <OwnCss css={prefs.ownCss} />
      </OfflineProvider>
    </PreferencesProvider>
  );
}
