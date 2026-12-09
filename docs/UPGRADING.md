# Upgrading to MyReads 3.0

MyReads 3.0 clears out things 2.x kept only for older versions. Most of it
you won't notice, but the database can only be upgraded from **2.5**.
Read this before you update a server that runs 2.x.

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

The safe way back is the backup you downloaded: start 2.5.0 with a new,
empty database and restore the backup into it on the Account page.

2.5.0 also starts on a database 3.0 has upgraded, because the 2.x steps
stay in its history. It knows nothing of what 3.0 added, though, so use
this only to look things up or download a backup.
