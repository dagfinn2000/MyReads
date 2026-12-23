# The API

The few web addresses under `/api` that MyReads keeps stable, for scripts,
monitors and other tools. Everything else under `/api` is there for the
app's own pages and may change in any release.

- [What stays the same](#what-stays-the-same)
- [Signing in and errors](#signing-in-and-errors)
- [Reading data with an API key](#reading-data-with-an-api-key)
- [Homepage](#homepage)
- [Home Assistant](#home-assistant)
- [Health](#health)
- [Backups](#backups)
- [Notes as Markdown](#notes-as-markdown)
- [Covers](#covers)
- [Email links](#email-links)
- [Reading calendar](#reading-calendar)
- [Everything else](#everything-else)

## What stays the same

The API follows MyReads' own version number. Within a major version (all
of 3.x), the addresses below keep their method, what they take and what
they answer. New fields can appear in an answer, so ignore the ones you
don't know. Something is removed or changed only in a new major version,
and [UPGRADING.md](UPGRADING.md) says what.

## Signing in and errors

Except where it says otherwise, an address needs the session cookie a
browser gets by signing in to MyReads, and acts for that account. The
addresses under `/api/v1` take an [API key](#reading-data-with-an-api-key)
instead.

Errors come back as JSON, with a status code:

```json
{ "error": "Unauthorized" }
```

| Status | When |
| --- | --- |
| `400` | What was sent can't be used; `error` says why |
| `401` | No session, or one that has been signed out. Under `/api/v1`: no API key, or one that isn't the server's |
| `403` | A browser says a page of another site or origin sent it (`POST /api/import`), or asked for a backup, the Goodreads CSV or the notes as a picture, script or stylesheet. Scripts, which don't send those headers, aren't affected. Under `/api/v1`: the key can only read |
| `404` | Nothing there, or not this account's |
| `413` | What was sent is too large |
| `415` | `/api/v1` was sent something other than JSON |
| `429` | Too many requests. Try again after the `Retry-After` seconds |
| `503` | The database isn't answering. Try again after the `Retry-After` seconds |

## Reading data with an API key

The addresses under `/api/v1` are for dashboards, home automation and
your own scripts. They take an API key rather than a session.

Make a key on the Account page, under **API keys**: give it a name, and
tick **It can log reading too** only when it should. The key is shown
once, so copy it then; the server keeps only a fingerprint of it. Send it
in the `Authorization` header:

```sh
curl -H "Authorization: Bearer mr_…" https://books.example.org/api/v1/stats
```

- A key acts for the account that made it, until you delete it on the
  Account page. Deleting it stops it at once. Changing or resetting the
  password deletes every key the account has, so make new ones after.
  Signing out, or signing out everywhere else, leaves keys working.
- `/api/v1` takes keys only, not the session cookie, and a key opens
  nothing outside `/api/v1`.
- One key can make 120 requests a minute. After 20 wrong keys in 15
  minutes, an address has to wait. Both answer `429` with `Retry-After`.
- The security log gets a line when a key is made, deleted, or refused.

**`GET /api/v1/me`** says whose key it is. The quickest way to check a key:

```json
{ "username": "dagny", "key": { "name": "Homepage", "canWrite": false } }
```

**`GET /api/v1/stats`** gives the numbers for a dashboard, counted as the
Stats page counts them, with your **What counts** settings and time zone:

```json
{
  "today": { "day": "2026-12-18", "pages": 62, "minutes": 35, "read": true },
  "streak": { "current": 3, "longest": 41 },
  "library": { "books": 812, "wantToRead": 301, "reading": 2, "read": 480, "stopped": 29 },
  "year": {
    "year": 2026, "books": 22, "pages": 7340,
    "goal": {
      "target": 24, "unit": "books", "done": 22, "percent": 92,
      "pace": "ahead", "paceText": "1 book ahead of schedule."
    }
  },
  "month": { "month": "2026-12", "books": 2, "pages": 584 }
}
```

| Field | What it is |
| --- | --- |
| `today` | Pages logged and minutes timed today, and whether today is a reading day yet |
| `streak` | Days in a row with reading, as the reading calendar counts them. Today doesn't end the streak until it's over |
| `library` | Books by status |
| `year`, `month` | Books and pages this year and month, as **Pages read means** counts them |
| `year.goal` | This year's reading goal, or `null`. `unit` is `books`, `pages` or `days`. `pace` is `reached`, `ahead`, `on-schedule`, `behind` or `out-of-reach`, and `paceText` is the sentence Stats shows |

**`GET /api/v1/reading`** lists the books you're reading, the one read
most recently first, as on Now reading: `{ "books": [ … ] }`, at most 100
(`/api/v1/books?status=reading` pages through them all). Each book also
has `lastRead`, the day of its latest log entry, or `null`.

**`GET /api/v1/books`** lists the library, newest added first, a page at a
time: `{ "books": [ … ], "total": 812, "limit": 50, "offset": 0 }`.

| Parameter | What it does |
| --- | --- |
| `status` | Only `want-to-read`, `reading`, `read` or `stopped` books |
| `limit` | How many, 1 to 100. Default 50 |
| `offset` | How many to skip. Default 0 |

**`GET /api/v1/books/<id>`** gives one book: `{ "book": { … } }`. `404`
if it isn't this account's.

A book looks like this:

```json
{
  "id": "cmxtgs0ab0001",
  "title": "Middlemarch",
  "authors": ["George Eliot"],
  "status": "reading",
  "format": "physical",
  "pageCount": 880,
  "currentPage": 330,
  "percent": 38,
  "progress": "330 of 880 · 38%",
  "rating": null,
  "started": "2026-12-01",
  "finished": null,
  "isbn": "9780141439549",
  "series": null,
  "seriesNumber": null,
  "tags": ["classics"],
  "language": "English",
  "coverUrl": "/api/covers/cmxtgs0ab0001-3f9a1c2e.jpg",
  "added": "2026-12-01T18:02:11.000Z"
}
```

`status` is one of the four above, and `format` is `physical`, `ebook` or
`audiobook`. `percent` is how far through it you are (100 once read), or
`null` without a page count. `progress` is the line under the app's
progress bar, in the book's own unit. `rating` is out of 5, in halves.
`started` and `finished` are days; `added` is a moment, in UTC.
`language` is the one you read it in, or `null`. A
`coverUrl` that starts with `/api/covers/` is a cover kept on this server
([Covers](#covers)), which opens with a session, not with a key.

**`POST /api/v1/books/<id>/progress`** logs where you are in a book you're
reading, as the reading log on its page does. It needs a key that can log
reading. Send JSON with either `page` or `percent`:

```sh
curl -X POST -H "Authorization: Bearer mr_…" -H "Content-Type: application/json" \
  -d '{ "page": 330, "minutes": 25 }' \
  https://books.example.org/api/v1/books/cmxtgs0ab0001/progress
```

| Field | What it is |
| --- | --- |
| `page` or `percent` | Where you are now. A percent needs the book's page count |
| `minutes` | Optional: how long you read |
| `day` | Optional: `today` (the default), `yesterday` or `YYYY-MM-DD` |

The answer has the message the app would show and the book as it is now:
`{ "message": "Logged page 330 for today (25 min).", "book": { … } }`.
When it can't log, `error` says why, as the app would: `400` for a book
you aren't reading or a page past its end, say.

## Homepage

[Homepage](https://gethomepage.dev)'s Custom API widget can show your
reading on its dashboard. In `services.yaml`:

```yaml
- Reading:
    - MyReads:
        href: https://books.example.org
        description: My library
        widget:
          type: customapi
          url: https://books.example.org/api/v1/stats
          refreshInterval: 300000 # every 5 minutes
          headers:
            Authorization: Bearer {{HOMEPAGE_VAR_MYREADS_KEY}}
          mappings:
            - field: library.reading
              label: Reading
            - field: year.books
              label: Read this year
            - field: year.goal.percent
              label: Goal
              format: percent
            - field: streak.current
              label: Day streak
```

Put the key in Homepage's environment as `HOMEPAGE_VAR_MYREADS_KEY`, or
in place of the `{{…}}`. For a list of the books you're reading, point a
second widget at `/api/v1/reading` with `display: dynamic-list` and
`mappings: { items: books, name: title, label: progress }`.

## Home Assistant

A [RESTful sensor](https://www.home-assistant.io/integrations/rest/) turns
the stats into sensors. In `configuration.yaml`:

```yaml
rest:
  - resource: https://books.example.org/api/v1/stats
    scan_interval: 900 # every 15 minutes
    headers:
      Authorization: !secret myreads_key
    sensor:
      - name: "Pages read today"
        value_template: "{{ value_json.today.pages }}"
        unit_of_measurement: "pages"
      - name: "Reading streak"
        value_template: "{{ value_json.streak.current }}"
        unit_of_measurement: "days"
      - name: "Books read this year"
        value_template: "{{ value_json.year.books }}"
        json_attributes_path: "$.year.goal"
        json_attributes:
          - target
          - percent
          - paceText
```

And in `secrets.yaml`, with the word Bearer:

```yaml
myreads_key: "Bearer mr_…"
```

An automation can then remind you to read when "Pages read today" is
still 0 in the evening, or dim the lights when the streak grows.

## Health

**`GET /api/health`** needs no session. For monitors and container
health checks.

| Status | Body |
| --- | --- |
| `200` | `{ "ok": true }` |
| `503` | `{ "ok": false, "database": "not answering" }` |

It says nothing else about the server.

## Backups

The zip and the `library.json` inside it are described in
[BACKUP-FORMAT.md](BACKUP-FORMAT.md).

**`GET /api/export`** downloads the account's backup as
`myreads-export-YYYY-MM-DD.zip`, the same file as **Download backup** on
the Account page. Once the whole file has been read, it counts as the
account's latest backup there.

**`GET /api/export/goodreads`** downloads every book as
`myreads-for-goodreads-YYYY-MM-DD.csv`: a CSV file with the columns of a
Goodreads library export, the same file as **Download CSV** on the
Account page's Backup card. It doesn't count as a backup.

Both files are made as they are read, and an account gets one of each at
a time: asking again while the last is still being read answers `429`
with `Retry-After`.

**`GET /api/backups/<name>`** downloads one of the server's nightly
copies of this account, where `<name>` is `myreads-backup-YYYY-MM-DD.zip`.
The Account page's Backup card lists the ones there are. `404` when there
is no such copy, or the server keeps none.

**`POST /api/import`** restores a backup into the account, as **Restore
backup** does. Send the zip, or `library.json` on its own, as the request
body (not as a form), up to 200 MB ([BACKUP-FORMAT.md](BACKUP-FORMAT.md)
lists the other limits). Books already there are skipped, so sending the
same backup twice is safe. An account restores one backup at a time and
ten an hour, and the server one zip at a time: past that the answer is
`429` with `Retry-After`. The answer says what came in:

```json
{
  "booksCreated": 812, "booksSkipped": 0, "booksInvalid": 0,
  "shelvesCreated": 9, "smartShelvesRestored": 2, "goalsRestored": 3,
  "challengesRestored": 1, "savedViewsRestored": 4, "settingsRestored": true,
  "coversRestored": 640, "quotesRestored": 210, "notesRestored": 35,
  "readsRestored": 96, "progressRestored": 4021, "loansRestored": 12
}
```

When it stops part way it adds `"incomplete": { "after": 400, "reason":
"…" }`. Everything counted did land, and sending the backup again carries
on where it stopped.

## Notes as Markdown

**`GET /api/notes/markdown`** downloads a zip with a Markdown file for
every book that has notes or quotes, as `myreads-notes-YYYY-MM-DD.zip`.
**`GET /api/notes/markdown?book=<id>`** downloads one book's as a single
`.md` file; `404` if the book isn't this account's. One zip at a time,
as the backup: `429` while the last is still being read.

## Covers

**`GET /api/covers/<file>`** is a cover image stored on the server. A
book's `coverUrl` holds this address for such a cover, so it is kept as it
is. Add `?w=<width>` with one of the widths the app uses for a smaller
WebP copy. A file that isn't there is a plain `404`, with no JSON.

## Email links

**`/api/email/unsubscribe`** is the "Stop these emails" link in the
monthly email, and needs no session. Links in emails already sent keep
working.

## Reading calendar

**`GET /api/calendar/<key>.ics`** is the private calendar link made on Plan
ahead, as iCalendar (`text/calendar`). It needs no session: the key in the
address is the password, so only the link itself gets in. A key that isn't
one, or one replaced by a new link or turned off, is a plain `404`.
Changing or resetting the password turns the link off too. After 20 wrong
keys in 15 minutes, an address gets `429`.

## Everything else

These are for the app's own pages and service worker, and can change in
any release: `/api/auth/…`, `/api/register`, `/api/metadata/…`,
`/api/library/check`, `/api/quick-find`, `/api/reading/sync`,
`/api/offline/assets`, `/api/push/renew`, `/api/covers/upload`,
`/api/words/flashcards` and `/api/email/monthly`.
