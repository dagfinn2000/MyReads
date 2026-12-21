import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { ReadingStatus, ShelfSharing } from "@/lib/enums";
import { LibraryBig, Plus, Sparkles, Trash2 } from "lucide-react";
import { JustDeletedNotice } from "@/components/just-deleted-notice";
import { LibraryWelcome } from "@/components/library-welcome";
import { THEMES } from "@/lib/themes";
import { JUST_DELETED_COOKIE } from "@/lib/just-deleted";
import { binCutoff } from "@/lib/recently-deleted";
import { coverColours } from "@/lib/cover-colour-store";
import { bookRainbowKey, cachedCoverFile } from "@/lib/rainbow";
import { fineText } from "@/lib/fine-type";
import { formatNumber } from "@/lib/display";
import { BULK_MAX_IDS } from "@/lib/bulk";
import { orderByIds } from "@/lib/library-order";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, getPreferences, signedInUser } from "@/lib/current-user";
import { calendarDay } from "@/lib/dates";
import { searchParam } from "@/lib/utils";
import {
  groupBooks,
  seriesHeading,
  seriesProgress,
  sliceGroups,
  sortBooks,
  type SortOptions,
} from "@/lib/library-sort";
import { parseFilters } from "@/lib/library-filters";
import { knownRecommenders } from "@/lib/recommended-query";
import { resolveBookWhere } from "@/lib/library-where";
import { naturalDir, parseLibraryView } from "@/lib/library-view";
import { cardExtras } from "@/lib/card-details";
import { seriesKey } from "@/lib/series";
import { bookStatusName, customStatusOf } from "@/lib/statuses";
import { ownViewScopes, shelfScope, shelfViewOf, type ShelfLinkViews } from "@/lib/shelf-views";
import { seriesAnchor } from "@/lib/series-list";
import { authorAnchor } from "@/lib/authors-list";
import { finishSoonBadge, type FinishSoon } from "@/lib/finish-by";
import { shelfWear, type ShelfWear } from "@/lib/shelf-wear";
import { isOverdue } from "@/lib/loans";
import { overdueReminder } from "@/lib/overdue-query";
import { canonicalViewQuery } from "@/lib/saved-views";
import { DRAFT_COOKIE, parseDraft } from "@/lib/smart-shelf-draft";
import { smartRulesQuery } from "@/lib/smart-shelves";
import { smartShelfCounts, smartShelvesOfBooks } from "@/lib/smart-shelves-query";
import { allMoods } from "@/lib/moods";
import { FilterBar, type FilterValues } from "@/components/filter-bar";
import { LibraryView } from "@/components/library-view";
import { OverdueNotice } from "@/components/overdue-notice";
import { SavedViewChips } from "@/components/saved-view-chips";
import { ShelfChips } from "@/components/shelf-chips";
import { ShelfTabs } from "@/components/shelf-tabs";
import { ShelfViewDialog, ShelfThemeSync, type ShelfOnScreen } from "@/components/shelf-view-dialog";
import { SmartShelfDraftBar } from "@/components/smart-shelf-rules";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Library · MyReads" };

/** Cards rendered per page load, and the ceiling "Show more" can reach.
 *  The cap keeps a crafted ?limit= from asking the server to serialize an
 *  entire library in one response. It is bulk edit's id limit too, so
 *  "Select all" after Show more always fits. */
const DEFAULT_PAGE_SIZE = 200;
const MAX_PAGE_SIZE = BULK_MAX_IDS;

/** What the library page fetches per book: the card fields plus the sort
 *  and group keys (toCardBook drops the ones cards don't render before they
 *  reach the client). Everything else on Book — description, review,
 *  searchText, … — would be serialized into the client payload for every
 *  book on every visit, for nothing. */
const librarySelect = {
  id: true,
  title: true,
  authors: true,
  coverUrl: true,
  status: true,
  statusKey: true,
  rating: true,
  currentPage: true,
  pageCount: true,
  seriesName: true,
  seriesNumber: true,
  dateFinished: true,
  createdAt: true,
  // Sort and group keys.
  dateStarted: true,
  publishedDate: true,
  updatedAt: true,
  format: true,
  ownership: true,
  tags: true,
  moods: true,
  language: true,
  recommendedBy: true,
  // Turned into the card's finish-by badge here (finishSoon).
  finishBy: true,
  // With the rating, the dates and createdAt: its shelf wear
  // (lib/shelf-wear.ts).
  timesRead: true,
  // Pinned on the cover (lib/stickers.ts).
  stickers: true,
  // The reader's own fields, for cards that show some (lib/card-details.ts).
  fields: true,
} satisfies Prisma.BookSelect;

/** What the card actually receives: the selected columns plus whether the
 *  copy is lent out. */
type LibraryBook = Prisma.BookGetPayload<{ select: typeof librarySelect }> & {
  lentOut: boolean;
  overdue: boolean;
  finishSoon?: FinishSoon;
};

/** A book as its card gets it: the fields only sorting and grouping read
 *  stay on the server. */
function toCardBook<B extends LibraryBook & { shelves?: unknown }>({
  dateStarted: _dateStarted,
  publishedDate: _publishedDate,
  updatedAt: _updatedAt,
  format: _format,
  tags: _tags,
  moods: _moods,
  language: _language,
  recommendedBy: _recommendedBy,
  shelves: _shelves,
  fields: _fields,
  finishBy: _finishBy,
  timesRead: _timesRead,
  stickers,
  ...card
}: B) {
  // Most books have none: no empty list for each of them.
  return stickers.length > 0 ? { ...card, stickers } : card;
}

/** A card's shelf wear, as plain fields so an unchanged card compares
 *  equal (components/library-view.tsx); none at all for a book without. */
function wearFields(wear: ShelfWear | undefined) {
  return wear && (wear.dust || wear.worn)
    ? { dust: wear.dust, worn: wear.worn, wearNote: wear.note }
    : {};
}

export default async function BooksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id: userId } = await signedInUser();

  const sp = await searchParams;
  const prefs = await getPreferences();

  // Saved views are needed up front: a bare visit to /books (the nav link,
  // the installed app) opens on the default saved view when there is one.
  // Every link the page itself makes carries explicit params, so this only
  // ever fires on the way in.
  const savedViews = await prisma.savedView.findMany({
    where: { userId },
    select: { id: true, name: true, query: true },
    orderBy: { name: "asc" },
  });
  if (Object.keys(sp).length === 0 && prefs.defaultViewId) {
    const start = savedViews.find((v) => v.id === prefs.defaultViewId);
    if (start) redirect(`/books?${start.query}`);
  }

  // Explicit view params in the URL win (the filter bar always writes them);
  // a param-less visit — the nav link, a bookmark — falls back to the view
  // saved on the account, so the chosen sort survives clicking away.
  const hasViewParams =
    sp.sort !== undefined || sp.dir !== undefined || sp.group !== undefined;

  const filters = parseFilters(sp);
  const where = await resolveBookWhere(userId, filters, prefs);

  // How many cards to render. Sorting and grouping stay in JS — the
  // surname-filing and series-block rules have no SQL equivalent — so the
  // whole filtered set is still fetched and ordered here, but only this many
  // books are serialized into the client payload. "Show more" raises it via
  // the URL, like every other bit of view state in this app.
  const limit = Math.min(
    Math.max(parseInt(searchParam(sp.limit), 10) || DEFAULT_PAGE_SIZE, DEFAULT_PAGE_SIZE),
    MAX_PAGE_SIZE,
  );

  const [
    books,
    openLoans,
    statusCounts,
    tagRows,
    moodRows,
    shelves,
    user,
    bookFinishes,
    pastFinishes,
    smartShelves,
    jar,
    languageRows,
    recommenders,
  ] = await Promise.all([
    prisma.book.findMany({ where, select: librarySelect }),
    // Which copies are out: the library's open loans, fetched alongside the
    // books. Selecting them through the books made Prisma send a second
    // query after the first, listing every book's id.
    prisma.loan.findMany({
      where: { returnedAt: null, book: { userId } },
      select: { bookId: true, borrower: true, lentAt: true, dueAt: true },
    }),
    prisma.book.groupBy({
      by: ["status", "statusKey"],
      where: { userId },
      _count: { _all: true },
    }),
    // Tag names + occurrence counts across the whole library, aggregated in
    // SQL instead of shipping every book's tags array out of the database.
    prisma.$queryRaw<{ tag: string; count: number }[]>`
      SELECT t AS tag, COUNT(*)::int AS count
      FROM "Book", LATERAL unnest("tags") AS t
      WHERE "userId" = ${userId}
      GROUP BY t`,
    // The same for moods, for the mood filter's counts.
    prisma.$queryRaw<{ mood: string; count: number }[]>`
      SELECT m AS mood, COUNT(*)::int AS count
      FROM "Book", LATERAL unnest("moods") AS m
      WHERE "userId" = ${userId}
      GROUP BY m`,
    prisma.shelf.findMany({
      where: { userId },
      include: { _count: { select: { books: true } } },
      orderBy: { name: "asc" },
    }),
    // The saved view only affects sort/group and how cards are drawn,
    // never the where clause. It comes with the user row the shell has
    // already read for this request.
    getCurrentUser(),
    // The span of years anything was finished in, for "Finished in".
    prisma.book.aggregate({
      where: { userId, status: ReadingStatus.READ },
      _min: { dateFinished: true },
      _max: { dateFinished: true },
    }),
    prisma.read.aggregate({
      where: { book: { userId } },
      _min: { dateFinished: true },
      _max: { dateFinished: true },
    }),
    prisma.smartShelf.findMany({
      where: { userId },
      select: { id: true, name: true, rules: true, sharing: true, emoji: true, colour: true },
      orderBy: { name: "asc" },
    }),
    cookies(),
    // The languages books are read in and translated from, for More filters.
    prisma.$queryRaw<{ read: string[] | null; from: string[] | null; translations: boolean | null }[]>`
      SELECT
        array_agg(DISTINCT "language") FILTER (WHERE "language" IS NOT NULL) AS read,
        array_agg(DISTINCT "translatedFrom") FILTER (WHERE "translatedFrom" IS NOT NULL) AS "from",
        bool_or(cardinality("translators") > 0) AS translations
      FROM "Book"
      WHERE "userId" = ${userId}`,
    // Who recommended books, for More filters.
    knownRecommenders(userId),
  ]);
  const byName = (a: string, b: string) => a.localeCompare(b, "en");
  const languages = {
    read: [...(languageRows[0]?.read ?? [])].sort(byName),
    from: [...(languageRows[0]?.from ?? [])].sort(byName),
    translations: !!languageRows[0]?.translations,
  };
  // A smart shelf whose rules are being chosen, if any.
  const draft = parseDraft(jar.get(DRAFT_COOKIE)?.value);

  const libraryView = user?.libraryView ?? parseLibraryView(null);
  // The status tab or shelf on screen, and its own view if it keeps one
  // (lib/shelf-views.ts): that, not the library's, is what's drawn.
  const shelfViews = user?.shelfViews ?? {};
  const scope = shelfScope(filters);
  const accountView = shelfViewOf(libraryView, shelfViews[scope]);
  // Sort and grouping from the account only fill in a param-less visit; the
  // display settings (card size, layout, card details) always apply.
  const savedView = hasViewParams ? parseLibraryView(null) : accountView;

  const sortParam = searchParam(sp.sort);
  const values: FilterValues = {
    ...filters,
    group: searchParam(sp.group) || savedView.group,
    sort: sortParam || savedView.sort,
    // A link with a sort but no direction (an old bookmark, say) opens that
    // sort the natural way round, as picking it in the menu would.
    dir: searchParam(sp.dir) || (sortParam ? naturalDir(sortParam) : savedView.dir),
  };

  // "Finished in" offers this year back to the first year anything was
  // finished (a hundred at most), plus a year already in the URL.
  const yearOf = (d: Date | null) =>
    d ? Number(calendarDay(d, prefs.timeZone).slice(0, 4)) : null;
  const thisYear = Number(calendarDay(new Date(), prefs.timeZone).slice(0, 4));
  const finishYears = [bookFinishes._min, bookFinishes._max, pastFinishes._min, pastFinishes._max]
    .map((a) => yearOf(a.dateFinished))
    .filter((y): y is number => y !== null);
  const newestYear = Math.max(thisYear, ...finishYears);
  const oldestYear = Math.max(Math.min(thisYear, ...finishYears), newestYear - 99);
  const finishedYears: number[] = [];
  for (let y = newestYear; y >= oldestYear; y--) finishedYears.push(y);
  if (values.finished && !finishedYears.includes(Number(values.finished))) {
    finishedYears.push(Number(values.finished));
    finishedYears.sort((a, b) => b - a);
  }

  // Group by shelf needs each book's shelves: one query over the shelves
  // rather than a join on every book in every other view. Smart shelves
  // are asked which of the books on screen they hold.
  const shelvesOf = new Map<string, { id: string; name: string }[]>();
  const [memberships, smartMembers, smartCounts] = await Promise.all([
    values.group === "shelf"
      ? prisma.shelf.findMany({
          where: { userId },
          select: { id: true, name: true, books: { select: { id: true } } },
        })
      : [],
    values.group === "shelf" && smartShelves.length > 0
      ? smartShelvesOfBooks(userId, where, smartShelves, prefs)
      : new Map<string, { id: string; name: string }[]>(),
    smartShelfCounts(userId, smartShelves, prefs),
  ]);
  for (const s of memberships) {
    for (const b of s.books) {
      shelvesOf.set(b.id, [...(shelvesOf.get(b.id) ?? []), { id: s.id, name: s.name }]);
    }
  }
  for (const [bookId, list] of smartMembers) {
    shelvesOf.set(bookId, [...(shelvesOf.get(bookId) ?? []), ...list]);
  }

  // Sort and group the whole filtered set — the shelf-filing rules need every
  // book to place any of them — then hand the client only the slice it
  // renders. Passing all of them was the page's real cost: a 20k-book library
  // serialized ~6.7 MB of props to draw two hundred cards.
  const lent = new Set(openLoans.map((l) => l.bookId));
  const now = new Date();
  const late = new Set(
    openLoans.filter((l) => isOverdue(l.dueAt, now, prefs.timeZone)).map((l) => l.bookId),
  );
  const withLoanFlag = books.map((b) => ({
    ...b,
    lentOut: lent.has(b.id),
    overdue: late.has(b.id),
    finishSoon: finishSoonBadge(b, now, prefs),
    shelves: shelvesOf.get(b.id) ?? [],
    rainbow: null as number | null,
  }));
  // A book just deleted from its page, and what Recently deleted holds.
  const justDeletedId = jar.get(JUST_DELETED_COOKIE)?.value;
  const [overdueNote, justDeleted, binCount] = await Promise.all([
    overdueReminder(userId, prefs, openLoans),
    justDeletedId
      ? prisma.deletedBook.findFirst({
          where: { id: justDeletedId, userId },
          select: { id: true, title: true },
        })
      : null,
    prisma.deletedBook.count({ where: { userId, deletedAt: { gte: binCutoff() } } }),
  ]);

  const sortOptions: SortOptions = {
    ignoreArticles: prefs.ignoreArticles,
    authorOrder: prefs.authorOrder,
    alphabet: prefs.sortAlphabet,
    timeZone: prefs.timeZone,
    ratingStyle: prefs.ratingStyle,
    shelfOrder: prefs.shelfOrder,
    statusNames: prefs.statusNames,
    moods: allMoods(prefs),
  };
  // Sorted by cover colour: each book's place in the rainbow, from its
  // cached cover's colour (read on the server the first time) or the
  // colour its cover is drawn in.
  if (values.sort === "colour") {
    const colours = await coverColours(
      withLoanFlag.map((b) => cachedCoverFile(b.coverUrl)).filter((f): f is string => f !== null),
    );
    for (const b of withLoanFlag) b.rainbow = bookRainbowKey(b, colours);
  }
  const sorted = sortBooks(withLoanFlag, values.sort, values.dir, sortOptions);
  const groups = groupBooks(sorted, values.group, sortOptions);
  // Grouped views fill their sections up to `limit` entries. A book under
  // three tags is three entries, so the books on screen are the shown
  // sections' books, each once.
  const sliced = groups ? sliceGroups(groups, limit) : null;
  const visibleBooks = sliced
    ? [...new Map(sliced.groups.flatMap((g) => g.books).map((b) => [b.id, b])).values()]
    : sorted.slice(0, limit);

  // Shelf wear for the books on screen: dust needs a book's newest log,
  // asked for only where one can be newer than its dates (lib/shelf-wear.ts).
  const wearOf = new Map<string, ShelfWear>();
  if (prefs.shelfWear === "on") {
    const logged = visibleBooks
      .filter((b) => b.status === ReadingStatus.READING || b.status === ReadingStatus.DNF)
      .map((b) => b.id);
    const lastLogs =
      logged.length > 0
        ? await prisma.progressEntry.groupBy({
            by: ["bookId"],
            where: { bookId: { in: logged } },
            _max: { date: true },
          })
        : [];
    const lastLog = new Map(lastLogs.map((l) => [l.bookId, l._max.date]));
    for (const b of visibleBooks) wearOf.set(b.id, shelfWear(b, lastLog.get(b.id) ?? null, now));
  }
  const toCard = (b: (typeof visibleBooks)[number]) => ({
    ...toCardBook(b),
    ...wearFields(wearOf.get(b.id)),
    ...cardExtras(b, accountView, prefs.customFields, prefs),
  });

  // Series headings say how far through each series the reader is. That
  // takes the whole library: on the Want to Read tab, the books already
  // read aren't on screen.
  if (sliced && values.group === "series") {
    const members = await prisma.book.findMany({
      where: { userId, seriesName: { not: null } },
      select: { seriesName: true, seriesNumber: true, status: true, timesRead: true },
    });
    const bySeries = new Map<string, typeof members>();
    for (const m of members) {
      const key = seriesKey(m.seriesName!);
      bySeries.set(key, [...(bySeries.get(key) ?? []), m]);
    }
    for (const g of sliced.groups) {
      const series = g.key === "series:none" ? undefined : bySeries.get(seriesKey(g.title));
      if (series) {
        Object.assign(g, seriesHeading(seriesProgress(series), g.total), {
          href: `/series#${seriesAnchor(g.title)}`,
        });
      }
    }
  }

  // Author headings link to the author's card on the Authors page, found
  // by name there (only the first few dozen authors show without a search).
  if (sliced && values.group === "author") {
    for (const g of sliced.groups) {
      if (g.key === "author:none") continue;
      Object.assign(g, {
        href: `/authors?q=${encodeURIComponent(g.title)}#${authorAnchor(g.title)}`,
      });
    }
  }

  const counts: Record<string, number> = { all: 0 };
  // Books on each of the reader's own statuses, counted only on their base.
  const keyCounts: Record<string, number> = {};
  for (const row of statusCounts) {
    counts[row.status] = (counts[row.status] ?? 0) + row._count._all;
    counts.all += row._count._all;
    const custom = customStatusOf(row, prefs);
    if (custom) keyCounts[custom.key] = (keyCounts[custom.key] ?? 0) + row._count._all;
  }
  // Sorted in JS (not ORDER BY) so tag ordering stays exactly what the
  // previous [...new Set(...)].sort() produced, independent of DB collation.
  const allTags = tagRows.map((r) => r.tag).sort();
  const tagCounts: Record<string, number> = {};
  for (const row of tagRows) tagCounts[row.tag] = row.count;
  const moodCounts: Record<string, number> = {};
  for (const row of moodRows) moodCounts[row.mood] = row.count;

  // Current params as plain strings, for shelf/status links.
  const flatParams: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) {
    if (typeof v === "string" && v) flatParams[k] = v;
  }
  // Links built from these (status tabs, shelf chips, "Show more") always
  // name the view they keep. None of them is then a bare /books, which would
  // open the default saved view instead of the shelf that was clicked.
  flatParams.group ||= values.group;
  flatParams.sort ||= values.sort;
  flatParams.dir ||= values.dir;

  const hasFilters =
    !!values.q ||
    !!values.author ||
    !!values.tag ||
    !!values.notTag ||
    !!values.mood ||
    !!values.notMood ||
    !!values.format ||
    values.owned !== "all" ||
    !!values.minRating ||
    !!values.finished ||
    !!values.missing ||
    !!values.shelfId ||
    !!values.series ||
    !!values.field ||
    !!values.pages ||
    !!values.published ||
    !!values.added ||
    !!values.language ||
    !!values.translated ||
    !!values.recommended;

  // Shelves of both kinds, by name, for the chip row (which applies the
  // reader's order). Without smart shelves, exactly the database's order.
  const handShelves = shelves.map((s) => ({
    id: s.id,
    name: s.name,
    bookCount: s._count.books,
    shared: s.sharing !== ShelfSharing.PRIVATE,
    emoji: s.emoji,
    colour: s.colour,
  }));
  const chipShelves =
    smartShelves.length === 0
      ? handShelves
      : [
          ...handShelves,
          ...smartShelves.map((s) => ({
            id: s.id,
            name: s.name,
            bookCount: smartCounts.get(s.id) ?? 0,
            rules: s.rules,
            shared: s.sharing !== ShelfSharing.PRIVATE,
            emoji: s.emoji,
            colour: s.colour,
          })),
        ].sort((a, b) => a.name.localeCompare(b.name, prefs.sortAlphabet || undefined));

  // The status tab or shelf on screen, for its look dialog, and what links
  // to the others keep of the sort (lib/shelf-views.ts).
  const shelfEntry = shelfViews[scope];
  const shelfName = !scope
    ? ""
    : scope.startsWith("shelf:")
      ? (chipShelves.find((s) => s.id === values.shelfId)?.name ?? "")
      : bookStatusName({ status: values.shelf as ReadingStatus, statusKey: values.statusKey }, prefs);
  const shelfOnScreen: ShelfOnScreen = {
    scope: shelfName ? scope : "",
    name: shelfName,
    own: !!shelfEntry?.view,
    theme: shelfEntry?.theme,
  };
  const shelfThemes = Object.fromEntries(
    Object.entries(shelfViews).flatMap(([key, v]) => (v.theme ? [[key, v.theme]] : [])),
  );
  const ownScopes = ownViewScopes(shelfViews);
  const linkViews: ShelfLinkViews | undefined =
    ownScopes.length > 0
      ? {
          current: scope,
          own: ownScopes,
          library: { group: libraryView.group, sort: libraryView.sort, dir: libraryView.dir },
        }
      : undefined;

  // A library with nothing in it yet, and nothing made for it: the page is
  // all welcome (LibraryWelcome). Tabs of noughts, shelf chips and a dozen
  // filters for books that aren't there only pushed it below the fold on a
  // phone. They come back with the first book, or shelf, or saved view.
  const firstRun =
    counts.all === 0 &&
    !hasFilters &&
    binCount === 0 &&
    chipShelves.length === 0 &&
    savedViews.length === 0 &&
    !draft;

  return (
    <div className="grid grid-cols-1 gap-4">
      <ShelfThemeSync scope={shelfOnScreen.scope} themes={shelfThemes} />
      <ShelfViewDialog
        shelf={shelfOnScreen}
        themes={shelfThemes}
        current={{ ...accountView, group: values.group, sort: values.sort, dir: values.dir }}
      />
      {justDeleted && <JustDeletedNotice id={justDeleted.id} title={fineText(justDeleted.title)} />}
      {overdueNote && (
        <OverdueNotice
          message={overdueNote.message}
          href={overdueNote.href}
          several={overdueNote.href.startsWith("/books?")}
        />
      )}
      {/* Wraps on a small phone, where a theme's big title (Newsprint's
          masthead, Card Catalogue's label) leaves no room beside it. */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Library</h1>
        <div className="flex flex-wrap items-center gap-2">
          {!firstRun && (
            <Button asChild variant="ghost">
              <Link href="/books/tidy" title="Books missing a cover or page count, maybe-duplicates and more">
                <Sparkles data-slot="icon" />
                Tidy up
              </Link>
            </Button>
          )}
          <Button asChild>
            <Link href="/books/new">
              <Plus data-slot="icon" />
              Add book
            </Link>
          </Button>
        </div>
      </div>

      {!firstRun && (
        <>
          <ShelfTabs
            current={values.shelf}
            currentKey={values.statusKey}
            counts={counts}
            keyCounts={keyCounts}
            searchParams={flatParams}
            hidden={prefs.hiddenStatusTabs}
            statuses={prefs}
            linkViews={linkViews}
          />
          <ShelfChips
            shelves={chipShelves}
            activeShelfId={values.shelfId}
            searchParams={flatParams}
            linkViews={linkViews}
          />
          {draft && (
            <SmartShelfDraftBar
              draft={draft}
              rules={smartRulesQuery(new URLSearchParams(flatParams).toString())}
              matching={sorted.length}
              shelves={chipShelves}
              view={{ group: values.group, sort: values.sort, dir: values.dir }}
            />
          )}
          <SavedViewChips
            views={orderByIds(savedViews, prefs.savedViewOrder)}
            currentQuery={canonicalViewQuery({ ...flatParams, ...values })}
            clearHref={`/books?${new URLSearchParams({
              group: values.group,
              sort: values.sort,
              dir: values.dir,
            })}`}
          />
          <FilterBar
            values={values}
            allTags={allTags}
            tagCounts={tagCounts}
            moodCounts={moodCounts}
            display={accountView}
            shelf={shelfOnScreen}
            ratingStyle={prefs.ratingStyle}
            finishedYears={finishedYears}
            languages={languages}
            recommenders={recommenders}
          />
        </>
      )}

      {/* Mounted even when nothing matches, so a bulk change that empties
          the view still shows how it went (LibraryView shows `empty`). */}
      <LibraryView
        books={visibleBooks.map(toCard)}
        groups={
          sliced?.groups.map((g) => ({ ...g, books: g.books.map(toCard) })) ?? null
        }
        limit={limit}
        maxLimit={MAX_PAGE_SIZE}
        hasMore={!!sliced && sliced.shownEntries < sliced.totalEntries}
        totalCount={sorted.length}
        searchParams={flatParams}
        shelves={shelves.map((s) => ({ id: s.id, name: s.name }))}
        // Shelf sections wear their shelf's emoji and colour.
        shelfLooks={
          values.group === "shelf"
            ? Object.fromEntries(
                [...shelves, ...smartShelves]
                  .filter((s) => s.emoji || s.colour)
                  .map((s) => [s.id, { emoji: s.emoji, colour: s.colour }]),
              )
            : undefined
        }
        display={accountView}
        shelfScope={scope}
        empty={
          counts.all === 0 && !hasFilters ? (
            <LibraryWelcome themeCount={THEMES.length} />
          ) : (
          <div
            className="flex flex-col items-center gap-3 rounded-lg border border-dashed py-16 text-center"
            data-library-view=""
          >
            <LibraryBig className="size-10 text-muted-foreground/40" />
            <p className="text-muted-foreground">
              {counts.all === 0
                ? "Your library is empty. Add your first book!"
                : hasFilters
                  ? "No books match these filters."
                  : "Nothing on this shelf yet."}
            </p>
            {counts.all === 0 && (
              <Button asChild variant="outline">
                <Link href="/books/new">
                  <Plus data-slot="icon" />
                  Add a book
                </Link>
              </Button>
            )}
          </div>
          )
        }
      />
      {binCount > 0 && (
        <p className="text-center text-sm text-muted-foreground">
          <Link href="/books/deleted" className="inline-flex items-center gap-1.5 underline-offset-4 hover:text-foreground hover:underline">
            <Trash2 className="size-3.5" aria-hidden />
            {binCount === 1 ? "1 book" : `${formatNumber(binCount, prefs)} books`} in Recently deleted
          </Link>
        </p>
      )}
    </div>
  );
}
