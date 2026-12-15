import { SpriteIcon } from "@/components/icon-sprite";
import { coverArt, marbledPaper } from "@/lib/cover-art";
import { fineText } from "@/lib/fine-type";

/**
 * The stand-in for a book without a cover image. Both kinds are rendered and
 * CSS shows one, following "Books without a cover" in Preferences
 * (`data-covers` on <html>; see globals.css) — so this stays a plain
 * component that server and client pages can share without passing the
 * setting down.
 *
 * The drawn cover is a coloured board with the title and first author,
 * coloured from the title (lib/cover-art.ts). Bound in cloth or in marbled
 * paper it is the same board, dressed by CSS; `data-paper` and the paper
 * position say which marbled paper it gets and which part of it. The plain
 * one is the old grey box with a book icon.
 */
export function MissingCover({ title, author }: { title: string; author?: string }) {
  const art = coverArt(title);
  const paper = marbledPaper(title);
  return (
    <>
      <div
        className="drawn-cover"
        data-layout={art.layout}
        data-paper={paper.paper}
        style={
          {
            "--cover-hue": art.hue,
            "--cover-sat": `${art.saturation}%`,
            "--cover-light": `${art.lightness}%`,
            "--cover-title": `${art.titleSize}cqi`,
            "--paper-at": `${paper.x}% ${paper.y}%`,
          } as React.CSSProperties
        }
        aria-hidden="true"
      >
        <div className="drawn-cover-frame">
          <span className="drawn-cover-title">{fineText(title)}</span>
          <span className="drawn-cover-rule" />
          {author && <span className="drawn-cover-author">{fineText(author)}</span>}
        </div>
      </div>
      <div className="plain-cover h-full w-full items-center justify-center">
        <SpriteIcon name="book-open" className="size-10 text-muted-foreground/40" />
      </div>
    </>
  );
}
