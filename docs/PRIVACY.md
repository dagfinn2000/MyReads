# What MyReads keeps about you

What a MyReads server stores about each reader, who else sees any of it,
and how long it's kept. Whoever runs a server can hand this page to the
people who use it, and change it to fit their own server: who runs it,
how to reach them, and how often backups leave the machine.

Everything below lives on the server you sign in to. MyReads sends
nothing to its makers, has no analytics, and shows no ads. It asks search
engines not to list the server or its sign-in page (`robots.txt` and a
`noindex` tag).

## What's kept

| What | Why | Where |
| --- | --- | --- |
| Your username | To sign you in, and so friends can find you | Database |
| Your password, as a bcrypt hash (never the password itself) | To check it when you sign in | Database |
| Your passkeys' public keys and the names you give them (never anything secret) | To check a passkey sign-in | Database |
| With single sign-on: your identity provider's id for you, and your email address or username there | To know it's you when you sign in that way | Database |
| API keys you make: a fingerprint of each (never the key), its name, and when it was last used | To check a key when a script or app uses it | Database |
| Your books, shelves, ratings, reviews, notes, quotes, moods, reading history, goals, challenges, loans and settings | It's your library | Database, and in backups |
| Cover photos and photos behind your pages that you upload, and that they're yours | To show them, to you and to friends who may see that book | The `covers` folder, and the database |
| Your email address, only if you give one for the monthly email | To send it | Database (your settings), and in backups |
| An email address for password resets, only if you give one, and the address of the server you confirmed it from | To send a link when you forget your password | Database |
| A calendar link, only if you make one: a fingerprint of it (never the link), and when it was last used | To know whose calendar to show | Database |
| A place for the weather, only if you turn on Weather outside, rounded to about 10 km | To ask what the weather is | Database (your settings) |
| Each browser that takes reading reminders: its push address and a name like "Firefox on Linux" | To send the reminder | Database |
| Your friends, what you share with them, looks you've shared, and invite links you've made | For sharing | Database |
| Sign-ins, failed sign-ins and account changes, with your username and the address you came from | To notice and trace a break-in | The server's log |
| The addresses that recently got a password wrong | To slow down guessing | The server's memory, only for 15 minutes to an hour |

## Who else sees it

- **Your friends** on the same server see what you share with them under
  Friends › What friends can see, and the shelves you share. Nothing else.
  A photo you uploaded is shown to you, and to a friend only on a book of
  yours they may see; the photo behind your pages to nobody else. A friend
  who takes or borrows the book gets a copy of the photo of their own.
- **Everyone on the server** sees a look you share with Everyone on this
  server, with your username as who made it.
- **Anyone with your calendar link**, if you make one, sees the books and
  days in it without signing in. Make a new link, or change your
  password, and the old one stops working.
- **Whoever runs the server** can read everything on it, as with any
  self-hosted app.
- **Book catalogues.** When you search for a book or scan a barcode, the
  server sends what you typed, or the ISBN, to Open Library
  (openlibrary.org) and the National Library of Norway (api.nb.no), and
  to Google Books (googleapis.com) if the server has a key for it. They
  see the server's address, not yours, and nothing about who asked.
- **Cover hosts.** Your browser loads covers from wherever they're kept,
  such as covers.openlibrary.org, so those sites see your address. A
  cover you upload, or one the server saved, comes from the server
  itself.
- **Open-Meteo** (open-meteo.com), only with Weather outside on: your
  browser asks it for the weather at your rounded place.
- **Push services**, only with reading reminders on: the server sends an
  encrypted reminder through your browser's own service (Google's,
  Mozilla's or Apple's), which can't read it.
- **Your server's mail service**, only if you give an email address: it
  carries the monthly email, the links that confirm an address, and
  password resets.
- **Your identity provider**, only with single sign-on: it knows when you
  sign in to MyReads through it, and nothing of what's in your library.

## What's kept in your browser

- A cookie that keeps you signed in, for at most 30 days.
- The pages you opened lately, so they open without a connection. Signing
  out removes them.
- Reading you logged offline, until it's sent, and a reading timer that's
  running.
- What you chose for that device alone, such as a theme or text size, and
  the last changes to your look, so you can undo them.

There are no cookies for ads or tracking.

## How long it's kept

- **Your library** is kept until you delete it.
- **A book you delete** waits 30 days in Recently deleted, then goes for
  good.
- **Nightly backups** keep the newest 7 copies of each library by default
  (`BACKUP_KEEP`).
- **Book search answers** are used again for a week, and kept for a month
  so a search still works when a catalogue is down. They're kept by what
  was searched for, not by who searched.
- **The security log** keeps the newest 100 MB, which is months on a
  household's server.
- **A session you sign out of** is remembered for up to 30 days, so a
  copy of its cookie can't be used.
- **Delete account**, on the Account page, removes your library,
  covers, every photo you uploaded (one you never kept on a book too),
  settings, passkeys, API keys, friends and the server's backups of it at
  once. A friend's list of books they lent keeps the name you had on a
  book they lent you, the way it keeps a name they typed for someone
  without an account: it's their record of who had their book. Lines in
  the security log stay until the log rotates out. A backup you
  downloaded yourself is yours to delete.

## Taking it with you

**Download backup** on the Account page saves everything in your library
as a zip, and **Download CSV** saves it in the layout Goodreads and
StoryGraph import. Both work at any time, and need nobody's permission.
