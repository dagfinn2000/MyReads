# Upgrading MyReads

What to do before you update, version by version. To update, run this in
the MyReads folder:

```bash
git pull
docker compose up -d --pull always
```

- [From one 3.x to the next](#from-one-3x-to-the-next)
- [From 2.x to 3.0](#from-2x-to-30)

## From one 3.x to the next

The database is upgraded by itself when the app starts, from any 3.x to
any later one. Find the version you run, and read every row below it. The
[release notes](https://github.com/dagfinn2000/MyReads/releases) have the
rest.

| Updating to | What to know first |
| --- | --- |
| 3.1 | **Check `AUTH_SECRET`** in `.env`: MyReads no longer starts with the example value, or one shorter than 32 characters or easy to guess. `openssl rand -base64 32` makes a good one. |
| | **Sign-up closes** once the server has an account. Others join with an invite link, or set `REGISTRATION=open` to keep sign-up open. |
| | Everyone signs in once more. |
| 3.2 | If something in front of MyReads asks for a login of its own, [let some addresses through](SELF-HOSTING.md#good-to-know), so calendar links work. |
| 3.2.1 | A script that signs people up through `/api/register` must send `Content-Type: application/json`. |
| 3.2.2 | **MyReads is published on its own machine only**, unless `.env` says otherwise. If you open it from other devices with no proxy in front, set `APP_PORT=3000` and `TRUSTED_PROXY_HOPS=0` first, or they can't connect. With a proxy on another machine, set only `APP_PORT=3000`. |
| | Everyone who uses MyReads over https signs in once more. |
| | Changing or resetting a password now also deletes the account's API keys, calendar link and open invites, and turns off its reminders and monthly email. |
| | A new address for the monthly email has to be confirmed from its inbox. Addresses already in use count as confirmed. |

If you wrote your own `docker-compose.yml`, compare it with
[the one here](../docker-compose.yml) after a `git pull`.

## From 2.x to 3.0

MyReads 3.0 clears out things 2.x kept only for older versions. Most of it
you won't notice, but the database can only be upgraded from **2.5**.
Read this before you update a server that runs 2.x, and then the table
above: you get those changes at the same time. What 3.0 brings for
readers (friends, shared shelves, lending, the Goodreads import) is in
[What's new in 3.0](WHATS-NEW-3.0.md).

- [Before you start](#before-you-start)
- [Upgrade](#upgrade)
- [What changes](#what-changes)
- [If the app won't start](#if-the-app-wont-start)
- [Going back to 2.5](#going-back-to-25)

### Before you start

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

### Upgrade

```bash
cd MyReads
git checkout main
git pull
docker compose up -d --pull always
```

On its first start, MyReads 3 recognises a 2.5 database and says so in its log:

```
[myreads] database from MyReads 2.5 recognised: its 2.x migrations now count as the 3.0 baseline
```

Then it applies anything newer and starts. Without Docker, run
`npm run db:migrate` after `git pull`, as before.

### What changes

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

### If the app won't start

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

### Going back to 2.5

The safe way back is the backup you downloaded before upgrading: start
2.5.0 with a new, empty database and restore that backup into it on the
Account page. (A backup made by 3.0 can't be restored into 2.5.)

2.5.0 also starts on a database 3.0 has upgraded, because the 2.x steps
stay in its history. It knows nothing of what 3.0 added, though, so use
this only to look things up or download a backup.
