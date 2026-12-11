import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { signedInUser } from "@/lib/current-user";
import { CsvImport } from "@/components/csv-import";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Import from Goodreads or StoryGraph · MyReads" };

/** Import from Goodreads and StoryGraph: see components/csv-import.tsx. */
export default async function ImportBooksPage() {
  await signedInUser();
  return (
    <div className="mx-auto grid max-w-3xl grid-cols-1 gap-4">
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2">
          <Link href="/books/new">
            <ArrowLeft data-slot="icon" />
            Add book
          </Link>
        </Button>
      </div>
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Import from Goodreads or StoryGraph</h1>
        <p className="text-sm text-muted-foreground">
          Bring your reading with you: statuses, ratings, reviews, read dates and shelves. Books
          already in your library are left as they are.
        </p>
      </div>
      <CsvImport />
      <p className="text-sm text-muted-foreground">
        Going the other way?{" "}
        {/* A plain link: the file comes from a route, not a page. */}
        <a href="/api/export/goodreads" download className="underline underline-offset-2">
          Download your library as a Goodreads CSV
        </a>
        , which StoryGraph imports too.
      </p>
    </div>
  );
}
