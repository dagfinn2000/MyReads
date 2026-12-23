# Developing MyReads

How to run MyReads from source, run the tests, and find your way around the
code. To just use the app, follow the install steps in the
[README](../README.md) instead.

- [Run it locally](#run-it-locally)
- [Scripts](#scripts)
- [Tests](#tests)
- [Changing the database](#changing-the-database)
- [Keeping the docs current](#keeping-the-docs-current)
- [Publishing a release](#publishing-a-release)
- [Tech stack](#tech-stack)
- [Project layout](#project-layout)
- [Design decisions](#design-decisions)

## Run it locally

You need Node 22.13 or newer and a Postgres database. Older 22.x releases
can run the app, but the linter and test runner don't support them. The
compose `db` service works fine for the database.

```bash
cp .env.example .env       # set POSTGRES_PASSWORD and AUTH_SECRET
# Start only the database, reachable on localhost:5432. The dev override
# file publishes the port; the main compose file keeps Postgres private.
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d db
npm install
npm run db:generate        # make the database client from the schema
npm run db:migrate         # create the tables (uses DATABASE_URL from .env)
npm run dev                # http://localhost:3000
```

Outside Docker the app reads `DATABASE_URL` from `.env`. Make sure its
password matches `POSTGRES_PASSWORD`. Every setting is described in
[.env.example](../.env.example).

Run `npm run db:generate` again whenever `prisma/schema.prisma` changes,
for example after a `git pull`. Without it the app stops with "Cannot
find module '.prisma/client/default'".

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` | Generate the Prisma client and make a production build |
| `npm run lint` | Run ESLint |
| `npm test` | Unit tests (no database needed); `npm run test:watch` runs them again as you type |
| `npm run test:db:docker` | Database tests against a throwaway Postgres container |
| `npm run test:db` | Database tests against the database in `DATABASE_URL`. Give it one of its own, with `npm run db:migrate` run on it first: the tests write to it |
| `npm run db:generate` | Make the database client from `prisma/schema.prisma` |
| `npm run db:migrate` | Apply database migrations |
| `npm run db:studio` | Browse the database in Prisma Studio |
| `npm run db:prune` | Delete expired search-cache rows (also runs on every container start) |
| `npm run covers:prune` | Report cover files no book uses; add `-- --yes` to delete them |
| `npm run myreads -- users` | The server's own command: `users`, `reset-password <name>`, `setup-code` or `version` |
| `npm run perf` | Time page loads and taps on an emulated slow phone ([PERFORMANCE.md](PERFORMANCE.md)) |

## Tests

- **`npm test`** runs the unit tests. They need no database and cover the
  logic that is easy to break without noticing: ISBNs, reading pace and
  streaks, which day a date falls on in each time zone, sorting, goals and
  challenges, own statuses and fields, themes, lending, the reading room
  and the avatar, the encryption of reading reminders, and the limits and
  guards on uploads, backups and cover downloads.
- **`npm run test:db:docker`** starts a throwaway `postgres:16-alpine`
  container, runs the database tests and removes it. They cover what
  depends on real queries: backup and restore, the nightly backups, the
  reading log and timer, Kindle import, library search and filters, bulk
  edit, saving preferences, and the checks that stop one user from
  touching another user's books.

The database tests use a real Postgres because a stand-in would get its
behaviour wrong in exactly the places that matter, and because restore is
the one feature whose failure loses data you can't get back.

CI ([.github/workflows/ci.yml](../.github/workflows/ci.yml)) runs on every
pull request and every push to `main`. One job runs lint, the type check,
both test suites and a production build. A second builds the Docker image,
starts it with Docker Compose, and checks that the sign-in page answers,
the app reaches its database as a plain role, and both containers are
locked down. The image build leaves out Next's type
check, since the first job has done it; build it with
`--build-arg MYREADS_SKIP_TYPE_CHECK=0` to check there too.

Security checks run beside it
([security.yml](../.github/workflows/security.yml)): CodeQL, `npm audit`
of what ships, and a look at the packages a pull request adds. They run
every Monday too, so a new advisory is noticed when nothing changes.

The ready-made image ([.github/workflows/image.yml](../.github/workflows/image.yml))
is built on a runner of each kind, `linux/amd64` and `linux/arm64`, and
published at `ghcr.io/dagfinn2000/myreads`: as `edge` and `sha-<commit>`
on every push to `main`, and with the version (`3.1.0`, `3.1`, `3`,
`latest`) by the Release workflow. A pull request that changes the
Dockerfile, the packages or the database schema builds both kinds without
publishing.

## Changing the database

1. Change [prisma/schema.prisma](../prisma/schema.prisma).
2. Add a migration that makes the same change: a new folder in
   `prisma/migrations`, named like the others (date and time, then what
   it does), with a `migration.sql` inside.
3. Check that the two agree. Set `SHADOW_DATABASE_URL` to an empty
   database that Prisma may wipe, then run

   ```bash
   npx prisma migrate diff --from-migrations prisma/migrations \
     --to-schema prisma/schema.prisma --script
   ```

   It should print an empty migration. Anything else is what your
   migration still misses.
4. Run `npm run db:generate` and `npm run db:migrate`.

`0_baseline` and `1_search_trigram` are the 3.0 baseline: the 38
migrations of 2.x squashed into one, which makes the database 2.5 left.
Never edit them; a change goes in a new folder after them. On a database
that 2.5 made, [scripts/upgrade-database.mjs](../scripts/upgrade-database.mjs)
records the baseline as applied instead of running it, so use `npm run
db:migrate` (which runs that first) rather than `npx prisma migrate
deploy`, which would try to make tables that already exist. CI checks the
upgrade with [scripts/check-upgrade-from-2.sh](../scripts/check-upgrade-from-2.sh):
a database built by 2.5's own migrations, then upgraded, must match a new
one exactly. Run it yourself with a Postgres server's address, for example
`scripts/check-upgrade-from-2.sh postgresql://myreads:myreads@localhost:5432`
(it makes and drops two scratch databases there).

A new setting usually needs no migration: settings are JSON (see
[Design decisions](#design-decisions)).

## Keeping the docs current

Each doc has one reader in mind:

| Doc | For | Update it when |
| --- | --- | --- |
| [The docs index](README.md) | Someone looking for the right page | A doc is added, or changes what it covers |
| [README](../README.md) | Someone deciding whether to install MyReads | Its short overview no longer fits |
| [FEATURES.md](FEATURES.md) | Someone using the app | A change adds or changes something a reader can see |
| [WHATS-NEW-3.0.md](WHATS-NEW-3.0.md) | Someone coming from 2.x | Something it shows looks or works differently, or a release brings something big (it's a tour, not a list: every feature goes in FEATURES.md) |
| [THEMES.md](THEMES.md) | Someone choosing a theme | A theme is added, changed or retired |
| [SELF-HOSTING.md](SELF-HOSTING.md) | Whoever runs the server | A setting, the install or the Docker setup changes |
| [UPGRADING.md](UPGRADING.md) | Whoever updates a server | A release needs something done first, or changes a default: add a row to its table |
| [BACKUP-FORMAT.md](BACKUP-FORMAT.md) | Someone reading or writing a backup with a tool | A field is added to `library.json` (and to [backup-format.ts](../src/lib/backup-format.ts)'s versions when one is removed or changes meaning) |
| [API.md](API.md) | Someone calling the server from a script | A stable address changes, or one becomes stable |
| [SECURITY-MODEL.md](SECURITY-MODEL.md) | Whoever runs a server, and anyone changing the code | A rule the code keeps, a limit, or a risk it accepts changes |
| [PRIVACY.md](PRIVACY.md) | The people who use a server | Something new is stored, sent elsewhere or shown to someone else |
| [SECURITY.md](../SECURITY.md) | Someone who found a security problem | How to report one, or which versions get fixes, changes |
| DEVELOPMENT.md (this page) | Someone changing the code | How the code works changes |
| [PERFORMANCE.md](PERFORMANCE.md) | Someone making the app faster | Speed is measured again, or a speed rule is added |

Write for someone new: short sentences, and where to find a setting in
the app, group first (Motion and sound > Motion). Screenshots
live in `docs/`, next to FEATURES.md. A new setting in `.env` goes in
[.env.example](../.env.example), in `docker-compose.yml`'s `environment`
(or the app never sees it), and in SELF-HOSTING.md.

## Publishing a release

1. Set the new `version` in `package.json` and `package-lock.json`, and
   in the examples that name an exact version in `.env.example`,
   `docker-compose.yml` and SELF-HOSTING.md.
2. Write the notes from what changed since the last tag (for example
   `git log v3.2.0..main`): "Before you update" first, for anything a
   reader has to know or do (it goes in [UPGRADING.md](UPGRADING.md)
   too), then New, and under Fixed only bugs that the
   last release had.
3. Publish it from the Releases page on GitHub, or run the Release
   workflow ([release.yml](../.github/workflows/release.yml)) with the
   tag, a title and the notes. The workflow checks that `package.json`
   has the same version and that CI passed for the commit (wait for it
   after a merge), builds and publishes the Docker image for that
   version, then tags the commit and publishes the release.
   Its form in the Actions tab takes one line only, so send multi-line
   notes from the command line:

   ```bash
   gh workflow run release.yml -f tag=v3.2.0 -f title="v3.2.0: …" -f notes="$(cat notes.md)"
   ```

## Tech stack

- [Next.js 16](https://nextjs.org/) (App Router, TypeScript), built as a
  standalone server for a small Docker image
- [PostgreSQL](https://www.postgresql.org/) with [Prisma](https://www.prisma.io/) 7,
  which talks to the database through the `pg` driver
  ([prisma.ts](../src/lib/prisma.ts)). The `prisma` command-line tool gets
  `DATABASE_URL` from [prisma.config.ts](../prisma.config.ts), which reads
  `.env` when there is one.
- [Auth.js v5](https://authjs.dev/): username and password, single
  sign-on, JWT sessions, passwords hashed with bcrypt. Passkeys are our
  own code on `node:crypto` ([webauthn.ts](../src/lib/webauthn.ts))
- [Tailwind CSS v4](https://tailwindcss.com/) and [shadcn/ui](https://ui.shadcn.com/)
- [Zod](https://zod.dev/) for validation and [Vitest](https://vitest.dev/) for tests
- [Nodemailer](https://nodemailer.com/) to send the monthly
  email and password resets

## Project layout

```
src/
├─ app/
│  ├─ (auth)/          login, register, and the pages emailed links open
│  ├─ (app)/           pages behind login: books (the library, with new,
│  │                   import, check, tidy, deleted and each book's own
│  │                   page), reading (Now reading, and plan), quotes (and
│  │                   words), series, authors, stats (with bingo and
│  │                   year/[year]), room (the reading room), friends,
│  │                   account
│  ├─ offline/         what shows for a page that isn't saved
│  └─ api/             what is called directly: by the browser (sign-in,
│                      catalogue search, covers, backups, downloads,
│                      offline logs), and by scripts and calendar apps
│                      (v1, calendar, health)
├─ components/         UI components; shadcn/ui primitives are in
│                      components/ui, and the reading room's files are
│                      listed below
├─ lib/                one file per feature or rule, named after it
│  │                   (goals.ts, loans.ts, series.ts, statuses.ts and so
│  │                   on), with its tests beside it: name.test.ts, and
│  │                   name.db.test.ts when it needs a database
│  ├─ actions/         server actions for every change, each checking that
│  │                   the data belongs to the signed-in user
│  ├─ metadata/        Open Library, Google Books and nb.no clients, plus
│  │                   the database cache
│  ├─ prisma.ts        the database client
│  ├─ preferences.ts   the Account page's settings and their defaults
│  ├─ validation.ts    Zod schemas shared by actions and API routes
│  ├─ dates.ts         which calendar day a date falls on, by time zone
│  ├─ enums.ts         the database's enums, safe to import in the browser
│  ├─ net-guard.ts     stops the server fetching private addresses
│  ├─ guarded-fetch.ts every fetch of another server, through the guard
│  └─ server-jobs.ts   the server's own timer, for nightly backups,
│                      reading reminders and the monthly email
├─ auth.config.ts      Auth.js config that is safe to run in proxy.ts
├─ auth.ts             full Auth.js config (credentials, Prisma, bcrypt)
├─ instrumentation.ts  starts the server's own jobs when it starts
└─ proxy.ts            sends signed-out visitors to the login page and
                       gives every page its Content-Security-Policy
                       (Next 16's new name for middleware.ts)
```

The reading room's files:

| File | What it does |
| --- | --- |
| [lib/room.ts](../src/lib/room.ts) | The layout: spine sizes, shelves, floors, and where furniture goes |
| [lib/room-styles.ts](../src/lib/room-styles.ts) | Everything Decorate offers, and its colours |
| [reading-room.tsx](../src/components/reading-room.tsx) | The Room page's picture of the house |
| [lib/cover-colours.ts](../src/lib/cover-colours.ts) | Each cover's main colour, read in the browser, for the spines here and in the library's Spines view |
| [room-art.tsx](../src/components/room-art.tsx) | The pixel art: bookcases and furniture as rows of rectangles |
| [reading-room.css](../src/components/reading-room.css) | The paints, by day and by night |
| [room-shells.ts](../src/components/room-shells.ts) | Each house style's roof, walls, floors and garden ground |
| `room-*.ts` | One part each: [fireside](../src/components/room-fireside.ts), [bookcases](../src/components/room-bookcases.ts), [pictures](../src/components/room-pictures.ts), [windows](../src/components/room-windows.ts), [doors](../src/components/room-doors.ts), [garden](../src/components/room-garden.ts), [seasons](../src/components/room-seasons.ts), [holidays](../src/components/room-holidays.ts) |
| [room-rooms.tsx](../src/components/room-rooms.tsx), [room-extras.tsx](../src/components/room-extras.tsx) | The added rooms' furniture, and the furniture catalogue |
| [room-view.tsx](../src/components/room-view.tsx), [room-interior.tsx](../src/components/room-interior.tsx) | The Decorate panel |
| [avatar-art.ts](../src/components/avatar-art.ts), [room-avatar.tsx](../src/components/room-avatar.tsx), [avatar-maker.tsx](../src/components/avatar-maker.tsx) | The avatar: drawing it, walking it about, and its maker |

## Design decisions

The choices behind the code, and the traps they avoid, grouped by part.

- [Data and settings](#data-and-settings)
- [Security](#security)
- [Themes](#themes)
- [Fonts](#fonts)
- [Motion and speed](#motion-and-speed)
- [The reading room](#the-reading-room)
- [Jobs the server runs](#jobs-the-server-runs)
- [Offline](#offline)

### Data and settings

How books, settings and dates are stored.

- **Reading data lives on the Book row.** Each book belongs to one user, so
  a separate "reading entry" table would add nothing. The Book row holds the
  latest read; earlier reads are archived in the `Read` table, and
  `timesRead` is worked out from both.
- **Ratings are stored as whole numbers from 1 to 10**, in half stars. `7`
  shows as 3.5 stars, or as 7/10 for someone who rates out of 10. Changing
  the rating style only changes how ratings look and are entered, never the
  stored numbers.
- **Settings are one JSON value per account.** Preferences live in
  `User.preferences`, the library's look in `User.libraryView` and the
  looks of status tabs and shelves that have their own in
  `User.shelfViews`. Each is read through a parse function
  (`parsePreferences`, `parseLibraryView`, `parseShelfViews`)
  that fills in a default for anything missing or wrong. Adding a setting
  means adding it there; older rows just get the default. Saves merge the
  changed keys in SQL, so two quick changes can't undo each other.
- **Settings come in groups on the Account page.** `preferences-form.tsx`
  puts each section in one of the groups that `settings-shell.tsx` shows
  one at a time. Hidden groups stay on the page, so Find a setting still
  finds their settings. A new section goes in the group a reader would
  look in, and in `settings-index.ts` for quick find. A new touch,
  animation or sound also belongs in each style in
  [style-presets.ts](../src/lib/style-presets.ts); its tests check that
  the styles stay apart and that Standard is how MyReads comes.
- **Own statuses and fields sit on top of the built-in ones.** A book's
  `status` is always one of the four built-in statuses, and `statusKey`
  names the reader's own status built on it, if any, so stats, goals and
  every query keep counting by the four
  ([statuses.ts](../src/lib/statuses.ts)). Own fields are defined in
  the settings and a book's values are one JSON column, `Book.fields`,
  checked against the fields as they stand
  ([book-fields.ts](../src/lib/book-fields.ts)). Their text and choices
  are copied into `fieldSearchText` so the library search finds them.
- **Typed dates and moments are read differently.** A date typed into a date
  field is stored as midnight UTC and means that day everywhere. Anything
  else, like "finished today" or a reading-log entry, is a moment, and
  counts on the day it was in the reader's time zone. `calendarDay` in
  [dates.ts](../src/lib/dates.ts) applies the rule. The time zone is taken
  from the browser on the first visit and can be changed in settings.
- **Catalogue lookups are cached** in the `MetadataCache` table for a week,
  keyed by source and query. If a source is down, the last good answer is
  used, so a flaky Open Library doesn't break lookups that worked before;
  a daily job deletes answers a month old, and starting the container
  deletes every expired one.
- **Cover images are stored locally.** After a save, the cover is downloaded
  to `COVERS_DIR` in the background (with `after()`, so saving never waits
  for it) and the book is pointed at `/api/covers/<id>-<hash>.<ext>`. The
  hash in the name means a changed cover gets a new URL, so browsers can
  cache covers forever. Downloads take turns (four at once, two for one
  reader, [cover-localize.ts](../src/lib/cover-localize.ts)); Open
  Library's covers get one retry, and any other host that took longer
  than 15 seconds isn't asked again for ten minutes. If the download
  fails, the book keeps the remote URL. A cover file is deleted only when
  no book uses it any more.
- **Every fetch of another server goes through
  [guarded-fetch.ts](../src/lib/guarded-fetch.ts)**: each redirect is
  checked by the network guard, one deadline covers the whole fetch, and
  a catalogue's answer is read up to 2 MB. Every picture the server opens
  with sharp is held to 32 megapixels (`PICTURE_LIMITS` in
  [picture-size.ts](../src/lib/picture-size.ts)); open new ones the same
  way.
- **Changes go through server actions** that check ownership, and pages
  are server components that query Prisma directly. API routes are used
  only where the browser has to call the server itself: sign-in and
  registration, metadata search, the "Do I own this?" check, cover upload
  and serving, backup download and restore, and the reminders' service
  worker passing on a browser's new push address. The ones scripts may
  rely on are listed in [API.md](API.md), and keep working through 3.x;
  the rest can change in any release.
- **Migrations run when the container starts** (`prisma migrate deploy` in
  [docker-entrypoint.sh](../docker-entrypoint.sh), after
  `scripts/upgrade-database.mjs` has recognised a 2.5 database). The first
  start creates the tables, later starts apply anything new, and an
  up-to-date database is left alone.
- **The server can't change the tables.** In Docker it then connects as a
  plain role ([app-database-role.mjs](../scripts/app-database-role.mjs))
  that can only read and change rows, so code that runs in a request must
  never need `CREATE`, `ALTER` or `TRUNCATE`. The container's file system
  is read-only too: write only to the volumes, `/tmp` and Next's cache.

### Security

[SECURITY-MODEL.md](SECURITY-MODEL.md#rules-the-code-keeps) lists every
rule the code keeps and the file that keeps it. Read it before changing
anything a visitor can reach. The ones that catch new code most often:

- **A list with a limit counts under a lock.** Count and add inside
  `lockList` ([list-lock.ts](../src/lib/list-lock.ts)), or a burst of
  requests gets past the limit.
- **An uploaded photo belongs to whoever uploaded it.** Anything that
  copies a book for another reader copies its photo with `coverForCopy`
  ([cover-uploads.ts](../src/lib/cover-uploads.ts)).
- **A new way in ends with the password.** Anything that keeps working
  without a session (a key, a link, a device) is taken away in
  [secure-account.ts](../src/lib/secure-account.ts) when the password
  changes, and in `scripts/myreads.mjs`, which does the same for a reset.
- **Pages run only the scripts the server marked.** Every page is sent with
  a Content-Security-Policy ([csp.ts](../src/lib/csp.ts)) that lets scripts
  run from the app's own files and from inline scripts carrying that
  response's nonce, which [proxy.ts](../src/proxy.ts) makes fresh for each
  one. Next marks its own scripts; an inline `<script>` of ours needs
  `nonce={(await headers()).get("x-nonce")}`, as the theme's pre-paint script
  in the root layout has. `eval` and `onclick="…"`-style handlers don't run.
  A request to another site from the browser needs its address in
  `connect-src` (Open-Meteo is there for the weather). Pictures may come
  from anywhere, for covers; styles and fonts only from this site. Your own
  CSS goes through `keepOnServer` (lib/own-css.ts), which takes out every
  address that leaves the server and every `@import`.

### Themes

How a theme is made. [THEMES.md](THEMES.md) lists them all.

- **Appearance settings are attributes on `<html>`.** The root layout
  writes the theme, accent, fonts, corners, card style, background, cover
  style, book page backdrop and animation setting as `data-*` attributes,
  and
  [globals.css](../src/app/globals.css) does the rest, so server and client
  components never pass them down. The settings form sets the attribute at once
  as well as saving, so a change shows without waiting for the server.
- **A colour theme is one CSS block and one line.** Each theme is a
  `[data-theme="…"]` block of colours in
  [globals.css](../src/app/globals.css) and an entry in `THEMES` in
  [themes.ts](../src/lib/themes.ts). The entry's swatch repeats the
  block's background and accent, as it also colours the browser's title
  bar, and a test fails if the two files disagree. Dark themes get the
  `dark` class too, so textures, the reading room at night and Tailwind's
  `dark:` colours follow with nothing else to change. Themes of our own
  (not the ones ported from other apps) must reach 11:1 contrast for text
  on the page and at least 4.5:1 for muted text, buttons, the accent on
  the page and the danger colour on cards, and the same test checks it.
  Every entry names its kind in `category`, one of `THEME_CATEGORIES`,
  which are the palette menu's headings (light themes before dark under
  each), and can carry a short `note` the menu shows when you point at
  it. An entry with a `silly` line joins the Silly set: it goes last in
  `THEMES`, in the Silly category, under its own heading at the foot of
  the menu. Keep as many dark themes as light (Silly aside); a test
  counts them.
- **A theme can bring more than colours.** In its block, `--radius` gives
  it corners of its own and `--heading-font` a heading face (Corners and
  Headings in settings only override them when set to something other
  than "As the theme has them"), and `--page-gradient` with `--page-size`
  puts a picture behind the page. Such a theme also needs
  `ownBackground: true` in `THEMES` (a test checks the two agree): its
  picture then shows instead of the reader's Background, through
  `data-own-background` on `<html>`, which the pre-paint script sets. The
  "Beyond colour" part of globals.css has the rest: a top bar in the theme's own
  colours, outlined cards with hard shadows, a font for the whole page.
  Give such a theme a `pattern` in `THEMES` too, so its swatch shows it.
  Before adding one, check it doesn't look like a theme we already have:
  the hues are nearly all taken, so a new theme should differ in kind,
  not shade.
- **A theme is retired, never just deleted.** Take out its block and
  entry, and add a migration that moves saved choices of it to a theme of
  the same mode, in `User.theme` and in the `partThemes` preference, as
  `20261209153000_update_old_settings` does. Add it to the table in
  [THEMES.md](THEMES.md#retired-themes). A device's own choice, kept only
  in its browser, falls back to the account's theme.
- **Forty themes restyle everything.** The ones marked **Whole app** in
  [THEMES.md](THEMES.md) start from a colour block like any theme, and
  [restyles.css](../src/app/restyles.css) reshapes the app for them, one
  section per theme.
  - **Twins share a section.** A theme's other side shares its section
    (Graphite with Porcelain, Terminal Light with Terminal, Whiteprint
    with Blueprint, Newsprint Dark and Notebook Dark with theirs): every
    selector names both themes, and each colour the section would
    hard-code is a custom property set on both themes' `:root`, with the
    twin's own values in a block of its own after it. A test fails if a
    twin misses a selector its original has.
  - **What the rules aim at.** shadcn's `data-slot` attributes, and
    buttons by `data-size` and `data-variant`. A button inside a Radix
    trigger (`asChild`) wears the trigger's `data-slot`
    (`dialog-trigger`, `popover-trigger`) instead of "button". The rules
    aren't in a layer, so they beat Tailwind's utilities without
    `!important`, which also means each theme sets its own hover and
    pressed states. Generated text such as window titles uses
    `content: "…" / ""` so screen readers skip it.
  - **Keep keyboard focus visible.** Every theme gets a 2px ring in its
    `--primary` on whatever the keyboard is on (the "Keyboard focus"
    part of globals.css). A theme may draw focus its own way, but then
    in the same rule as its `outline: none`, and the change must stand
    out from the page at 3:1. A theme's rule for cards or fields that
    sets `box-shadow` can outrank the theme's own focus rule: check a
    card, a field and a top bar link with Tab, not just the mouse. A
    test fails on an `outline: none` with nothing in its place.
  - **Start from the class, never the attribute.** A rule that styles
    something inside the page starts from the theme's class on `<html>`
    (`.theme-is-quest .card`), never `[data-theme="quest"] .card`: the
    browser skips a rule whose class isn't there without looking, but it
    checks an attribute's value up the tree from every element, and with
    all these rules that was 40% of the time spent styling the library.
    A test fails on the attribute form.
  - **Fonts.** Fonts only these themes use are loaded with
    `preload: false` in [layout.tsx](../src/app/layout.tsx), so no one
    else downloads them. Their `@font-face` rules are in the CSS every
    page loads, though, so a face with many slices costs everyone:
    Quest's DotGothic16 is Japanese, and next/font/google wrote 124 of
    them (94 KB). It is its Latin slice alone, in
    [fonts](../src/app/fonts) with its licence.
  - After changing one, look at every page at phone width too, and check
    the other themes still match main pixel for pixel.
- **A theme's big picture is a file, and its glass is cheap.**
  - **Pictures are files.** A picture more than a few hundred bytes
    (Aero's desktop, Golden Gate's, the Linux desktops') is an SVG in
    `public/themes`, named by `--page-gradient`, so only a reader on that
    theme downloads it; the sign-in proxy leaves that folder alone, as
    the sign-in pages show the theme too.
  - **Blur only small things.** Glass that blurs what is behind it
    (`backdrop-filter`) is kept to small or passing things: the top bar,
    menus, popovers, dialogs. A large pane over the page would blur again
    on every frame of a scroll. Aero's window frame is tinted glass with
    nothing blurred, which over so soft a desktop looks the same.
  - **Golden Gate's window** is a fixed layer under the page drawn from a
    softened copy of the picture (`golden-gate-frosted.png`), laid
    exactly over the sharp one; a second fixed layer over the page
    repeats the picture with the window's shape masked out, so what
    scrolls past the window's edge goes behind it. That copy is frosted:
    white laid over it as opaque as the colour beneath is dark, so the
    glass is never darker than a set luminance (0.6) and its text keeps
    AA contrast anywhere on it. Both Golden Gate pictures come from
    [golden-gate-pictures.mjs](../scripts/golden-gate-pictures.mjs),
    which draws their blurs once (see below why); change the picture
    there and run it. The glass over the page does the same with
    `contrast()` and `brightness()` in its `backdrop-filter`, so black
    beneath it comes out light enough. Keep both when changing the
    picture or the glass.
  - **KDE Plasma, GNOME and Hyprland** draw their windows the same way: a
    fixed layer under the page for the window, a fixed layer over it
    with the window cut out, and their panels and bars on fixed layers
    too, with `scroll-padding` on `<html>` so keyboard focus never lands
    under them. KDE Plasma cuts its window out with a `clip-path` rather
    than a mask: that layer takes clicks, so nothing hidden behind the
    panel can be clicked, and only a clip-path shapes where clicks land.
    Each section's comments name the variables that hold its geometry;
    change those, not the layers one by one. The desktops are our own
    drawings after each one's wallpaper: KDE Plasma's after Hanabi by
    Krystian Zajdel, GNOME's after Roundhex, Hyprland's after its wall0.
  - **visionOS's window** works like Golden Gate's, from
    `vision-glass.svg`, but its copy is darkened rather than frosted, as
    its text is white. An SVG filter that changes colours needs
    `color-interpolation-filters="sRGB"`; without it the filter works in
    linear light and barely darkens.
  - **Fluent's window** is Mica, a flat tint of its wallpaper's colours,
    so it needs no second picture.
  - **Keep big gradients in small boxes.** A big gradient on something as
    tall as the page is repainted as it scrolls, so keep such washes in
    small boxes of their own (the retired Leadlight painted its pane's
    washes in the corners, which made scrolling the library a third
    cheaper).
  - **Porcelain** draws everything with paired shadows, white to the
    upper left and grey to the lower right, outside for what stands up
    and inset for what is pressed in (`--pc-raise`, `--pc-press`); its
    cards are the page's own colour, so with flat cards
    `--surface-shadow` becomes a hairline instead.
  - **Material You** draws its containers from `--primary` with relative
    colours (`oklch(from var(--primary) …)`), and with an accent colour
    picked its page and card tones follow too; hovering lays a state
    layer, a translucent `background-image`, over a control's own fill.
  - **Mojave, Big Sur and Ventura** share one section for their window,
    menu bar and page titles (`--mac-top`, `--mac-left`, `--mac-right`,
    `--mac-bottom`, `--mac-bar` and `--mac-title`), each theme placing
    the window and shaping its toolbar after it. Their menu bars and
    toolbars don't blur: a `backdrop-filter` on the menu bar, though
    nothing scrolls through it, still cost Ventura 4 ms a frame (at 4x
    CPU throttling) while the page scrolled, so the menu bar is a tint
    (Big Sur's laid over a softened copy of its waves,
    `big-sur-frost.svg`, as is its sidebar) and the toolbars are solid.
    Ventura's Stage Manager thumbnails are drawn with gradients in units
    of a tenth of their height (`--vt-u`), a sketch for each page link by
    its `href`.
  - **No blur filters in pictures.** The Mac pictures draw soft shadows
    as stacks of faint strokes rather than with `feGaussianBlur`: a blur
    filter on each of Ventura's thirteen blades held up the page's first
    load by about a second and a half while the browser drew the
    picture. The browser runs a picture's filters again for every tile
    of every layer it is on, each time it repaints, so a big blur per
    shape is never cheap. Golden Gate's five fold shadows made picking
    the theme stall for half a second; there, stacked strokes weren't
    close enough (very faint strokes lose their colour in 8-bit
    drawing), so its script draws each blurred shadow once as a small
    image laid under its fold, whose sharp edge hides the image's soft
    one, and its frosted copy as a small picture, both within 3 of 255
    levels of the filtered picture. One filter over a whole group, as
    Mojave's grain and Big Sur's frosted copy use, is cheap.
  - **Seeded pictures.** Card Catalogue's oak and Ink Wash's mountains
    are drawn by
    [card-catalogue-picture.mjs](../scripts/card-catalogue-picture.mjs)
    and [ink-wash-picture.mjs](../scripts/ink-wash-picture.mjs) from a
    seeded random generator, so they never repeat across a wide screen
    and come out the same each run; change the picture there and run the
    script. Card Catalogue's text laid straight on the oak wears a halo
    of the page colour (`text-shadow`), so the grain never runs through a
    letter; Ink Wash needs none, as its nearest ink is kept pale enough
    for muted text to read on it. The pictures of Balloons, Lemon Tree,
    Dunes, Poppies, Deep Sea, Constellations, Vaporwave and Bowling Alley
    all come from [scene-pictures.mjs](../scripts/scene-pictures.mjs),
    seeded the same way.
  - **Scenes keep to the margins.** The scenes keep to an edge or a
    corner of the window, where the page's margin is, because the selects
    and the tab bar are see-through and a picture behind them crowds the
    controls; Bowling Alley's carpet is a tile, kept dim enough to read
    over.
  - **The forests.** Wildwood and Birchwood are drawn by
    [forest-pictures.mjs](../scripts/forest-pictures.mjs) in layers (far
    trunks, nearer trunks, light, floor, the nearest trunks at each edge,
    leaves overhead), which `--page-size` and the
    `.theme-is-<id> body::before` rule size and place one by one; the
    strips repeat across the window, each a different width. Their
    fireflies and falling leaves are elements of their own
    ([background-scene.tsx](../src/components/background-scene.tsx)),
    set by `scene` on the theme in `lib/themes.ts`, and run on the same
    rules as the moving backgrounds.
  - **Metro** colours the library's tiles by their place in the grid;
    each tile sits in a wrapper (`.card-in`), so the rule counts the
    wrapper (`:nth-child(8n + 2) > .surface`), not the tile.

### Fonts

The fonts in Look > Text ([fonts.ts](../src/lib/fonts.ts)) all come with
the app, so a pick looks the same on every device and no reader's
browser asks Google for anything.

- **Most are files in `public/fonts`.** A face with `google` (written
  with `shipped()`) has its files in `public/fonts/<id>/`: Latin and
  Latin Extended, its weights in one variable file or as regular and
  bold, its italics for serifs and slabs, and its licence beside them.
  No page has their `@font-face` rules until a reader picks one: the
  root layout writes the picked faces' rules into the page and preloads
  their first file ([font-files.ts](../src/lib/font-files.ts)), and the
  picker loads `public/fonts/all.css` when it opens. File names carry a
  hash of what's in them, so `next.config.ts` lets browsers keep them for
  a year, and the sign-in proxy leaves the folder alone (a redirect kept
  that long would never go away).
- **The themes' faces stay on next/font.** A face a theme or another part
  of the app names in CSS (`var(--font-…)`) comes from
  [layout.tsx](../src/app/layout.tsx) or
  [fonts.ts](../src/app/fonts.ts), whose rules are in every page's CSS.
  Keep that list short; a test fails if the same family is in both.
- **Adding a face:** add a `shipped("Its Google name", kind, { note })`
  line to `FONTS`, run `node scripts/download-fonts.mjs` (behind a proxy,
  with `NODE_USE_ENV_PROXY=1`), and commit what it writes:
  `public/fonts/<id>/`, `public/fonts/all.css` and
  `src/lib/font-files.json`. It only fetches faces that aren't there
  yet; give it ids to fetch those again, or `--all`. Script, display and
  fun faces are offered for headings only, and one with a single weight
  claims every weight, so a bold heading isn't smudged into a fake bold.
  Look at it in the list at phone width, and in a heading on a card,
  where it is smallest.

### Motion and speed

What keeps the app quick on a slow phone. [PERFORMANCE.md](PERFORMANCE.md) has the numbers.

- **Motion always has an off switch.** One CSS rule stops every animation
  and transition when the device asks for reduced motion or Animations is
  off, and animations started from script (celebrations, the theme reveal,
  the cover flying to a book's page and back) check the same two things
  through `motionAllowed()` in [motion.ts](../src/lib/motion.ts).
  That rule sets transitions to `0s`, never a tiny duration: on every
  element, a duration means a transition of every property, and a theme
  change then took seconds.
- **Scrolling and theme changes stay cheap.** Three rules, each with a
  test ([motion-css.test.ts](../src/lib/motion-css.test.ts)):
  - A cover gets its 3D tilt only while it tilts (`[data-tilting]`).
    Even turned by 0deg, a 3D transform puts an element on a compositor
    layer of its own, and with every cover on one, scrolling the library
    spent most of its time sorting 200 layers.
  - `applyThemeSetting` marks `<html>` with `data-theme-changing` for the
    frame a new theme is styled in, and globals.css holds transitions off
    for the transition classes then. Otherwise every card, badge and
    button eased each changed colour: two thousand transitions on a big
    library, each three events through React's root listener.
  - No component uses `transition-all`. It animates `scrollbar-color`
    too, which Chrome restarts on every element using it whenever
    `<html>` restyles, even for a custom property nothing reads.
  A grid holding a page's content says `grid-cols-1` (or `minmax(0,1fr)`)
  rather than leaving its one column `auto`: an `auto` column grows to
  its widest child's longest word, and one long series name, a monospace
  theme or a large text size then pushed the whole page past a phone's
  edge.
- **A slow phone only draws what it shows.** Measured on a phone-sized
  page with the CPU slowed six times and slow 4G:
  - Library cards and Now reading rows off screen are skipped
    (`.card-skip`, `content-visibility: auto`) until they come near it:
    the library's first full paint came 0.9 s sooner, and its blocking
    time halved. It is only on where `overflow-clip-margin` lets a card
    draw past its edge (a test checks), since skipping clips what a card
    draws outside itself.
  - Below 64rem the cards after the cascade's last step don't animate
    (`.card-in-rest`): they are all out of sight there, and 176
    animations were 0.7 s of the library's load.
  - Each Now reading row is a Suspense boundary of its own, so React
    wakes the rows in short tasks, a tapped one first; the page finished
    waking 4 s sooner. The library's cards are not: it updates itself while
    waking, which made React wake all 200 boundaries at once, in one task
    eight seconds long.
  - In the reading room, a bookcase redraws only when one of its own
    books gets its colour (`sameButColours`), not for every batch read
    from the covers, which redrew the whole house twice a second for the
    length of a first visit.
  - Covers come in smaller copies (`?w=160` to `720` on `/api/covers`,
    [cover-src.ts](../src/lib/cover-src.ts)), made by sharp, which
    Next.js already puts in the standalone build, the first time one is
    asked for, and kept in `thumbs/` beside the covers. `BookCover` lets
    the browser pick one by the size of its box (`sizes="auto"`); the
    book page's own cover is the original, and backups carry only
    originals. Deleting a cover
    deletes its copies, and `covers:prune` clears copies of covers that
    are gone. An Open Library cover is often 50 to 100 KB, and its 160 px
    copy, enough for a row on a phone, about a fifth of that.
- **Moving backgrounds slide pictures, they don't redraw them.**
  [background-scene.tsx](../src/components/background-scene.tsx) puts one
  fixed layer under the page, and everything in it moves by `transform` or
  fades by `opacity` alone. Rain, snow and stars must not look tiled, so
  the far-off marks are two or three tiles (in `public/textures`) of sizes
  that share no factor, laid over each other as masks over a theme colour
  and moved one tile per loop so they never jump; the near drops, flakes
  and bright stars are each their own element, scattered by a seeded random
  generator so the server and the browser agree. When animations may not
  play, or "Moving backgrounds" is off, rain, snow and stars hold still
  where they are, and aurora and ripples show their still textures. The
  Sky background is worked out from the sun's height where the reader's
  time zone is ([sky.ts](../src/lib/sky.ts)), on the server for the first
  paint and then once a minute in the browser.
- **Moving backgrounds keep the page asleep.** The animations are written
  in CSS, but once they run,
  [scene-motion.ts](../src/lib/scene-motion.ts) hands each one to a Web
  Animation with the same keyframes and timing. A CSS animation wakes the
  page's main thread every time it loops (React listens for that), and
  with a hundred raindrops that is many times a second; a Web Animation
  loops quietly on the compositor. Slow changes (stars twinkling, the
  aurora drifting) also step together a few times a second rather than
  every frame, so in between the browser has nothing to redraw. By day the
  Sky background doesn't draw its stars at all.
- **The browser only downloads what it runs.** Three habits keep pages
  light. Enum values come from [enums.ts](../src/lib/enums.ts), not
  `@prisma/client`, whose browser build is 40 KB of code nothing here uses;
  `npm run lint` refuses the Prisma import, and a test checks the two lists
  still match. Zod schemas stay in files only the server imports
  (`validation.ts`, `reading-log-input.ts`), never next to helpers that
  client components use. And `package.json` says only CSS files have side
  effects (`"sideEffects": ["*.css"]`), so the bundler can leave out a
  module a page imports but never calls.
- **Icons a page repeats are drawn once.** Ratings and the plain cover's
  book use `SpriteIcon` from [icon-sprite.tsx](../src/components/icon-sprite.tsx),
  which points at a symbol the root layout renders instead of repeating the
  icon's path. The repeated star paths were a quarter of the library's HTML.
  Add an icon there when a page shows it dozens of times; a test checks the
  paths still match lucide's.

### The reading room

- **The reading room is drawn in code**, with no image files.
  - Its pixel art is rectangles, each naming a paint whose colour lives in
    [reading-room.css](../src/components/reading-room.css): a day palette
    for light themes and a night one for dark themes. They are drawn as
    paths, one for each run of a paint that nothing drawn later overlaps
    (`pathsOf` in [room-art.tsx](../src/components/room-art.tsx)), which
    lays the same paints on every dot as one `<rect>` each would, with a
    tenth of the elements.
  - Spine colours are read from the covers in the browser as each floor
    scrolls into view, and kept in localStorage by cover address, which
    changes whenever the image does.
  - The cottage has a hand-picked palette. Every other house style gives a
    few base colours per part (`--s-*`), and the shades and the night
    version are worked out from them, so a colour picked in Decorate
    repaints any style.
  - The decoration and where furniture stands are settings
    (`roomStyle`, `roomLayout` and the rest). A moved piece is saved as a
    floor and a place among the pieces there, so it survives a different
    screen width. If it no longer fits, it goes where it would go by
    itself.
  - Added rooms (`roomRooms`) go above the library's floors in the order
    they were added. A room in `roomBeside` shares the floor of the one
    before it when all its furniture fits there, and gets a floor of its
    own when it doesn't. A piece moved into a room is saved by room, not
    floor number, so it stays put as the library grows underneath.
  - Catalogue furniture (`roomExtras`) goes wherever there is space. No
    floor is added just to hold it, so on a narrow screen a piece may
    wait for space, and Decorate says so.
  - The avatar is painted dot by dot in layers, from a cape behind to a
    hat on top, and coloured from six `--av-*` colours, so a colour pick
    redraws nothing. Its look is one preference (`avatar`), checked by
    `parseAvatar` in [avatar.ts](../src/lib/avatar.ts). The tests draw
    every hairstyle under every hat and every outfit, and check each stays
    outlined and fits the armchair.
  - The avatar's walk is the one part of the room moved by script rather
    than CSS, so it checks [motion.ts](../src/lib/motion.ts) and stands
    still when animations are off.

### Jobs the server runs

- **Nightly backups run inside the app server.** With `BACKUP_DIR` set,
  [instrumentation.ts](../src/instrumentation.ts) starts one timer for the
  server's own jobs ([server-jobs.ts](../src/lib/server-jobs.ts)). It ticks
  once a minute and looks at each job as often as the job asks, so reading
  reminders join the same timer. The backup looks every
  15 minutes and runs once a day from `BACKUP_HOUR`, one account at a time,
  through the same `buildBackupZip` as the Download button
  ([backup-zip.ts](../src/lib/backup-zip.ts)), so both make the same file.
  Each copy is written under a temporary name and renamed once it's whole,
  and only files named like a copy are ever deleted. The timer lives on
  `globalThis`, so a hot reload doesn't start a second one.
- **Reading reminders are Web Push, with nothing but `node:crypto`.**
  [web-push.ts](../src/lib/web-push.ts) encrypts each message for the
  browser (RFC 8291, checked against the RFC's own example in the tests)
  and signs the request with a VAPID key the server makes on first use and
  keeps in `ServerSetting`. The reminder job
  ([reminders-run.ts](../src/lib/reminders-run.ts)) looks every 5 minutes;
  when a reader's time has come in their zone, it claims the day in
  `User.lastReminderDay` before sending, so a reminder never goes twice.
  The browsers are `PushDevice` rows, and the service worker
  ([public/sw.js](../public/sw.js)) shows the notification. Push
  addresses come from the browser, so they go through the same network
  guard as cover downloads.
- **The monthly email is tables and inline styles.** Mail apps throw away
  most of CSS, so [monthly-email-html.ts](../src/lib/monthly-email-html.ts)
  lays the email out in tables with every style on its element, light
  first, with a dark look in a `prefers-color-scheme` block (and the same
  rules under `[data-ogsc]` for Outlook's dark mode). Covers go inside the
  message as small JPEGs shown by `cid:`, since `/api/covers` needs a
  signed-in browser; the preview (`/api/email/monthly`) puts them in the
  page as `data:` instead. What it says comes from
  [monthly-email.ts](../src/lib/monthly-email.ts), which counts with the
  same rules as Stats. The job ([monthly-email-run.ts](../src/lib/monthly-email-run.ts))
  looks every 15 minutes, only with `SMTP_HOST` set; from 08:00 on the 1st
  in a reader's zone it claims the month in `User.lastMonthlyEmail` before
  sending, and gives it back if the send fails, so it is tried again (later
  each time) until the 7th. "Stop these emails" works without signing in:
  its key is an HMAC of the account and address with `AUTH_SECRET`, so it
  stops working when the address changes. Opening it asks first, since
  mail scanners open links; the mail app's own Unsubscribe button POSTs
  (RFC 8058). [mail.ts](../src/lib/mail.ts) reads the `SMTP_*` settings
  and sends through nodemailer, which `package.json` overrides to the
  current version: next-auth still lists an older one as an optional
  peer, which MyReads doesn't use.
  To try it, run a mail catcher such as
  [Mailpit](https://mailpit.axllent.org/) (`SMTP_HOST=localhost`,
  `SMTP_PORT=1025`, `SMTP_FROM=books@example.com`) and press Send it to me.

### Offline

- **Offline is two halves.** Opening the app without a connection is the
  service worker's: [public/sw.js](../public/sw.js), registered as
  `/sw.js?v=<build id>` by
  [offline-provider.tsx](../src/components/offline-provider.tsx) in a
  production build only. On install it keeps every script and stylesheet
  of the build (listed by `/api/offline/assets`), the `/offline` page and
  Now reading; pages are fetched from the server first and their saved
  copy shows after 5 seconds or with no connection. The provider asks it
  to save each page a little after it opens, and Now reading when the app
  goes to the background. A new build installs a new worker, which drops
  the old build's caches, and the sign-in page tells it to forget saved
  pages. Logging offline is the page's: the quick-log row keeps a log it
  can't send in the browser's storage ([outbox.ts](../src/lib/outbox.ts)),
  and the provider sends what's waiting to `POST /api/reading/sync`
  ([reading-sync.ts](../src/lib/reading-sync.ts)), which writes each item
  with the same code as the logPage and moveFromReading actions
  ([reading-log-write.ts](../src/lib/reading-log-write.ts)), at the moment
  it was made. Each log carries an id the browser made
  (`ProgressEntry.clientId`), so one sent twice, say after the answer was
  lost on the way back, is written once. To try it, run `npm run build &&
  npm start`, open a page, then go offline in the browser's developer
  tools.
