/**
 * Going back to a long list, exactly where the reader left it.
 *
 * Cards out of sight are skipped, with a guessed height standing in for one
 * not drawn yet (globals.css, `.card-skip`). The browser brings a page back
 * to how many pixels down it was, though, and past a hundred guesses that is
 * another card: two screens away in a library on a phone. So the height each
 * card had is noted as the reader leaves the page, and given back as its
 * stand-in when they return, before the browser scrolls: every card is then
 * where it was, and the ones out of sight are still skipped.
 */

/** The pages whose heights are kept, the latest visited last. */
const kept = new Map<string, number[]>();
const MAX_PAGES = 20;

/** How long a page being gone back to may take to appear. */
const WAIT_MS = 3000;

/** The page showing, as the notes are kept: its path and filters. */
export const addressNow = () => window.location.pathname + window.location.search;

const cardsShown = () => document.querySelectorAll<HTMLElement>("#main .card-skip");

/** Notes the heights of the cards on the page showing, if it has any. */
export function keepCardHeights(): void {
  const href = addressNow();
  const heights = Array.from(cardsShown(), (card) => card.getBoundingClientRect().height);
  if (heights.length === 0) return;
  kept.delete(href);
  kept.set(href, heights);
  if (kept.size > MAX_PAGES) kept.delete(kept.keys().next().value!);
}

let stop: (() => void) | null = null;

/** Gives the cards of the page at `href` the heights they had, as soon as
 *  they're on the page: they may be already, or be drawn in a moment. */
export function restoreCardHeights(href: string): void {
  stop?.();
  const heights = kept.get(href);
  if (!heights) return;
  const given = new WeakMap<HTMLElement, number>();
  const give = () => {
    if (addressNow() !== href) return;
    cardsShown().forEach((card, i) => {
      const height = heights[i];
      if (height === undefined || given.get(card) === height) return;
      given.set(card, height);
      card.style.containIntrinsicBlockSize = `auto ${height}px`;
    });
  };
  // Told right after React puts the page in, ahead of the browser's scroll.
  const observer = new MutationObserver(give);
  observer.observe(document.body, { childList: true, subtree: true });
  const timer = window.setTimeout(() => stop?.(), WAIT_MS);
  stop = () => {
    observer.disconnect();
    window.clearTimeout(timer);
    stop = null;
  };
  give();
}
