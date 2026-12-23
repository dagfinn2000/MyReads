# MyReads

A library and reading tracker you run on your own server. Keep track of
the books you own, what you're reading and what you thought of them.

![The library page with status shelves, search, filters and covers](docs/library.png)

## What it does

- **Add books** by searching Open Library and other catalogues, by
  scanning the barcode with your phone, a whole shelf at a time, or bring
  your whole library over from Goodreads or StoryGraph.
- **Track your reading:** the page you're on, your pace, a reading
  timer, a daily goal and reminders, on a home page of cards you arrange.
  See when you'll finish each book on your list, with the days books are
  due in your calendar app. Logging works offline too.
- **Organise your library** with shelves (each with an emoji and a
  colour, if you like), smart shelves that fill themselves, tags, series,
  moods, languages and translators, who recommended what, fields of your
  own, and a note of who has borrowed what.
- **Keep notes and quotes** tied to a page or chapter, a spoiler-free
  list of who's who, and the words you look up, to practise as
  flashcards. Bring in your Kindle highlights, and take it all to your
  notes app as Markdown.
- **See your stats:** books and pages per year, a calendar of your
  reading days and streaks, goals, challenges and a reading bingo card,
  and a year in review that plays like a story.
- **Visit the reading room:** your library drawn as a pixel-art house to
  decorate, with a little you reading in the armchair.
- **Make it yours** with 204 themes, forty of which restyle the whole
  app, or make your own in the theme studio from any colours, a book's
  cover or a photo, and share it as a link or a file. Wear a whole look
  (theme, fonts, covers and all) in one go, and save or share your own.
  Put a photo behind the pages, choose from about 150 fonts, and switch
  any animation off.
- **Share with friends** on the same server, if you like: what you're
  reading, a shelf or two, and books to lend each other.
- **Keep it safe:** download everything as one zip and restore it on any
  MyReads server. The server also saves a copy every night.
- **Fit into your server:** ready-made images for PCs and the Raspberry
  Pi, sign-in through Authentik, Authelia, Keycloak or another identity
  provider, and API keys for Homepage, Home Assistant and your scripts.

It works on a phone and installs on the home screen like an app. Each
person gets their own account and library, and shares nothing until they
choose to.

Left out on purpose: anyone outside your server, and recommendations of
books you don't have.

**Read more:** every feature, page by page, in
[docs/FEATURES.md](docs/FEATURES.md), every theme in
[docs/THEMES.md](docs/THEMES.md), and what's new since 2.x in
[docs/WHATS-NEW-3.0.md](docs/WHATS-NEW-3.0.md).
[All the docs](docs/README.md) are listed by what you want to do.

<details>
<summary>More screenshots: book page, Now reading, stats, year in review, reading room, themes, theme studio</summary>

**Book page**: details, the rest of the series, shelves, and your own
reading.

![Book page](docs/book-page.png)

**Now reading**: the daily goal, a reading timer, the reading log, On this
day and Up next.

![Now reading, with the daily goal met, a timer running and the Up next list](docs/now-reading.png)

**Stats and reading goals**:

![Stats page](docs/stats.png)

**Year in review**:

![Year in review](docs/year-in-review.png)

**Reading room**: a cottage in autumn by day, and a castle in winter by
lamplight.

![The reading room as a cottage in autumn, with a book's title showing over its spine](docs/room.png)

![The reading room as a castle in winter, in a dark theme](docs/room-dark.png)

**Themes**: a dark theme, and the palette menu (here on Frost).

![Library in a dark theme](docs/library-dark.png)

![The palette menu: how your theme changes, your looks, search, your own themes, favourites, then every theme by kind](docs/themes.png)

**Theme studio**: a theme of your own, worn by the whole page while you
make it.

![The theme studio changing a theme of your own: a pink gradient behind glass cards, a preview, and how well it reads](docs/theme-studio.png)

</details>

## Install

You need [Docker](https://docs.docker.com/get-docker/) with Docker
Compose.

1. Get the code and make a settings file:

   ```bash
   git clone https://github.com/dagfinn2000/MyReads.git
   cd MyReads
   cp .env.example .env
   ```

2. Open `.env` and change two values:
   - `POSTGRES_PASSWORD`: any long random string.
   - `AUTH_SECRET`: paste the output of `openssl rand -base64 32`.

3. Start MyReads:

   ```bash
   docker compose up -d
   ```

4. Open <http://localhost:3000> on the same computer. MyReads asks for a
   setup code before the first account, so nobody else can make it
   first. Get it with `docker compose logs app | grep "setup code"`.
   Then make your account and add your first book.

MyReads only answers on the computer it runs on until you
[put a proxy in front](docs/SELF-HOSTING.md#https-for-your-phone). To try
it from other devices first, set `APP_PORT=3000` and
`TRUSTED_PROXY_HOPS=0` in `.env` and run `docker compose up -d` again.

The first start downloads MyReads, made for PCs, servers and the
Raspberry Pi (4 or 5, with a 64-bit system).

## Next steps

- **Invite the others.** Sign-up closes once your own account exists.
  Bring others in with an invite link from your Friends page, or set
  `REGISTRATION=open` in `.env` to let anyone sign up.
- **Add HTTPS for your phone.** The barcode camera, reminders, installing
  the app and working offline need an `https://` address.
  [Here's how](docs/SELF-HOSTING.md#https-for-your-phone), with examples
  for Caddy and nginx.
- **Keep a backup elsewhere.** Download one from the Account page now and
  then. The server's nightly copies sit on the same disk as your library.
- **Update** with `git pull` and `docker compose up -d --pull always`.
  What changed is on the [Releases](https://github.com/dagfinn2000/MyReads/releases)
  page, and [Upgrading](docs/UPGRADING.md) lists what each version asks
  you to do first. Read it before updating from 2.x.

**[Running your server](docs/SELF-HOSTING.md)** has the rest: every
setting, email, backups, moving to another server, and what to do when
something goes wrong.

## Security and privacy

[How MyReads protects your data](docs/SECURITY-MODEL.md) says what it
defends against and has a checklist for running a server safely.
[What MyReads keeps about you](docs/PRIVACY.md) is a page to share with
the people who use your server. Found a security problem? Report it
privately, as [SECURITY.md](SECURITY.md) explains.

## Development

MyReads is a [Next.js](https://nextjs.org/) app with PostgreSQL and
[Prisma](https://www.prisma.io/). [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)
explains how to run it from source, the tests, and how the code is laid
out.

## License

[MIT](LICENSE)
