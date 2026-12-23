# Running your server

How to install MyReads, open it safely from your phone, change its
settings, keep your books backed up, and fix the usual problems. The
[README](../README.md) has the short version.

- [What you need](#what-you-need)
- [Install](#install)
- [First steps](#first-steps)
- [HTTPS, for your phone](#https-for-your-phone)
- [All settings](#all-settings)
- [Email](#email)
- [Single sign-on](#single-sign-on)
- [Backups](#backups)
- [Updating](#updating)
- [Where your data is](#where-your-data-is)
- [Cleaning up cover images](#cleaning-up-cover-images)
- [Forgotten passwords](#forgotten-passwords)
- [Dashboards and scripts](#dashboards-and-scripts)
- [Who signed in: the security log](#who-signed-in-the-security-log)
- [If you think your server was broken into](#if-you-think-your-server-was-broken-into)
- [When something goes wrong](#when-something-goes-wrong)

## What you need

- A computer or server that stays on, such as a home server, a NAS that
  runs Docker, a Raspberry Pi 4 or 5 with a 64-bit system, or a small
  cloud server.
- [Docker](https://docs.docker.com/get-docker/) with Docker Compose.
- For the phone features (barcode camera, reminders, installing the app,
  working offline): an address with **https**. See
  [HTTPS, for your phone](#https-for-your-phone).

MyReads runs as two containers: the app, and a PostgreSQL database.

## Install

1. Get the code and make a settings file:

   ```bash
   git clone https://github.com/dagfinn2000/MyReads.git
   cd MyReads
   cp .env.example .env
   ```

2. Open `.env` in a text editor and change two values:
   - `POSTGRES_PASSWORD`: any long random string. Pick it now: the
     database keeps the password it was first started with.
   - `AUTH_SECRET`: paste the output of `openssl rand -base64 32`. MyReads
     won't start with the example value or anything shorter than 32
     characters, since anyone who knows it could sign in as any reader.

3. Start MyReads:

   ```bash
   docker compose up -d
   ```

   The first start downloads MyReads, ready-made for your kind of
   machine, and sets up the database by itself.

4. Open <http://localhost:3000> on the machine MyReads runs on. A new
   server opens on making its first account, and asks for a setup code
   first, so a stranger who finds the server before you can't make it.
   MyReads prints the code in its log when it starts:

   ```bash
   docker compose logs app | grep "setup code"
   ```

   (`docker compose exec app myreads setup-code` shows it too.) Then
   make your account and add your first book.

   MyReads answers only on that machine until a proxy is in front (below).
   To open it from other devices before then, add both of these to `.env`
   and run `docker compose up -d`:

   ```bash
   APP_PORT=3000
   TRUSTED_PROXY_HOPS=0
   ```

   Then open `http://` followed by the machine's own address and `:3000`,
   such as `http://192.168.1.20:3000`.

To see whether it's ready, run `docker compose ps`: the app says
`healthy` once it answers.

## First steps

- **Invite the others.** Once your account exists, sign-up closes by
  itself, so strangers who find the server can't make accounts. To bring
  someone in, make an invite link on your Friends page and send it to
  them. Each account has its own library. To let anyone sign up instead,
  add `REGISTRATION=open` to `.env` and run `docker compose up -d`; to
  stop invite links too, add `DISABLE_INVITES=true`.
- **Set up HTTPS** if you want the phone features. See below.
- **Download a backup** from the Account page now and then, and keep it
  somewhere other than the server. See [Backups](#backups).

## HTTPS, for your phone

Browsers only allow the barcode camera, reading reminders, installing the
app, opening it offline and passkeys on an **https** address, or on
`localhost`. On a plain `http://192.168.1.20:3000` they won't work.

The usual way is a **reverse proxy**: a small web server in front of
MyReads that adds https. You need a domain name (such as
`books.example.com`) that points at your server.

### With Caddy

[Caddy](https://caddyserver.com/) gets a certificate by itself. Its whole
`Caddyfile` for MyReads is:

```
books.example.com {
	reverse_proxy localhost:3000
	header Strict-Transport-Security "max-age=31536000"
}
```

Ports 80 and 443 need to reach the server for the certificate. Caddy
sends visitors who type `http://` on to `https://` by itself.

### With nginx

```nginx
# Someone who types http:// is sent on to https://.
server {
    listen 80;
    server_name books.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name books.example.com;

    ssl_certificate     /path/to/fullchain.pem;
    ssl_certificate_key /path/to/privkey.pem;

    # Browsers keep to https for this address for a year.
    add_header Strict-Transport-Security "max-age=31536000" always;

    # Backups and phone photos are bigger than nginx's 1 MB default.
    client_max_body_size 200m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Without `client_max_body_size`, nginx refuses uploads over 1 MB, which
stops most backups from being restored and most phone photos from being
uploaded as covers.

### Keep the side door closed

MyReads is published on `127.0.0.1:3000` unless `APP_PORT` says
otherwise, so with the proxy on the same machine, MyReads itself can only
be reached through it. If your `.env` has `APP_PORT=3000` from an older
example, change it to `APP_PORT=127.0.0.1:3000` and run
`docker compose up -d`. With a proxy on another machine, publish on the
address that machine reaches, such as `APP_PORT=192.168.1.20:3000`, and
let only the proxy through a firewall. Docker opens its ports past `ufw`,
so check from a third machine that the port really is closed.

MyReads counts wrong passwords and sign-ups by the address the proxy
reports. Someone who reaches port 3000 directly can report any address
they like, and get a fresh set of tries with each.

### Never cache by file name

A proxy that keeps a copy of whatever ends in `.css` or `.js`, whatever
the response says about caching, would keep a reader's own page there
too, and hand it, signed in, to the next person who asks for the same
address. MyReads answers `404` for any address that looks like a file and
isn't one of its own, sends its own files without a session cookie, and
marks every page `private, no-store`. Leave
caching to those headers (nginx's default, and Caddy's), and never set
`proxy_ignore_headers` on the way to MyReads.

### Good to know

- **https for good.** Once a browser has opened MyReads over https, it
  keeps to https for that address for a year (MyReads sends
  `Strict-Transport-Security`, and so do the examples above). To go back
  to plain http, use another address, such as the server's IP.
- **More than one proxy** in front (a CDN and then nginx, say)? Set
  `TRUSTED_PROXY_HOPS=2`. Otherwise everyone shares one limit on wrong
  passwords.
- **No proxy at all**, but strangers can reach port 3000? Set
  `TRUSTED_PROXY_HOPS=0`. MyReads then ignores the address a visitor
  claims and counts everyone together, so a stranger's wrong passwords
  can make others wait up to 15 minutes too. A proxy with https is
  better.
- **A login page in front of everything?** If your proxy asks for a login
  of its own (Authelia or Authentik in front of every app, say), let
  these through without it, as nobody is there to sign in:
  `/api/calendar/` for calendar apps, `/api/v1/` for dashboards and
  scripts, `/api/health` for monitors and `/api/email/unsubscribe` for
  the monthly email. MyReads checks each one's own key, and `/api/health`
  tells nothing but whether it's up.
- **The address changes on the way?** If the proxy sends MyReads a
  different address from the one you open, set `AUTH_URL` to the one you
  open, such as `https://books.example.com`. Passkeys and the links in
  the monthly email use it.
- **Home network only?** Caddy can give a local name a certificate of its
  own (`tls internal`), but each phone then has to be told to trust
  Caddy's certificate first.

## All settings

Settings live in `.env`. After changing one, run `docker compose up -d`
to apply it. [.env.example](../.env.example) explains each in more
detail. Your own choices, such as date formats, time zone and theme, are
made in the app instead (on the Account page).

**Needed**

| Setting | What it does |
| --- | --- |
| `POSTGRES_PASSWORD` | The database's password. Set it before the first start. |
| `AUTH_SECRET` | Signs logins. Make one with `openssl rand -base64 32`. Changing it signs everyone out. |

**Often changed**

| Setting | Default | What it does |
| --- | --- | --- |
| `REGISTRATION` | `first` | Who can sign up without an invite link: `first` (only the first account), `open` (anyone) or `closed` (nobody). `DISABLE_REGISTRATION=true`, the older setting, means `closed`. |
| `DISABLE_INVITES` | `false` | `true` turns off invite links, so with registration closed no one new can join. |
| `APP_PORT` | `127.0.0.1:3000` | Where MyReads is published: this machine only, for a proxy in front. `3000` opens it to other devices; set `TRUSTED_PROXY_HOPS=0` with it when nothing sits in front. |
| `GOOGLE_BOOKS_API_KEY` | none | Adds Google Books to search, which often has better descriptions and page counts. |
| `BACKUP_HOUR` | `3` | The hour (UTC) the server saves each night's backups. |
| `BACKUP_KEEP` | `7` | How many nightly backups to keep for each account. |

**Behind a proxy**

| Setting | Default | What it does |
| --- | --- | --- |
| `AUTH_URL` | none | The address you open MyReads at, such as `https://books.example.com`. Only needed when the proxy changes the address. |
| `TRUSTED_PROXY_HOPS` | `1` | How many proxies sit in front of MyReads. `0` for none: everyone then shares one limit on wrong passwords. |

**Email** (see [Email](#email))

| Setting | Default | What it does |
| --- | --- | --- |
| `SMTP_HOST` | none | Your mail server. Without it, no email is ever sent. |
| `SMTP_PORT` | `587` | `587` (STARTTLS) or `465` (TLS). |
| `SMTP_SECURE` | from the port | `true` or `false` to override what the port suggests. |
| `SMTP_USER`, `SMTP_PASSWORD` | none | The login, if your mail server wants one. |
| `SMTP_FROM` | `SMTP_USER` | Who the email comes from, such as `"MyReads <books@example.com>"`. |

**Single sign-on** (see [Single sign-on](#single-sign-on))

| Setting | Default | What it does |
| --- | --- | --- |
| `OIDC_ISSUER` | none | Your identity provider's issuer address. Without it, single sign-on is off. |
| `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | none | The client you made for MyReads at the provider. |
| `OIDC_NAME` | `single sign-on` | What the button says after "Sign in with", such as `Authentik`. |
| `OIDC_NEW_ACCOUNTS` | `on` | `off` lets only accounts linked on the Account page sign in this way. When on, one address can make ten accounts an hour this way, as with sign-up. |

**Rarely needed**

| Setting | Default | What it does |
| --- | --- | --- |
| `READING_REMINDERS` | `on` | `off` stops the server sending reading reminders. |
| `VAPID_SUBJECT` | the project page | A `mailto:` or `https:` address push services can contact about your reminders. |
| `COVER_FETCH_ALLOW_PRIVATE` | `false` | `true` lets MyReads fetch cover images from your own network (and follow a catalogue's redirect there). Leave it off unless you host covers there. |
| `POSTGRES_USER`, `POSTGRES_DB` | `myreads` | The database's user and name. Set before the first start. |
| `DATABASE_APP_ROLE` | `on` | The server connects as a plain role, `<database>_app`, that can only read and change MyReads' rows; the migrations and `myreads` use `POSTGRES_USER`, a superuser in Postgres's image. It's made on the first start, with a password worked out from `POSTGRES_PASSWORD`, so there's nothing to set. `off` runs the server as `POSTGRES_USER` too. |
| `MYREADS_VERSION` | `3` | Which ready-made image to run: see [Updating](#updating). |
| `POSTGRES_IMAGE` | `postgres:16-alpine` | Postgres's image, to pin it by digest (`postgres:16-alpine@sha256:…`). |

Reading reminders need no setup: the server makes its own key the first
time and keeps it in the database.

## Email

The monthly reading email and password resets by email need a mail
server. Each reader then turns the monthly email on for themselves, with
their own address, in Reading > Monthly email on their Account page, and
can give an address for [forgotten passwords](#forgotten-passwords).

Any mail service with SMTP works: your own email provider (Gmail and
others want an app password), a sending service such as Postmark or
Mailgun, or a relay on your network. For example:

```bash
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=books@example.com
SMTP_PASSWORD=your-app-password
SMTP_FROM="MyReads <books@example.com>"
```

Then run `docker compose up -d`, and press **Send it to me** under
Reading > Monthly email to try it.

## Single sign-on

If your other apps sign in through an identity provider such as
Authentik, Authelia, Pocket ID or Keycloak, MyReads can too: the sign-in
page gets a **Sign in with Authentik** button (or whatever you call it).

1. At your provider, make a client for MyReads (Authentik and Pocket ID
   call it an application). It needs:
   - the redirect address `https://<your MyReads address>/api/auth/callback/oidc`,
     such as `https://books.example.com/api/auth/callback/oidc`
   - the scopes `openid`, `profile` and `email`
   - a client secret (a "confidential" client)
2. Add its details to `.env`, and run `docker compose up -d`:

   ```bash
   OIDC_ISSUER=https://auth.example.com/application/o/myreads/
   OIDC_CLIENT_ID=the-client-id
   OIDC_CLIENT_SECRET=the-client-secret
   OIDC_NAME=Authentik
   ```

The issuer is an address your provider shows. Copy it exactly, with or
without the slash at the end:

| Provider | Where to find it | Looks like |
| --- | --- | --- |
| Authentik | The provider's page, "OpenID Configuration Issuer" | `https://auth.example.com/application/o/myreads/` |
| Authelia | Authelia's own address | `https://auth.example.com` |
| Pocket ID | Pocket ID's own address | `https://id.example.com` |
| Keycloak | The realm's address | `https://keycloak.example.com/realms/home` |

For Authelia, the client in its `configuration.yml` needs
`token_endpoint_auth_method: client_secret_basic` (its default).

**Who gets in.** Someone who signs in through the provider and has no
account here gets one, named after their username there, as long as that
name is free. Limit who can use MyReads in the provider itself (in
Authentik, by binding the application to a group). With a provider
anyone can join, such as Google, set `OIDC_NEW_ACCOUNTS=off`, and then
only accounts linked on the Account page can sign in this way.

**People who already have an account** link it themselves: on the
Account page under Signing in, **Link Authentik**, with their password.
MyReads never matches a provider's account to one here by name or email
address alone, since those can often be changed at the provider. When
the names match and nothing is linked, the sign-in page says to sign in
with the password and link it.

**Accounts single sign-on made** have no password. Their owners can set
one on the Account page, after signing in at the provider within the
last ten minutes, and the same goes for adding a passkey, making an API
key or calendar link, or deleting the account. **Sign in again** asks the
provider to ask for the password there and then (`prompt=login`,
`max_age=0`), and MyReads goes by the time the provider says the reader
signed in (`auth_time` in the ID token), not by when it was told: a
provider still signed in from yesterday doesn't count. Authentik,
Authelia, Keycloak and most others send it; with one that doesn't, these
accounts can't make those changes until given a password.
`myreads reset-password` ([Forgotten passwords](#forgotten-passwords))
gives one a password too.

Passwords and passkeys keep working beside single sign-on.

## Backups

There are two kinds, and it's worth having both.

- **Download backup**, on the Account page, saves one reader's whole
  library as a zip: books, reading history, notes, quotes, settings and
  covers. **Restore backup** loads it into any MyReads server. Books
  already there are skipped, so restoring twice is safe.
- **Nightly copies.** Every night the server saves the same zip for every
  account, in the `backups` volume, and keeps the newest 7. Each reader
  sees and downloads their own on the Account page's Backup card.

The nightly copies sit on the same machine as everything else, so they
don't help if that disk dies. Download a backup now and then and keep it
somewhere else, or copy the whole folder of nightly copies off the
server:

```bash
docker compose cp app:/app/data/backups ./myreads-backups
```

Backups are plain zip files holding every library, its notes and the
monthly email's address, so keep copies that leave the server on
encrypted storage: an encrypted disk, or an encrypted backup tool such as
restic or Borg.

What's inside a backup is described in
[BACKUP-FORMAT.md](BACKUP-FORMAT.md), and the addresses a script can
download one from in [API.md](API.md#backups).

### Moving to another server

Install MyReads on the new server, register (with the setup code from
its log), and use **Restore backup** on the Account page with a zip from
the old one. Each reader does the same with their own backup. Accounts,
friends, passkeys and API keys aren't in a backup, so they're made again.

### Moving everything at once

To bring every account along, with its password, friends and all, copy
the database and the covers instead. Both servers need the same version
of MyReads, or the new one a newer 3.x.

1. **On the old server**, in the folder with `docker-compose.yml`, stop
   the app and save both to files:

   ```bash
   docker compose stop app
   docker compose exec -T db pg_dump -U myreads -Fc myreads > myreads.dump
   docker run --rm -v myreads_covers:/covers -v "$PWD":/out alpine \
     tar -czf /out/covers.tgz -C /covers .
   ```

2. **On the new server**, get the code as in [Install](#install), but
   don't start MyReads yet. Copy `.env`, `myreads.dump` and `covers.tgz`
   from the old server into the folder.
3. Load them into the new, empty server, then start it:

   ```bash
   docker compose create
   docker compose up -d --wait db
   docker compose exec -T db pg_restore -U myreads -d myreads \
     --no-owner --no-privileges < myreads.dump
   docker run --rm -v myreads_covers:/covers -v "$PWD":/in alpine \
     tar -xzf /in/covers.tgz -C /covers
   docker compose up -d
   ```

If you changed `POSTGRES_USER` or `POSTGRES_DB`, use yours in place of
`myreads` after `-U`, after `-d` and after `-Fc`. Keep the same address
if you can: passkeys only work on the address they were made on. The two
files hold every library on the server, so delete them once the new
server works. The old server's nightly copies stay there.

## Updating

```bash
cd MyReads
git pull
docker compose up -d --pull always
```

`git pull` brings the newest `docker-compose.yml` and docs, and `--pull
always` downloads the newest MyReads and PostgreSQL 16, then restarts
whatever changed. Database changes are applied by themselves when the app
starts. Read first what each version asks of you, in
[Upgrading](UPGRADING.md) or under "Before you update" in the
[release notes](https://github.com/dagfinn2000/MyReads/releases).

**Which version.** `MYREADS_VERSION` in `.env` picks the image:

| Value | What you get |
| --- | --- |
| `3` (the default) | The newest 3.x release. Its notes say if there's anything to do first, such as 3.1's check of `AUTH_SECRET`. |
| `3.2.1` | Exactly that version, until you change it. |
| `edge` | The newest code, before it's released, to try things early. |
| `3.2.2@sha256:…` | Exactly that image, which can't be swapped for another under the same name. `docker buildx imagetools inspect ghcr.io/dagfinn2000/myreads:3.2.2` shows the digest. |

A new major version (4) is never downloaded by itself, since it may ask
you to do something first; its release notes say what.

**Building it yourself.** `docker compose up -d --build` builds MyReads
from the code in this folder instead, which takes a few minutes and about
2 GB of memory. The result has the same name as the ready-made image, so
the next `--pull always` puts the ready-made one back. Docker keeps what
it compiled for the next build; `docker builder prune` frees that space.

**Checking where an image came from.** Each one is signed by the GitHub
workflow that built it, from this repository's code.
[GitHub's CLI](https://cli.github.com/) checks it:
`gh attestation verify oci://ghcr.io/dagfinn2000/myreads:3 --repo
dagfinn2000/MyReads`.

**From 2.x to 3.0**, read [Upgrading](UPGRADING.md#from-2x-to-30) first: the
database can only be upgraded from 2.5.

## Where your data is

Everything lives in three Docker volumes:

| Volume | What's in it |
| --- | --- |
| `pgdata` | The database: every book, note and setting |
| `covers` | Cover images |
| `backups` | The nightly copies, a folder for each account |

`docker compose down` stops MyReads and keeps them. **`docker compose
down -v` deletes them**, and with them your whole library.

## Cleaning up cover images

Cover images that no book uses any more, for example from an upload you
never saved, stay on disk, as does a photo you no longer have as your
background. To see how many there are, then delete them:

```bash
docker compose exec app node scripts/prune-covers.mjs        # report only
docker compose exec app node scripts/prune-covers.mjs --yes  # delete
```

Files less than a day old are always kept. Old book-search results are
cleaned up by themselves, once a day and when the app starts.

## Forgotten passwords

With [email](#email) set up, readers can reset a forgotten password
themselves. On the Account page, under Signing in > Password reset by
email, they give an address and confirm it from its inbox. Then **Forgot
your password?** on the sign-in page emails them a link to choose a new
one. The link works once, for an hour, and goes only to that confirmed
address. Its address is `AUTH_URL`, or the address they had MyReads open
at when they confirmed.

Without email, or for an account with no address, you give them a new
password. In the folder with `docker-compose.yml`:

```bash
docker compose exec app myreads users                  # who has an account
docker compose exec app myreads reset-password dagny   # a new password for dagny
```

It prints a new password made of five groups of four letters and digits,
such as `k7pm-xq4r-n2wd-h9ft-c3vb`. Give it to them, and ask them to
choose their own with **Change password** on the Account page. Every
browser they were signed in on is signed out, and the security log gets a
`"password-reset"` line. This works for your own account too.

After many wrong tries, signing in to that account stays locked for up
to 15 minutes. `docker compose restart app` ends that at once.

Running from source, `npm run myreads -- users` does the same.

## Dashboards and scripts

Each reader can make API keys on their Account page, under **API keys**,
for a dashboard such as [Homepage](https://gethomepage.dev), for Home
Assistant, or for scripts of their own. A key reads that reader's library
and stats through `/api/v1`, and logs reading only if they allow it. The
addresses, and ready-to-paste settings for Homepage and Home Assistant,
are in [the API](API.md#reading-data-with-an-api-key). There is nothing to
set up on the server.

## Who signed in: the security log

MyReads writes a line to its log for every sign-in, failed sign-in,
sign-out and sign-up, and for every change to how an account is
protected: a new password, a password reset by you or by an emailed
link, a passkey added or removed, single sign-on linked or unlinked, an
address for resets confirmed or removed, an API key or calendar link
made or deleted, "Sign out everywhere else", a backup restored, an
account deleted. So does everything that lets something else see into a
library: reminders turned on in a browser, a new friend, an invite link
made, a sharing switch or a shared shelf, an address for the monthly
email, Your own CSS saved. A password change or reset writes what it
turned off with it (`account-secured`). An asked-for reset link and an
API key that isn't the server's get a line too. Each says when, which
account and from which address. Passwords, API keys, email addresses,
CSS and session cookies are never written.

```bash
docker compose logs app | grep '"security"'                 # everything
docker compose logs app | grep '"sign-in-failed"'           # wrong passwords
docker compose logs app | grep '"username":"dagny"'         # one account
```

Docker keeps the last 100 MB of the log (ten files of 10 MB), which is
months of a household's sign-ins. Errors are logged the same way, with
`"kind":"server-error"`.

## If you think your server was broken into

For example after the security log shows sign-ins you don't recognise:

1. **Sign everyone out.** Make a new secret with `openssl rand -base64
   32`, put it in `.env` as `AUTH_SECRET`, and run `docker compose up -d`.
   Every session ends at once.
2. **Have every reader change their password**, with **Remove my
   passkeys too** ticked if someone may have known it (they add theirs
   again after). A new password, or one you give with `myreads
   reset-password`, also turns off what a session alone could have set
   up to keep seeing in: reminders on every browser, the calendar link,
   API keys, open invite links and the monthly email. Each reader then
   looks over their friends and what they share (Friends) and Your own
   CSS (Account › Look), which stay. Change `POSTGRES_PASSWORD` too if
   `.env` may have been read ([how](#when-something-goes-wrong)).
3. **Read the log** to see what happened and since when:
   `docker compose logs app | grep '"security"'`
   ([the security log](#who-signed-in-the-security-log)).
4. **Restore if needed.** If libraries were changed or deleted, each
   reader can restore a backup from before it happened on the Account
   page's Backup card.
5. **Update MyReads** ([Updating](#updating)), and if you think MyReads
   itself had a hole, report it privately
   ([SECURITY.md](../SECURITY.md)).

## When something goes wrong

Start with what the app says:

```bash
docker compose ps            # is it running, and healthy?
docker compose logs -f app   # what it's doing (Ctrl+C to stop watching)
```

**`docker compose up` stops with "Set POSTGRES_PASSWORD in .env" or "Set
AUTH_SECRET in .env".** The value is missing from `.env`, or `.env` isn't
in the folder you ran the command in.

**Other devices say "Unable to connect", though it works on the server
itself.** MyReads is published only on the machine it runs on unless
`.env` says otherwise, which is new in 3.2.2. With no proxy in front, put
`APP_PORT=3000` and `TRUSTED_PROXY_HOPS=0` in `.env`. With a proxy on
another machine, set only `APP_PORT`
([Keep the side door closed](#keep-the-side-door-closed)). Then run
`docker compose up -d`. Your library is untouched. `docker compose ps`
shows where it's published: `127.0.0.1:3000` is this machine only,
`0.0.0.0:3000` is every device.

**Making the first account asks for a setup code.** It's in the server's
log, and this shows it too: `docker compose exec app myreads setup-code`.

**Everyone has to sign in again after an update.** That's expected with
3.1 and, over https, with 3.2.2. Otherwise `AUTH_SECRET` has changed.

**The app keeps restarting, and its log says "AUTH_SECRET is still the
example value" (or "is N characters long", or "is a simple pattern").**
Make a real one with `openssl rand -base64 32`, put it in `.env` as
`AUTH_SECRET`, and run `docker compose up -d`. A new secret signs everyone
out once.

**The page doesn't open after the first start.** Wait until `docker
compose ps` says `healthy`; the first start sets up the database. If the
log says it's building MyReads, the ready-made image couldn't be
downloaded (no internet, or a machine that isn't 64-bit), and the build
takes a few minutes.

**The app keeps restarting, and its log says authentication failed.**
`POSTGRES_PASSWORD` was changed after the first start, but the database
keeps the password it was made with. Put the old one back in `.env`, or
change it in the database to match (with your `POSTGRES_USER`, if you
changed that too):

```bash
docker compose exec db psql -U myreads -c "ALTER USER myreads PASSWORD 'the-new-password'"
```

The server's own role (`DATABASE_APP_ROLE`) follows by itself on the next
start, so it never needs this.

**Pages say "MyReads can't reach its database".** MyReads is running, but
the database isn't answering. `docker compose ps` shows whether `db` is up,
and `docker compose logs db` says why not. Nobody is signed out: pages come
back by themselves once the database answers. For an uptime monitor,
`/api/health` answers 200 when MyReads and its database are both up, and
503 when the database isn't.

**The barcode camera, reminders, installing or offline don't work.** They
need https: see [HTTPS, for your phone](#https-for-your-phone). The camera
also needs Chrome or Edge; in other browsers, type the ISBN instead.

**Restoring a backup or uploading a cover fails behind nginx.** Add
`client_max_body_size 200m;` (see [With nginx](#with-nginx)).

**"Sign in with" says it didn't work.** The app's log says why
(`docker compose logs app | grep auth`). Usually `OIDC_ISSUER` doesn't
match what the provider calls itself (copy it exactly), the server can't
reach the provider, or the provider's redirect address doesn't match
yours (check `AUTH_URL` behind a proxy).

**Passkeys won't work.** They need https, and they belong to the address
they were made on. If the proxy changes the address, set `AUTH_URL`.

**Everyone gets "Too many failed attempts" after a few wrong passwords.**
More than one proxy sits in front of MyReads; set `TRUSTED_PROXY_HOPS` to
how many there are.

**Search finds nothing.** The book catalogues are on the internet, so the
server needs to reach them. Answers are kept for a week, and when a
catalogue is down MyReads uses the last answer it got, so a search that
worked before keeps working.

**Someone has forgotten their password.** With email set up and an
address confirmed, **Forgot your password?** sends them a link.
Otherwise give them a new one: see
[Forgotten passwords](#forgotten-passwords).

**The monthly email doesn't arrive.** Check that `SMTP_HOST` is set, then
press **Send it to me** in Reading > Monthly email: it says what went
wrong. Look in the spam folder too.
