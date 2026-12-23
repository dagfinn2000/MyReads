import { afterEach, describe, expect, it, vi } from "vitest";
import { clientIdSchema } from "@/lib/reading-log-input";
import {
  SEND_LIMIT,
  isConnectionError,
  isStalePage,
  newClientId,
  parseOutbox,
  pendingPage,
  savedWhen,
  settle,
  toSend,
  wireItem,
  type OutboxItem,
} from "@/lib/outbox";

const log = (id: string, over: Partial<OutboxItem> = {}): OutboxItem =>
  ({
    kind: "log",
    id,
    bookId: "b1",
    page: 120,
    day: "2026-11-11",
    at: 1_000,
    userId: "u1",
    title: "Mistborn",
    label: "page 120",
    ...over,
  }) as OutboxItem;

describe("newClientId", () => {
  it("makes ids the server takes, different each time", () => {
    const ids = new Set(Array.from({ length: 200 }, newClientId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(clientIdSchema.safeParse(id).success).toBe(true);
  });
});

describe("parseOutbox", () => {
  it("reads what it wrote and leaves out what it can't read", () => {
    const item = log("a");
    expect(parseOutbox(JSON.stringify([item, { kind: "nap" }, null, "x"]))).toEqual([item]);
    expect(parseOutbox("{not json")).toEqual([]);
    expect(parseOutbox(JSON.stringify({ items: [] }))).toEqual([]);
    expect(parseOutbox(null)).toEqual([]);
  });
});

describe("toSend", () => {
  it("sends the account's waiting items, oldest first, at most a request's worth", () => {
    const items = [
      log("a"),
      log("b", { userId: "someone else" }),
      log("c", { error: "Book not found" }),
      log("d"),
    ];
    expect(toSend(items, "u1").map((i) => i.id)).toEqual(["a", "d"]);
    const many = Array.from({ length: SEND_LIMIT + 5 }, (_, i) => log(`x${i}`));
    expect(toSend(many, "u1")).toHaveLength(SEND_LIMIT);
  });
});

describe("wireItem", () => {
  it("sends only what the server needs", () => {
    expect(wireItem(log("a", { minutes: 25, error: "x" }))).toEqual({
      kind: "log",
      id: "a",
      bookId: "b1",
      page: 120,
      day: "2026-11-11",
      value: undefined,
      minutes: 25,
      at: 1_000,
    });
    const move = { ...log("m"), kind: "move", to: "READ" } as OutboxItem;
    expect(wireItem(move)).toEqual({ kind: "move", id: "m", bookId: "b1", to: "READ", minutes: undefined, at: 1_000 });
  });
});

describe("settle", () => {
  it("drops what was written, keeps what was refused with its reason, and keeps the rest", () => {
    const items = [log("ok"), log("no"), log("retry"), log("unanswered"), log("saved meanwhile")];
    const out = settle(items, [
      { id: "ok", ok: true, message: "Logged page 120 for yesterday." },
      { id: "no", ok: false, error: "Book not found" },
      { id: "retry", ok: false, error: "The server couldn't save this one.", retry: true },
    ]);
    expect(out.written.map((i) => i.id)).toEqual(["ok"]);
    expect(out.refused).toEqual([{ ...items[1], error: "Book not found" }]);
    expect(out.items.map((i) => [i.id, i.error])).toEqual([
      ["no", "Book not found"],
      ["retry", undefined],
      ["unanswered", undefined],
      ["saved meanwhile", undefined],
    ]);
  });

  it("keeps an item removed meanwhile removed", () => {
    const out = settle([log("b")], [{ id: "a", ok: true, message: "" }]);
    expect(out.items.map((i) => i.id)).toEqual(["b"]);
    expect(out.written).toEqual([]);
  });
});

describe("pendingPage", () => {
  it("is the furthest page saved for the book, when it's past the server's", () => {
    const items = [log("a", { page: 90 }), log("b", { page: 130 }), log("c", { page: 400, bookId: "b2" })];
    expect(pendingPage(items, "b1", 60)).toBe(130);
    expect(pendingPage(items, "b1", 200)).toBe(200);
    expect(pendingPage(items, "b1", null)).toBe(130);
    expect(pendingPage([], "b1", null)).toBe(null);
  });

  it("leaves out refused logs and moves", () => {
    const items = [log("a", { page: 300, error: "No" }), { ...log("m"), kind: "move", to: "READ" } as OutboxItem];
    expect(pendingPage(items, "b1", 60)).toBe(60);
  });
});

describe("savedWhen", () => {
  it("says the day and the time in the reader's zone", () => {
    const now = new Date("2026-11-12T12:00:00.000Z");
    expect(savedWhen(Date.parse("2026-11-12T13:05:00.000Z"), now, "Europe/Oslo")).toBe("today at 14:05");
    expect(savedWhen(Date.parse("2026-11-11T20:30:00.000Z"), now, "Europe/Oslo")).toBe("yesterday at 21:30");
    expect(savedWhen(Date.parse("2026-11-09T07:10:00.000Z"), now, "Europe/Oslo")).toMatch(/^9 Nov 2026 at 08:10$/);
  });
});

describe("isStalePage", () => {
  it("knows a page from before an update, by the error's name or its words", () => {
    expect(isStalePage(Object.assign(new Error("reworded"), { name: "UnrecognizedActionError" }))).toBe(true);
    expect(isStalePage(new Error('Server Action "603b" was not found on the server.'))).toBe(true);
    expect(isStalePage(new Error("Server Action unavailable."))).toBe(true);
    expect(isStalePage(new TypeError("Failed to fetch"))).toBe(false);
    expect(isStalePage(null)).toBe(false);
  });
});

describe("isConnectionError", () => {
  it("is a log worth keeping when the network or the server's stand-in answered", () => {
    expect(isConnectionError(new TypeError("Failed to fetch"))).toBe(true);
    expect(isConnectionError(new Error("An unexpected response was received from the server."))).toBe(true);
    expect(isConnectionError(new Error("Server Action unavailable."))).toBe(true);
    expect(
      isConnectionError(new Error('Server Action "603b" was not found on the server. \nRead more: https://nextjs.org/')),
    ).toBe(true);
    expect(isConnectionError(new Error("Not authenticated"))).toBe(false);
    expect(isConnectionError("nope")).toBe(false);
  });
});

/**
 * The outbox in the browser's storage: what's logged offline must survive
 * a reload, reach every tab, and still be held (for this visit) when
 * storage refuses, as in a private window or a full disk.
 */
describe("the outbox in storage", () => {
  type Listener = (e: Event) => void;

  /** A browser window with localStorage; `refuse` makes storage throw. */
  function browser(refuse: { read?: boolean; write?: boolean } = {}) {
    const store = new Map<string, string>();
    const listeners = new Map<string, Set<Listener>>();
    const localStorage = {
      getItem: (k: string) => {
        if (refuse.read) throw new DOMException("denied", "SecurityError");
        return store.get(k) ?? null;
      },
      setItem: (k: string, v: string) => {
        if (refuse.write) throw new DOMException("full", "QuotaExceededError");
        store.set(k, v);
      },
      removeItem: (k: string) => {
        if (refuse.write) throw new DOMException("full", "QuotaExceededError");
        store.delete(k);
      },
    };
    const win = {
      localStorage,
      addEventListener: (type: string, fn: Listener) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(fn);
      },
      removeEventListener: (type: string, fn: Listener) => listeners.get(type)?.delete(fn),
      dispatchEvent: (e: Event) => {
        for (const fn of listeners.get(e.type) ?? []) fn(e);
        return true;
      },
    };
    vi.stubGlobal("window", win);
    return { store, win, refuse };
  }

  /** A fresh copy of the module, as a page load gets. */
  const load = async () => {
    vi.resetModules();
    return import("@/lib/outbox");
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("keeps items in order across a reload, and empties the key when the last goes", async () => {
    const { store } = browser();
    let outbox = await load();
    outbox.addToOutbox(log("a"));
    outbox.addToOutbox(log("b", { page: 130 }));
    expect(JSON.parse(store.get("myreads-outbox")!).map((i: OutboxItem) => i.id)).toEqual(["a", "b"]);

    outbox = await load();
    expect(outbox.readOutbox().map((i) => i.id)).toEqual(["a", "b"]);
    expect(outbox.removeFromOutbox("a")?.id).toBe("a");
    expect(outbox.removeFromOutbox("a")).toBeNull();
    expect(outbox.readOutbox().map((i) => i.id)).toEqual(["b"]);
    outbox.removeFromOutbox("b");
    expect(store.has("myreads-outbox")).toBe(false);
  });

  it("tells this tab at once, and other tabs through the storage event", async () => {
    const { win } = browser();
    const outbox = await load();
    const onChange = vi.fn();
    const stop = outbox.subscribeOutbox(onChange);

    outbox.addToOutbox(log("a"));
    expect(onChange).toHaveBeenCalledTimes(1);

    // Another tab wrote it; or cleared all storage (key null).
    win.dispatchEvent(Object.assign(new Event("storage"), { key: "myreads-outbox" }));
    win.dispatchEvent(Object.assign(new Event("storage"), { key: null }));
    win.dispatchEvent(Object.assign(new Event("storage"), { key: "something-else" }));
    expect(onChange).toHaveBeenCalledTimes(3);

    stop();
    outbox.addToOutbox(log("b"));
    expect(onChange).toHaveBeenCalledTimes(3);
  });

  it("holds items for the visit when storage is full, rather than losing them", async () => {
    const { store } = browser({ write: true });
    const outbox = await load();
    outbox.addToOutbox(log("a"));
    outbox.addToOutbox(log("b"));
    expect(outbox.readOutbox().map((i) => i.id)).toEqual(["a", "b"]);
    expect(store.size).toBe(0);
    outbox.removeFromOutbox("a");
    expect(outbox.readOutbox().map((i) => i.id)).toEqual(["b"]);
  });

  it("holds items for the visit when storage can't even be read (a private window)", async () => {
    browser({ read: true, write: true });
    const outbox = await load();
    expect(outbox.readOutbox()).toEqual([]);
    outbox.addToOutbox(log("a"));
    expect(outbox.readOutbox().map((i) => i.id)).toEqual(["a"]);
  });

  it("leaves out what it can't read, without losing the rest", async () => {
    const { store } = browser();
    store.set("myreads-outbox", JSON.stringify([log("a"), { kind: "log" }, "junk", log("b")]));
    const outbox = await load();
    expect(outbox.readOutbox().map((i) => i.id)).toEqual(["a", "b"]);
    store.set("myreads-outbox", "{not json");
    expect(outbox.readOutbox()).toEqual([]);
  });
});
