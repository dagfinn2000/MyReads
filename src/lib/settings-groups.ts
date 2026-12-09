/**
 * The Account page's settings come in groups, one shown at a time
 * (components/settings-shell.tsx). Every group stays on the page, hidden,
 * so Find a setting can still find what's in them; this is how it, or
 * anything else, brings a hidden one up before going to a setting in it.
 */

const EVENT = "myreads:settings-group";

/** Shows the group `el` is in, at once, if it's hidden. */
export function showSettingsGroupOf(el: Element): void {
  const group = el.closest<HTMLElement>("[data-settings-group]");
  if (!group?.hidden) return;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: group.dataset.settingsGroup }));
}

/** Calls `show` with a group's id whenever something asks for it. */
export function onShowSettingsGroup(show: (id: string) => void): () => void {
  const listener = (e: Event) => {
    const id = (e as CustomEvent<unknown>).detail;
    if (typeof id === "string") show(id);
  };
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}
