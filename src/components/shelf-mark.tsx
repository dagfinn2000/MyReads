import { shelfColour, shelfLookStyle, type ShelfLook } from "@/lib/shelf-look";
import { cn } from "@/lib/utils";

/**
 * What goes before a shelf's name (lib/shelf-look.ts): its emoji, or a dot
 * of its colour when it has a colour and no emoji (`dot` off leaves the
 * dot out, where the colour shows some other way). Nothing for a shelf
 * with neither. Hidden from screen readers: the name says which shelf it
 * is, and "books emoji" before every one would only be noise.
 */
export function ShelfMark({
  look,
  dot = true,
  className,
}: {
  look: Partial<ShelfLook>;
  dot?: boolean;
  className?: string;
}) {
  if (look.emoji) {
    return (
      <span aria-hidden className={cn("shelf-emoji", className)}>
        {look.emoji}
      </span>
    );
  }
  if (dot && shelfColour(look.colour)) {
    return (
      <span
        aria-hidden
        className={cn("shelf-look shelf-dot", className)}
        style={shelfLookStyle(look.colour)}
      />
    );
  }
  return null;
}

/** The class and style that give an element its shelf's colour as
 *  `--shelf`, or nothing for a shelf without one. */
export function shelfLookProps(colour: string | null | undefined): {
  className?: string;
  style?: React.CSSProperties;
} {
  const style = shelfLookStyle(colour);
  return style ? { className: "shelf-look", style } : {};
}
