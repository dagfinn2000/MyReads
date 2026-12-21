import type { Metadata } from "next";
import "./globals.css";
// Themes restyled from top to bottom, after the rest so they can reshape it.
import "./restyles.css";
import { headers } from "next/headers";
import { preload } from "react-dom";
import localFont from "next/font/local";
import {
  Architects_Daughter,
  Atkinson_Hyperlegible,
  Bangers,
  Cabin,
  Courier_Prime,
  Fraunces,
  Geist,
  Inter,
  JetBrains_Mono,
  Literata,
  Noto_Sans,
  Nunito,
  Open_Sans,
  Patrick_Hand,
  Playfair_Display,
  Roboto,
  UnifrakturMaguntia,
  Ubuntu_Sans,
  VT323,
} from "next/font/google";
import { PICKABLE_FONT_VARIABLES } from "./fonts";
import { BackgroundScene } from "@/components/background-scene";
import { Daylight } from "@/components/daylight";
import { WeatherOutside } from "@/components/weather-outside";
import { IconSprite } from "@/components/icon-sprite";
import { getCurrentUser } from "@/lib/current-user";
import { isDatabaseUnavailable } from "@/lib/save-failure";
import { serverTimeZone } from "@/lib/preferences";
import { skyAt, skyStyle } from "@/lib/sky";
import { daylightAt, daylightStyle, startsOverScene } from "@/lib/daylight";
import { COMFORT_INIT_SCRIPT } from "@/lib/comfort";
import { cn } from "@/lib/utils";
import { ownLookStyle } from "@/lib/own-look-style";
import { seasonIn } from "@/lib/book-accent";
import { readingBookAccent } from "@/lib/book-accent-store";
import { fontStyle, longTextIsSerif } from "@/lib/fonts";
import { pickedFontFiles } from "@/lib/font-files";
import {
  DARK_THEME_IDS,
  THEME_CLASS_PREFIX,
  THEME_INIT_SCRIPT,
  THEME_SCENES,
  THEMES,
  parseThemeSetting,
  serializeThemeSetting,
} from "@/lib/themes";
import { ThemeClock } from "@/components/theme-clock";
import { ownThemeFonts, ownThemeRefs, ownThemeRefsAttribute, ownThemesCss } from "@/lib/own-themes";
import { shelfThemesAttribute } from "@/lib/shelf-views";

// The app's own face. Its variable feeds --font-sans (globals.css), which a
// face picked for everything (Preferences › Text, lib/fonts.ts) replaces.
const geist = Geist({ subsets: ["latin"], variable: "--font-geist" });
// A book face for the titles on drawn covers, the serif heading choice and
// the pictures of quotes (in italic), and a rounded face for the other
// heading choice (Preferences). Not preloaded: the browser only fetches a
// face once something on the page uses it.
const literata = Literata({
  subsets: ["latin"],
  style: ["normal", "italic"],
  variable: "--font-literata",
  preload: false,
});
const nunito = Nunito({ subsets: ["latin"], variable: "--font-nunito", preload: false });
// The faces of the themes restyled from top to bottom (restyles.css): a
// terminal's, a newspaper's masthead and headlines, an architect's
// lettering, handwriting and pixels. Not preloaded either, so only a
// reader on one of those themes ever downloads its face.
const vt323 = VT323({ weight: "400", subsets: ["latin"], variable: "--font-vt323", preload: false });
const fraktur = UnifrakturMaguntia({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-fraktur",
  preload: false,
});
const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair",
  preload: false,
});
const architect = Architects_Daughter({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-architect",
  preload: false,
});
const handwriting = Patrick_Hand({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-hand",
  preload: false,
});
// The Linux desktops' faces: KDE Plasma's Noto Sans (Hyprland's body text
// too), Inter for GNOME's Adwaita Sans, which is made from it, and
// JetBrains Mono for Hyprland's bar and labels.
const notoSans = Noto_Sans({ subsets: ["latin"], variable: "--font-noto-sans", preload: false });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", preload: false });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains", preload: false });
// Open Sans for Metro where Segoe UI isn't installed, light for its big
// headings; Courier Prime for the Card Catalogue's typewritten cards; and
// Bangers for the Comic's lettering.
const openSans = Open_Sans({ subsets: ["latin"], variable: "--font-open-sans", preload: false });
const courierPrime = Courier_Prime({
  weight: ["400", "700"],
  style: ["normal", "italic"],
  subsets: ["latin"],
  variable: "--font-typewriter",
  preload: false,
});
const bangers = Bangers({ weight: "400", subsets: ["latin"], variable: "--font-bangers", preload: false });
// Roboto for Material You, Android's face, and Ubuntu Sans for Ubuntu.
const roboto = Roboto({ subsets: ["latin"], variable: "--font-roboto", preload: false });
const ubuntuSans = Ubuntu_Sans({ subsets: ["latin"], variable: "--font-ubuntu", preload: false });
// Cabin, drawn after Edward Johnston's and Eric Gill's lettering, for
// Paperback's covers where Gill Sans isn't installed; Fraunces, soft and a
// little wonky, for Seventies' headings.
const cabin = Cabin({ subsets: ["latin"], variable: "--font-cabin", preload: false });
const fraunces = Fraunces({
  subsets: ["latin"],
  axes: ["SOFT", "WONK"],
  variable: "--font-fraunces",
  preload: false,
});
// Atkinson Hyperlegible, drawn by the Braille Institute for readers with
// low vision, for the Hyperlegible themes.
const hyperlegible = Atkinson_Hyperlegible({
  weight: ["400", "700"],
  style: ["normal", "italic"],
  subsets: ["latin"],
  variable: "--font-hyperlegible",
  preload: false,
});
// DotGothic16 is a Japanese face, which Google Fonts serves in 120-odd
// slices; through next/font/google each slice was a rule in the CSS every
// page loads (94 KB of it, for one theme). This is the Latin slice alone
// (fonts/, with its licence), which has every letter the app writes.
const pixel = localFont({
  src: "./fonts/dotgothic16-latin.woff2",
  weight: "400",
  variable: "--font-pixel",
  preload: false,
});

export const metadata: Metadata = {
  title: "MyReads",
  description: "Personal self-hosted library and reading tracker",
  // Installed-PWA polish on iOS (the manifest covers Android/desktop).
  appleWebApp: { capable: true, title: "MyReads", statusBarStyle: "default" },
  // A private library: kept out of search results even where a link to the
  // sign-in page turns up somewhere (and see app/robots.ts).
  robots: { index: false, follow: false },
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // The signed-in user's saved theme, server-rendered onto <html> so a
  // fresh browser paints the right palette immediately. Signed-out pages
  // fall back to localStorage via the init script below. In automatic mode
  // only the browser knows whether the system is light or dark, so the
  // server sends the pair and the init script picks before first paint.
  //
  // Request-scoped cache: the page rendering inside this layout resolves the
  // same user, and both now share one session decode and one row read.
  //
  // A database that isn't answering doesn't stop the frame: it draws as
  // for a signed-out visitor (the device's own theme), and the error goes
  // on to the page's error boundary (app/error.tsx), which can say so in
  // the app's own look. Anything else still fails here.
  const user = await getCurrentUser().catch((err: unknown) => {
    if (isDatabaseUnavailable(err)) return null;
    throw err;
  });
  // This response's nonce (proxy.ts), which the page's policy lets the
  // pre-paint script below run with.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const prefs = user?.preferences;
  // The reader's own themes (lib/own-themes.ts): their blocks go in the
  // page, and what the pre-paint script needs of them on <html>.
  const ownThemes = prefs?.ownThemes ?? [];
  const ownRefs = ownThemeRefs(ownThemes);
  const setting = parseThemeSetting(user?.theme, ownRefs);

  const themeAttrs =
    setting?.kind === "fixed"
      ? { "data-theme": setting.id }
      : setting?.kind === "auto"
        ? { "data-theme-auto": `${setting.light}:${setting.dark}` }
        : setting
          ? // A theme that changes by itself: the pre-paint script picks
            // the one for now by the device's clock.
            { "data-theme-schedule": serializeThemeSetting(setting) }
          : {};
  const dark =
    setting?.kind === "fixed" &&
    (DARK_THEME_IDS.includes(setting.id) || ownRefs.some((t) => t.id === setting.id && t.mode === "dark"));
  // The Sky background's colours for right now, so the first paint already
  // shows the time of day (components/background-scene.tsx keeps it going).
  const sky =
    prefs?.background === "sky"
      ? skyStyle(skyAt(new Date(), prefs.timeZone || serverTimeZone()))
      : undefined;
  // The light of the time of day on scenes and the reading room, for the
  // first paint (components/daylight.tsx keeps it going).
  const now = new Date();
  const daylight =
    prefs?.timeOfDay === "on" ? daylightAt(now, prefs.timeZone || serverTimeZone()) : null;
  const fixedTheme = setting?.kind === "fixed" ? THEMES.find((t) => t.id === setting.id) ?? null : null;
  // The faces picked for the app's text, headings and long text, as custom
  // properties (lib/fonts.ts); a slot left to the theme has none.
  // The accent that follows the book being read: its two shades, which
  // globals.css picks between by mode (falling back to the season's).
  const bookAccent = user && prefs?.accent === "book" ? await readingBookAccent(user.id) : null;
  const style = {
    ...(daylight ? daylightStyle(daylight) : {}),
    ...(prefs ? fontStyle(prefs) : {}),
    ...(bookAccent ? { "--book-accent-light": bookAccent.light, "--book-accent-dark": bookAccent.dark } : {}),
    // The reader's own accent colour and photo (lib/own-look-style.ts).
    ...(prefs ? ownLookStyle(prefs) : {}),
  };
  const picked = (id: string | undefined) => (id && id !== "theme" ? id : undefined);
  // The picked faces that come in public/fonts: their rules go in the
  // page, and their first files are asked for at once, ahead of the CSS
  // that would find them.
  const fontFiles = prefs ? pickedFontFiles(prefs, ownThemeFonts(ownThemes)) : null;
  for (const href of fontFiles?.preloads ?? []) {
    preload(href, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  }

  return (
    // suppressHydrationWarning: the theme init script mutates data-theme and
    // the theme and dark classes on <html> before React hydrates.
    <html
      lang="en"
      className={cn(
        "font-sans",
        geist.variable,
        literata.variable,
        nunito.variable,
        vt323.variable,
        fraktur.variable,
        playfair.variable,
        architect.variable,
        handwriting.variable,
        notoSans.variable,
        inter.variable,
        jetbrains.variable,
        openSans.variable,
        courierPrime.variable,
        bangers.variable,
        roboto.variable,
        ubuntuSans.variable,
        cabin.variable,
        fraunces.variable,
        hyperlegible.variable,
        pixel.variable,
        PICKABLE_FONT_VARIABLES,
        setting?.kind === "fixed" && THEME_CLASS_PREFIX + setting.id,
        dark && "dark",
      )}
      {...themeAttrs}
      // Text size and fonts (Preferences); see globals.css.
      data-text-size={prefs?.textSize}
      data-body-font={picked(prefs?.bodyFont)}
      data-long-font={picked(prefs?.longTextFont)}
      data-long-serif={prefs && longTextIsSerif(prefs) ? "" : undefined}
      data-typography={prefs?.typography}
      data-own-words={prefs?.ownWords}
      data-writing-paper={prefs?.writingPaper}
      data-heading-font={picked(prefs?.headingFont)}
      // Appearance (Preferences); see globals.css.
      data-motion={prefs?.motion}
      data-page-change={prefs?.pageChange}
      data-tab-change={prefs?.tabChange}
      data-celebration={prefs?.celebration}
      data-covers={prefs?.coverArt}
      data-accent={prefs?.accent}
      // The time of year where the reader is, for the accent that follows
      // it (and its swatch in Preferences).
      data-season={prefs ? seasonIn(new Date(), prefs.timeZone || serverTimeZone()) : undefined}
      data-corners={prefs?.corners}
      data-cards={prefs?.cardStyle}
      data-background={prefs?.background}
      data-background-motion={prefs?.backgroundMotion}
      data-cover-tilt={prefs?.coverTilt}
      data-ribbon={prefs?.progressRibbon}
      data-shelf-wear={prefs?.shelfWear}
      data-dog-ears={prefs?.dogEars}
      data-shelf-wood={prefs?.shelfWood}
      data-gilt-edges={prefs?.giltEdges}
      data-star-finish={prefs?.starFinish}
      data-rating-style={prefs?.ratingStyle}
      data-cover-tone={prefs?.coverTone}
      data-dividers={prefs?.dividers}
      data-row-edges={prefs?.rowEdges}
      data-spacing={prefs?.spacing}
      data-cover-shadows={prefs?.coverShadows}
      data-book-backdrop={prefs?.bookBackdrop}
      data-book-opening={prefs?.bookOpening}
      data-card-glide={prefs?.cardGlide}
      data-rolling-numbers={prefs?.rollingNumbers}
      data-time-light={prefs?.timeOfDay}
      data-daylight={daylight?.phase}
      style={Object.keys(style).length > 0 ? (style as React.CSSProperties) : undefined}
      data-finish-pages={prefs?.finishPages}
      data-spine-fill={prefs?.spineFill}
      data-ink-stats={prefs?.inkStats}
      // The reader's own themes, which the pre-paint script adds to its
      // tables (lib/themes.ts themeInit).
      data-own-themes={ownThemes.length > 0 ? ownThemeRefsAttribute(ownThemes) : undefined}
      // Themes for parts of the app, which the pre-paint script picks from.
      data-theme-parts={
        prefs && Object.keys(prefs.partThemes).length > 0
          ? JSON.stringify(prefs.partThemes)
          : undefined
      }
      // Themes the library wears on a status tab or shelf, which the
      // pre-paint script picks from (lib/shelf-views.ts).
      data-shelf-themes={user ? shelfThemesAttribute(user.shelfViews) : undefined}
      // 3D covers, from the library's View menu.
      data-cover-3d={user?.libraryView.cover3d ? "" : undefined}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-background text-foreground antialiased">
        {/* The reader's own themes' colours, ahead of the first paint. */}
        {ownThemes.length > 0 && (
          <style data-own-themes-css="" dangerouslySetInnerHTML={{ __html: ownThemesCss(ownThemes) }} />
        )}
        {/* Applies the stored theme before first paint to avoid a flash of
            the default theme, and sets the browser's title bar colour to
            match; then this device's text size and spacing (lib/comfort.ts). Must stay ahead of {children}. Browsers hide a nonce
            from the page once it's read, so hydration mustn't compare it. */}
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT + COMFORT_INIT_SCRIPT }}
          suppressHydrationWarning
        />
        {fontFiles?.css && <style data-picked-fonts="" dangerouslySetInnerHTML={{ __html: fontFiles.css }} />}
        <ThemeClock />
        <BackgroundScene
          background={
            (setting?.kind === "fixed" && THEME_SCENES[setting.id]) || (prefs?.background ?? "plain")
          }
          timeZone={prefs?.timeZone ?? ""}
          sky={sky}
        />
        {daylight && (
          <Daylight
            timeZone={prefs?.timeZone ?? ""}
            at={now.getTime()}
            scene={startsOverScene(prefs?.background ?? "plain", fixedTheme)}
          />
        )}
        {/* Rain or snow over the scenes when it's coming down outside. */}
        {prefs?.weather === "on" && prefs.weatherPlace && <WeatherOutside place={prefs.weatherPlace} />}
        {/* Star and book icons that pages repeat, drawn once. */}
        <IconSprite />
        {children}
        {/* Takes the taps behind an open menu, list or dialog
            (globals.css, .outside-shield). */}
        <div className="outside-shield" aria-hidden="true" />
      </body>
    </html>
  );
}
