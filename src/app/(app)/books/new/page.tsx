import Link from "next/link";
import { FileSpreadsheet } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getPreferences, signedInUser } from "@/lib/current-user";
import { ownershipParam } from "@/lib/check-verdict";
import { tagImportFor } from "@/lib/user-tags";
import { AddBookClient } from "@/components/add-book-client";
import { knownLanguages } from "@/lib/languages-query";
import { recommenderSuggestions } from "@/lib/recommended-query";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Add book · MyReads" };

export default async function NewBookPage({
  searchParams,
}: {
  searchParams: Promise<{ isbn?: string; ownership?: string | string[] }>;
}) {
  const { id: userId } = await signedInUser();
  // Handoff from the "do I own this?" page: ?isbn= seeds the import search,
  // and "Add to wishlist" adds ?ownership=WISHLIST over the usual default.
  const { isbn, ownership } = await searchParams;

  // Existing series names, languages and recommenders, for the form's
  // suggestions.
  const [seriesRows, languages, recommenders] = await Promise.all([
    prisma.book.findMany({
      where: { userId, seriesName: { not: null } },
      select: { seriesName: true },
      distinct: ["seriesName"],
      orderBy: { seriesName: "asc" },
    }),
    knownLanguages(userId),
    recommenderSuggestions(userId),
  ]);
  const seriesNames = seriesRows
    .map((r) => r.seriesName)
    .filter((s): s is string => !!s);
  const prefs = await getPreferences();
  // How catalogue subjects become tags: the import mode and tag rules, plus
  // the library's own tags when only those are wanted.
  const tagImport = await tagImportFor(userId, prefs);

  return (
    <div className="mx-auto grid grid-cols-1 max-w-3xl gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Add book</h1>
        {/* Its words wrap rather than run off a small phone in a theme with
            a wide face (Newsprint, Terminal, Comic). */}
        <Button asChild variant="outline" size="sm" className="h-auto min-h-7 max-w-full shrink py-1 text-left whitespace-normal">
          <Link href="/books/import">
            <FileSpreadsheet data-slot="icon" />
            Import from Goodreads or StoryGraph
          </Link>
        </Button>
      </div>
      <AddBookClient
        seriesNames={seriesNames}
        languages={languages}
        recommenders={recommenders}
        initialIsbn={isbn}
        defaults={{
          format: prefs.newBookFormat,
          status: prefs.newBookStatus,
          ownership: ownershipParam(ownership) ?? prefs.newBookOwnership,
          language: prefs.newBookLanguage,
        }}
        tagImport={tagImport}
      />
    </div>
  );
}
