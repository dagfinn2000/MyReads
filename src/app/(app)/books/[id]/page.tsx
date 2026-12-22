import Link from "next/link";
import { notFound } from "next/navigation";
import { BookFormat, BookOwnership, ReadingStatus } from "@/lib/enums";
import { Library, Pencil, Repeat } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { seriesAnchor } from "@/lib/series-list";
import { getPreferences, getSession, signedInUser } from "@/lib/current-user";
import { arrangeBookCards, dropCap, FORCED_CARD_NOTES } from "@/lib/book-page";
import { similarBooks } from "@/lib/similar-books";
import { orderByIds } from "@/lib/library-order";
import { BOOK_PAGE_CARDS, BOOK_PAGE_CARD_LABELS, type BookPageCard } from "@/lib/preferences";
import { ArrangeButton, ArrangeCards } from "@/components/arrange-cards";
import {
  cleanFieldValues,
  formatFieldValue,
  serializeFieldFilter,
} from "@/lib/book-fields";
import {
  formatDate,
  FORMAT_LABELS,
  OWNERSHIP_BADGE_LABELS,
} from "@/lib/display";
import { AuthorLinks } from "@/components/author-links";
import { formatLength } from "@/lib/progress-units";
import { dayKey } from "@/lib/dates";
import { shelfWear, stoppedAt } from "@/lib/shelf-wear";
import { BookBackdrop, BookCover, giltEdged, readingAt } from "@/components/book-card";
import { CoverColours } from "@/components/cover-colours";
import { coverColoursCss } from "@/lib/cover-theme";
import { coverFilePalette, drawnCoverColour } from "@/lib/cover-palette";
import { BookPageCover } from "@/components/book-page-cover";
import { Bookplate } from "@/components/bookplate";
import { bookplateCountWhere, takesBookplate } from "@/lib/bookplate";
import { BookDescription } from "@/components/book-description";
import { BookLink } from "@/components/book-link";
import { BookShelvesCard } from "@/components/book-shelves-card";
import { smartShelvesHolding } from "@/lib/smart-shelves-query";
import { CloseBookButton } from "@/components/close-book-button";
import { DeleteBookButton } from "@/components/delete-book-button";
import { FindItAt } from "@/components/find-it-at";
import { BookNotesCard } from "@/components/book-notes-card";
import { WhosWhoCard } from "@/components/whos-who-card";
import { WordsCard } from "@/components/words-card";
import { carriedOver } from "@/lib/whos-who";
import { BookMoods } from "@/components/book-moods";
import { LendingCard } from "@/components/lending-card";
import { showsLendingCard } from "@/lib/loans";
import { friendsOf } from "@/lib/friends";
import { ReadHistoryCard } from "@/components/read-history-card";
import { ReadingCard } from "@/components/reading-card";
import { StatusBadge } from "@/components/status-badge";
import { UpNextButton } from "@/components/up-next-button";
import { SimilarBooksCard } from "@/components/similar-books-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { equalsIgnoringCase } from "@/lib/utils";
import { isTranslated, joinNames } from "@/lib/languages";
import { recommendedHref } from "@/lib/recommended";
import { fineText } from "@/lib/fine-type";
import { BOOK_PAGE_SHOWN } from "@/lib/page-limits";
import { CHARACTERS_PER_BOOK } from "@/lib/whos-who";
import { WORDS_PER_BOOK } from "@/lib/words";

export const dynamic = "force-dynamic";

/** The book's title in the tab, and for a screen reader arriving here. */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const [session, { id }] = await Promise.all([getSession(), params]);
  const book = session?.user?.id
    ? await prisma.book.findFirst({ where: { id, userId: session.user.id }, select: { title: true } })
    : null;
  return { title: book ? `${book.title} · MyReads` : "MyReads" };
}

export default async function BookDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await signedInUser();
  const { id } = await params;
  const userId = user.id;
  const prefs = await getPreferences();

  // Kicked off before the book fetch so the two round-trips overlap. The
  // no-op catch keeps a 404'd render (which never awaits this) from turning
  // a failed shelf query into an unhandled rejection; the Promise.all below
  // still sees the original promise and surfaces the error normally.
  const shelvesPromise = prisma.shelf.findMany({
    where: { userId },
    select: { id: true, name: true, emoji: true, colour: true },
    orderBy: { name: "asc" },
  });
  shelvesPromise.catch(() => {});
  const smartPromise = prisma.smartShelf.findMany({
    where: { userId },
    select: { id: true, name: true, rules: true, emoji: true, colour: true },
    orderBy: { name: "asc" },
  });
  smartPromise.catch(() => {});
  const friendsPromise = friendsOf(userId);
  friendsPromise.catch(() => {});

  const found = await prisma.book.findFirst({
    where: { id, userId },
    // Search's folded copies of title, authors, series and review: the
    // reading card is a client component and would carry them to the page.
    omit: { searchText: true, reviewSearchText: true, fieldSearchText: true },
    include: {
      shelves: { select: { id: true } },
      // Each list is the newest BOOK_PAGE_SHOWN of its kind (lib/page-limits.ts):
      // a book with thousands of entries stopped the server while its page
      // was drawn. Lists asked for newest first are turned around below.
      // Both laid out in book order by the Notes & quotes card.
      quotes: { orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: BOOK_PAGE_SHOWN.quotes },
      notes: { orderBy: [{ createdAt: "desc" }, { id: "asc" }], take: BOOK_PAGE_SHOWN.notes },
      characters: { select: { id: true, name: true, note: true, page: true }, take: CHARACTERS_PER_BOOK },
      words: { select: { id: true, word: true, meaning: true, page: true }, take: WORDS_PER_BOOK },
      // Oldest pass first; undated reads are presumed oldest.
      reads: {
        orderBy: [
          { dateFinished: { sort: "desc", nulls: "last" } },
          { createdAt: "desc" },
        ],
        take: BOOK_PAGE_SHOWN.reads,
      },
      // The automatic reading log, oldest first (page breaks same-instant
      // ties — a pass's page-0 anchor sorts before its first real entry).
      progress: {
        orderBy: [{ date: "desc" }, { page: "desc" }],
        take: BOOK_PAGE_SHOWN.progress,
      },
      // Newest first: the open loan (if any) leads, history follows.
      loans: { orderBy: { lentAt: "desc" }, take: BOOK_PAGE_SHOWN.loans },
      // A copy a friend lent the reader, and friends asking to borrow this
      // one (lib/friend-loans.ts).
      lentToMe: {
        select: { lentAt: true, dueAt: true, returnedAt: true, book: { select: { user: { select: { username: true } } } } },
      },
      borrowRequests: {
        select: { id: true, createdAt: true, requester: { select: { username: true } } },
        orderBy: { createdAt: "asc" },
        take: BOOK_PAGE_SHOWN.asks,
      },
    },
  });
  if (!found) notFound();
  const book = { ...found, reads: found.reads.reverse(), progress: found.progress.reverse() };

  // Dust and wear on its cover (lib/shelf-wear.ts); the log is oldest first.
  const shelf =
    prefs.shelfWear === "on" ? shelfWear(book, book.progress.at(-1)?.date ?? null, new Date()) : null;
  const wear = shelf ? { dust: shelf.dust, worn: shelf.worn, wearNote: shelf.note } : undefined;

  // Sidebar data: every shelf (for the assignment card) and, if this book is
  // part of a series, its siblings ordered by series number.
  // More like this: books that share a tag, a mood or an author with this
  // one, and how many books there are (which says how rare a tag is).
  const showSimilar =
    !prefs.hiddenBookPageCards.includes("similar") &&
    (book.tags.length > 0 || book.moods.length > 0 || book.authors.length > 0);
  const similarPromise = showSimilar
    ? Promise.all([
        prisma.book.findMany({
          where: {
            userId,
            id: { not: book.id },
            OR: [
              ...(book.tags.length ? [{ tags: { hasSome: book.tags } }] : []),
              ...(book.moods.length ? [{ moods: { hasSome: book.moods } }] : []),
              ...(book.authors.length ? [{ authors: { hasSome: book.authors } }] : []),
            ],
          },
          select: {
            id: true,
            title: true,
            authors: true,
            coverUrl: true,
            tags: true,
            moods: true,
            seriesName: true,
            pageCount: true,
            status: true,
            rating: true,
          },
        }),
        prisma.book.count({ where: { userId } }),
      ]).then(([candidates, total]) => similarBooks(book, candidates, total))
    : Promise.resolve([]);

  const showPlate = prefs.bookplate === "on" && takesBookplate(book);
  const [allShelves, seriesBooks, upNextPlace, smartShelves, similar, plateNumber, friends, earlierInSeries] = await Promise.all([
    shelvesPromise,
    book.seriesName
      ? prisma.book.findMany({
          where: {
            userId,
            seriesName: equalsIgnoringCase(book.seriesName),
            id: { not: book.id },
          },
          // Just what the cover strip renders — not the full rows.
          select: { id: true, title: true, coverUrl: true, seriesNumber: true },
          orderBy: { seriesNumber: "asc" },
        })
      : Promise.resolve([]),
    // Where it stands on the reader's own Up next list.
    book.status === ReadingStatus.WANT_TO_READ && book.upNextRank !== null
      ? prisma.book
          .count({
            where: { userId, status: ReadingStatus.WANT_TO_READ, upNextRank: { lt: book.upNextRank } },
          })
          .then((ahead) => ahead + 1)
      : null,
    // The smart shelves whose rules hold it.
    smartPromise.then((all) => smartShelvesHolding(userId, book.id, all, prefs)),
    similarPromise,
    // Its number among the printed books you own, in the order added.
    showPlate ? prisma.book.count({ where: bookplateCountWhere(userId, book) }) : null,
    friendsPromise,
    // Who's who from the books before this one in its series.
    book.seriesName && book.seriesNumber !== null
      ? prisma.book.findMany({
          where: {
            userId,
            seriesName: equalsIgnoringCase(book.seriesName),
            seriesNumber: { lt: book.seriesNumber },
            characters: { some: {} },
          },
          select: {
            id: true,
            title: true,
            seriesNumber: true,
            status: true,
            currentPage: true,
            timesRead: true,
            characters: { select: { id: true, name: true, note: true, page: true } },
          },
        })
      : Promise.resolve([]),
  ]);
  const plate =
    plateNumber !== null ? (
      <Bookplate
        name={prefs.bookplateName || user.name || "This reader"}
        number={plateNumber}
        year={Number(dayKey(book.createdAt, prefs.timeZone || undefined).slice(0, 4))}
      />
    ) : null;

  // A friend's loan only speaks for the copy while it's borrowed, or given
  // back; a copy the reader has since bought is theirs.
  const friendsLoan = book.lentToMe;
  const lentToMe =
    friendsLoan &&
    (friendsLoan.returnedAt ? book.ownership === BookOwnership.GIVEN_AWAY : book.ownership === BookOwnership.BORROWED)
      ? {
          from: friendsLoan.book.user.username,
          friend: friends.some((f) => f.username === friendsLoan.book.user.username),
          lentAt: friendsLoan.lentAt,
          dueAt: friendsLoan.dueAt,
          returnedAt: friendsLoan.returnedAt,
        }
      : null;

  // The reader's own fields that this book has a value for, in their order.
  const values = cleanFieldValues(book.fields, prefs.customFields);
  const details = prefs.customFields.flatMap((field) =>
    field.id in values
      ? [{ field, value: values[field.id], shown: formatFieldValue(field, values[field.id], prefs) }]
      : [],
  );

  const seriesHref = book.seriesName
    ? `/books?series=${encodeURIComponent(book.seriesName)}&group=series`
    : null;

  // The cards below the details, in the reader's order (Preferences > Book
  // page). A hidden card still shows when it holds something written down
  // nowhere else on the page, with a line saying why.
  const cards: Record<BookPageCard, React.ReactNode> = {
    shelves: (
      <BookShelvesCard
        bookId={book.id}
        // In the reader's own order, as the library's shelf chips are.
        shelves={orderByIds(allShelves, prefs.shelfOrder)}
        memberIds={book.shelves.map((s) => s.id)}
        smartShelves={orderByIds(smartShelves, prefs.shelfOrder).map(({ id, name, emoji, colour }) => ({
          id,
          name,
          emoji,
          colour,
        }))}
      />
    ),
    reading: <ReadingCard book={book} progress={book.progress} />,
    history: <ReadHistoryCard book={book} reads={book.reads} />,
    // A wishlist copy with no loan history has nothing to show.
    lending: showsLendingCard(book.ownership, book.loans.length) ? (
      <LendingCard
        bookId={book.id}
        ownership={book.ownership}
        borrowedFrom={book.borrowedFrom}
        loans={book.loans}
        friends={friends.map((f) => ({ id: f.id, username: f.username }))}
        asks={book.borrowRequests.map((r) => ({ id: r.id, username: r.requester.username, createdAt: r.createdAt }))}
        lentToMe={lentToMe}
      />
    ) : null,
    quotes: (
      <BookNotesCard
        book={{
          id: book.id,
          title: book.title,
          authors: book.authors,
          coverUrl: book.coverUrl,
          pageCount: book.pageCount,
          currentPage: book.currentPage,
          status: book.status,
        }}
        quotes={book.quotes}
        notes={book.notes}
      />
    ),
    characters: (
      <WhosWhoCard
        book={{
          id: book.id,
          pageCount: book.pageCount,
          currentPage: book.currentPage,
          status: book.status,
          timesRead: book.timesRead,
        }}
        characters={book.characters}
        earlier={carriedOver(earlierInSeries, book.characters)}
      />
    ),
    words: (
      <WordsCard
        book={{ id: book.id, pageCount: book.pageCount, currentPage: book.currentPage, status: book.status }}
        words={book.words}
      />
    ),
    // Left out when nothing is alike enough.
    similar: similar.length > 0 ? <SimilarBooksCard similar={similar} prefs={prefs} /> : null,
  };
  const arranged = arrangeBookCards(prefs, {
    reading: book.status === ReadingStatus.READING || !!book.review?.trim(),
    history: book.reads.length > 0,
    lending: book.loans.some((l) => l.returnedAt === null) || book.borrowRequests.length > 0,
    quotes: book.quotes.length > 0 || book.notes.length > 0,
    characters: book.characters.length > 0,
    words: book.words.length > 0,
  });

  // The page in its cover's colours: a cached cover's own, or the colour a
  // book without one is drawn in (unless drawn covers are off).
  const coverCss =
    prefs.bookBackdrop !== "colours"
      ? ""
      : book.coverUrl
        ? coverColoursCss(await coverFilePalette(book.coverUrl))
        : prefs.coverArt === "plain"
          ? ""
          : coverColoursCss([drawnCoverColour(book.title)]);

  return (
    <>
      {/* Outside the positioned page below, so the wash still runs the
          full width of the window. */}
      <BookBackdrop book={book} />
      {coverCss && <CoverColours css={coverCss} />}
      {/* Both column definitions clamp their track minimums to 0 — with the
          default (auto) minimum, one unbreakable token in the description
          (Open Library URLs, say) would stretch the whole page past the
          viewport. */}
      <div className="book-page relative grid grid-cols-1 gap-6 md:grid-cols-[240px_minmax(0,1fr)]">
        <CloseBookButton bookId={book.id} />
        <BookPageCover
          bookId={book.id}
          book={{ title: book.title, coverUrl: book.coverUrl, authors: book.authors }}
          reading={readingAt(book)}
          stopped={stoppedAt(book)}
          wear={wear}
          gilt={giltEdged(book)}
          stickers={book.stickers}
          plate={plate}
        >
          <Button asChild variant="outline" size="sm">
            <Link href={`/books/${book.id}/edit`}>
              <Pencil data-slot="icon" />
              Edit
            </Link>
          </Button>
          <DeleteBookButton bookId={book.id} title={book.title} />
        </BookPageCover>

        <div className="book-details grid grid-cols-1 content-start gap-4">
          {/* A title, author or series with no spaces to break at wraps
              anywhere, instead of pushing the page sideways. */}
          <div className="book-title wrap-anywhere">
            <h1 className="text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
              {fineText(book.title)}
            </h1>
            {book.authors.length > 0 && (
              <p className="mt-1.5 text-lg text-muted-foreground">
                <AuthorLinks authors={book.authors} />
              </p>
            )}
            {isTranslated(book) && (
              <p className="book-translation mt-1 text-sm text-muted-foreground">
                Translated
                {book.translatedFrom && (
                  <>
                    {" from "}
                    <Link
                      href={`/books?translated=${encodeURIComponent(book.translatedFrom)}`}
                      className="underline-offset-4 hover:text-foreground hover:underline"
                    >
                      {book.translatedFrom}
                    </Link>
                  </>
                )}
                {book.translators.length > 0 && ` by ${joinNames(book.translators)}`}
              </p>
            )}
            {book.format === BookFormat.AUDIOBOOK && book.narrators.length > 0 && (
              <p className="mt-1 text-sm text-muted-foreground">Read by {joinNames(book.narrators)}</p>
            )}
            {book.seriesName && seriesHref && (
              <Link
                href={seriesHref}
                className="mt-1 inline-flex items-center gap-1.5 text-sm italic text-muted-foreground hover:text-foreground hover:underline"
              >
                <Library className="size-3.5" />
                {fineText(book.seriesName)}
                {book.seriesNumber != null ? ` #${book.seriesNumber}` : ""}
              </Link>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={book.status} statusKey={book.statusKey} />
            {book.status === ReadingStatus.WANT_TO_READ && (
              <UpNextButton bookId={book.id} place={upNextPlace} />
            )}
            <Badge variant="secondary">{FORMAT_LABELS[book.format]}</Badge>
            <Badge variant="outline" className="max-w-full">
              <span className="truncate">
                {book.ownership === BookOwnership.BORROWED && book.borrowedFrom
                  ? `Borrowed from ${book.borrowedFrom}`
                  : OWNERSHIP_BADGE_LABELS[book.ownership]}
              </span>
            </Badge>
            {book.timesRead > 1 && (
              <Badge variant="outline">
                <Repeat data-slot="icon" className="size-3" />
                Read {book.timesRead}×
              </Badge>
            )}
            {book.tags.map((tag) =>
              // The tag filter lists tags comma-separated, so an old tag with
              // a comma in it can't be linked to. A long tag ends in "…"
              // rather than pushing the page sideways on a phone.
              tag.includes(",") ? (
                <Badge key={tag} variant="secondary" className="max-w-full" title={tag}>
                  <span className="truncate">{tag}</span>
                </Badge>
              ) : (
                <Link
                  key={tag}
                  href={`/books?tag=${encodeURIComponent(tag)}`}
                  prefetch={false}
                  className="max-w-full"
                  title={tag}
                >
                  <Badge variant="secondary" className="max-w-full hover:bg-accent">
                    <span className="truncate">{tag}</span>
                  </Badge>
                </Link>
              ),
            )}
          </div>

          <BookMoods bookId={book.id} moods={book.moods} />

          {/* Each fact sits after a hairline, with its label in small
              capitals above the value (globals.css, `.book-facts`). */}
          <dl className="book-facts grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
            {book.pageCount && (
              <div>
                <dt className="text-muted-foreground">Pages</dt>
                <dd>{book.pageCount}</dd>
              </div>
            )}
            {book.format === BookFormat.AUDIOBOOK && book.lengthMinutes != null && (
              <div>
                <dt className="text-muted-foreground">Length</dt>
                <dd>{formatLength(book.lengthMinutes)}</dd>
              </div>
            )}
            {book.publishedDate && (
              <div>
                <dt className="text-muted-foreground">Published</dt>
                <dd>{book.publishedDate}</dd>
              </div>
            )}
            {book.language && (
              <div>
                <dt className="text-muted-foreground">Language</dt>
                <dd className="break-words">
                  <Link
                    href={`/books?language=${encodeURIComponent(book.language)}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {book.language}
                  </Link>
                </dd>
              </div>
            )}
            {book.recommendedBy && (
              <div>
                <dt className="text-muted-foreground">Recommended by</dt>
                <dd className="break-words">
                  <Link href={recommendedHref(book.recommendedBy)} className="underline-offset-4 hover:underline">
                    {book.recommendedBy}
                  </Link>
                </dd>
              </div>
            )}
            {book.isbn && (
              <div>
                <dt className="text-muted-foreground">ISBN</dt>
                {/* Breaks where its half of the row is too narrow (big text). */}
                <dd className="break-all">{book.isbn}</dd>
              </div>
            )}
            {book.dateFinished && (
              <div>
                <dt className="text-muted-foreground">Finished</dt>
                <dd>{formatDate(book.dateFinished, prefs)}</dd>
              </div>
            )}
          </dl>

          {/* The reader's own fields, in the same style. A choice or yes/no
              links to the library's books with the same value. */}
          {details.length > 0 && (
            <dl
              aria-label="Details"
              className="book-facts grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4"
            >
              {details.map(({ field, value, shown }) => (
                <div key={field.id} className={shown.length > 28 ? "col-span-2 sm:col-span-4" : undefined}>
                  <dt className="text-muted-foreground">{field.name}</dt>
                  <dd className="break-words">
                    {field.type === "choice" || field.type === "yesno" ? (
                      <Link
                        href={`/books?field=${encodeURIComponent(
                          serializeFieldFilter({
                            id: field.id,
                            op: "is",
                            value: field.type === "yesno" ? (value ? "yes" : "no") : String(value),
                          }),
                        )}`}
                        prefetch={false}
                        className="underline-offset-4 hover:underline"
                      >
                        {shown}
                      </Link>
                    ) : (
                      shown
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )}

          <FindItAt book={book} links={prefs.findLinks} />

          {book.description &&
            (prefs.bookDescription === "clamp" ? (
              <BookDescription text={book.description} />
            ) : (
              // break-words: imported descriptions can contain long raw URLs,
              // which would otherwise refuse to wrap and overflow on phones.
              <p
                className="long-text book-prose max-w-prose whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground"
                data-drop-cap={dropCap(book.description)}
              >
                {fineText(book.description)}
              </p>
            ))}

          {seriesBooks.length > 0 && seriesHref && (
            <section className="grid gap-2">
              <h2 className="flex flex-wrap items-baseline gap-x-2 text-sm font-medium text-muted-foreground">
                <span>
                  More in{" "}
                  <Link href={seriesHref} className="italic hover:underline">
                    {fineText(book.seriesName)}
                  </Link>
                </span>
                <Link
                  href={`/series#${seriesAnchor(book.seriesName!)}`}
                  className="text-xs font-normal underline-offset-2 hover:text-foreground hover:underline"
                >
                  What’s next in the series
                </Link>
              </h2>
              {/* One row that scrolls, so a long series doesn't push the rest down. */}
              <div data-focus-inside="" className="scroll-row flex gap-3 overflow-x-auto pb-1">
                {seriesBooks.map((b) => (
                  <BookLink
                    key={b.id}
                    bookId={b.id}
                    className="group w-20 shrink-0"
                    title={`${b.title}${b.seriesNumber != null ? ` (#${b.seriesNumber})` : ""}`}
                  >
                    <BookCover book={b} className="aspect-[2/3] w-20" />
                    <p className="mt-1 line-clamp-2 text-xs leading-tight text-muted-foreground group-hover:text-foreground">
                      {b.seriesNumber != null ? `#${b.seriesNumber} · ` : ""}
                      {fineText(b.title)}
                    </p>
                  </BookLink>
                ))}
              </div>
            </section>
          )}

          {/* The cards keep a wider space between them than the details above
              (globals.css, "Calm spacing"), in the reader's order, which
              Arrange lets them drag about here. */}
          <ArrangeCards
            kind="book"
            items={prefs.bookPageCards.map((key) => {
              const forced = arranged.some((a) => a.key === key && a.forced);
              return {
                id: key,
                label: BOOK_PAGE_CARD_LABELS[key],
                forced,
                node:
                  // A card left out here (null) gets no "shown although hidden" line.
                  forced && cards[key] ? (
                    <div className="grid grid-cols-1 gap-1.5">
                      {cards[key]}
                      <p className="text-xs text-amber-700 dark:text-amber-400">
                        {FORCED_CARD_NOTES[key]}{" "}
                        <Link
                          href="/account#book-page"
                          className="font-medium underline underline-offset-4 hover:text-foreground"
                        >
                          Book page settings
                        </Link>
                      </p>
                    </div>
                  ) : (
                    cards[key]
                  ),
              };
            })}
            hidden={prefs.hiddenBookPageCards}
            defaults={[...BOOK_PAGE_CARDS]}
            className="book-cards grid grid-cols-1 gap-4"
            wideClassName=""
            // Between the book and what you keep of it (globals.css, "Fine dividers").
            before={<hr className="fine-rule fine-rule-alone" />}
            after={
              <div className="flex justify-end">
                <ArrangeButton kind="book" className="text-muted-foreground">
                  Arrange these cards
                </ArrangeButton>
              </div>
            }
          />
          {/* On a phone the plate closes the page, as the endpaper would. */}
          {plate && <div className="grid justify-items-center pt-2 md:hidden">{plate}</div>}
        </div>
      </div>
    </>
  );
}
