# Everything MyReads can do

The [README](../README.md) has the short version. This page goes through
the app page by page. Themes have a page of their own:
[THEMES.md](THEMES.md).

Almost everything here can be changed or switched off in the
[settings](#settings), on the Account page (the person icon in the top
bar). Where a feature has a setting, its place there is given like this:
Motion and sound > Motion. That's the group first, then the section in it.

- [The pages at a glance](#the-pages-at-a-glance)
- [Adding books](#adding-books)
- [Reading](#reading)
- [Notes and quotes](#notes-and-quotes)
- [The library](#the-library)
- [Stats](#stats)
- [The reading room](#the-reading-room)
- [Friends](#friends)
- [Look and feel](#look-and-feel): [themes](#themes),
  [your own themes](#your-own-themes), [looks](#looks),
  [backgrounds](#backgrounds), [text and fonts](#text-and-fonts),
  [motion](#motion), [sounds](#sounds)
- [Settings](#settings)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Signing in](#signing-in)
- [API keys](#api-keys)
- [Backups](#backups)

## The pages at a glance

The top bar links to these pages. Pages > Pages and navigation
changes which links it shows and in what order.

| Page | What it's for |
| --- | --- |
| **Library** | Every book you have, with shelves, filters and search |
| **Now reading** | The books you're reading: log your page, time your reading, see your daily goal and what's up next, on cards you arrange |
| **Add book** | Search the catalogues, scan a barcode, type a book in, or import from Goodreads or StoryGraph |
| **Check** | "Do I own this?": scan a barcode in a shop to see if the book is already yours |
| **Quotes** | Every quote you've saved, the words you've looked up, and Kindle import |
| **Stats** | Your reading in numbers and charts, goals, reading bingo, and a year in review for every year |
| **Room** | The reading room: your library drawn as a pixel-art house |
| **Series** | Every series you have and how far you are (off by default) |
| **Authors** | Every author in your library (off by default) |
| **Account** | Settings, password, passkeys, API keys, backups, and a CSV file for Goodreads or StoryGraph (the person icon) |
| **Friends** | Other people on your server: what they're reading, requests, books lent between you, and invite links (the two-person icon, once you have a friend) |

The top bar also has quick find (the magnifier), a backup download, the
palette for themes, and the person icon for the Account page.

![The library page with status shelves, search, filters and covers](library.png)

Click any book to open **its page**: details, your reading, notes and
quotes, loans, shelves and more like it.

![A book's page: details, the rest of the series, shelves, your own reading, notes and quotes, who's who and words](book-page.png)

## Adding books

### Your first books

A new, empty library opens with a welcome and three ways to start: add
books, bring a library from Goodreads, StoryGraph or another MyReads
server, or pick a theme. The tabs, shelves and filters wait until there's
a book to use them on, and Stats says what will fill in as you read.

### Import from Goodreads or StoryGraph

- On **Add book**, press **Import from Goodreads or StoryGraph** and pick
  the file your export gave you.
  - Goodreads: on the website, open My Books > Import and export and press
    **Export Library**.
  - StoryGraph: on the website, open Manage account and choose **Export
    StoryGraph library**.
- Before anything is added you see every book, and which ones are already
  in your library (same ISBN, or same title and author). A title with a
  subtitle counts as your book without one, so Goodreads' "The Hobbit, or
  There and Back Again" is your "The Hobbit". Those are left as they are,
  so importing the same file twice is safe.
- You choose which status each of the app's shelves goes on. A shelf with
  the name of one of your own statuses, like "Paused", goes there.
- Goodreads shelves and StoryGraph tags can become shelves or tags, or be
  left out. You also say where books the file doesn't mark as owned
  stand: owned, wishlist, borrowed or no longer have it.
- What comes with each book: its rating, review, read dates (every one
  from StoryGraph), how many times you read it, the day you added it, its
  series (from the Goodreads title), moods from StoryGraph and private
  notes from Goodreads.
- Neither app's export has covers, so MyReads then asks Open Library and
  your other catalogues (Library > Book search) about each new book,
  and fills in its cover, page count, description, year and tags. A book
  without an ISBN is only filled in when a catalogue has the same title by
  the same author. The catalogues allow about 30 books a minute, so keep
  the page open; **Stop** ends it, and Tidy up can look for missing covers
  later. Untick **Find covers…** before importing to skip it.
- **Undo this import** puts the books in Recently deleted, and removes the
  shelves the import made.
- Going the other way? See
  [Move to Goodreads or StoryGraph](#move-to-goodreads-or-storygraph).

![The import's review step: 8 books from Goodreads, 5 already in the library, and where their shelves go](import.png)

### Search the catalogues

- On **Add book**, search by title, author or ISBN. Results come from
  [Open Library](https://openlibrary.org/), the
  [National Library of Norway](https://api.nb.no/) and, if your server
  has a key, [Google Books](https://developers.google.com/books).
  Library > Book search picks which of them to use and in what order.
- Pick a result to fill in the form, check or change anything, and save.
  Or type a book in by hand.
- **Tags from the catalogue.** A book's subjects can come in as tags: all
  of them, only tags you already use, or none (Library > New books).
  Renaming or removing a tag in Manage tags can apply to future imports
  too.
- **Look up details** on a book's Edit page, and on Add book's Manual
  entry, fills in what's missing from an ISBN, or a title and author: the
  cover, page count, description and more. You see each value first.

![Search and import](add-book.png)

### Scan barcodes

- Press **Scan** and point your phone's camera at the barcode on the
  back of the book. This needs Chrome or Edge, and MyReads opened over
  https.
- **Keep scanning** works through a whole shelf: each book is looked up
  and added as you scan it, with Undo, and books you already have are
  pointed out.

### When you add a book

- **Add and add another** brings you straight back for the next book.
  Library > New books sets what adding a book does: open it, add
  another, or go to the library.
- A book added as **Read** can say when you finished it, or that you
  don't remember, so years of old reading don't land in this year's
  stats.
- A book added as **Currently Reading** can say when you started and
  which page you're on.

### Covers

- Choose a cover from the search results, paste an image link, or upload
  a photo. Covers from all sources are shown, with exact matches for your
  edition first.
- Covers are saved on your own server. An uploaded photo can be up to
  10 MB and 32 megapixels, which takes a photo from any phone's usual
  camera.

![Cover picker](cover-picker.png)

### Do I own this?

In a bookshop, open **Check** and scan a barcode to see whether the book
is already in your library.

## Reading

### Statuses

- Every book has a status: **Want to Read**, **Currently Reading**,
  **Read** or **Did Not Finish**.
- **Your own statuses.** Rename the four, or add up to 12 of your own,
  each a kind of one of them: "Paused" under Currently Reading, say, or
  "On my shelf" under Want to Read. Each has its own colour and its own
  chip in the library. Stats and goals count it as the status it's a kind
  of. Library > Reading statuses.
- **Re-reads** are kept as history and count in your stats.

### Ratings

- Rate in half stars, whole stars or out of 10, or switch ratings off
  (Reading > Ratings).
- **Plot, characters and writing.** Under a book's rating, rate each of
  the three on its own if you like. Your overall rating stays your own,
  not their average.
- **Why you stopped.** When you stop a book, one tap says why: too slow,
  not for me, didn't like the writing, lost interest, too long, not the
  right time, or something else. It's optional.

### Log what you read

- **Now reading** lists the books you're reading. Log the page you're
  on, for today or an earlier day. Each book shows your pace and when
  you're likely to finish. A book you haven't logged for two weeks says
  when you last read it.
- **Ebooks and audiobooks** can be logged in percent, and audiobooks in
  hours and minutes listened (Reading > Logging and goals). Percent needs the
  book's page count, and time needs the audiobook's length; both go on
  the book's Edit page.
- **Finish by.** On a book's reading card, give it a day to have it read
  by, such as a book club's meeting or a library's due date. The book
  then says how much a day it takes, turns green when your pace gets
  there, amber when it doesn't, and red once the day has passed. Books
  still to start whose day is two weeks off or less show under **To
  start soon**.

![Now reading, with the daily goal met, a timer running and the Up next list](now-reading.png)

### Make Now reading your home page

- **Arrange** at the top of Now reading folds its cards to tiles: drag
  one into place, show or hide it with the eye, and pick how wide it is
  on a computer with the little bar (Small, Half, Large or Full width).
  Small and Half cards sit side by side; a phone shows them one under
  another.
- **More cards to add**: the year so far (books, pages and your goal),
  reading days (your streak and the last five weeks), the books you
  finished lately, a quote for today (a different one of yours each
  day) and what friends are reading.
- Pages > Now reading page holds the same choices. To open MyReads on
  Now reading, pick it as the Start page in Pages > Pages and
  navigation.

### Reading timer

- Press **Start timer** when you sit down with a book. The time goes with
  the next page you log, or type the minutes in yourself.
- Once a book has some timed reading, it shows how many pages you read an
  hour and how long the rest will take, and Stats adds up your time.
- The timer keeps going if you close the page or lock your phone, in the
  browser you started it in.

### Daily goal

- Set a goal in pages or minutes (Reading > Logging and goals). A ring on Now
  reading fills as you read through the day, with a small celebration
  when you reach it.
- The ring counts the days in a row you've met the goal.

### Reading reminders

- A notification on your phone or computer at the time and on the days
  you choose, naming the book you read last and what's left of your daily
  goal. By default none comes on a day you've already read.
- Turn them on in each browser you want them in, under Reading >
  Reading reminders, which lists them all with a Test button. They stop
  in a browser when you sign out of it, and in all of them when you
  change your password.
- They need MyReads opened over https. On an iPhone or iPad, add MyReads
  to the Home Screen first.

### Up next

- Add Want to Read books to your own **Up next** list, up to 100, from
  their page or from Now reading, and put them in order.
- On Now reading, your list comes first, then suggestions: the next book
  of a series you're reading, then the books you added last.
- Starting or finishing a book takes it off the list.
- Up next shows as books piled on a table, spines out. Look >
  Covers and books > Up next on Now reading can show a row of covers instead.

### Plan ahead

- **Plan ahead**, from the Up next card, works out when you'll start and
  finish each book: what you're reading first, then your Up next list in
  its order, then the suggestions.
- It plans at your pace over the last 90 days, or at a pace you set.
- A strip shows the whole plan at a glance, each book in its cover's colour,
  with a flag on each Finish by day.
- A book the plan gets to after its Finish by day (or the day it's due back)
  says how many days late, and **Read it next** moves it to the top of Up next.
- **In your calendar** makes a private link for Apple Calendar, Google
  Calendar, Outlook or any calendar app. It holds your Finish by days, the
  days borrowed books go back, the days books you lent are due back, and,
  if you like, the plan. Making it asks for your password, and the link
  is shown once. If someone else gets hold of it, **Make a new link** and
  the old one stops working. So does changing your password.

![Plan ahead: every book on the list as a strip of days, then when each one starts and ends, with a card to make a calendar link](plan-ahead.png)

### On this day

Now reading remembers what you finished or started on today's date in
earlier years, and a quote you saved on it.

### Reading without a connection

- **Log offline.** On a train or a plane, logging on Now reading and on a
  book's page still works, and so do the timer, Finished and Stopped.
  What you log waits on your device and is sent by itself once MyReads
  can be reached, dated when you logged it.
- **The app opens offline.** Pages you've opened lately, and Now reading
  always, open without a connection, showing what they had last time.
- The top bar says when you're offline and how many logs are waiting.
  Tap it to see them or send them now. If one can't be saved (say the
  book was finished on another device meanwhile), it says why, and you
  can remove it.
- Opening pages offline needs MyReads over https or on `localhost`. On a
  plain http address, a log you make when the wifi drops still waits and
  goes later.
- Signing out takes the saved pages off the device.

## Notes and quotes

- **Notes while you read.** Each book's page has a **Notes & quotes**
  card. Write a note (a thought, a question, a guess) or save a quote,
  and give it a page, a chapter, both or neither. "Add a note" on Now
  reading takes you straight there.
- **In the order of the book.** Notes and quotes line up by page, under
  the chapters you named. "3", "Ch. 3" and "Chapter 3" count as the same
  chapter. A note with a chapter but no page goes at the end of that
  chapter, and one with neither comes last.
- **A strip of the book.** Above the list, a bar runs from the first page
  to the last, with a mark for each note and quote and an arrow at the
  page you're on. Click a mark to jump to it.
- **The Quotes page** searches all your quotes by their text, your note
  on them, their chapter or the book.
- **Take them to your notes app.** The download button on a book's Notes
  & quotes card saves them as a Markdown file, with the book's details at
  the top the way Obsidian reads them. On the Quotes page, **Download as
  Markdown** saves a zip with a file for every book.
- **Quote pictures.** The picture button by a quote sets it large with
  the book's title and author, to download or share. Four looks (Paper,
  Night, the cover's colours, or an index card) and two shapes (square,
  or tall for a story). It's made on your device.
- **Import from Kindle.** On the Quotes page, connect your Kindle to a
  computer and pick `My Clippings.txt` from its documents folder. You
  check which of your books each Kindle book's highlights go into before
  anything is saved. Importing the same file again only adds new ones.
- **Who's who.** Each book's page has a **Who's who** card for the
  people in it: their name, who they are, and the page they come in on.
  The page you're on fills itself in. On a first read, anyone further on
  than your page stays hidden until you get there, so the list never
  gives away who turns up later; **Show anyway** shows them. In a series,
  the people from the earlier books are a fold away.
- **Words.** The **Words** card on a book's page keeps the words you look
  up, or love, with what they mean and their page. **Quotes > Words**
  lists every book's A to Z with a search, and **Practise** turns them
  into flashcards, one at a time. **Download as flashcards** saves a file
  that Anki, Quizlet and most flashcard apps import (the word, a tab, then
  its meaning and where it was).

## The library

### Shelves, tags and series

- **Shelves** of your own, **tags**, **series** in reading order,
  **format** (physical, ebook, audiobook) and **ownership** (owned,
  wishlist, borrowed, no longer have it).
- Rename, merge, reorder and hide shelves, and choose which status tabs
  the library shows. Tags can be renamed and merged too (Manage tags);
  smart shelves, saved views and challenges that use one follow along.
- **An emoji and a colour for each shelf**, smart ones too. Pick them
  as you make one, or later with the pencil in **Manage shelves**: one of
  60 emoji or any other you type, and one of twelve book-cloth colours.
  The emoji goes before the shelf's name wherever it shows. The colour
  tints its chip, rules its heading when the library is grouped by
  shelf, and ticks its box on a book's page. Themes printed in one ink,
  such as Terminal and E-Paper, print every shelf in it.

### Smart shelves

A smart shelf fills itself: every book that matches its rules is on it,
and a book joins or leaves by itself when you change it.

- Make one with **New shelf > Smart shelf**, then set its rules with the
  library's tabs, shelves and filters, for example Want to Read, tagged
  sci-fi, up to 300 pages. Or turn the filters you have on into a smart
  shelf from the **Save** button by the search box.
- It sits with your other shelves, marked with sparkles (or its own
  emoji, if you give it one). The pencil on its chip changes its rules.
  Deleting one never changes a book.
- If a rule asks for something you've since removed, such as a shelf or a
  field of your own, nothing is on the smart shelf until you change it.

### Your own fields

Add up to 20 fields of your own to every book, such as "Where it lives",
"Price paid" or "Signed": text, a number, a date, yes or no, or a choice
from your own list. Fill them in on the book's form; the library's
search and **More filters** can find them. Library > Book fields.

### Moods

- Say how a book feels with **Add moods** under its title: cosy, funny,
  light-hearted, romantic, hopeful, whimsical, inspiring, adventurous,
  thoughtful, informative, challenging, emotional, sad, mysterious,
  tense, spooky or dark.
- The library's **Moods** filter finds books with any or all of the
  moods you tick, and leaves out the ones you switch to Not. You can also
  group the library by mood.
- Library > Moods hides moods you never use, or adds up to 16 of your
  own.

### Languages and translations

- A book's Edit page says the language you read it in. For a
  translation, it also says the language it was written in and who
  translated it. An audiobook can say who reads it.
- The book's page then shows "Translated from Japanese by Jay Rubin"
  under the author, and "Read by" for an audiobook.
- Looking a book up fills these in when the catalogue knows them.
- Library > New books > Language gives every new book a language to
  start with, such as English.
- **More filters** finds books read in a language, all translations, or
  the ones translated from one language. You can group the library by
  language too.
- **Edit many books at once** can set the language of every book you
  pick.

### Who recommended it

- A book's form has a **Recommended by** box for whoever pointed you to
  it: a friend, a podcast, your book club. It suggests the names you've
  used before and your friends, and "anna" saves as the "Anna" you
  already have.
- The book's page shows who recommended it, linked to the rest of their
  picks.
- **More filters** finds one person's picks, or every recommended book.
  You can group the library by recommender too.
- **Add to my Want to read** on a friend's book names that friend.
  An older Goodreads export's Recommended By column comes along too.

### Lending and borrowing

- **Lent out.** Each book's **Lending** card keeps track of who has it
  and since when. Give a loan a day it's due back (Library > Lending
  can fill one in for you). Past that day the book turns red, shows under
  the **Overdue** filter, and the Library and Now reading pages remind
  you who has it.
- **Borrowed.** Mark a book as Borrowed and say who it's from. Its
  Finish by day then reads as the day it's due back.
- **Between friends.** With friends on your server (see
  [Friends](#friends)), the Lending card can lend a book to one of them.
  It shows up in their library as borrowed from you, with the due day as
  its Finish by day, and when you mark it returned their copy becomes
  "No longer have it".

### Finding a book

- **Search, filter, sort and group** the library. Authors sort by
  surname, the way a bookshelf is filed.
- **More filters** finds books by page count ("up to 300 pages"), the
  year they came out, when you added them, their language, who
  recommended them, and your own fields.
- **Saved views.** Save the searches and filters you use often, with
  their sort and grouping, and open the library on one if you like.
- **Quick find.** Press Ctrl+K (⌘K on a Mac), or the magnifier in the top
  bar, and type a few letters. Books, authors, series, shelves, pages and
  settings show as you type.
- **Rainbow shelf.** Sort by **Cover colour** and the library runs like a
  rainbow, each colour light to dark. Handy when all you remember is that
  the book was blue.
- **Pick for me** opens a random book from the ones on screen, keeping to
  your filters (Library > Pick for me can narrow it further).
- **More like this.** At the foot of a book's page, up to eight books
  from your own shelves that share its genres, tags, moods or author.
- **Back where you were.** A book opened from the library has an X in its
  corner (or press Esc) that takes you back to the same spot, with your
  filters still on.

![Library grouped by series](series-grouping.png)

### The Series and Authors pages

Their top bar links are off by default; add them in Pages > Pages
and navigation. You can also open Series from a series heading in the
library, and an author's card from an author heading.

- **Series** shows every series you have, the ones you're in the middle
  of first: how much you've read, which book is next, and a gap for each
  number you have no book for.
- **Authors** lists every author, the ones you've read most first: their
  books in the order you read them, your average rating for them, and
  which of their books to read next.

### Tidying up

- **Tidy up** (beside Add book) lists books that could use a little care:
  the same book twice, books on Currently Reading with nothing logged for
  two months, missing covers, page counts or authors, and reads without a
  finish date. **Fill from the catalogues** fills in missing covers and
  page counts for every book with an ISBN, never replacing what you set.
- **Edit many books at once.** Pick books on screen, or every book that
  matches your filters, and set their status, format or ownership, add or
  remove tags, moods or shelves, or delete them.
- **Recently deleted.** A deleted book waits for 30 days with everything
  that was on it. Right after a delete the library offers Undo; later,
  open **Recently deleted** from the line under the library and press
  **Put back**. Books in it aren't part of a backup.

### How the library looks

- **View options** in the library show it as **cards**, **covers
  only**, a **bookshelf** or a **list**, with covers in five sizes from
  tiny to huge, and the books snug, cosy or roomy. **3D covers** draws
  each cover as a little book with a spine and page edges.
- **Choose what cards show** (in the View options) opens a panel with
  three of your books drawn the new way as you tick: the author, series,
  year published, page count, ebook or audiobook, your rating and status,
  wishlist or loan, moods, genres and tags, the date added or finished,
  and up to six of your own fields. Cards and list rows show the same
  things; the library behind changes as you go.
- **A look per shelf.** On a status tab or a shelf, **View > (shelf)’s
  own look** gives it a view of its own: its layout, cover size, what
  cards show, sort and grouping are kept for it alone, so Read can be a
  list by date finished while Want to Read stays a wall of covers. It can
  also wear a theme of its own (or a light and dark pair) while it's on
  screen. Everything else follows the library.
- **Spines.** Or stand the books spine out in a bookcase, coloured from
  their covers, with the title running down each spine. Thick books are
  wider, and books you no longer have keep their place as an outline.
- **Bookcases** can be oak, walnut, mahogany or painted white instead of
  the theme's colours, with the grain of the wood behind the books: the
  Spines view's case, the bookshelf's boards and a year's shelf in Year
  in review (Look > Covers and books > Bookcases).
- Books without a cover get one drawn with their title, bound in cloth
  with the title stamped in gilt, or half-bound in leather with marbled
  paper boards and the title on a printed label, the same paper inside as
  the book opens (Look > Covers and books > Books without a cover).

Small touches on the covers. Each can be switched off in Look >
Covers and books (or Motion and sound, where it moves):

| Touch | What you see |
| --- | --- |
| Bookmark ribbons | A satin ribbon hangs down a book you're reading as far as you've got |
| Spines that fill | A book you're reading is in full colour on its spine only as far as you've read |
| Shelf wear | Books untouched for a year gather dust; favourites look well worn |
| Dog-eared corners | A book you stopped has its corner folded down to keep your place |
| Gilt edges | A book you gave five stars has its top and fore-edge in gold leaf, like a fine edition (not while you don’t use ratings) |
| Rating stars | Every rating’s stars in gold leaf with a deeper gold edge, which catch the light when you rate a book; themes drawn in one ink keep theirs |
| Softened covers | Off to start with: covers lose some of their colour so a full shelf is calm to look at, and come back to full colour under the pointer and on the book's page |
| Bookplates | A printed book you own has an "Ex libris" plate with your name and its number in your library |
| Wax seal | Off to start with: a finished book has a wax seal on its reading card, in red, green, blue, black or gold wax, with the year you finished it, stamped on as you finish it |
| Shadows under covers | A thin shadow, so a pale cover doesn't melt into a pale page |
| Covers follow the pointer | With a mouse, a cover leans back where the pointer rests on it (Motion and sound > Motion) |

**Stickers.** Pin stickers such as Signed, First edition, Book club or
Loved on a book's cover, from the Stickers button under the cover on its
page.

## Stats

![Stats page](stats.png)

### What the Stats page shows

Look at all time, this year, the last 12 months or the last 30 days.

- **Arrange the cards where they are.** **Arrange cards** at the top of
  Stats folds every card to a tile: drag one into place (by its grip on a
  phone, or with the arrow keys), and the eye shows or hides it. **Put
  back how it came** undoes the lot, and **Done** opens them out. A
  book's page has the same, with **Arrange these cards** under its cards.

- **Books and pages** per year, ratings, genres and formats.
- **Reading days.** A calendar with a square for every day, darker the
  more you read, with your current and longest streaks. Tap a day to see
  what you read.
- **This year against last.** Books, pages, reading days and time so far
  this year beside last year by the same day.
- **Reading habits.** Which days of the week you read most, pages on an
  average day, how long a book takes you, and with the timer your average
  sitting.
- **Your to-read pile.** How many books wait, how long the pile lasts at
  your pace, and the ones that have waited longest.
- **Numbers written in ink.** As Stats opens, its big numbers write
  themselves in like ink from a pen (Pages > Stats page > Big
  numbers).
- **Moods**, **Languages**, **Ratings** (including plot, characters and
  writing) and **Why you stopped**, once you have the data for them.
  Languages counts the books in each language, how many are
  translations and from what, and the translators you read most.
- **Recommendations** shows who recommended your books, how many of
  each person's picks you've read, what you rate them, and whose picks
  you rate highest against everything you rate.
- **What counts.** Pages > Stats page decides whether pages read
  means whole books or the pages you log, whether books you stop count,
  and how audiobooks count.

### Goals and challenges

- **Yearly goals** in books, pages or days you read, with or without
  re-reads. The goal says whether you're on track, and next year's can be
  set ahead of time.
- **Monthly goals**, such as 2 books or reading on 20 days. Twelve month
  cells show which months made it.
- **Challenges** are goals for part of your library, such as "6 classics
  in 2026". Make one from a tag, a mood, a shelf or a saved view; it shows
  the books that count so far, and a medal once it's done.

### Reading bingo

- Each year has a **bingo card**: five squares by five, each a kind of book,
  such as "Translated", "A re-read", "Over 500 pages" or "You saved a quote".
  The middle square is free.
- Squares fill by themselves from the books you finish that year, one book
  to a square. A book that fits two squares goes where it's needed.
- A full row, column or diagonal is a bingo, and gets a gold line through it.
- Everyone has the same card for a year. **Swap squares** changes one for
  another of the 33, and **Deal a new card** starts afresh.
- The Stats page shows this year's card small; **Open your card** shows it
  big, with every year you've finished books in.

![A reading bingo card with 14 of 25 squares filled by the covers of the books that fit them](bingo.png)

### Year in review

- A page for every year, opening with every book you finished standing
  spine out on a shelf in the order you finished them.
- The books and pages say how they compare with the year before (by the
  same day, for a year still going).
- **Highlights** name the longest, shortest and quickest books, the
  author of the year, how many authors were new to you, the formats you
  read in, time with the timer and books lent.
- **A line you kept**: one of the quotes you saved that year, with a
  button to make a picture of it.
- The year's **reading calendar**, its longest streak and best day, and
  cards for each month, ratings, genres and moods.
- **Play your year** plays it back as a story, one highlight to a screen:
  books, pages, hours, your longest streak, busiest month, favourite
  genres and moods, author of the year, top books and a line you kept.
  Tap to go on, tap the left side to go back, and hold to pause.
- It ends with a **picture of the year** to download or share, in three
  looks and two shapes.
- Through December and January, a card at the top of **Stats** says the
  year's review is ready, with **Play your year** right there. Its X puts
  it away until next December.
- Once you have a friend, **Share** lets your friends see your years too
  (see [Friends](#friends)).

![Year in review](year-in-review.png)

### Monthly email

An email on the morning of the 1st (08:00 where you are) with the month
before in books. It's off until you turn it on in Reading > Monthly
email.

- Books finished, pages, reading days and time read, each beside the
  month before; the month's best-rated book with its cover; a calendar of
  the month; your goals; what you're reading now; and a quote you saved.
- **Preview** shows any of the last twelve months' emails, and **Send it
  to me** sends one now.
- A new address gets a link to confirm it's yours (**Send the link**
  beside it), and nothing else goes to it until that link is opened.
- A month with no reading gets no email, unless you change that.
- **Stop these emails** at the bottom turns it off without signing in.
- It needs a mail server, which whoever runs MyReads sets up
  ([Running your server](SELF-HOSTING.md#email)). Without one, Preview
  still works.

![The monthly email for October: in a light mail app on a computer, and in a dark one on a phone](monthly-email.png)

## The reading room

The **Room** page draws your library as a cozy pixel-art house. Don't want
it? Turn it off in Pages > Reading room and the Room link goes away.

![The reading room as a cottage in autumn, with a book's title showing over its spine](room.png)

### Your books on the shelves

- Every book is a spine on a shelf, filed by author and coloured from its
  cover. Point at one to see its title, and click it to open the book.
- A ribbon marks the books you're reading. Books you no longer have keep
  their place as an outline.
- The house grows with your library: more bookcases, then more floors.
  Furniture moves in as you add books: a plant, a cat in the armchair, a
  grandfather clock, a ladder, a window seat, a desk and a gramophone.
- Light themes show it by day, dark themes at night with the lamps lit.
  The room takes on the light outside: rosy at sunrise, amber at sunset.
- While the reading timer runs, a candle burns down on the table by the
  armchair (Pages > Reading room can leave it unlit).

### Decorate

Everything below is under **Decorate** on the Room page.

- **The house.** Thirteen styles, each with its own roof, walls, door and
  garden: a cottage, a castle, a wizard's house, an elven hall, a cave in
  a hill, a space station, a modern house, a log cabin, a tea house, a
  workshop, a lighthouse, a windmill and an adobe house.
- **Inside.** The colour of the walls, wood and fabrics; wallpaper and
  floors; fairy lights, bunting, lanterns or ivy along the ceilings;
  windows; and pictures on the walls.
- **By the fire.** The fireplace, the armchair, the rug, the lamp, and a
  painting or tapestry over the mantel.
- **Bookcases.** Classic, open, with a pediment, Gothic, or a barrister's
  case with glass doors, with a few ornaments, plenty, or none.
- **More rooms.** Add a kitchen, bedroom, music room, conservatory, games
  room, studio, bathroom, dining room, nursery, woodshop, sauna or a
  spare room. Each goes upstairs or next door, with its own colours.
- **Furniture.** Add pieces from a catalogue, from a rocking chair to an
  aquarium or a dog asleep in its basket. Press **Move furniture** to drag
  a piece where you like it.
- **Outside.** Climbing plants on the walls, flower beds, bushes, trees
  and a picket fence.
- **The seasons.** Pick the time of year or follow the calendar: blossom
  in spring, falling leaves in autumn, snow on the roof in winter. With
  Weather outside on (Look > Colours and page), the real weather falls
  round the house too.
- **Holidays.** Christmas, Halloween, Easter, Midsummer or New Year's
  Eve, all year round or each in its own days.

### Your avatar and pet

Make a little you who lives in the house. They potter about and stop by
the fire, and while you're reading a book they sit in the armchair reading
it. With animations off they stand still by the fire.

- Choose their face, hair, body, clothes, hats, glasses and other
  extras, and something to carry. Getting about can be on foot, with a
  walking stick or in a wheelchair.
- Keep up to six saved looks, or let **Surprise me** pick.
- Give them a pet: a cat, a dog, a rabbit, a hedgehog, a fox or a little
  dragon.
- Pages > Reading room can keep the house and leave the avatar out.

![The reading room as a castle in winter, in a dark theme](room-dark.png)

## Friends

Everyone with an account on your server has a library of their own.
Friends lets two of them see some of each other's reading. Nothing is
shared with anyone who isn't your friend.

- **Add a friend.** On the **Friends** page, type their username. They
  get a request, and you're friends once they say yes. Either of you can
  stop being friends at any time. To open the page, use **Friends and
  sharing** in the Account group of the Account page, or type "friends"
  in quick find.
- **Invite someone new.** **Make an invite link** gives you a link to the
  sign-up page that works even when sign-ups are closed on your server.
  The person who uses it becomes your friend as soon as their account is
  made. Each link works once, for a week, and you can cancel it.
- **A friend's page** shows what they share: the books they're reading
  now and how far along they are, the last ones they finished, the
  shelves they share with you, their whole library to browse and search
  if they share that, and their years in books if they share those.
- **A friend's book** opens on a page of its own, with where your friend
  is in it if they share what they're reading, and their rating and
  review if they share those. **Add to my Want to read** puts the book
  in your library, with its details and cover and your friend as who
  recommended it, but none of their reading. If you have it already, you
  get a link to yours instead.
- **What friends can see**, on the Friends page, is where you choose what
  you share: what you're reading and your ratings (both on to start),
  your whole library, your reviews and your year in review (all off to
  start). Any book of yours a friend can see, on your library or a shelf
  you share, shows its details whatever the switches say: title, authors,
  cover, pages, format, series and description, as you have them. A cover
  photo you took shows only there.
- **Share your year.** With **My year in review** on, friends can open
  each of your years: the shelf of books, the numbers, the tags and moods
  you used most, the reading calendar and the story, counted by your own
  What counts settings. Your stars show only if you share your ratings,
  and never your goals, quotes, notes, lending, books put down or which
  book you read on which day. The **Share** button on your own Year in review turns it on or
  off and copies the link to that year for a friend.
- **Share a shelf.** Under **Shelves you share**, each of your shelves,
  smart ones too, can be shared with all your friends or only the ones
  you tick. A friend sees a smart shelf with the books its rules pick from
  your library when they look. In the Library, a shared shelf's chip has
  a small two-person icon. A shelf you share with chosen friends stops
  being shared with anyone you stop being friends with.
- **Ask to borrow.** A friend's book that they own has an **Ask to
  borrow** button. They see your ask on their Friends page and on the
  book's Lending card, and answer with **Lend it** (it's lent from today,
  due back after their usual lending time) or **Not now**. **Lent between
  friends**, on the Friends page, lists the books friends lent you, the
  ones you lent them, and what you asked for.
- Once you have a friend, a two-person icon joins the top bar. A number
  on it counts the friend requests and asks to borrow waiting for you. On
  phones and tablets it takes the place of the backup download, which is
  also on the Account page. Quick find (Ctrl+K) finds friends by name.

![The Friends page: a friend request and an ask to borrow waiting, two friends, and books lent between friends](friends.png)

## Look and feel

### Themes

- **204 themes**, as many dark as light, plus a Silly set. Pick one with
  the palette button in the top bar. Forty of them restyle the whole app:
  Desktop 95 turns every page into a window on a teal desktop, Terminal
  into a green screen, Newsprint into a broadsheet.
  **[THEMES.md](THEMES.md) describes every one** and how to choose.
- **Finding one.** Search the palette menu by name, colour or kind
  ("dark green", "glass"), star favourites to keep them at the top, find
  the last few under Lately, or let the dice pick. Resting the pointer on
  a theme tries it on the whole page.
- **Make your own** in the theme studio: see
  [Your own themes](#your-own-themes) below.
- **Themes that change by themselves**, from the buttons at the top of
  the palette menu: follow your device's light and dark mode, wear one
  theme for each time of day (fading slowly from one to the next), or
  one of your favourites each day.
- **A theme for one place.** Give one device a theme of its own (Only on
  this device, in the palette menu), a part of the app such as Stats its
  own (Look > Theme), or a status tab or shelf of the library its own
  (the library's View menu). See
  [Choosing a theme](THEMES.md#choosing-a-theme).
- **An accent colour** on top of any theme, for buttons, links, progress
  bars and focus rings (Look > Colours and page > Accent colour): one of
  nine, one that follows the season, one taken from the cover of the
  book you're reading, or **your own colour**, any colour at all. Where
  text on it would be hard to read, it's worn a shade darker or lighter,
  with its hue kept.
- **Your own CSS.** Look > Your own CSS adds your own styles to every
  page except the Account page. Each page says which part of the app it
  is (`data-section` on the `html` element), so a rule can aim at one
  part. Add `?css=off` to any address to see a page without it. Pictures
  and fonts in it must be on this server (an address that starts with
  `/`) or `data:`: anything from another server is taken out, since a rule
  can send what is on the page along with the request for a picture.

![Library in a dark theme](library-dark.png)

### Your own themes

Make a theme of your own: start from four colours (the page, the cards,
the text and the accent) and go as far as you like from there. Open the
theme studio with **Make a theme** in Look > Theme, or with the **+**
under "Your own" in the palette menu.

| To start from | What happens |
| --- | --- |
| Four colours | Pick each one, type its hex code, or tap one of the colours suggested beside it, which go with the rest |
| Surprise me | A theme made at random, in colours that go together |
| A book's cover | The cover's colours make the theme, named after the book. Its colours show as dots: tap one for the accent |
| A photo | The same, from a picture on your phone or computer. The picture stays on your device |
| Another theme | Any of the built-in themes, to change it, glass and corners included |
| A code or a link | A theme someone shared with you |

The studio has three tabs:

| Tab | What you can change |
| --- | --- |
| Colours | The four colours, how strictly the theme keeps text readable, and **More colours**: quiet text, headings, lines, soft fills, hover, menus and dialogs, a top bar in a colour of its own, text on buttons, warnings, the focus ring and the five chart colours |
| Glass and background | A picture behind the page (a glow, a gradient in any of four directions, dots, a grid or lines, in any colour and strength), and glass: cards you can see it through, how see-through, frosted or clear, an edge of light, and menus, dialogs and the top bar under glass too |
| Shape and text | Corners from square to very round, cards with a soft shadow, flat, floating or outlined in ink, and a face for headings and one for everything else |

![The theme studio changing a theme of your own: a pink gradient behind glass cards, a preview, and how well it reads](theme-studio.png)

- **Any colour.** Each colour opens a picker: a colour square and hue
  strip, a box for any colour you can type (`#663399`, `rebeccapurple`,
  `oklch(…)`), an eyedropper where the browser has one, and your recent
  colours.
- **As readable as you choose.** *Easiest to read* keeps text at 7:1
  against the page and cards and the rest at 4.5:1 (WCAG AAA), *Easy to
  read* keeps everything at 4.5:1 (WCAG AA) on any page colour, and
  *Exactly my colours* moves nothing. A colour that has to move keeps its
  hue, and the studio says which moved. Glass and backgrounds are held
  back just enough for the text over them to stay readable.
- **See it as you make it.** The whole page wears the theme while the
  studio is open, beside a little of the app: a book being read, a menu,
  buttons and Stats.
- **Light or dark.** Switch between them, and the studio makes the
  other mode's version of your colours. A saved theme can get its
  **twin** for the other mode in one tap (glass, background, shape and
  faces come along), and the two can follow your device's light and dark
  mode together.
- **Use it anywhere a theme goes.** Your themes come first in the
  palette menu, and work with Light/dark, Clock, Only on this device,
  the themes for parts of the app and Looks.
- **Share it.** Each theme's share button copies its code (it starts
  with `MYREADS-THEME`), copies a link to it, or saves it as a file. On
  a phone it can also send the link to another app. **Save all to a
  file** puts every theme of yours in one file.
- **Add themes someone shared.** A link made on your own server opens
  straight in MyReads. For anything else, **Add from a code or file**
  takes codes and links you paste, and theme files you choose or drop on
  Your own themes. You see each theme before it's added, and can try it
  on, change it in the studio first, or tick it and add it. MyReads says
  when you have it already, what couldn't come along (a font this server
  doesn't have, say), and when it's hard to read.
- **Theme files** are plain JSON, so you can write one by hand:
  `{"kind": "myreads-themes", "version": 1, "themes": [...]}`, each
  theme a `name` and its colours as in
  [BACKUP-FORMAT.md](BACKUP-FORMAT.md) (`ownThemes`, without the `id`).
  Short colours like `#fff` and fonts by name work too.
- Up to 24 themes. Deleting one that's in use switches back to Light or
  Dark. Your own picks in Look (an accent colour, Corners other than "As
  the theme has them", and fonts) win over any theme's, yours too; the
  studio says when one of them is showing instead.

### Looks

A look is everything about how MyReads looks, worn in one go: the theme,
accent colour, background, cards, covers and their touches, fonts and
text size. They're in Look > Looks, and in the palette menu.

| Look | Theme | What it's like |
| --- | --- | --- |
| Antiquarian | Chesterfield | Leather, gilt and old type, like a rare-books room |
| Nordic | Pebble | Pale oak, white walls and one quiet blue |
| Kyoto | Washi | Rice paper, brush-black ink and a red seal |
| Midnight study | Lamplight | A lamp-lit desk, gold on dark wood, late into the night |
| In the margins | Notebook | A school notebook, pencil notes and covers drawn by hand |
| Swiss | Light | A strict grid, square corners and one red |
| Seaside | Dunes | Sand, sea glass and a book for the beach |
| Seventies den | Seventies | Walnut, mustard and soft, round type |
| Botanist | Herbarium | Pressed flowers, copperplate and green ink |
| Jazz age | Art Deco | Gold on black, fans and sunbursts |
| Cabin in the woods | Birchwood by day, Wildwood by night | Birch trees by day, fireflies by night |
| Green screen | Terminal | A terminal, and nothing else |
| Easy on the eyes | Sepia Light by day, Night Light by night | Warm paper by day, a soft night without blue, bigger letters |

- **Wear one** and every look setting changes together; the ones the
  look doesn't name go back to how MyReads comes. Each look shows a
  small preview of itself in its own theme and fonts, and says what
  stands out ("marbled covers · illuminated capitals").
- **Undo.** For a few seconds after, "Now wearing Kyoto · Undo" at the
  foot of the page puts back everything you wore before.
- **Save your own.** "Save what I'm wearing" keeps your theme and look
  settings under a name, up to 20 looks. Your saved looks show as chips
  in the palette menu, to switch in one tap.
- **Share one.** The copy button gives a code (it starts with
  `MYREADS-LOOK`). Paste it with "Paste a look" to save and wear it. If
  the look wears one of the sharer's own themes, the theme comes along
  and joins yours.
- **Share it here.** The people button on one of your looks shares it
  with your friends, or with everyone on this server; nothing leaves it.
  Looks others share show under **Shared here**, with who made them and
  how many have worn them. What's shared is the look as it was then, so
  share it again after a change.
- Your reading, library and other settings are never part of a look.

### Look history

Every change to your look on this device is kept: a theme picked, a
setting in Look changed, a look put on.

- **Undo** and **Redo** in the palette menu, or `u` and `U` on the
  keyboard, take back the last change and put it back.
- **Look > History** lists the last 40, newest first. **Go back** on one
  returns to just before it, undoing everything since in one go.
- Each change keeps only what it changed, so going back over a theme
  pick leaves your fonts as they are. A slider dragged for a few seconds
  counts as one change.

### Backgrounds

Look > Colours and page.

- **26 background textures**, or your own photo. Five of them move: rain
  falls on Rain, snow drifts on Snow, stars twinkle on Starry night, the
  light shifts on Aurora, and drops ripple the pond on Ripples. Sky
  changes colour with the time of day. A theme with a picture of its own
  shows it instead.
- **Your photo** behind every page. Soften it, choose whether its top,
  middle or bottom shows, and add a veil if you like. MyReads lays just
  enough of the page's colour over it for text to stay easy to read, in
  light and dark themes, and suggests accent colours from it. The photo
  is kept on your server like a cover, shows only while you're signed
  in, and goes into backups.
- **Light through the day.** Over the moving backgrounds and the scene
  themes, a rosy glow rises at sunrise and an amber one at sunset, and at
  night the dark draws in from the edges. It can stay daylight all day.
- **Weather outside.** If you turn it on, it rains or snows on your
  background while it does where you are. Your browser asks
  [Open-Meteo](https://open-meteo.com/) for the weather every twenty
  minutes while MyReads is open, for a place rounded to about 10 km.
- **A book's page in its cover's colours.** Behind a book's page can be
  a soft wash of the cover's colours across the top (as MyReads comes),
  the whole page in its cover's colours, or nothing. The whole page takes
  its colours from the cover the way the theme studio does, in a light or
  dark version to match your theme, kept easy to read. A theme you pick
  on that page shows at once; the next book is in its cover's colours
  again. Desktop 95, Card Catalogue, Terminal and CRT Amber keep their
  own colours.
- **Soft row edges.** Rows that scroll sideways (a series' books, More
  like this, Up next's covers, the reading calendar on a phone) fade out
  where there's more to scroll to, instead of cutting a cover in two.
  They can have a hard edge instead.

### Text and fonts

Look > Text.

- **Reading comfort on this device.** One slider, from Snug to Largest,
  grows the text, the room between lines and, at the larger stops,
  between letters, like a large-print book. It's kept in this browser
  only, so a phone and a desk screen can each have their own; other
  devices keep the account's Text size. **Fine-tune** sets size (88% to
  163%), line spacing and letter spacing apart. The palette menu has the
  slider too, as Text and spacing, and `+` and `-` work from the
  keyboard.
- **Fonts**: one for everything, one for headings and one for long text
  (descriptions, reviews, quotes, notes), from about 150. Sans serifs
  like Inter, Lexend (for easy reading) and Atkinson Hyperlegible (for
  low vision), book serifs like Literata and EB Garamond, slab serifs,
  typewriters, code faces, handwriting, and, for headings only,
  calligraphy, display faces and a few just for fun (pirates, an 8-bit
  arcade). Each name is set in its own font; type in the box at the top
  to find one by name, kind or what it's like ("typewriter", "like
  Times"). Every font comes with MyReads, downloaded only once you pick
  it or scroll past it in the list: nothing is fetched from Google or
  anyone else.
- **Book typography.** Pick "Like a printed book" and long text gets a
  drop cap, hanging quote marks and old-style numbers, and lines that
  don't end a paragraph on one short word. "Illuminated" does the same
  but paints the drop cap like a manuscript's initial: a gold letter on
  blue, red or green, with a vine behind it and a gold frame.
- **Your own words in pencil or ink.** Your reviews and notes, the
  notes on a read, why a quote stuck and a loan's note can look
  handwritten, in soft pencil or blue-black ink, while quotes and
  descriptions stay printed. Off to start with.
- **Ruled writing boxes.** The boxes where you write a review, a note or
  a quote have faint lines, like a notebook's page. Writing boxes can be
  plain instead.
- **Proper typesetting**, always on: curly quotes and apostrophes, proper
  dashes and ellipses, however the text was typed. What's saved stays as
  you typed it.

### Motion

Motion and sound > Motion. Every animation stops when Animations is off, or
when your device asks for reduced motion.

| Animation | What happens | Instead you can have |
| --- | --- | --- |
| Moving between pages | Going to another page from the top bar turns the page like a book's | A crossfade |
| Switching tabs | Tabs fade into their new look | Switch straight away |
| Sorting and filtering | Books glide to their new places | Jump straight there |
| Logging pages | Numbers roll to their new values like a counter | Change straight away |
| Reading timer | A small hourglass runs and turns every quarter hour | A breathing dot |
| Opening a book | Its cover lifts out and opens like a real book while the page loads | The cover flies to its page |
| Celebrations | Finishing a book or reaching a goal sets off confetti, fireworks, sparkles or petals | Nothing |
| Finishing a book | A few pages shake loose and flutter down | The celebration alone |
| Moving backgrounds | Rain, snow, stars and the scene themes move | Keep them still |
| Covers follow the pointer | A cover leans back where the pointer rests | Keep covers flat |

The sign-in page animates too: its books drop onto a shelf, bob while you
sign in, and the form shakes at a wrong password.

### Sounds

Off until you turn them on in Motion and sound > Sound: a page turning when
you log pages, a soft thud when you shelve a book, a chime when you finish
one, a flourish when you reach your daily goal, a thunk when you add a
book and a tick when you rate one. Quiet, medium or loud, and each one can
be switched off on its own. They're made in the browser, with nothing to
download.

### On your phone

- **Install it like an app.** Add MyReads to your phone's home screen
  from the browser's menu. It opens offline too (see
  [Reading without a connection](#reading-without-a-connection)).
- **Log pages from the home screen.** Long-press the MyReads icon and
  pick **Log pages**: Now reading opens with the box for the book you
  read last ready to type in, offline as well. The same menu has Now
  reading, Do I own this? and Add a book.
- The top bar shows the same links as icons.

## Settings

On the Account page. They come in seven groups: down the side on a
computer, and as a row of tabs to swipe along on a phone. **Find a
setting**, the box at the top, finds any of them as you type ("ribbon",
"fonts", "time zone") and takes you straight to it, whichever group it's
in. Quick find (Ctrl+K) finds settings too. Your settings are saved to
your account, so they follow you to every device.

![The Account page: the groups down the side, and the five styles at the top of Look](account.png)

### Styles

The quickest way to make MyReads quieter or livelier. At the top of
Look, five styles set the small touches, the animations and the sounds in
one go:

| Style | What you get |
| --- | --- |
| Simple | Just the books: no touches, no sound, and only a quick fade between pages |
| Calm | Every touch, but nothing jumps: softened covers, soft fades, still backgrounds, no sound |
| Standard | How MyReads comes: every touch and animation, and no sound |
| Cosy | Like a printed book: clothbound covers, set type, notes in pencil, page turns and soft sounds |
| Everything on | Every touch, every animation and every sound |

- Picking one changes only the settings that don't already fit it, and
  says how many that was. **Undo** puts them back.
- Your theme, accent colour, background, fonts and text size stay as they
  are. So do choices that fit any style, such as your ribbon's colour.
  To change those as well, wear a [look](#looks).
- Every setting can still be changed on its own afterwards. The card
  marks the style your settings fit, or says which one your own mix is
  nearest.
- Nothing changes until you pick one, so upgrading keeps everything as
  you had it.

### What's in each group

| Group | Section | What you set there |
| --- | --- | --- |
| Look | Style | The five styles above |
| | Looks | Whole looks in one go: the gallery, your saved looks, looks shared on your server, and codes to share them |
| | History | Every change to your look on this device, to undo, redo or go back to before |
| | Theme | Your own themes and the theme studio, and a theme for each part of the app |
| | Colours and page | Accent colour, background, cards, corners, spacing, dividers, rows that scroll sideways, light through the day, weather, and a book's page in its cover's colours |
| | Covers and books | Cover colours, books without a cover, ribbons and spines, Up next, bookcases, shelf wear, dog-ears, gilt edges, rating stars, bookplates, wax seals, cover shadows |
| | Text | Text size, fonts, book typography, your own words in handwriting, ruled writing boxes |
| | Your own CSS | Styles of your own |
| Motion and sound | Motion | Every animation, one by one |
| | Sound | Sounds, volume, and each sound on its own |
| Reading | Logging and goals | The quick buttons beside the page box, whether ebooks and audiobooks go by page, percent or time, which days your pace is worked out from, the daily goal |
| | Ratings | The rating style, and whether to rate plot, characters and writing too |
| | Reading reminders | When reminders come, and the browsers they come to |
| | Monthly email | Whether you get it, the address, and months with no reading |
| Library | New books | What a new book starts as (its language too), which tags come in from the catalogues, what happens after adding |
| | Book search | Which catalogues to search, and in what order |
| | Tabs and search | Which status tabs show, what the search looks in (tags, ISBN, your review) |
| | Reading statuses | Names for the statuses, and statuses of your own |
| | Book fields | Fields of your own on every book |
| | Moods | Which moods are offered, and moods of your own |
| | Saved views | Rename and reorder your saved library views |
| | Pick for me | Whether it picks only books you have, and only the next book of a series |
| | Lending | How long you usually lend books for, and overdue reminders |
| Pages | Pages and navigation | Which page opens first, a saved view for the library to open on, the top bar's links and their order, keyboard shortcuts |
| | Now reading page | Which cards Now reading shows, how wide each is, and in what order |
| | Book page | Which cards a book's page shows and in what order, long descriptions in full or cut short, whether the Shelves card lists every shelf, your own "Find it at" links |
| | Stats page | Which cards show and in what order, the period Stats opens on, how the reading calendar is shaded, what counts in your stats, and whether big numbers write themselves in |
| | Reading room | The room, your avatar, and the candle |
| Dates and sorting | Dates and numbers | Date and number formats, time zone, first day of the week |
| | Sorting | How authors sort, whether titles skip "The", "A" and "An", and whose alphabet: English, Norwegian, Danish, Swedish or German |
| Account | | Your password, passkeys, single sign-on, signing out other devices, API keys, backups, a CSV file for Goodreads or StoryGraph, and deleting your account |

## Keyboard shortcuts

On a computer, unless you turn them off in Pages > Pages and
navigation. They work whenever you're not typing in a box. Press `?` on
any page to see them.

| Keys | What they do |
| --- | --- |
| Ctrl+K (⌘K on a Mac) | Quick find: a book, author, series, shelf, page or setting |
| `?` | Show the shortcuts |
| `/` | Search the library |
| `n` | Add a book |
| `p` | Log pages: the box on this page, or the book you read last on Now reading |
| `t` | Choose a theme (opens the palette menu) |
| `+` and `-` | Bigger or smaller text and spacing, on this device ([reading comfort](#text-and-fonts)) |
| `u` and `U` | Undo the last change to your look, and redo it ([look history](#look-history)) |
| `e` | Edit the book whose page you're on |
| `g` then `l` | Library |
| `g` then `r` | Now reading |
| `g` then `c` | Check |
| `g` then `q` | Quotes |
| `g` then `s` | Stats |
| `g` then `m` | Room |
| `g` then `e` | Series |
| `g` then `a` | Authors |

The `g` keys work for the pages in your top bar.

**Your own keys.** In the list (`?`), **Change keys** turns each key
into a button: press it, then the key you want. Any letter of any
alphabet, digit or sign will do, capitals count as their own keys, and
Backspace turns a shortcut off. Two shortcuts can't share a key, though
a `g` key may be the same as a single one; **Put back the usual keys**
undoes them all. They're saved with your account, so every computer you
sign in on has them.

## Signing in

- **The first account** on a new server asks for a setup code, which the
  server prints in its log
  ([Running your server](SELF-HOSTING.md#install)). Everyone after that
  joins with an invite link, unless the server lets anyone sign up.
- **Passwords** are at least 15 characters, as NIST's guidance for
  passwords asks; a few words you'll remember make a good one. There are
  no rules about digits or symbols, but a password on a list of common or
  leaked ones, an easy pattern like `abcdefghijklmnop`, or one with your
  username in it is refused. A password set before this rule keeps
  working.
- **Passkeys.** On the Account page under Signing in, add a passkey after
  typing your password. Then sign in with your fingerprint, face or
  screen lock instead of your password. Your password still works too.
- A security key needs a PIN set on it, because a passkey only signs in
  once your device has checked it's you.
- Passkeys need MyReads opened over https (or on `localhost`), and belong
  to the address they were made on. Behind a proxy that changes the
  address, the server needs `AUTH_URL`
  ([Running your server](SELF-HOSTING.md#all-settings)).
- **Single sign-on**, when the server has it: **Sign in with Authentik**
  (or whatever the server calls its identity provider) on the sign-in
  page. If you had an account before, link it first, on the Account page
  under Signing in, with your password. An account that single sign-on
  made has no password until you set one. Where MyReads would ask for it
  (to add a passkey, say, or delete the account), it asks you to have
  signed in within the last ten minutes instead.
- **Forgot your password?** on the sign-in page emails you a link to
  choose a new one, when the server can send email and you've given an
  address on the Account page, under Signing in > Password reset by
  email. You confirm that address from its inbox first. Otherwise
  whoever runs the server can give you a new password.
- **Change password**, on the Account page, signs you out everywhere. In
  case someone else had been in your account, it also turns off reading
  reminders in every browser and the monthly email, and deletes your
  calendar link, API keys and open invite links, so set up again the ones
  you use. Tick **Remove my passkeys too** if someone may have known your
  password. Your friends, and what they can see, stay as they are. A
  password reset does the same.
- **Sign out everywhere else** signs out every other browser and phone,
  stops their reading reminders, and keeps this one signed in. API keys
  and your calendar link keep working.
- **Sign out** ends that session on the server too, so a copy of its
  cookie stops working. A browser stays signed in for at most 30 days
  after you sign in on it, however often you use it.
- Signing in takes you back to the page you opened: a book someone sent
  you, the page you were on when your session ended, or an invite link
  you opened while signed out.

## API keys

- **API keys** on the Account page let a script or another app read your
  library and stats: a dashboard like Homepage, Home Assistant, or your
  own scripts. Give a key a name, and tick **It can log reading too** if
  it should log pages as well. Making one asks for your password.
- A key is shown once, so copy it when it's made. Each one lists when it
  was made and last used, and deleting it stops it at once. Changing your
  password deletes them all.
- What a key can ask for, with examples for Homepage and Home Assistant,
  is in [the API](API.md#reading-data-with-an-api-key).

## Backups

- **Download backup** on the Account page, or the download button in the
  top bar, saves everything in one zip: books, reading history, notes,
  settings and covers.
- **Restore backup** loads it into any MyReads server. Books you already
  have are skipped, so restoring twice is safe.
- **What stays on the server:** your friends, what you share with them,
  invite links, passkeys and your password. A backup restored somewhere
  else starts with nothing shared. A book you lent a friend comes back as
  lent to their name, and one a friend lent you as borrowed from them.
- Set **Remind me to back up** to Every month, and the Library and Stats
  pages remind you when your last backup is over a month old.
- **Nightly copies.** With Docker, the server also saves a copy of every
  library each night and keeps the newest 7. The Backup card lists yours,
  each with a Download link. They sit on the same machine as your
  library, so keep a downloaded copy somewhere else too.

![Backup card](backup.png)

### Move to Goodreads or StoryGraph

- On the Backup card, **Download CSV** beside Goodreads and StoryGraph
  saves your library as a CSV file laid out like a Goodreads export.
  Goodreads, StoryGraph and many other reading apps import that layout.
  - Goodreads: on the website, open My Books > Import and export, choose
    the file under **Import books** and press Import.
  - StoryGraph: open its
    [Goodreads import](https://app.thestorygraph.com/import-goodreads)
    and upload the file.
- What goes with each book: its title, authors, ISBN, pages, year and
  format, its status (Did not finish too), rating, review, the day you
  last finished it, how many times you read it, the day you added it,
  whether you own it, its series (in the title, as Goodreads writes it),
  your notes as a private note, and its shelves and tags. A status of
  your own, like "Paused", goes as a shelf.
- Goodreads only has whole stars, so half stars round up: 3½ goes out as
  4.
- The layout has no room for moods, the day you started, the days of
  earlier reads, quotes, the reading log or covers. Those stay in your
  MyReads backup.
- MyReads can import the file too, so books you already have are found
  and skipped.
