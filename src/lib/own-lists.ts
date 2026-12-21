import type { Preferences } from "@/lib/preferences";

/**
 * Settings that are lists of things the reader made: their fields, statuses,
 * moods, themes and looks. Preferences saves such a list whole, from what
 * the page on screen holds, and a page left open (on the computer while the
 * phone added something, or a phone waking up with yesterday's page) holds
 * an old one. Saved as it is, that would take away what the page never
 * knew about, and with a field, status or mood its value on every book.
 *
 * So a save says which items its page knew (`knownItems`), and the server
 * keeps the rest (`keepUnseenItems`): an item goes only when the page that
 * leaves it out had it. Pure, so the page, the server and the tests share it.
 */

const LISTS = {
  customFields: "id",
  customStatuses: "key",
  customMoods: "key",
  ownThemes: "id",
  looks: "id",
} as const satisfies Partial<Record<keyof Preferences, string>>;

type OwnList = keyof typeof LISTS;
type Item = Record<string, unknown>;

/** What a page knew, by list: each item's id, and "id=option" for each
 *  option of a choice field. */
export type KnownItems = Partial<Record<OwnList, string[]>>;

const isOwnList = (key: string): key is OwnList => Object.hasOwn(LISTS, key);

/** The lists `patch` replaces. */
export function ownListsIn(patch: object): OwnList[] {
  return Object.keys(patch).filter(isOwnList);
}

const itemsOf = (value: unknown): Item[] =>
  Array.isArray(value) ? value.filter((v): v is Item => !!v && typeof v === "object" && !Array.isArray(v)) : [];
const optionsOf = (item: Item): string[] =>
  Array.isArray(item.options) ? item.options.filter((o): o is string => typeof o === "string") : [];

/** What a page that shows `prefs` knows of the lists `patch` replaces, to
 *  send along with it; undefined when it replaces none. */
export function knownItems(patch: Partial<Preferences>, prefs: Preferences): KnownItems | undefined {
  const lists = ownListsIn(patch);
  if (lists.length === 0) return undefined;
  return Object.fromEntries(
    lists.map((list) => [
      list,
      itemsOf(prefs[list]).flatMap((item) => {
        const id = String(item[LISTS[list]]);
        return [id, ...optionsOf(item).map((o) => `${id}=${o}`)];
      }),
    ]),
  );
}

/**
 * The list to store: the one the page sent, and the items stored that the
 * page never knew. They go before the ones the page is adding, so past the
 * most a list may hold it's the new item that doesn't fit, not one that
 * books already use. A choice field keeps options the page didn't know in
 * the same way.
 */
export function keepUnseenItems(list: OwnList, stored: unknown, sent: unknown, known: readonly string[]): Item[] {
  const idOf = (item: Item) => String(item[LISTS[list]]);
  const knew = new Set(known);
  const next = itemsOf(sent);
  const had = new Map(itemsOf(stored).map((item) => [idOf(item), item]));
  const sentIds = new Set(next.map(idOf));

  const merged = next.map((item) => {
    const was = had.get(idOf(item));
    if (!was || !Array.isArray(item.options)) return item;
    const options = optionsOf(item);
    const unseen = optionsOf(was).filter((o) => !options.includes(o) && !knew.has(`${idOf(item)}=${o}`));
    const old = optionsOf(was);
    return {
      ...item,
      options: [...options.filter((o) => old.includes(o)), ...unseen, ...options.filter((o) => !old.includes(o))],
    };
  });
  const unseen = [...had].filter(([id]) => !sentIds.has(id) && !knew.has(id)).map(([, item]) => item);
  return [
    ...merged.filter((item) => had.has(idOf(item))),
    ...unseen,
    ...merged.filter((item) => !had.has(idOf(item))),
  ];
}
