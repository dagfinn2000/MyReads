import { foldForSearch } from "@/lib/utils";

/**
 * The settings on the Account page, for quick find (Ctrl+K): each with the
 * Preferences section it sits in, the hint under it and a few other words
 * it goes by. Opening one goes to /account?find=<label>, where the Find a
 * setting box (components/settings-finder.tsx) jumps to it on the page.
 *
 * Kept by hand; settings-index.test.ts checks that every setting and
 * section the Preferences form names is here.
 */

export interface SettingEntry {
  label: string;
  /** The Preferences section it's in; null for a section itself, or a
   *  card of its own on the Account page. */
  section: string | null;
  hint?: string;
  aka?: string[];
  /** For one that lives on another page: that page, where quick find
   *  opens it. */
  on?: { page: string; href: string };
}

export const SETTINGS: SettingEntry[] = [
  {
    label: "Style",
    section: null,
    aka: ["presets", "simple", "calm", "standard", "cosy", "everything on", "reset", "touches"],
  },
  { label: "Look", section: null, aka: ["appearance"] },
  {
    label: "Looks",
    section: null,
    hint: "Your whole look in one go: wear one from the gallery or one shared here, save your own, share it.",
    aka: ["gallery", "save my look", "share my look", "skins", "outfits", "look code", "shared here", "community", "friends' looks"],
  },
  {
    label: "History",
    section: null,
    hint: "Every change to your look on this device, to undo, redo or go back to before.",
    aka: ["undo", "redo", "look history", "go back", "revert", "changes"],
  },
  { label: "Motion and sound", section: null },
  { label: "Pages", section: null },
  { label: "Dates and sorting", section: null, aka: ["region", "language"] },
  { label: "Account", section: null, aka: ["profile", "username"] },
  {
    label: "Friends and sharing",
    section: null,
    hint: "Other readers on this server, invite links, and what they can see. On the Friends page.",
    aka: ["friends", "share", "sharing", "privacy", "invite", "what friends can see", "shared shelves"],
    on: { page: "Friends", href: "/friends#sharing" },
  },
  { label: "New books", section: null },
  { label: "Book search", section: null },
  { label: "Reading", section: null },
  { label: "Logging and goals", section: null, aka: ["logging"] },
  { label: "Reading reminders", section: null, aka: ["notifications", "push"] },
  { label: "Monthly email", section: null, aka: ["email", "mail", "newsletter", "summary", "digest"] },
  { label: "Dates and numbers", section: null },
  { label: "Sorting", section: null },
  { label: "Library", section: null },
  { label: "Tabs and search", section: null, aka: ["status tabs", "search"] },
  { label: "Reading statuses", section: null },
  { label: "Book fields", section: null },
  { label: "Moods", section: null },
  { label: "Pick for me", section: null, aka: ["random"] },
  { label: "Lending", section: null, aka: ["loans", "lent", "due date"] },
  { label: "Ratings", section: null },
  { label: "Theme", section: null, aka: ["dark mode", "light mode", "colours", "palette"] },
  {
    label: "Your own themes",
    section: "Theme",
    hint: "Make a theme from four colours, a book’s cover or a photo, share it, or add one someone shared.",
    aka: [
      "theme studio",
      "make a theme",
      "custom theme",
      "create a theme",
      "own theme",
      "colour picker",
      "share a theme",
      "import a theme",
      "theme code",
      "theme file",
      "export themes",
    ],
  },
  { label: "Colours and page", section: null, aka: ["appearance", "colors"] },
  { label: "Covers and books", section: null, aka: ["appearance", "touches"] },
  { label: "Motion", section: null },
  { label: "Sound", section: null },
  { label: "Text", section: null },
  { label: "Your own CSS", section: null, aka: ["custom css", "stylesheet"] },
  { label: "Pages and navigation", section: null },
  { label: "Reading room", section: null },
  {
    label: "Now reading page",
    section: null,
    hint: "Your home page: which cards show, how wide each is and in what order.",
    aka: ["home", "home page", "dashboard", "widgets", "cards", "arrange", "streak", "quote of the day", "friends reading"],
  },
  { label: "Book page", section: null },
  { label: "Stats page", section: null },
  { label: "Saved views", section: null },
  { label: "Format", section: "New books" },
  { label: "Status", section: "New books" },
  { label: "Ownership", section: "New books" },
  {
    label: "Language",
    section: "New books",
    hint: "What a new book is read in, unless the catalogue knows its edition’s.",
    aka: ["languages", "english", "norwegian", "read in", "translation"],
  },
  { label: "Books I add as Read were finished", section: "New books", hint: "Bulk edit’s Set status: Read follows this too." },
  { label: "After adding a book", section: "New books" },
  { label: "Copy subjects from the catalogue as tags", section: "New books" },
  { label: "Step buttons", section: "Logging and goals", hint: "The buttons next to the page box, in the book’s own unit: pages, percent or minutes." },
  { label: "Ebooks: track by", section: "Logging and goals" },
  { label: "Audiobooks: track by", section: "Logging and goals", hint: "Time needs the book’s length and a page count, both on its Edit page." },
  { label: "Pace from", section: "Logging and goals", hint: "Used for pages a day and the finish forecast while you read." },
  { label: "Daily goal", section: "Logging and goals", hint: "A ring on Now reading fills as you read each day. Minutes come from the reading timer.", aka: ["goal"] },
  { label: "Pages a day", section: "Logging and goals" },
  { label: "Minutes a day", section: "Logging and goals" },
  { label: "Time", section: "Reading reminders" },
  { label: "Not on a day I’ve already read", section: "Reading reminders" },
  { label: "Email address", section: "Monthly email", hint: "Only ever used for this email." },
  { label: "Send me the monthly email", section: "Monthly email", aka: ["subscribe", "unsubscribe"] },
  { label: "Not for a month with no reading", section: "Monthly email", aka: ["quiet month"] },
  { label: "See one", section: "Monthly email", aka: ["preview", "send now", "test email"] },
  { label: "Dates", section: "Dates and numbers" },
  { label: "Numbers", section: "Dates and numbers" },
  { label: "Weeks start on", section: "Dates and numbers" },
  { label: "Time zone", section: "Dates and numbers", hint: "Decides which day your reading counts on.", aka: ["timezone"] },
  { label: "Ignore “The”, “A” and “An” when sorting titles", section: "Sorting" },
  { label: "Authors", section: "Sorting" },
  { label: "Alphabet", section: "Sorting", hint: "Where letters like Æ, Ø, Å and Ö sort." },
  { label: "Status tabs to show", section: "Tabs and search" },
  { label: "Only books I have", section: "Pick for me" },
  { label: "Only the next book in a series", section: "Pick for me" },
  { label: "Lend books for", section: "Lending", hint: "Fills in the date a lent book is due back, also when a friend asked to borrow it." },
  { label: "Remind me when a lent book is overdue", section: "Lending" },
  { label: "Rate books with", section: "Ratings", aka: ["stars", "rating style"] },
  { label: "Rate the plot, characters and writing too", section: "Ratings" },
  { label: "Accent colour", section: "Colours and page", aka: ["highlight colour", "color", "season", "seasonal colour", "cover colour", "book colour", "own colour", "any colour", "custom colour", "hex"] },
  { label: "Your colour", section: "Colours and page", hint: "Any colour as the accent, made a little lighter or darker where it needs to be to stay readable.", aka: ["own accent", "custom colour", "hex", "colour picker"] },
  { label: "Background", section: "Colours and page", aka: ["texture", "wallpaper", "photo", "picture"] },
  { label: "Your photo", section: "Colours and page", hint: "A photo of yours behind every page, softened and veiled so the words stay easy to read.", aka: ["wallpaper", "own photo", "picture", "blur", "veil"] },
  { label: "Cover colours", section: "Covers and books", hint: "Softened, a shelf full of covers is calmer to look at. A cover comes back to its full colours under the pointer, and on the book’s own page.", aka: ["muted covers", "soft colours", "desaturate", "calm covers"] },
  { label: "Books without a cover", section: "Covers and books" },
  { label: "Reading progress on covers", section: "Covers and books", hint: "A ribbon hangs from the top of a book you’re reading, down to how far you’ve got.", aka: ["ribbon", "bookmark"] },
  { label: "Reading progress on spines", section: "Covers and books", hint: "In the library’s Spines view, a book you’re reading is in full colour only as far up as you’ve read, and fills up to there as the shelf opens.", aka: ["spine fill"] },
  { label: "Up next on Now reading", section: "Covers and books", hint: "A pile restacks itself when you put your list in another order." },
  { label: "Bookcases", section: "Covers and books", hint: "Oak, walnut, mahogany or painted white shelves for the Shelf and Spines views and a year’s shelf.", aka: ["wood", "wooden shelves", "shelf colour"] },
  { label: "Shelf wear", section: "Covers and books", hint: "Books untouched for a year or more gather a little dust, and ones read again and again, or rated 4½ stars or more, look well worn." },
  { label: "Dog-eared corners", section: "Covers and books", hint: "A book you stopped reading has its top corner folded down, to keep your place for another go. The page you stopped at shows under the pointer." },
  { label: "Gilt edges", section: "Covers and books", hint: "A book you gave five stars has its top and fore-edge in gold leaf, like a fine edition.", aka: ["gold edges", "gilded", "favourites", "five stars"] },
  { label: "Rating stars", section: "Covers and books", hint: "Stars in gold leaf with a deeper gold edge, which catch the light when you rate a book.", aka: ["gold stars", "gilt stars", "star colour"] },
  { label: "Bookplate", section: "Covers and books", hint: "An “Ex libris” plate under the cover of a printed book you own, with your name and its number in your library, counting in the order you added them.", aka: ["ex libris"] },
  { label: "Wax seal", section: "Covers and books", hint: "A book you’ve finished has a wax seal on its reading card, with the year you finished it.", aka: ["seal", "stamp", "finished"] },
  { label: "Shadows under covers", section: "Covers and books", hint: "A thin, even shadow under every cover, which lifts a little when the pointer is on one you can open.", aka: ["cover shadow"] },
  { label: "Spacing", section: "Colours and page", hint: "On a book’s page and on Stats: more room between the cards, and the same steady space from one to the next." },
  { label: "Dividers", section: "Colours and page", hint: "Between the sections of a card and of this page, and before a book’s cards and Stats’ cards." },
  { label: "Rows that scroll sideways", section: "Colours and page", hint: "A series’ books, More like this, Up next’s covers, and the reading calendar on a phone.", aka: ["fade edges", "scrolling rows", "soft edges"] },
  { label: "Corners", section: "Colours and page", hint: "Most themes are rounded; a few, like Terminal and Mondrian, are square." },
  { label: "Cards", section: "Colours and page", hint: "Frosted lets the background show through, softly blurred." },
  { label: "Light through the day", section: "Colours and page", hint: "Rain, snow, stars, aurora, ripples, the scene themes and the reading room warm up around sunrise and sunset and dim at night, by the clock where you are. Sky has its own.", aka: ["time of day", "daylight"] },
  { label: "Behind a book’s page", section: "Colours and page", hint: "A soft wash of the cover’s colours behind the top of a book’s page, or the whole page in its cover’s colours.", aka: ["cover colours", "book colours", "book page theme", "backdrop", "wash"] },
  { label: "Animations", section: "Motion", hint: "Always off when your device asks for reduced motion.", aka: ["motion", "reduce motion"] },
  { label: "Moving between pages", section: "Motion", hint: "Going to another page from the top bar.", aka: ["page turn"] },
  { label: "Switching tabs", section: "Motion", hint: "The library’s status tabs, shelves and saved views, the periods on Stats and the two ways to add a book." },
  { label: "Sorting and filtering", section: "Motion", hint: "The library’s books when you sort, filter or search it, and the quotes when you shuffle them." },
  { label: "Logging pages", section: "Motion", hint: "Page counts, percentages and the daily goal’s count as they change, and the progress bar." },
  { label: "Reading timer", section: "Motion", hint: "What shows the timer is running, beside the time read." },
  { label: "Opening a book", section: "Motion", hint: "Tapping a book’s cover in the library, a series or anywhere else covers show.", aka: ["book opening"] },
  { label: "Celebrations", section: "Motion", hint: "When you finish a book or reach a goal.", aka: ["confetti"] },
  { label: "Finishing a book", section: "Motion", hint: "As well as the celebration, a few loose pages can come away from the book and flutter down." },
  { label: "Moving backgrounds", section: "Motion", hint: "Falling rain and snow, twinkling stars, drifting aurora and ripples, and the forest themes’ fireflies and leaves." },
  { label: "Covers follow the pointer", section: "Motion", hint: "Covers in the library and on a book’s page tilt toward the pointer and catch the light. With a mouse or trackpad." },
  { label: "Sounds", section: "Sound", hint: "Soft sounds when you log pages, put a book on a shelf, finish a book, reach your daily goal, add a book or rate one. Only for what you do, never on their own.", aka: ["audio", "sound effects"] },
  { label: "Volume", section: "Sound" },
  { label: "Which sounds", section: "Sound" },
  { label: "Text size", section: "Text", hint: "On every device, unless one has its own reading comfort below.", aka: ["font size", "bigger text", "zoom"] },
  { label: "Reading comfort", section: "Text", hint: "Text size and the room between lines and letters, for this device only.", aka: ["line spacing", "letter spacing", "line height", "large print", "font size", "bigger text", "this device", "spacing"] },
  { label: "Font", section: "Text", hint: "Everything, unless Headings or Long text below picks a face of its own. Some themes have a face of their own, like Terminal’s; a face picked here wins.", aka: ["typeface"] },
  { label: "Headings", section: "Text", hint: "Page titles, book titles and card titles." },
  { label: "Long text", section: "Text", hint: "Descriptions, reviews, quotes and notes." },
  { label: "Book typography", section: "Text", hint: "A drop cap opening each book’s description and an ornament closing it, quotes hung on a large quote mark, and old-style numbers where the font has them. Illuminated paints the drop cap in gold, like a manuscript’s." },
  { label: "Your own words", section: "Text", hint: "Your reviews and notes, the notes on a read and why a quote stuck, and the boxes you write them in. Quotes and descriptions stay printed.", aka: ["handwriting", "pencil", "ink", "handwritten notes"] },
  { label: "Writing boxes", section: "Text", hint: "Where you write a review, a note or a quote.", aka: ["lined paper", "ruled lines", "notebook lines"] },
  { label: "Start page", section: "Pages and navigation", hint: "Where the app opens, and where the logo goes.", aka: ["home page", "first page"] },
  { label: "Library opens on", section: "Pages and navigation" },
  { label: "Keyboard shortcuts", section: "Pages and navigation", hint: "Change any key, or turn one off, in the list they open.", aka: ["hotkeys", "keys", "key bindings", "rebind", "custom shortcuts"] },
  { label: "The reading room", section: "Reading room", aka: ["room", "house"] },
  { label: "Show my avatar in the room", section: "Reading room" },
  { label: "Light a candle while the reading timer runs", section: "Reading room" },
  { label: "Long descriptions", section: "Book page" },
  { label: "Shelves card", section: "Book page", hint: "What the Shelves card lists on a book." },
  { label: "Show these cards", section: "Stats page" },
  { label: "Calendar shading", section: "Stats page", hint: "Pages a day for each shade of the reading calendar. Its Time view goes by minutes instead (15, 30 and 60 on Standard)." },
  { label: "Big numbers", section: "Stats page", hint: "The big numbers write themselves in as they come into view, like ink from a pen. Not when animations are off." },
  { label: "Stats open on", section: "Stats page", hint: "The buttons on the Stats page switch it any time." },
  { label: "Genres and Formats count", section: "Stats page" },
  { label: "Pages read means", section: "Stats page", hint: "Books you finish without logging still add their page count." },
  { label: "Books I stop reading", section: "Stats page" },
  { label: "Audiobooks", section: "Stats page" },
  { label: "Change password", section: null, aka: ["password"] },
  { label: "Signing in", section: null, aka: ["login", "log in", "security"] },
  {
    label: "Passkeys",
    section: "Signing in",
    aka: ["passkey", "face id", "touch id", "fingerprint", "windows hello", "webauthn"],
  },
  {
    label: "Single sign-on",
    section: "Signing in",
    hint: "Only when the server has it set up.",
    aka: ["sso", "oidc", "openid", "authentik", "authelia", "keycloak", "pocket id", "link"],
  },
  {
    label: "Password reset by email",
    section: "Signing in",
    hint: "Only when the server can send email.",
    aka: ["forgot password", "forgotten password", "recovery", "reset", "email"],
  },
  {
    label: "Sign out everywhere else",
    section: "Signing in",
    aka: ["sign out", "log out", "sessions", "other devices", "lost phone"],
  },
  {
    label: "API keys",
    section: null,
    hint: "For Homepage, Home Assistant and your own scripts.",
    aka: ["api", "token", "homepage", "home assistant", "dashboard", "widget", "integration", "script"],
  },
  {
    label: "Backup",
    section: null,
    aka: ["export", "download", "restore", "zip", "import", "goodreads", "storygraph", "csv"],
  },
  { label: "Delete account", section: null },
];

/** Where a setting opens. */
export function settingHref(entry: Pick<SettingEntry, "label" | "on">): string {
  return entry.on?.href ?? `/account?find=${encodeURIComponent(entry.label)}`;
}

/** The query with its plurals made singular too, so "fonts" finds
 *  "Font": the two to try, or one when nothing changes. */
export function queryForms(q: string): string[] {
  const singular = q.replace(/(\p{L}{3,}?)(?:es|s)\b/gu, (word, stem: string) =>
    /(ss|us|is)$/i.test(word) ? word : word.endsWith("es") && !/(ch|sh|x|z)es$/i.test(word) ? `${stem}e` : stem,
  );
  return singular === q ? [q] : [q, singular];
}

/** The settings that answer the query, best first: its name over the
 *  words it goes by, over its hint. */
export function matchSettings(
  q: string,
  limit: number,
  match: (name: string, q: string) => number,
): SettingEntry[] {
  if (!foldForSearch(q).trim()) return [];
  const forms = queryForms(q);
  const score = (name: string) => Math.max(...forms.map((f) => match(name, f)));
  return SETTINGS.map((s) => ({
    s,
    score: Math.max(
      score(s.label) * 3,
      ...(s.aka ?? []).map((a) => score(a) * 2),
      s.hint ? score(s.hint) * 0.5 : 0,
    ),
  }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.s);
}
