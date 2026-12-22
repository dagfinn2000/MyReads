import Link from "next/link";
import { formatNumber } from "@/lib/display";
import type { Preferences } from "@/lib/preferences";
import { Button } from "@/components/ui/button";

/** Previous and Next under a list shown a page at a time, and which page
 *  this is. Nothing when it all fits on one. */
export function PageLinks({
  page,
  pages,
  href,
  prefs,
}: {
  page: number;
  pages: number;
  /** The address of page `p`. */
  href: (p: number) => string;
  prefs: Pick<Preferences, "numberFormat">;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-center gap-3 text-sm">
      {page > 1 ? (
        <Button asChild variant="outline" size="sm">
          <Link href={href(page - 1)} prefetch={false}>Previous</Link>
        </Button>
      ) : null}
      <span className="text-muted-foreground">
        Page {formatNumber(page, prefs)} of {formatNumber(pages, prefs)}
      </span>
      {page < pages ? (
        <Button asChild variant="outline" size="sm">
          <Link href={href(page + 1)} prefetch={false}>Next</Link>
        </Button>
      ) : null}
    </nav>
  );
}
