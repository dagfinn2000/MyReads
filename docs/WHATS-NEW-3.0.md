# What's new in 3.0

MyReads 3.0 lets readers on the same server share with each other, brings
your books over from Goodreads or StoryGraph, and puts the settings in
order. The versions after it are [at the end](#since-30).
This is a short tour; every detail is in
[FEATURES.md](FEATURES.md). If you run the server, read
[Upgrading](UPGRADING.md) before you update.

- [Friends](#friends)
- [What friends can see](#what-friends-can-see)
- [Share a shelf](#share-a-shelf)
- [A friend's page](#a-friends-page)
- [Lend and borrow](#lend-and-borrow)
- [Bring your books from Goodreads or StoryGraph](#bring-your-books-from-goodreads-or-storygraph)
- [Settings in groups](#settings-in-groups)
- [Backups](#backups)
- [Since 3.0](#since-30)

## Friends

Everyone on your server still has a library of their own, and nobody
sees anything of yours until you choose. A friend is someone on the same
server whom you both agreed to share with.

1. Open the **Friends** page: type "friends" in quick find (Ctrl+K), or
   use **Friends and sharing** in the Account group of the Account page.
   Once you have a friend, a two-person icon in the top bar opens it.
2. Type their username under **Add a friend** and press **Ask**. You're
   friends once they press **Be friends**.
3. Someone who isn't on the server yet? Press **Make an invite link** and
   send it to them. It works once, for a week, even when sign-ups are
   closed, and you're friends as soon as their account is made.

![The Friends page: a friend request and an ask to borrow waiting, two friends, and books lent between friends](friends.png)

A number on the top bar's two-person icon counts what's waiting for you:
friend requests and asks to borrow. Either of you can stop being friends
with **Remove friend…** on the other's page. Books lent between you stay
lent until they come back.

## What friends can see

Five switches under **What friends can see**, at the bottom of the
Friends page, decide what all your friends see. No one else on the
server sees anything.

| Switch | To start | What friends see |
| --- | --- | --- |
| What I'm reading | On | The books you're reading now, the last six you finished, and how far along you are in any book of yours they open |
| My whole library | Off | Every book you have, to browse and search |
| My ratings | On | Your stars, on any of your books they can see |
| My reviews | Off | What you wrote about a book, the same way |
| My year in review | Off | Each year's Year in review: the books you finished, the numbers, the reading calendar and the story (from 3.1) |

## Share a shelf

Under **Shelves you share**, set a shelf to **All friends**, or to
**Chosen friends** and tick who. Smart shelves can be shared too, and a
friend sees the books its rules pick when they look. In your library, a
shared shelf's chip has a small two-person icon.

## A friend's page

Pick a friend on the Friends page, or type their name in quick find, to
see what they share: what they're reading, what they finished lately,
the shelves they share with you, their years in books if they share
them, and their library with a search box if they share it.

![A friend's page: the books she's reading, the ones she finished lately, a shelf she shares, and a search of her library](friend-page.png)

Open any of their books to see where they are in it, with their rating
and review if they share those. **Add to my Want to read** puts it in
your library, with its details and cover but none of their reading. If
you have it already, **In your library** takes you to yours.

## Lend and borrow

- **Lend a book to a friend.** On your book's page, press **Lend out** on
  the Lending card and pick them under **Lent to**. The book shows up in
  their library as borrowed from you, and its due day becomes their
  Finish by day.
- **Ask to borrow.** A friend's book that they own has an **Ask to
  borrow** button. They answer with **Lend it** or **Not now**, on their
  Friends page or on the book's Lending card.
- **When it comes back,** the lender presses **Mark returned**, and the
  friend's copy says "No longer have it".
- **Lent between friends**, on the Friends page, lists what friends lent
  you, what you lent them, and what you asked for.

Lending to someone who isn't on your server works as before: pick
**Someone else** and type their name.

## Bring your books from Goodreads or StoryGraph

1. Export your library. Goodreads: My Books > Import and export >
   **Export Library**. StoryGraph: Manage account > **Export StoryGraph
   library**.
2. On **Add book**, press **Import from Goodreads or StoryGraph** and pick
   the file.
3. Check what's in it. Books already in your library are left out. Choose
   which status each of their shelves becomes, and whether their shelves
   or tags become shelves, tags or nothing. Then press **Import**.

![The import's review step: 8 books from Goodreads, 5 already in the library, and where their shelves go](import.png)

Ratings, reviews, read dates and re-reads, series, formats and
StoryGraph's moods come along. Neither export has covers, so MyReads then
looks each new book up in the catalogues, about 30 books a minute; keep
the page open while it runs. **Undo this import** moves them all to
Recently deleted.

## Settings in groups

The Account page shows its settings in seven groups: Look, Motion and
sound, Reading, Library, Pages, Dates and sorting, and Account. **Find a
setting**, at the top, finds any of them as you type.

At the top of Look, five **styles** set the small touches, the animations
and the sounds in one go: Simple, Calm, Standard, Cosy and Everything on.
**Undo** puts back what one changed, and your theme, fonts and colours
are never touched. Nothing changed when you upgraded: your settings are as
you left them until you pick one.

## Backups

- Backups made by 3.0 restore into any 3.x server, and 3.0 still restores
  every backup older versions made. A backup made by 3.0 can't be
  restored into 2.x.
- Your friends, what you share with them and your invite links stay on
  the server. A backup restored somewhere else starts with nothing shared;
  a book you lent a friend comes back as lent to their name, and one they
  lent you as borrowed from them.
- For scripts, what's in a backup is described field by field in
  [BACKUP-FORMAT.md](BACKUP-FORMAT.md), and the addresses that stay the
  same through 3.x in [API.md](API.md).

If you run the server: invite links work even when sign-up is closed. To
allow no new accounts at all, set `REGISTRATION=closed` and
`DISABLE_INVITES=true` ([Running your server](SELF-HOSTING.md#all-settings)).

## Since 3.0

The [release notes](https://github.com/dagfinn2000/MyReads/releases) have
everything. These are the big things, with where to read more.

**3.1**

- [Move to Goodreads or StoryGraph](FEATURES.md#move-to-goodreads-or-storygraph)
  with a CSV file of your library.
- A fuller [Year in review](FEATURES.md#year-in-review), which friends can
  see if you let them.
- About a hundred more [fonts](FEATURES.md#text-and-fonts), your own words
  in handwriting, and new [touches on the covers](FEATURES.md#how-the-library-looks).
- For whoever runs the server: ready-made images, the Raspberry Pi's too,
  [single sign-on](SELF-HOSTING.md#single-sign-on),
  [password resets by email](SELF-HOSTING.md#forgotten-passwords) and
  [API keys](API.md#reading-data-with-an-api-key).

**3.2**

- [Themes of your own](FEATURES.md#your-own-themes), made in the theme
  studio and shared as a code, a link or a file.
- [Looks](FEATURES.md#looks), which change everything about how MyReads
  looks in one go, and [undo](FEATURES.md#look-history) for every change.
- [Now reading as your home page](FEATURES.md#make-now-reading-your-home-page),
  and a look of its own for each shelf.
- [Plan ahead](FEATURES.md#plan-ahead), with a link for your calendar
  app, and [Reading bingo](FEATURES.md#reading-bingo).
- Who's who and Words on [a book's page](FEATURES.md#notes-and-quotes),
  [languages and translators](FEATURES.md#languages-and-translations), and
  [who recommended a book](FEATURES.md#who-recommended-it).
- Two security tests' worth of fixes, in 3.2.1 and 3.2.2.
