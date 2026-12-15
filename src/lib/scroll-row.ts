/** A box's left and right edges on screen, as getBoundingClientRect gives. */
type Span = { left: number; right: number };

/**
 * How far a row that scrolls sideways (`scroll-row`) has to scroll so that
 * `item`, inside it, is wholly in view and clear of the row's ends, where
 * it fades out (globals.css "Soft row edges"). `padLeft` and `padRight` are
 * how much room to leave at each end: the row's scroll padding. Positive
 * scrolls right, as scrollBy takes it; 0 when the item already sits clear.
 * An item wider than the room left between the ends lines up its start.
 */
export function revealBy(row: Span, item: Span, padLeft: number, padRight: number, rtl = false): number {
  const left = row.left + padLeft;
  const right = row.right - padRight;
  if (item.right - item.left > right - left) return rtl ? item.right - right : item.left - left;
  if (item.left < left) return item.left - left;
  if (item.right > right) return item.right - right;
  return 0;
}
