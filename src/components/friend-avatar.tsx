import { cn } from "@/lib/utils";

/**
 * A friend's initial in a circle, in the theme's own accent, so it sits
 * right in every theme. The letter is the username's first; the name beside
 * it says who it is, so the circle is hidden from screen readers.
 */
export function FriendAvatar({ username, className }: { username: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "friend-avatar grid size-9 shrink-0 place-items-center rounded-full border bg-accent text-sm font-semibold uppercase text-accent-foreground",
        className,
      )}
    >
      {username.slice(0, 1)}
    </span>
  );
}
