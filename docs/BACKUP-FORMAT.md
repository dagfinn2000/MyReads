# The backup format

What's inside a MyReads backup, for anyone writing a script that reads
one, or a tool that makes one MyReads can restore. Version 2, written by
MyReads 3.0 and later.

- [The zip](#the-zip)
- [Versions, and what stays the same](#versions-and-what-stays-the-same)
- [library.json](#libraryjson)
- [Books](#books)
- [Settings](#settings)
- [Not in a backup](#not-in-a-backup)
- [Version 1](#version-1)

## The zip

**Download backup** on the Account page and the server's nightly copies
make the same zip:

| File | What it is |
| --- | --- |
| `library.json` | One reader's whole library and settings, described below |
| `covers/<file>` | Each cover image stored on the server, named as in the book's `coverUrl`, and the photo behind the pages, named as in `preferences.wallpaper.url` |

**Restore backup** takes the zip, or `library.json` on its own. Without
the zip, a cover stored on the server comes back only if this server
still has that file.

A restore takes up to:

- a 200 MB zip, with `library.json` up to 64 MB unpacked, about 30,000
  books, and at most 50,000 books;
- a cover of 10 MB, and covers that take no more room than the zip did;
- per book, the first 50 authors, 200 tags, 100 shelves, 5,000 quotes and
  notes each, 1,000 past reads and loans each and 10,000 reading log
  entries; 1,000 new shelves in all.

A cover isn't written when the disk would be left with less than 1 GB
free (or a twentieth of a disk under 20 GB). One account restores one
backup at a time, ten an hour; the server restores one zip at a time.

## Versions, and what stays the same

`library.json` says which format it is in, `"format": "myreads-export"`,
and which version, `"version": 2`.

- **Within a version, fields are only added.** A field that is there keeps
  its name and meaning. Any field can be missing, and a reader should
  ignore fields it doesn't know.
- **The version goes up** when a field is removed or changes meaning. That
  only happens in a new major version of MyReads, and
  [UPGRADING.md](UPGRADING.md) says what changed.
- **MyReads restores every version** it has ever written. A backup from a
  newer version than the server knows is refused, with a message saying
  the server needs updating.

Dates and times are strings in ISO 8601, in UTC
(`"2026-11-02T18:30:00.000Z"`). Missing values are `null`.

## library.json

| Field | What it holds |
| --- | --- |
| `format` | Always `"myreads-export"` |
| `version` | `2` |
| `exportedAt` | When the backup was made |
| `username` | The account it was made from. Not restored: a backup goes into whichever account restores it |
| `counts` | `{ "books": 812, "shelves": 9 }`, for a quick look |
| `shelves` | Every shelf: `{ "name", "createdAt", "emoji", "colour" }`. `emoji` and `colour` are there only when the shelf has them; `colour` is one of `rose`, `rust`, `ochre`, `olive`, `moss`, `teal`, `cornflower`, `indigo`, `plum`, `berry`, `walnut` or `slate`. A restore gives them to the shelves it makes, and leaves a shelf the account already has as it is |
| `goals` | Every reading goal: `{ "year", "span", "unit", "target", "countRereads" }`. `span` is `YEAR` or `MONTH` (the same target for each month), `unit` is `BOOKS`, `PAGES` or `DAYS` (days read), and `countRereads` says whether a book read again counts again |
| `challenges` | `{ "name", "year", "target", "query", "shelfName" }`: `query` is the library filter that picks the books, as in the library's address, and `shelfName` names the shelf its `shelfId` pointed at |
| `savedViews` | `{ "name", "query", "shelfName" }`, the same way |
| `smartShelves` | `{ "name", "rules", "shelfName", "emoji", "colour" }`, the same way, with `emoji` and `colour` as for shelves |
| `settings` | The account's look and preferences: [Settings](#settings) |
| `books` | Every book: [Books](#books) |

Shelves, saved views and smart shelves are matched by name when restoring,
because ids are new on every server.

## Books

Each book in `books` is an object with these fields.

**The book**

| Field | What it holds |
| --- | --- |
| `id` | Its id on the server it came from. Not restored |
| `title` | The title |
| `authors` | A list of names |
| `isbn` | ISBN-10 or ISBN-13, or `null` |
| `description` | The blurb |
| `coverUrl` | An image address on another website, or `/api/covers/<file>` for one stored on the server and bundled in `covers/` |
| `pageCount` | Pages |
| `lengthMinutes` | An audiobook's running time |
| `publishedDate` | As the catalogue gave it: `"1999"`, `"2003-07"` or a full date |
| `language` | The language it's read in, by its English name, such as `"Norwegian"`, or `null` |
| `translatedFrom` | For a translation, the language it was written in, or `null` |
| `translators`, `narrators` | Who translated it, and who reads an audiobook: lists of names |
| `format` | `PHYSICAL`, `EBOOK` or `AUDIOBOOK` |
| `ownership` | `OWNED`, `WISHLIST`, `BORROWED` or `GIVEN_AWAY` |
| `borrowedFrom` | Who a borrowed copy is from |
| `recommendedBy` | Who recommended it, as the reader wrote it, or `null` |
| `seriesName`, `seriesNumber` | The series, and its place in it (`1.5` for a novella between 1 and 2) |
| `openLibraryId` | Its Open Library work id, such as `"OL45883W"` |
| `tags` | A list of tags |
| `moods` | Mood keys: built-in ones such as `"cosy"`, or the reader's own from Library > Moods |
| `stickers` | Sticker keys, such as `"signed"`, in the order they were put on |
| `fields` | The reader's own book fields, by field id: text, a number, a `"YYYY-MM-DD"` date or `true`/`false` |
| `shelves` | Names of the shelves it is on |
| `createdAt` | When it was added. `updatedAt` is there too, and not restored |

**The reading**

| Field | What it holds |
| --- | --- |
| `status` | `WANT_TO_READ`, `READING`, `READ` or `DNF` (stopped) |
| `statusKey` | One of the reader's own statuses, built on `status` |
| `rating` | 1 to 10 in half stars (7 is 3½ stars) |
| `plotRating`, `charactersRating`, `writingRating` | The rating broken down, the same way |
| `review` | The review |
| `dateStarted`, `dateFinished` | The latest reading |
| `timesRead` | How many times it has been finished |
| `currentPage` | Where the reader is, while reading or after stopping |
| `finishBy` | The day to finish it by |
| `stopReason` | Why it was put down, such as `"slow"` |
| `upNextRank` | Its place on the Up next list, lowest first |
| `reads` | Earlier readings: `{ "dateStarted", "dateFinished", "rating", "note", "createdAt" }` |
| `progress` | The reading log: `{ "page", "date", "minutes" }`, the page reached on that day and the minutes timed |
| `quotes` | `{ "text", "page", "chapter", "note", "createdAt" }` |
| `notes` | `{ "text", "page", "chapter", "createdAt", "updatedAt" }`, in Markdown |
| `characters` | Who's who: `{ "name", "note", "page", "createdAt" }`, where `page` is the one they come in on |
| `words` | Saved words: `{ "word", "meaning", "page", "createdAt" }` |
| `loans` | Lent copies: `{ "borrower", "lentAt", "dueAt", "returnedAt", "note", "createdAt" }` |

A book that is already in the library, with the same ISBN, or the same
title and first author, is skipped when restoring.

## Settings

| Field | What it holds |
| --- | --- |
| `theme` | A theme id such as `"dracula"`, `"auto:<light id>:<dark id>"` to follow the device, `"clock:<morning>:<day>:<evening>:<night>"` for one theme for each time of day, or `"daily:<id>,<id>,…"` for one of a list each day. Themes of the reader's own have ids like `"own-k3v9x2qa"` |
| `libraryView` | How the library is shown: sort, grouping, layout, card size and what each card shows |
| `preferences` | The rest of the Account page's settings, as the server stores them. `ownThemes` lists the reader's own themes: each an `id`, a `name` and four `"#rrggbb"` colours, `page`, `card`, `text` and `accent`, and, where set, `contrast` (`"aa"` or `"off"`; left out for the strictest), `more` (more colours by role: `muted`, `headings`, `border`, `soft`, `hover`, `menu`, `bar`, `onAccent`, `danger`, `ring`, `chart1` to `chart5`), `background` (`kind` `"glow"`, `"gradient"`, `"dots"`, `"grid"` or `"lines"`, a `colour`, a `strength` 0 to 100 and, for a gradient, a `direction`), `glass` (`clarity` 10 to 90, `frost`, `menus`, `bar`, `edge` 0 to 100), `corners` (0 to 28 pixels), `cards` (`"flat"`, `"floating"` or `"outlined"`), `headingFont` and `bodyFont` (font ids). `looks` lists their saved looks: each an `id` (`"look-"` and eight letters or digits), a `name`, a `theme` (as above, or `""` for none) and `prefs`, the look settings it sets. `favouriteThemes` lists the ids of the themes starred in the palette menu. `ownAccent` is the reader's own accent colour, `"#rrggbb"` or `""`, worn while `accent` is `"own"`. `wallpaper` is the photo behind the pages, worn while `background` is `"photo"`: its `url` (`/api/covers/upload-<id>.<ext>`, bundled in `covers/`; a restore that can't bring the file back sets the background to plain), `blur` (0 to 24 pixels), `dim` (how much more veil than readable text needs, 0 to 90 percent), `position` (`"top"`, `"center"` or `"bottom"`), and `low` and `high`, the photo's darkest and lightest tones (0 to 255). `bingoCards` holds the reader's own Reading bingo cards, by year (`"2026"`), each a list of the 24 squares' names in card order, the free middle one left out |
| `defaultViewName` | The saved view the library opens on |
| `shelfOrderNames`, `hiddenShelfNames`, `savedViewOrderNames` | Shelf and saved-view order and hiding, by name |
| `shelfViews` | Status tabs and shelves with a look of their own: each a `scope` (`"status:READ"`, or `"status:READ:<own status key>"`) or a `shelfName`, with a `view` (the same fields as `libraryView`, but 3D covers) and/or a `theme` (as above) |

Settings are restored only where the account hasn't set them, so restoring
into an account in use never undoes a choice made since.

## Not in a backup

What belongs to the server rather than to one library stays out: the
password and the address for resetting it, passkeys, single sign-on, API
keys and the calendar link, friends and friend requests, invite links,
what the reader shares with friends (the "What friends can see" switches,
each shelf's sharing and the looks shared under Shared here), asks to
borrow, Recently deleted, and reading reminders' browsers. A loan to a
friend is in `loans` by their username, as any other loan; a book a
friend lent is a book with `ownership` `BORROWED` and their username in
`borrowedFrom`. Restored shelves are shared with no one.

## Version 1

Written by MyReads 1.x and 2.x, and still restored. It differs from
version 2 in two places:

- **Goals** were in three lists, so an older MyReads wouldn't read a pages
  goal as a number of books: `readingGoals` (yearly, in books),
  `pageGoals` (yearly, in pages), each entry without `unit` and `span`,
  and `moreGoals` for the rest, with them.
- **Books** had `owned` beside `ownership`. In backups from before
  ownership had four states it is the only one: `true` for owned, `false`
  for the wishlist.
