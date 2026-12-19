"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, LayoutGrid } from "lucide-react";
import { savePreferences } from "@/lib/actions/preferences";
import { motionAllowed } from "@/lib/motion";
import { reportSaveFailure } from "@/lib/save-failure";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useRefocus } from "@/components/order-list";

/** Which page's cards: their keys in Preferences. */
export type ArrangeKind = "stats" | "book";

const KEYS = {
  stats: { order: "statsOrder", hidden: "hiddenStats" },
  book: { order: "bookPageCards", hidden: "hiddenBookPageCards" },
} as const;

/** Sent on window by an ArrangeButton, for its page's cards. */
const ARRANGE_EVENT = "myreads:arrange";

export interface ArrangeItem {
  id: string;
  label: string;
  /** The card, or null when it isn't drawn (hidden, or nothing to show). */
  node: ReactNode;
  /** Takes both columns of a two-column page. */
  wide?: boolean;
  /** Shown although hidden, as it holds something of the reader's (a
   *  book's open loan, say): `node` says so. */
  forced?: boolean;
}

/** The button that starts arranging a page's cards. */
export function ArrangeButton({ kind, className, children }: { kind: ArrangeKind; className?: string; children?: ReactNode }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className={className}
      onClick={() => window.dispatchEvent(new CustomEvent(ARRANGE_EVENT, { detail: kind }))}
    >
      <LayoutGrid data-icon="inline-start" />
      {children ?? "Arrange"}
    </Button>
  );
}

/**
 * A page's cards, which the reader can arrange where they are: Arrange
 * folds every card to a labelled tile, hidden ones too, to drag into
 * place (or move with the arrows and the keyboard) and to show or hide.
 * Each change is saved as it's made; Done unfolds them, drawn again in
 * their new places. The same order and hiding as in Account.
 */
export function ArrangeCards({
  kind,
  items,
  hidden,
  defaults,
  className,
  arrangeClassName = "grid grid-cols-1 gap-2",
  wideClassName = "lg:col-span-2",
  before,
  after,
}: {
  kind: ArrangeKind;
  /** Every card, in the reader's order, hidden ones included. */
  items: ArrangeItem[];
  hidden: string[];
  /** How MyReads comes: every card in order, none hidden. */
  defaults: string[];
  className: string;
  /** The grid of tiles while arranging: as many columns as the page has,
   *  closer together than the cards. */
  arrangeClassName?: string;
  wideClassName?: string;
  /** Drawn first in the grid when there are cards (a rule, say). */
  before?: ReactNode;
  /** Drawn last in the grid when there are cards (an Arrange button). */
  after?: ReactNode;
}) {
  const router = useRouter();
  const [arranging, setArranging] = useState(false);
  const [order, setOrder] = useState(() => items.map((i) => i.id));
  const [off, setOff] = useState(() => new Set(hidden));
  const [dragging, setDragging] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const listRef = useRef<HTMLUListElement>(null);
  const tiles = useRef(new Map<string, HTMLLIElement>());
  const rects = useRef<Map<string, DOMRect> | null>(null);
  const drag = useRef<{ id: string; pointerId: number; offX: number; offY: number } | null>(null);
  const refocus = useRefocus();
  const byId = new Map(items.map((i) => [i.id, i]));

  // The page drawn again (after Done, or a change elsewhere) brings the
  // order and hiding as saved.
  const itemKey = items.map((i) => i.id).join(" ") + "|" + hidden.join(" ");
  const [seen, setSeen] = useState(itemKey);
  if (!arranging && seen !== itemKey) {
    setSeen(itemKey);
    setOrder(items.map((i) => i.id));
    setOff(new Set(hidden));
  }

  useEffect(() => {
    function start(e: Event) {
      if ((e as CustomEvent<ArrangeKind>).detail !== kind) return;
      setArranging(true);
      setSaid("Arranging. Drag a card, or use its arrows. Done when finished.");
      requestAnimationFrame(() =>
        listRef.current?.scrollIntoView({ block: "start", behavior: motionAllowed() ? "smooth" : "auto" }),
      );
    }
    window.addEventListener(ARRANGE_EVENT, start);
    return () => window.removeEventListener(ARRANGE_EVENT, start);
  }, [kind]);

  // Tiles that moved glide from where they were (FLIP), unless motion is off.
  useLayoutEffect(() => {
    const was = rects.current;
    rects.current = null;
    if (!was || !motionAllowed()) return;
    for (const [id, el] of tiles.current) {
      const from = was.get(id);
      if (!from || id === drag.current?.id) continue;
      const to = el.getBoundingClientRect();
      const dx = from.left - to.left;
      const dy = from.top - to.top;
      if (dx || dy) {
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
          duration: 180,
          easing: "cubic-bezier(0.2, 0, 0, 1)",
        });
      }
    }
  }, [order]);

  function save(nextOrder: string[], nextOff: Set<string>) {
    const keys = KEYS[kind];
    savePreferences({ [keys.order]: nextOrder, [keys.hidden]: [...nextOff] }).catch(reportSaveFailure);
  }

  function reorder(next: string[]) {
    rects.current = new Map([...tiles.current].map(([id, el]) => [id, el.getBoundingClientRect()]));
    setOrder(next);
  }

  function move(id: string, by: number, focusKey?: string) {
    const i = order.indexOf(id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= order.length) return;
    const next = [...order];
    next.splice(i, 1);
    next.splice(j, 0, id);
    if (focusKey) refocus.focusAfter(focusKey, `${id}-${by < 0 ? "down" : "up"}`);
    reorder(next);
    save(next, off);
    setSaid(`${byId.get(id)?.label} moved to ${j + 1} of ${order.length}.`);
  }

  function toggle(id: string) {
    const next = new Set(off);
    const showing = next.has(id);
    if (showing) next.delete(id);
    else next.add(id);
    setOff(next);
    save(order, next);
    setSaid(`${byId.get(id)?.label} ${showing ? "shown" : "hidden"}.`);
  }

  function finish() {
    setArranging(false);
    setSaid("Cards arranged.");
    router.refresh();
  }

  function putBack() {
    reorder(defaults);
    const none = new Set<string>();
    setOff(none);
    save(defaults, none);
    setSaid("Cards back in the order MyReads comes in, all shown.");
  }

  /* ── Dragging ─────────────────────────────────────────────────────────── */

  function grab(e: React.PointerEvent<HTMLElement>, id: string) {
    if (e.button !== 0) return;
    const el = tiles.current.get(id);
    if (!el) return;
    const r = el.getBoundingClientRect();
    drag.current = { id, pointerId: e.pointerId, offX: e.clientX - r.left, offY: e.clientY - r.top };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(id);
  }

  function follow(e: React.PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const el = tiles.current.get(d.id);
    if (!el) return;
    // Over another tile: the dragged one takes its place.
    for (const [id, other] of tiles.current) {
      if (id === d.id) continue;
      const r = other.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        const to = order.indexOf(id);
        const next = order.filter((x) => x !== d.id);
        next.splice(to, 0, d.id);
        if (next.join() !== order.join()) reorder(next);
        break;
      }
    }
    // Where its place is now, and the tile under the pointer from there.
    const prev = el.style.transform;
    el.style.transform = "none";
    const home = el.getBoundingClientRect();
    el.style.transform = prev;
    el.style.transform = `translate(${e.clientX - d.offX - home.left}px, ${e.clientY - d.offY - home.top}px)`;
  }

  function drop(e: React.PointerEvent<HTMLElement>) {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    setDragging(null);
    const el = tiles.current.get(d.id);
    if (el) {
      const t = el.style.transform;
      el.style.transform = "";
      if (t && motionAllowed()) {
        el.animate([{ transform: t }, { transform: "none" }], { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" });
      }
    }
    save(order, off);
    setSaid(`${byId.get(d.id)?.label} placed at ${order.indexOf(d.id) + 1} of ${order.length}.`);
  }

  const live = (
    <span role="status" className="sr-only">
      {said}
    </span>
  );

  if (!arranging) {
    const shown = order
      .map((id) => byId.get(id))
      .filter((i): i is ArrangeItem => !!i && !!i.node && (i.forced || !off.has(i.id)));
    if (shown.length === 0) return live;
    return (
      <div className={className}>
        {live}
        {before}
        {shown.map((i) => (
          <div key={i.id} data-card={i.id} className={cn("grid min-w-0", i.wide && wideClassName)}>
            {i.node}
          </div>
        ))}
        {after}
      </div>
    );
  }

  return (
    <section aria-label="Arrange the cards" className="grid scroll-mt-20 gap-3">
      {live}
      <div className="sticky top-16 z-10 flex flex-wrap items-center gap-2 rounded-lg border bg-popover/95 px-3 py-2 text-sm text-popover-foreground shadow-md backdrop-blur-sm">
        <LayoutGrid className="size-4 text-primary" aria-hidden />
        <p className="min-w-40 flex-1">
          <span className="font-medium">Arranging the cards.</span>{" "}
          <span className="text-muted-foreground">Drag one into place, or use its arrows. The eye shows or hides it.</span>
        </p>
        <Button type="button" size="sm" variant="ghost" onClick={putBack}>
          Put back how it came
        </Button>
        <Button type="button" size="sm" onClick={finish}>
          Done
        </Button>
      </div>
      <ul ref={listRef} className={cn(arrangeClassName, "arrange-list")}>
        {order.map((id, index) => {
          const item = byId.get(id);
          if (!item) return null;
          const isOff = off.has(id);
          return (
            <li
              key={id}
              ref={(el) => {
                if (el) tiles.current.set(id, el);
                else tiles.current.delete(id);
              }}
              onPointerDown={(e) => {
                // Anywhere on the tile with a mouse; with a finger only the
                // grip, so the page still scrolls.
                if (e.pointerType === "mouse" && !(e.target as HTMLElement).closest("button")) grab(e, id);
              }}
              onPointerMove={follow}
              onPointerUp={drop}
              onPointerCancel={drop}
              className={cn(
                "relative flex min-h-14 min-w-0 cursor-grab items-center gap-2 rounded-lg border bg-card px-2 py-2 text-card-foreground shadow-sm select-none",
                item.wide && wideClassName,
                isOff && "border-dashed bg-transparent text-muted-foreground shadow-none",
                dragging === id && "z-20 cursor-grabbing shadow-lg ring-2 ring-primary",
              )}
            >
              <button
                type="button"
                ref={refocus.ref(`${id}-grip`)}
                aria-label={`Move ${item.label}: up and down arrows`}
                onPointerDown={(e) => grab(e, id)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
                    e.preventDefault();
                    move(id, -1, `${id}-grip`);
                  } else if (e.key === "ArrowDown" || e.key === "ArrowRight") {
                    e.preventDefault();
                    move(id, 1, `${id}-grip`);
                  }
                }}
                className="flex h-10 w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <GripVertical className="size-4" aria-hidden />
              </button>
              <span className="min-w-0 flex-1 truncate text-sm font-medium">
                <span className="mr-1.5 text-xs text-muted-foreground tabular-nums">{index + 1}</span>
                <span className={cn(isOff && "line-through")}>{item.label}</span>
                {isOff && (
                  <span className="ml-1.5 text-xs font-normal">
                    {item.forced ? "hidden, but showing while it has something in it" : "hidden"}
                  </span>
                )}
              </span>
              <Button
                ref={refocus.ref(`${id}-up`)}
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Move ${item.label} up`}
                disabled={index === 0}
                onClick={() => move(id, -1, `${id}-up`)}
              >
                <ArrowUp />
              </Button>
              <Button
                ref={refocus.ref(`${id}-down`)}
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={`Move ${item.label} down`}
                disabled={index === order.length - 1}
                onClick={() => move(id, 1, `${id}-down`)}
              >
                <ArrowDown />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-pressed={!isOff}
                aria-label={`Show ${item.label}`}
                title={isOff ? "Hidden: show it" : "Shown: hide it"}
                onClick={() => toggle(id)}
              >
                {isOff ? <EyeOff /> : <Eye />}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
