# The API

The few web addresses under `/api` that MyReads keeps stable, for scripts,
monitors and other tools. Everything else under `/api` is there for the
app's own pages and may change in any release.

- [What stays the same](#what-stays-the-same)
- [Signing in and errors](#signing-in-and-errors)
- [Health](#health)
- [Backups](#backups)
- [Notes as Markdown](#notes-as-markdown)
- [Covers](#covers)
- [Email links](#email-links)
- [Everything else](#everything-else)

## What stays the same

The API follows MyReads' own version number. Within a major version (all
of 3.x), the addresses below keep their method, what they take and what
they answer. New fields can appear in an answer, so ignore the ones you
don't know. Something is removed or changed only in a new major version,
and [UPGRADING.md](UPGRADING.md) says what.

## Signing in and errors

Except where it says otherwise, an address needs the session cookie a
browser gets by signing in to MyReads, and acts for that account. There
are no API keys.

Errors come back as JSON, with a status code:

```json
{ "error": "Unauthorized" }
```

| Status | When |
| --- | --- |
| `400` | What was sent can't be used; `error` says why |
| `401` | No session, or one that has been signed out |
| `403` | A browser says a page of another site or origin sent it (`POST /api/import`), or asked for a backup, the Goodreads CSV or the notes as a picture, script or stylesheet. Scripts, which don't send those headers, aren't affected |
| `404` | Nothing there, or not this account's |
| `413` | What was sent is too large |
| `503` | The database isn't answering. Try again after the `Retry-After` seconds |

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

**`GET /api/backups/<name>`** downloads one of the server's nightly
copies of this account, where `<name>` is `myreads-backup-YYYY-MM-DD.zip`.
The Account page's Backup card lists the ones there are. `404` when there
is no such copy, or the server keeps none.

**`POST /api/import`** restores a backup into the account, as **Restore
backup** does. Send the zip, or `library.json` on its own, as the request
body (not as a form), up to 200 MB. Books already there are skipped, so
sending the same backup twice is safe. The answer says what came in:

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
`.md` file; `404` if the book isn't this account's.

## Covers

**`GET /api/covers/<file>`** is a cover image stored on the server. A
book's `coverUrl` holds this address for such a cover, so it is kept as it
is. Add `?w=<width>` with one of the widths the app uses for a smaller
WebP copy. A file that isn't there is a plain `404`, with no JSON.

## Email links

**`/api/email/unsubscribe`** is the "Stop these emails" link in the
monthly email, and needs no session. Links in emails already sent keep
working.

## Everything else

These are for the app's own pages and service worker, and can change in
any release: `/api/auth/…`, `/api/register`, `/api/metadata/…`,
`/api/library/check`, `/api/quick-find`, `/api/reading/sync`,
`/api/offline/assets`, `/api/push/renew`, `/api/covers/upload` and
`/api/email/monthly`.
