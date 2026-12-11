# Upgrading to MyReads 3.0

MyReads 3.0 clears out things 2.x kept only for older versions. Most of it
you won't notice, but the database can only be upgraded from **2.5**.
Read this before you update a server that runs 2.x. What 3.0 brings for
readers (friends, shared shelves, lending, the Goodreads import) is in
[What's new in 3.0](WHATS-NEW-3.0.md).

- [Before you start](#before-you-start)
- [Upgrade](#upgrade)
- [What changes](#what-changes)
- [If the app won't start](#if-the-app-wont-start)
- [Going back to 2.5](#going-back-to-25)

## Before you start

1. **Download a backup.** On the Account page, press **Download backup**.
   Every reader on the server should do this.
2. **Check which version you run.** In the MyReads folder,
   `git describe --tags` says, for example `v2.4.0` or `v2.5.0-3-g1a2b3c4`
   (a few changes after 2.5.0). On 2.5.0 or later, go on to
   [Upgrade](#upgrade).
3. **On anything older, go to 2.5 first.** Start 2.5.0 once, so it brings
   the database up to date, then come back:

   ```bash
   cd MyReads
   git fetch --tags
   git checkout v2.5.0
   docker compose up -d --build
   docker compose logs -f app   # wait for "starting server", then Ctrl+C
   ```

## Upgrade

```bash
cd MyReads
git checkout main
git pull
docker compose up -d --build
```

On its first start, 3.0 recognises a 2.5 database and says so in its log:

```
[myreads] database from MyReads 2.5 recognised: its 2.x migrations now count as the 3.0 baseline
```

Then it applies anything new in 3.0 and starts. Without Docker, run
`npm run db:migrate` after `git pull`, as before.

## What changes

**The database's history starts again.** 2.x made the database in 38
steps (migrations), one for each change since the first version. 3.0 makes
the same database in one step, the *baseline*. On a 2.5 database nothing
is rebuilt and no data is touched: the baseline is only recorded as done,
next to the 38 steps that are already there.

**Settings from before 2.x's last changes are updated once.** 2.x still
understood a few settings saved by older versions. 3.0 updates them in
the database on its first start and then stops reading the old forms:

- An account, or a part of the app, still set to one of the
  [themes retired in 2.x](THEMES.md#retired-themes) is set to the theme
  that replaced it, the one 2.x already showed. A theme picked for one
  device only, on that device, isn't moved: it shows the account's theme
  until you pick again.
- "Copy subjects from the catalogue as tags", if it was turned off before
  it had three choices, is saved as **Off**.

**Backups are in a new format, version 2.** A backup made by 3.0 can't
be restored into 2.x. Backups made by 2.x, and older ones, restore into
3.0 as before. What's inside is described in
[BACKUP-FORMAT.md](BACKUP-FORMAT.md); only a script that reads backups
itself needs to know: goals are in one `goals` list, and a book's `owned`
field is gone (`ownership` says the same and more).

**The API is stable now.** The addresses in [API.md](API.md) keep working
through 3.x. One change for scripts: a request to `/api` without a
session now gets a `401` with `{ "error": "Unauthorized" }`, rather than
being sent to the sign-in page.

**Reminders from before 2.3 need turning on again.** Browsers that turned
reading reminders on before 2.3 used a separate helper file, which 2.3
replaced the next time the app was opened. 3.0 removes that file. A
browser that hasn't opened MyReads since may stop showing reminders: open
MyReads there and turn them on again on the Account page, under
Reading > Reading reminders.

## If the app won't start

`docker compose logs app` says why.

**"This database was last used by a MyReads older than 2.5.0".** The
database missed some of 2.x's changes. Nothing has been changed. Start
2.5.0 on it once, as in [Before you start](#before-you-start), then start
3.0 again.

**"This database has MyReads tables but no record of the migrations that
made them".** The tables were made some other way than by MyReads'
migrations, for example by hand or with `prisma db push`, so 3.0 can't
tell what they hold. Start with a new, empty database and restore your
backup into it on the Account page.

## Going back to 2.5

The safe way back is the backup you downloaded before upgrading: start
2.5.0 with a new, empty database and restore that backup into it on the
Account page. (A backup made by 3.0 can't be restored into 2.5.)

2.5.0 also starts on a database 3.0 has upgraded, because the 2.x steps
stay in its history. It knows nothing of what 3.0 added, though, so use
this only to look things up or download a backup.
