import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * public/sw.js, the service worker that opens MyReads without a connection
 * and shows reading reminders. It runs here against stand-ins for what a
 * browser gives a worker (caches, fetch, clients), driven by the events a
 * browser would send it.
 *
 * What matters most: a page opens from its saved copy when the server
 * can't be reached, is slow or is down, and /offline shows for one never
 * saved; saved pages never include forms or sign-in, and go when the
 * sign-in page shows (they hold the reader's library); a build's files are
 * kept and an older build's dropped; and nothing from outside (a message, a
 * push) can send the app off-site.
 */

const ORIGIN = "https://books.example.org";
const SOURCE = fs.readFileSync(fileURLToPath(new URL("../../public/sw.js", import.meta.url)), "utf8");

// ---- A browser's Cache Storage, in memory ----

const keyOf = (req: unknown) =>
  new URL(typeof req === "string" ? req : req instanceof URL ? req.href : (req as { url: string }).url, ORIGIN).href;
const withoutSearch = (href: string) => href.replace(/\?.*$/, "");

class FakeCache {
  entries = new Map<string, Response>();
  async put(req: unknown, res: Response) {
    const key = keyOf(req);
    // A put moves an entry to the end, as browsers keep insertion order.
    this.entries.delete(key);
    this.entries.set(key, res);
  }
  async match(req: unknown, opts: { ignoreSearch?: boolean } = {}) {
    const key = keyOf(req);
    for (const [k, res] of this.entries) {
      if (k === key || (opts.ignoreSearch && withoutSearch(k) === withoutSearch(key))) return res.clone();
    }
    return undefined;
  }
  async keys() {
    return [...this.entries.keys()].map((k) => new Request(k));
  }
  async delete(req: unknown) {
    return this.entries.delete(keyOf(req));
  }
  paths() {
    return [...this.entries.keys()].map((k) => k.slice(ORIGIN.length));
  }
}

class FakeCacheStorage {
  stores = new Map<string, FakeCache>();
  async open(name: string) {
    if (!this.stores.has(name)) this.stores.set(name, new FakeCache());
    return this.stores.get(name)!;
  }
  async keys() {
    return [...this.stores.keys()];
  }
  async delete(name: string) {
    return this.stores.delete(name);
  }
  async has(name: string) {
    return this.stores.has(name);
  }
  async match(req: unknown, opts: { cacheName?: string; ignoreSearch?: boolean } = {}) {
    const stores = opts.cacheName ? [this.stores.get(opts.cacheName)] : [...this.stores.values()];
    for (const store of stores) {
      const hit = await store?.match(req, opts);
      if (hit) return hit;
    }
    return undefined;
  }
  /** The paths kept in the cache whose name starts with `prefix`. */
  paths(prefix: string) {
    return [...this.stores].filter(([name]) => name.startsWith(prefix)).flatMap(([, c]) => c.paths());
  }
}

/** A same-site answer, as a worker sees one ("basic"). */
function answer(body: BodyInit | null, init: ResponseInit & { redirected?: boolean } = {}) {
  const res = new Response(body, init);
  Object.defineProperty(res, "type", { value: "basic" });
  Object.defineProperty(res, "redirected", { value: !!init.redirected });
  return res;
}
const html = (body: string, init: ResponseInit & { redirected?: boolean } = {}) =>
  answer(body, { ...init, headers: { "content-type": "text/html; charset=utf-8", ...init.headers } });

// ---- One worker, as a browser would run it ----

type Handler = (event: Record<string, unknown>) => void;
type Route = (url: URL, init?: RequestInit) => Response | Promise<Response>;

interface Worker {
  caches: FakeCacheStorage;
  fetches: { url: URL; init?: RequestInit }[];
  notifications: { title: string; options: Record<string, unknown> }[];
  clients: { url: string; focus: ReturnType<typeof vi.fn>; navigate: ReturnType<typeof vi.fn> }[];
  opened: string[];
  online: boolean;
  /** What the server answers; throwing is no connection. */
  server: Route;
  dispatch: (type: string, fields?: Record<string, unknown>) => Promise<{ response?: Response; replies: unknown[] }>;
  /** Sends an event and gives its answer as soon as there is one, without
   *  waiting for the work it carries on with. */
  fire: (type: string, fields?: Record<string, unknown>) => Promise<Response> | undefined;
}

function startWorker(version: string | null, server: Route = () => html("<title>Page</title>")): Worker {
  const handlers = new Map<string, Handler>();
  const caches = new FakeCacheStorage();
  const worker: Worker = {
    caches,
    fetches: [],
    notifications: [],
    clients: [],
    opened: [],
    online: true,
    server,
    dispatch: async () => ({ replies: [] }),
    fire: () => undefined,
  };
  const href = `${ORIGIN}/sw.js${version === null ? "" : `?v=${version}`}`;
  const self = {
    location: { href, origin: ORIGIN },
    get navigator() {
      return { onLine: worker.online };
    },
    addEventListener: (type: string, fn: Handler) => handlers.set(type, fn),
    skipWaiting: () => undefined,
    clients: {
      claim: async () => undefined,
      matchAll: async () => worker.clients,
      openWindow: async (url: string) => void worker.opened.push(url),
    },
    registration: {
      showNotification: async (title: string, options: Record<string, unknown>) =>
        void worker.notifications.push({ title, options }),
      pushManager: { subscribe: async () => ({ toJSON: () => ({ endpoint: "https://push.example/new" }) }) },
    },
  };
  const fetch = async (input: unknown, init?: RequestInit) => {
    const url =
      input instanceof URL ? input : new URL(typeof input === "string" ? input : (input as { url: string }).url, ORIGIN);
    worker.fetches.push({ url, init });
    return worker.server(url, init);
  };
  // A worker resolves a redirect's address against its own.
  class WorkerResponse extends Response {
    static redirect(url: string, status?: number) {
      return Response.redirect(new URL(url, ORIGIN).href, status);
    }
  }
  new Function(
    "self",
    "caches",
    "fetch",
    "Response",
    "setTimeout",
    "clearTimeout",
    SOURCE,
  )(
    self,
    caches,
    fetch,
    WorkerResponse,
    (fn: () => void, ms: number) => setTimeout(fn, ms),
    (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
  );

  worker.fire = (type, fields = {}) => {
    let response: Promise<Response> | undefined;
    handlers.get(type)?.({ ...fields, waitUntil: () => undefined, respondWith: (p: Promise<Response>) => void (response = p) });
    return response;
  };
  worker.dispatch = async (type, fields = {}) => {
    const waits: Promise<unknown>[] = [];
    const replies: unknown[] = [];
    let response: Promise<Response> | undefined;
    const event = {
      ...fields,
      waitUntil: (p: Promise<unknown>) => void waits.push(p),
      respondWith: (p: Promise<Response>) => void (response = p),
      source: { id: (fields.clientId as string) ?? "client-1", postMessage: (m: unknown) => void replies.push(m) },
    };
    handlers.get(type)?.(event);
    const res = await response;
    // Work handed to waitUntil can hand more over; wait for all of it.
    for (let seen = -1; seen !== waits.length; ) {
      seen = waits.length;
      await Promise.allSettled(waits);
    }
    return { response: res, replies };
  };
  return worker;
}

/** Opening a page, as a browser does a navigation. */
const open = (w: Worker, path: string, resultingClientId = "tab-1") =>
  w.dispatch("fetch", { request: { url: `${ORIGIN}${path}`, method: "GET", mode: "navigate" }, resultingClientId });

/** A file a page asks for. */
const asset = (w: Worker, path: string) =>
  w.dispatch("fetch", { request: new Request(`${ORIGIN}${path}`) });

const offline = () => {
  throw new TypeError("Failed to fetch");
};

const BUILD = "build-1";
const PAGES = `myreads-pages-${BUILD}`;

afterEach(() => {
  vi.useRealTimers();
});

describe("installing", () => {
  it("keeps the build's files, the offline page and Now reading, and carries on past a file that fails", async () => {
    const w = startWorker(BUILD, (url) => {
      if (url.pathname === "/api/offline/assets") {
        return answer(JSON.stringify({ files: ["/_next/static/a.js", "/_next/static/b.css", "/_next/static/gone.js"] }));
      }
      if (url.pathname === "/_next/static/gone.js") return answer("", { status: 404 });
      if (url.pathname === "/offline") return html("<title>Offline</title>");
      if (url.pathname === "/reading") return html("<title>Now reading</title>");
      return answer("file");
    });
    await w.dispatch("install");
    expect(w.caches.paths(`myreads-static-${BUILD}`).sort()).toEqual([
      "/_next/static/a.js",
      "/_next/static/b.css",
      "/offline",
    ]);
    expect(w.caches.paths(PAGES)).toEqual(["/reading"]);
    // The offline page is fetched as anyone sees it, holding nothing of the reader's.
    expect(w.fetches.find((f) => f.url.pathname === "/offline")?.init).toMatchObject({ credentials: "omit" });
  });

  it("drops an older build's caches when it takes over, keeping covers", async () => {
    const w = startWorker(BUILD);
    for (const name of ["myreads-static-old", "myreads-pages-old", "myreads-extras-old", "myreads-covers", "myreads-meta", "someone-elses"]) {
      await w.caches.open(name);
    }
    await w.caches.open(PAGES);
    await w.dispatch("activate");
    expect((await w.caches.keys()).sort()).toEqual([PAGES, "myreads-covers", "myreads-meta", "someone-elses"].sort());
  });

  it("keeps nothing without a build version, and leaves every request alone", async () => {
    const w = startWorker(null);
    await w.caches.open("myreads-covers");
    await w.dispatch("install");
    await w.dispatch("activate");
    expect(await w.caches.keys()).toEqual([]);
    expect((await open(w, "/books")).response).toBeUndefined();
    expect(w.fetches).toEqual([]);
  });
});

describe("opening a page", () => {
  it("shows the server's page and keeps a copy, with when it was saved, its name and its policy", async () => {
    const w = startWorker(BUILD, () =>
      html("<title>Library &amp; more · MyReads</title>", { headers: { "content-security-policy": "script-src 'nonce-abc'" } }),
    );
    const { response } = await open(w, "/books?sort=title");
    expect(await response!.text()).toContain("Library &amp; more");

    const kept = (await w.caches.match("/books?sort=title", { cacheName: PAGES }))!;
    expect(Number(kept.headers.get("x-myreads-saved"))).toBeGreaterThan(Date.now() - 5000);
    expect(decodeURIComponent(kept.headers.get("x-myreads-title")!)).toBe("Library & more · MyReads");
    expect(kept.headers.get("content-security-policy")).toBe("script-src 'nonce-abc'");
  });

  it("names a book's page by its heading, since its title is only MyReads", async () => {
    const w = startWorker(BUILD, () => html("<title>MyReads</title><h1 class='x'><span>Pride &#38; Prejudice &#x2014; </span>Austen</h1>"));
    await open(w, "/books/abc");
    const kept = (await w.caches.match("/books/abc", { cacheName: PAGES }))!;
    expect(decodeURIComponent(kept.headers.get("x-myreads-title")!)).toBe("Pride & Prejudice — Austen");
  });

  it("never keeps forms, sign-in, the offline page or anything that isn't a page", async () => {
    const w = startWorker(BUILD);
    // (Checked one by one: the sign-in page would wipe the others anyway.)
    for (const path of ["/account", "/account/x", "/login", "/register", "/offline", "/api/export", "/books/new", "/books/check", "/books/abc/edit", "/forgot-password", "/reset-password?token=secret", "/confirm-email?token=secret"]) {
      await open(w, path);
      expect(w.caches.paths(PAGES), path).toEqual([]);
    }
    w.server = () => answer("{}", { headers: { "content-type": "application/json" } });
    await open(w, "/books/json");
    w.server = () => html("<title>Login</title>", { redirected: true });
    await open(w, "/stats");
    w.server = () => html("<title>Not found</title>", { status: 404 });
    await open(w, "/books/missing");
    expect(w.caches.paths(PAGES)).toEqual([]);
  });

  it("keeps only the 40 pages opened last", async () => {
    const w = startWorker(BUILD);
    for (let i = 0; i < 45; i++) await open(w, `/books/${i}`);
    const kept = w.caches.paths(PAGES);
    expect(kept).toHaveLength(40);
    expect(kept[0]).toBe("/books/5");
    expect(kept.at(-1)).toBe("/books/44");
  });

  it("shows the saved copy without a connection, and says so when asked", async () => {
    const w = startWorker(BUILD, () => html("<title>Now reading</title><p>page 120</p>"));
    await open(w, "/reading");
    w.server = offline;
    const { response } = await open(w, "/reading", "tab-2");
    expect(await response!.text()).toContain("page 120");

    const { replies } = await w.dispatch("message", { data: { type: "copy?" }, clientId: "tab-2" });
    expect(replies).toEqual([{ type: "copy", savedAt: expect.any(Number) }]);
    const fresh = await w.dispatch("message", { data: { type: "copy?" }, clientId: "tab-1" });
    expect(fresh.replies).toEqual([{ type: "copy", savedAt: null }]);
  });

  it("shows the offline page for a page never saved, or a plain note when even that is missing", async () => {
    const w = startWorker(BUILD, offline);
    expect((await open(w, "/stats")).response!.status).toBe(503);
    await (await w.caches.open(`myreads-static-${BUILD}`)).put("/offline", html("<title>Offline</title>"));
    expect(await (await open(w, "/stats")).response!.text()).toContain("Offline");
  });

  it("shows the saved copy when the server is down behind its proxy", async () => {
    const w = startWorker(BUILD, () => html("<title>Stats</title>saved stats"));
    await open(w, "/stats");
    w.server = () => html("Bad gateway", { status: 502 });
    expect(await (await open(w, "/stats")).response!.text()).toContain("saved stats");
    // A page the server answers, even "not found", is the server's to show.
    w.server = () => html("Not found", { status: 404 });
    expect((await open(w, "/stats")).response!.status).toBe(404);
  });

  it("waits five seconds for a slow server, then shows the saved copy", async () => {
    const w = startWorker(BUILD, () => html("<title>Stats</title>saved stats"));
    await open(w, "/stats");
    vi.useFakeTimers();
    w.server = () => new Promise<Response>(() => {});
    let shown: Response | undefined;
    void w.fire("fetch", { request: { url: `${ORIGIN}/stats`, method: "GET", mode: "navigate" } })!.then((r) => (shown = r));
    await vi.advanceTimersByTimeAsync(4900);
    expect(shown).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    expect(shown && (await shown.text())).toContain("saved stats");
  });

  it("doesn't wait at all when the device knows it's offline", async () => {
    const w = startWorker(BUILD, () => html("<title>Stats</title>saved stats"));
    await open(w, "/stats");
    vi.useFakeTimers();
    w.online = false;
    w.server = () => new Promise<Response>(() => {});
    let shown: Response | undefined;
    void w.fire("fetch", { request: { url: `${ORIGIN}/stats`, method: "GET", mode: "navigate" } })!.then((r) => (shown = r));
    await vi.advanceTimersByTimeAsync(1);
    expect(shown && (await shown.text())).toContain("saved stats");
  });

  it("opens the installed app's start page, saved, without a connection", async () => {
    const w = startWorker(BUILD, () => html("<title>Library</title>"));
    await w.dispatch("message", { data: { type: "start", path: "/books" } });
    await open(w, "/books");
    w.server = offline;
    const { response } = await open(w, "/");
    expect(response!.status).toBe(302);
    expect(response!.headers.get("location")).toBe(`${ORIGIN}/books`);
    // Not a page of its own with a query.
    expect((await open(w, "/?x=1")).response!.status).toBe(503);
  });

  it("forgets every saved page and cover once the sign-in page shows", async () => {
    const w = startWorker(BUILD, () => html("<title>Library</title>"));
    await open(w, "/books");
    await (await w.caches.open("myreads-covers")).put("/api/covers/a.jpg", answer("img"));
    w.server = () => html("<title>Sign in</title>");
    await open(w, "/login");
    expect(await w.caches.keys()).not.toContain(PAGES);
    expect(await w.caches.keys()).not.toContain("myreads-covers");
  });

  it("forgets them when the page asks, too", async () => {
    const w = startWorker(BUILD, () => html("<title>Library</title>"));
    await open(w, "/books");
    await w.dispatch("message", { data: { type: "forget" } });
    expect(w.caches.paths("myreads-pages-")).toEqual([]);
  });
});

describe("files", () => {
  it("answers a build file from what's kept, whatever its query", async () => {
    const w = startWorker(BUILD);
    await (await w.caches.open(`myreads-static-${BUILD}`)).put("/_next/static/chunk.js", answer("kept"));
    w.server = offline;
    expect(await (await asset(w, "/_next/static/chunk.js?dpl=1")).response!.text()).toBe("kept");
  });

  it("keeps covers as they're shown, and serves them without a connection", async () => {
    const w = startWorker(BUILD, () => answer("cover bytes", { headers: { "content-type": "image/jpeg" } }));
    await asset(w, "/api/covers/b.jpg");
    w.server = offline;
    expect(await (await asset(w, "/api/covers/b.jpg")).response!.text()).toBe("cover bytes");
  });

  it("leaves the app's own requests and other sites alone", async () => {
    const w = startWorker(BUILD);
    expect((await asset(w, "/api/quick-find?q=x")).response).toBeUndefined();
    expect((await w.dispatch("fetch", { request: new Request("https://covers.openlibrary.org/b/id/1-L.jpg") })).response).toBeUndefined();
    expect((await w.dispatch("fetch", { request: new Request(`${ORIGIN}/api/reading/sync`, { method: "POST", body: "{}" }) })).response).toBeUndefined();
  });
});

describe("messages from pages", () => {
  it("saves only this site's pages, four at a time", async () => {
    const w = startWorker(BUILD);
    await w.dispatch("message", {
      data: { type: "save", paths: ["//evil.example/x", "https://evil.example/y", "/\\evil.example", "/books/1", "/books/2", "/books/3", "/books/4", "/books/5", 42] },
    });
    // "/\\evil.example" starts like a path but is another site to a URL
    // parser: it takes one of the four places and isn't fetched.
    expect(w.fetches.map((f) => f.url.href)).toEqual(["/books/1", "/books/2", "/books/3"].map((p) => ORIGIN + p));
    expect(w.caches.paths(PAGES).sort()).toEqual(["/books/1", "/books/2", "/books/3"]);
  });

  it("keeps the files a page loaded before the worker was there, from this site only", async () => {
    const w = startWorker(BUILD, () => answer("bytes"));
    await (await w.caches.open(`myreads-static-${BUILD}`)).put("/_next/static/have.js", answer("kept"));
    await w.dispatch("message", {
      data: {
        type: "keep",
        urls: [`${ORIGIN}/_next/static/have.js?dpl=2`, `${ORIGIN}/_next/static/new.js`, `${ORIGIN}/api/covers/c.jpg`, "https://cdn.example/x.js", "not a url", 7],
      },
    });
    expect(w.fetches.map((f) => f.url.pathname)).toEqual(["/_next/static/new.js", "/api/covers/c.jpg"]);
    expect(w.caches.paths(`myreads-extras-${BUILD}`)).toEqual(["/_next/static/new.js"]);
    expect(w.caches.paths("myreads-covers")).toEqual(["/api/covers/c.jpg"]);
  });

  it("doesn't fetch a page saved a moment ago again", async () => {
    const w = startWorker(BUILD);
    await w.dispatch("message", { data: { type: "save", paths: ["/reading"] } });
    await w.dispatch("message", { data: { type: "save", paths: ["/reading"] } });
    expect(w.fetches).toHaveLength(1);
  });

  it("takes only a plain path on this site as the start page", async () => {
    const w = startWorker(BUILD);
    for (const path of ["//evil.example", "https://evil.example", "/books?x=1", "books", "/Books"]) {
      await w.dispatch("message", { data: { type: "start", path } });
    }
    expect(w.caches.paths("myreads-meta")).toEqual([]);
    await w.dispatch("message", { data: { type: "start", path: "/books/series" } });
    expect(await (await w.caches.match("/start", { cacheName: "myreads-meta" }))!.text()).toBe("/books/series");
  });
});

describe("reading reminders", () => {
  it("shows the reminder the server sent, one at a time", async () => {
    const w = startWorker(null);
    const push = (payload: unknown) =>
      w.dispatch("push", { data: { json: () => (typeof payload === "string" ? JSON.parse(payload) : payload) } });
    await push({ title: "Read a little?", body: "Dune is waiting", url: "/books/1" });
    expect(w.notifications).toEqual([
      {
        title: "Read a little?",
        options: { body: "Dune is waiting", icon: "/icons/icon-192.png", tag: "reading-reminder", data: { url: "/books/1" } },
      },
    ]);
    // Something that isn't one of ours still shows a plain reminder.
    await push("not json");
    expect(w.notifications[1]).toMatchObject({ title: "Time to read", options: { data: { url: "/reading" } } });
  });

  it("only ever opens a page on this site", async () => {
    const w = startWorker(null);
    for (const url of ["//evil.example/x", "/\\evil.example", "https://evil.example", "javascript:alert(1)", 42]) {
      await w.dispatch("push", { data: { json: () => ({ url }) } });
    }
    expect(w.notifications.map((n) => (n.options.data as { url: string }).url)).toEqual(Array(5).fill("/reading"));
  });

  it("opens the reminder's page in a window already open, or a new one", async () => {
    const w = startWorker(null);
    const close = vi.fn();
    await w.dispatch("notificationclick", { notification: { close, data: { url: "/books/1" } } });
    expect(close).toHaveBeenCalled();
    expect(w.opened).toEqual([`${ORIGIN}/books/1`]);

    const tab = { url: `${ORIGIN}/stats`, focus: vi.fn(async () => undefined), navigate: vi.fn(async () => undefined) };
    w.clients.push({ url: "https://elsewhere.example/", focus: vi.fn(), navigate: vi.fn() }, tab);
    await w.dispatch("notificationclick", { notification: { close, data: {} } });
    expect(tab.focus).toHaveBeenCalled();
    expect(tab.navigate).toHaveBeenCalledWith(`${ORIGIN}/reading`);
    expect(w.opened).toHaveLength(1);
  });

  it("tells the server where reminders go after the push service moves them", async () => {
    const w = startWorker(null, () => answer("{}"));
    await w.dispatch("pushsubscriptionchange", {
      oldSubscription: { endpoint: "https://push.example/old", options: { applicationServerKey: new Uint8Array([1]) } },
    });
    const sent = w.fetches.find((f) => f.url.pathname === "/api/push/renew")!;
    expect(sent.init).toMatchObject({ method: "POST", credentials: "same-origin" });
    expect(JSON.parse(sent.init!.body as string)).toEqual({
      oldEndpoint: "https://push.example/old",
      subscription: { endpoint: "https://push.example/new" },
    });
  });
});

beforeEach(() => {
  vi.useRealTimers();
});
