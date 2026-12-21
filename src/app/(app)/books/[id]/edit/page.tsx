import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { updateBook } from "@/lib/actions/books";
import { getPreferences, signedInUser } from "@/lib/current-user";
import { tagImportFor } from "@/lib/user-tags";
import { cleanFieldValues } from "@/lib/book-fields";
import { toDateInputValue } from "@/lib/display";
import { BookForm } from "@/components/book-form";
import { knownLanguages } from "@/lib/languages-query";
import { recommenderSuggestions } from "@/lib/recommended-query";

export const dynamic = "force-dynamic";
export const metadata = { title: "Edit book · MyReads" };

export default async function EditBookPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: userId } = await signedInUser();
  const { id } = await params;

  const [book, seriesRows, languages, recommenders] = await Promise.all([
    prisma.book.findFirst({
      where: { id, userId },
    }),
    // Existing series names, for the form's autocomplete suggestions.
    prisma.book.findMany({
      where: { userId, seriesName: { not: null } },
      select: { seriesName: true },
      distinct: ["seriesName"],
      orderBy: { seriesName: "asc" },
    }),
    knownLanguages(userId),
    recommenderSuggestions(userId),
  ]);
  if (!book) notFound();
  const seriesNames = seriesRows
    .map((r) => r.seriesName)
    .filter((s): s is string => !!s);

  // Bind the id server-side so the client form can't target another row.
  const action = updateBook.bind(null, book.id);
  // How "Look up details" turns catalogue subjects into tags.
  const prefs = await getPreferences();
  const lookup = await tagImportFor(userId, prefs);

  return (
    <div className="mx-auto grid max-w-3xl gap-4">
      <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">
        Edit “{book.title}”
      </h1>
      <BookForm
        action={action}
        submitLabel="Save changes"
        seriesNames={seriesNames}
        languages={languages}
        recommenders={recommenders}
        lookup={lookup}
        initial={{
          title: book.title,
          authors: book.authors.join(", "),
          isbn: book.isbn ?? "",
          description: book.description ?? "",
          coverUrl: book.coverUrl ?? "",
          pageCount: book.pageCount?.toString() ?? "",
          lengthMinutes: book.lengthMinutes?.toString() ?? "",
          publishedDate: book.publishedDate ?? "",
          tags: book.tags.join(", "),
          language: book.language ?? "",
          translatedFrom: book.translatedFrom ?? "",
          translators: book.translators.join(", "),
          narrators: book.narrators.join(", "),
          seriesName: book.seriesName ?? "",
          seriesNumber: book.seriesNumber?.toString() ?? "",
          format: book.format,
          ownership: book.ownership,
          borrowedFrom: book.borrowedFrom ?? "",
          finishBy: toDateInputValue(book.finishBy, prefs.timeZone),
          recommendedBy: book.recommendedBy ?? "",
          // Not editable here (the reading card is), but it says whether a
          // finish-by day means anything.
          status: book.status,
          openLibraryId: book.openLibraryId ?? "",
          fields: cleanFieldValues(book.fields, prefs.customFields),
        }}
      />
    </div>
  );
}
