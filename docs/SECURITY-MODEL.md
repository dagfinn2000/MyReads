# How MyReads protects your data

What MyReads defends, against whom, the rules its code keeps to do it,
the risks it knowingly accepts, and a checklist for running a server
safely. It's written for whoever runs a MyReads server and for anyone
changing the code. To report a problem, see [SECURITY.md](../SECURITY.md).

- [What it protects, and from whom](#what-it-protects-and-from-whom)
- [Where the boundaries are](#where-the-boundaries-are)
- [Rules the code keeps](#rules-the-code-keeps)
- [Risks it accepts](#risks-it-accepts)
- [Checklist for running a server](#checklist-for-running-a-server)

## What it protects, and from whom

Each reader's library is theirs: books, ratings, reviews, notes, quotes,
reading history, settings, and optionally an email address. Friends see
only what each reader chooses to share with them.

MyReads is built to hold up against:

- **Strangers on the internet** who find the server: they can't sign up
  (sign-up closes after the first account, and that one needs the setup
  code from the server's log; single sign-on makes accounts only for
  people the provider lets in, unless `OIDC_NEW_ACCOUNTS` is off, ten an
  hour from one address at most), guess passwords (15
  characters at least, common ones refused, ten wrong tries lock a name
  for 15 minutes), or reach anything without signing in.
- **Other readers on the same server**, friends included: they see only
  what's shared with them, never another library, and can't act on one.
- **Other websites** a reader visits while signed in: they can't make
  MyReads do anything, read from it, or show it in a frame.
- **A stolen or left-behind session cookie**: Sign out ends it on the
  server, "Sign out everywhere else" and a password change end all of
  them, and every session ends 30 days after sign-in. Signing out also
  stops reading reminders to that browser and forgets its saved pages.
  A session alone can't add or remove a way in (a passkey, an API key,
  the calendar link, the reset address, a sign-on link): each asks for
  the password. What it can set up without one (reminders to a browser,
  invite links, the monthly email's address) ends with a password change
  or reset, and is in the security log; Your own CSS can't reach another
  server (`src/lib/secure-account.ts`, `src/lib/own-css.ts`).
- **Book data from the internet**: catalogue answers, cover addresses and
  imported files are treated as untrusted text and pictures, never as
  code.

It does not defend against someone who controls the server itself, its
database or its `.env` file: they can read everything, and give any
account a new password (`myreads reset-password`, which the security log
records). Keep those safe
([checklist](#checklist-for-running-a-server)).

## Where the boundaries are

```
reader's browser ──https──▶ reverse proxy ──▶ MyReads app ──▶ PostgreSQL
                                                │
                                                ├──▶ book catalogues (Open Library, nb.no, Google Books)
                                                ├──▶ cover image hosts
                                                ├──▶ browsers' push services (reminders)
                                                ├──▶ your identity provider (single sign-on)
                                                └──▶ your mail server (monthly email, password resets)
```

- **Browser to app.** Everything the browser sends is checked on the
  server: who's signed in (an encrypted cookie, checked against the
  database), what they may touch, and that the input has the right shape
  and size. Pages run only scripts the server marked for that page.
- **Scripts and apps to app.** Dashboards and scripts reach `/api/v1`
  with an API key a reader made, which acts only for that reader, only
  there, and only reads unless the reader let it log reading.
- **Proxy to app.** The app trusts the proxy's word about the visitor's
  address (`TRUSTED_PROXY_HOPS`) for its rate limits. Nothing else is
  taken from the proxy on trust.
- **App to the internet.** Every address the server fetches (covers,
  catalogues, push services) is checked first, every redirect too, and the
  connection goes to the very address that was checked: nothing on your
  own network or the machine itself, unless `COVER_FETCH_ALLOW_PRIVATE=true`.
  What comes back is only the other server's word: a catalogue's answer is
  read up to 2 MB (counted after unzipping) and cut to the books asked for,
  a cover up to 5 MB and 32 megapixels, and cover downloads take turns, so
  a server that answers slowly holds up only a few of them.
- **App to database.** One database, which the server reads and writes as a
  plain role with no other powers; only the migrations and `myreads` use
  the database's owner. Every query about a reader's things names that
  reader.

## Rules the code keeps

These hold for every change. A pull request that breaks one needs a
written reason.

| Rule | Where |
| --- | --- |
| Every page, server action and API route resolves the session through the full check (`auth()`), which reads the database; the proxy's lighter check is only a first gate. | `src/auth.ts`, `src/proxy.ts` |
| Every query for a reader's data includes their user id; friends' access goes through the sharing rules. | `src/lib/actions/`, `src/lib/sharing.ts`, `src/lib/friends-rules.ts` |
| No query is built from strings: raw SQL only through Prisma's tagged templates. | `$queryRaw`/`$executeRaw` call sites |
| Scripts run only with the page's nonce (`'strict-dynamic'`), no `eval`, no plugins, no frames of MyReads elsewhere. | `src/lib/csp.ts`, `next.config.ts` |
| Text is never put into HTML as HTML; the few `dangerouslySetInnerHTML` sites carry only markup the code itself wrote. | `src/app/layout.tsx`, `src/components/stars.tsx` |
| Outgoing requests go through the address check that pins the connection, hop by hop, except single sign-on's, which go only to the provider the server's owner set in `OIDC_ISSUER`, often on the same network. | `src/lib/net-guard.ts`, `src/lib/guarded-fetch.ts` |
| Every picture the server reads is opened with a ceiling of 32 megapixels, and uploads and downloads above it are refused, since a small file can hold a picture that takes seconds to shrink. Next's own image optimizer is off. | `src/lib/picture-size.ts`, `next.config.ts` |
| Cover downloads after a save take turns: four at once for the server, two for one reader, and a host that took too long isn't asked again for ten minutes. | `src/lib/cover-localize.ts` |
| Request bodies and zip entries are read with a ceiling, also on the addresses anyone can reach, such as sign-up. | `src/lib/capped-read.ts`, `src/app/api/register/route.ts` |
| Routes that change data or build downloads refuse requests from other sites' pages. | `src/lib/request-site.ts` |
| Passwords are stored only as bcrypt hashes (cost 12); new ones need 15 characters and aren't common. | `src/app/api/register/route.ts`, `src/lib/password-rules.ts` |
| Passwords are checked and hashed one at a time, with a short line waiting; more than that are told the server is busy, so a flood of sign-ins can't hold up the rest of MyReads. | `src/lib/password-work.ts` |
| Limits per address (wrong passwords, sign-ups, reset links, passkeys, wrong API keys) count an IPv6 network of 64 bits as one address, and signing in to one account doesn't wipe out wrong guesses at others. | `src/lib/ip-address.ts`, `src/auth.ts` |
| Passkeys need the device to check it's you (user verification). Their challenges are signed rather than kept until answered, so no number of others asked for can push one out; each works once. | `src/lib/webauthn.ts`, `src/lib/passkeys.ts` |
| A new server's first account needs the setup code it prints in its log (made from `AUTH_SECRET`), so whoever reaches it first can't take it. | `src/lib/registration.ts`, `src/app/api/register/route.ts` |
| MyReads is published on `127.0.0.1:3000` unless `APP_PORT` says otherwise, so the address a visitor claims comes from a proxy on the same machine. | `docker-compose.yml` |
| An address that looks like a file's name and isn't one MyReads serves is a 404 before the session is looked at, and covers, backups and textures go out without a renewed session cookie, so a proxy that caches by extension can't keep a reader's page or cookie. | `src/lib/stray-file.ts`, `src/proxy.ts` |
| Single sign-on finds an account only by the provider's own id for the person, never by a name or email address; linking one to an existing account takes its password. Auth.js checks state, PKCE, nonce and the ID token. | `src/lib/sso.ts`, `src/auth.ts` |
| An account without a password (made by single sign-on) proves it's its owner by a sign-in at the provider in the last ten minutes, by the provider's own `auth_time`; "Sign in again" sends `prompt=login` and `max_age=0`. A link to single sign-on is finished only by the sign-in its Link button started: any other started in the browser takes it away. | `src/lib/password-check.ts`, `src/lib/sso-rules.ts`, `src/app/api/auth/[...nextauth]/route.ts` |
| API keys are kept only as scrypt hashes, shown once, made only after the password, and work only under `/api/v1`, which takes no session cookie. | `src/lib/api-keys.ts`, `src/lib/api-v1.ts` |
| A password reset by email goes only to an address its reader confirmed from its inbox after typing their password. Its link is signed, works once and for an hour, points at `AUTH_URL` or the site the address was confirmed from (never a requested Host), and asking for one says nothing about which accounts exist. Changing or removing the address ends every link already sent. With no proxy (`TRUSTED_PROXY_HOPS=0`) the `X-Forwarded-Host` and `-Proto` a request brings are ignored. | `src/lib/password-reset.ts`, `src/lib/actions/password-reset.ts`, `src/lib/passkeys.ts` |
| The monthly email goes only to an address its reader confirmed by a link sent to it; giving another address needs confirming again, and neither the form nor a restored backup can say one is confirmed. | `src/lib/monthly-email-confirm.ts`, `src/lib/actions/monthly-email.ts` |
| The server won't start with a missing, example or short `AUTH_SECRET`. | `src/lib/auth-secret.ts` |
| Sign-ins, failures and account changes go to the security log; passwords, tokens and email addresses never do. Warnings alike are written ten a minute for one address and 120 a minute in all, the last one saying so, so a flood of refused requests can't push older lines out of the kept log. | `src/lib/security-log.ts` |
| A list with a cap (saved views, smart shelves, invite links, friend requests, asks to borrow, Up next, API keys, passkeys, browsers taking reminders, challenges) is counted and added to under a lock on the reader's list, and each sign-in try is counted before its password is checked, so a burst sent at once stops at the limit. | `src/lib/list-lock.ts`, `src/auth.ts` |
| A photo a reader uploads is shown only to them, and to a friend on a book of theirs the friend may see; never by its name alone, or because another reader put it on a book, a backup or the photo behind their own pages. A friend's copy of the book gets a copy of the photo, and deleting the account deletes every photo it uploaded. | `src/lib/cover-access.ts`, `src/lib/cover-uploads.ts`, `src/app/api/covers/[filename]/route.ts` |
| A smart shelf whose rules no longer pick anything out (a filter renamed since they were saved) shows no books, so sharing one never shares the whole library. | `src/lib/library-where.ts` |
| A friend can lend a reader 50 books they didn't ask for at most, and the reader can remove any lent to them. Unfriending unlinks every loan between the two. | `src/lib/friend-loans.ts`, `src/lib/actions/loans.ts`, `src/lib/actions/friends.ts` |
| In Docker the server connects to Postgres as a plain role that can only read and change MyReads' rows, with a password made from the superuser's that tells nothing about it; only the migrations and `myreads` use the superuser Postgres's image makes. SQL slipped into a request couldn't read the database machine's files, run programs there or change the tables. | `scripts/app-database-role.mjs`, `docker-entrypoint.sh` |
| Both containers run with `no-new-privileges`, no Linux capabilities (Postgres keeps the five it needs to hand its folders to its own user) and a read-only file system: MyReads writes only to its volumes and two in-memory folders. The database address is made from the `POSTGRES_*` values with the password encoded. | `docker-compose.yml`, `scripts/database-url.mjs` |
| On https the session cookie is named `__Host-`, as Auth.js's CSRF cookie already was, so a browser keeps it for this one host only: a page on another host under the same domain can't set one to sign a reader in as someone else, or toss one to sign them out. | `src/lib/session-cookie.ts`, `src/auth.ts`, `src/proxy.ts` |
| Each security fix comes with a test that fails without it. | `*.test.ts` |

CI runs lint, the type check, the unit and database tests, a Docker
start, CodeQL's security queries and `npm audit` on every change
(`.github/workflows/`).

## Risks it accepts

Each was weighed in an audit and left as it is, for the reason given.
Finding IDs refer to the NIST-mapped audit of 17 December 2026.

| Risk | Why it's accepted | Finding | Since |
| --- | --- | --- | --- |
| Pages may load pictures from any site. A friend can set a cover to an address on their own server and see when you look at their shelf. | Covers can be any web address. Downloading remote covers to the server would close it, and is planned. Styles and fonts come only from this site, and Your own CSS can't reach another server (lib/own-css.ts). | T-09 | 2026-12-11, narrowed 2026-12-22 |
| Ten wrong passwords lock password sign-in for that name for 15 minutes, whoever typed them. | It stops guessing. Passkey sign-in still works during a lock. | T-11 | 2026-12-11 |
| Usernames can be found out: sign-up says when one is taken, and friend requests say whether a name exists. | Usernames are meant to be shared with friends, and sign-up is closed by default. Sign-in itself never tells. | T-14 | 2026-12-11 |
| Nightly backups are plain zip files. | They sit in a Docker volume readable only by the app, beside a database that isn't encrypted either. Keep copies you take off the server encrypted ([Backups](SELF-HOSTING.md#backups)). | T-15 | 2026-12-17 |
| Sign-in runs on Auth.js 5, still a beta, which its team now maintains for security fixes only. | Fixes still arrive; the version is pinned and moves only through the weekly dependency check. Passkeys are MyReads' own code. A supported replacement is to be chosen during 2027. | T-12 | 2026-12-17 |
| The Docker base images, and the images `docker-compose.yml` runs, are named by tag, not pinned by digest. | Each rebuild and update then gets Alpine's, Node's and Postgres's security fixes without anyone having to move a pin; a forgotten pin would leave known holes in place. Whoever wants the exact image can pin it with `MYREADS_VERSION` and `POSTGRES_IMAGE` ([Updating](SELF-HOSTING.md#updating)). | T-13 | 2026-12-17, narrowed 2026-12-23 |
| With `TRUSTED_PROXY_HOPS=0` (no proxy), every visitor shares one limit on wrong passwords. | The app can't see a visitor's own address then, and one shared limit is safer than one each visitor can dodge. A proxy is the better setup. | T-04 | 2026-12-17 |

## Checklist for running a server

- [ ] `AUTH_SECRET` made with `openssl rand -base64 32` (MyReads refuses
      to start without a good one).
- [ ] `POSTGRES_PASSWORD` long and random.
- [ ] `.env` readable only by you (`chmod 600 .env`), and never committed.
- [ ] Sign-up left at `REGISTRATION=first`; others join with invite links.
- [ ] Facing the internet: behind a proxy with https
      ([HTTPS, for your phone](SELF-HOSTING.md#https-for-your-phone)),
      the proxy sending `Strict-Transport-Security`, and `APP_PORT` left
      at `127.0.0.1:3000` so port 3000 can't be reached around it.
- [ ] `TRUSTED_PROXY_HOPS` matching the number of proxies in front.
- [ ] Backups copied off the server now and then, to encrypted storage.
- [ ] Updated when a release says it fixes something
      ([Updating](SELF-HOSTING.md#updating)); watch the repository's
      releases to hear about them.
- [ ] Now and then, a look at the security log for failed sign-ins
      ([Who signed in](SELF-HOSTING.md#who-signed-in-the-security-log)).
