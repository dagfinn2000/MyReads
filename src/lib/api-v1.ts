import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { bearerKey, hashApiKey, looksLikeApiKey, shouldTouch } from "@/lib/api-keys";
import { databaseAnswers } from "@/lib/database-health";
import { calendarDay } from "@/lib/dates";
import { ReadingStatus, type BookFormat } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import type { Preferences } from "@/lib/preferences";
import { pageToPercent, progressFigure, unitFor } from "@/lib/progress-units";
import { limitAddress } from "@/lib/ip-address";
import { apiKeyLimiter, apiUseLimiter, clientIp } from "@/lib/rate-limit";
import { securityLog } from "@/lib/security-log";

/**
 * What every /api/v1 route shares (docs/API.md): the API key check, the
 * limits, the error answers and the shape a book is given in.
 *
 * /api/v1 takes API keys only, never the session cookie: a browser never
 * sends a key by itself, so no other site's page can make one of these
 * requests for a signed-in reader.
 */

export interface ApiCaller {
  userId: string;
  keyId: string;
  canWrite: boolean;
}

const NO_STORE = { "Cache-Control": "no-store" };

/** An error answer, as every /api address gives one. */
export function apiError(status: number, error: string, headers: Record<string, string> = {}): NextResponse {
  return NextResponse.json({ error }, { status, headers: { ...NO_STORE, ...headers } });
}

/** A JSON answer nobody keeps a copy of. */
export function apiJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

const NO_KEY = "Send an API key: Authorization: Bearer mr_…. Make one on the Account page.";
const BAD_KEY = "That API key isn’t one of this server’s. It may have been deleted.";
const READ_ONLY = "This key can only read. Make one that can log reading on the Account page.";

/**
 * Who a request is from, by its API key, or the answer to send instead.
 * A wrong key counts against the address it came from (lib/rate-limit.ts),
 * as a wrong password does; a right one counts against the key's own
 * budget, so one stuck script can't keep the server busy.
 */
export async function apiCaller(
  req: Request,
  { write = false }: { write?: boolean } = {},
): Promise<{ ok: true; caller: ApiCaller } | { ok: false; response: NextResponse }> {
  const ip = clientIp(req.headers);
  const failKey = `api-key:ip:${limitAddress(ip)}`;
  const path = new URL(req.url).pathname;
  if (apiKeyLimiter.blocked(failKey)) {
    return { ok: false, response: apiError(429, "Too many wrong API keys. Wait a few minutes.", { "Retry-After": "900" }) };
  }
  const key = bearerKey(req.headers);
  if (!key) return { ok: false, response: apiError(401, NO_KEY) };

  const found = looksLikeApiKey(key)
    ? await prisma.apiKey.findUnique({
        where: { hash: await hashApiKey(key) },
        select: { id: true, userId: true, canWrite: true, lastUsedAt: true },
      })
    : null;
  if (!found) {
    apiKeyLimiter.hit(failKey);
    securityLog("api-key-refused", { ip, reason: "unknown key", path });
    return { ok: false, response: apiError(401, BAD_KEY) };
  }
  apiKeyLimiter.clear(failKey);

  const useKey = `api-use:${found.id}`;
  if (apiUseLimiter.blocked(useKey)) {
    return { ok: false, response: apiError(429, "Too many requests with this key. Wait a minute.", { "Retry-After": "60" }) };
  }
  apiUseLimiter.hit(useKey);

  if (write && !found.canWrite) return { ok: false, response: apiError(403, READ_ONLY) };

  if (shouldTouch(found.id, found.lastUsedAt)) {
    // Not awaited for the answer's sake, and never its failure.
    void prisma.apiKey
      .update({ where: { id: found.id }, data: { lastUsedAt: new Date() } })
      .catch(() => {});
  }
  return { ok: true, caller: { userId: found.userId, keyId: found.id, canWrite: found.canWrite } };
}

/**
 * Runs a route for a key's account: checks the key, then answers with what
 * `handle` returns. A database that isn't answering is a 503 with
 * Retry-After rather than a bare 500, as for the app's own routes.
 */
export async function withApiKey(
  req: Request,
  options: { write?: boolean },
  handle: (caller: ApiCaller) => Promise<Response>,
): Promise<Response> {
  try {
    const checked = await apiCaller(req, options);
    if (!checked.ok) return checked.response;
    return await handle(checked.caller);
  } catch (err) {
    if (!(await databaseAnswers())) {
      return apiError(503, "MyReads can’t reach its database right now. Try again in a moment.", { "Retry-After": "30" });
    }
    throw err;
  }
}

/** Status names as the API spells them. */
export const API_STATUS = {
  [ReadingStatus.WANT_TO_READ]: "want-to-read",
  [ReadingStatus.READING]: "reading",
  [ReadingStatus.READ]: "read",
  [ReadingStatus.DNF]: "stopped",
} as const satisfies Record<ReadingStatus, string>;

export type ApiStatus = (typeof API_STATUS)[ReadingStatus];

/** The database status for an API status name, or null for none of them. */
export function statusFromApi(name: string): ReadingStatus | null {
  for (const [status, api] of Object.entries(API_STATUS)) if (api === name) return status as ReadingStatus;
  return null;
}

/** The book fields an API book is made from. */
export const apiBookSelect = {
  id: true,
  title: true,
  authors: true,
  isbn: true,
  coverUrl: true,
  pageCount: true,
  lengthMinutes: true,
  format: true,
  status: true,
  rating: true,
  currentPage: true,
  dateStarted: true,
  dateFinished: true,
  seriesName: true,
  seriesNumber: true,
  tags: true,
  language: true,
  createdAt: true,
} as const satisfies Prisma.BookSelect;

export type ApiBookRow = Prisma.BookGetPayload<{ select: typeof apiBookSelect }>;

/** A book as the API gives it (docs/API.md lists the fields), its dates
 *  and progress as the reader's preferences show them. */
export function apiBook(b: ApiBookRow, prefs: Pick<Preferences, "timeZone" | "ebookUnit" | "audiobookUnit">) {
  const timeZone = prefs.timeZone;
  const percent =
    b.status === ReadingStatus.READ
      ? 100
      : b.pageCount && b.currentPage != null
        ? pageToPercent(b.currentPage, b.pageCount)
        : null;
  return {
    id: b.id,
    title: b.title,
    authors: b.authors,
    status: API_STATUS[b.status],
    format: b.format.toLowerCase() as Lowercase<BookFormat>,
    pageCount: b.pageCount,
    currentPage: b.currentPage,
    percent,
    // The line under the app's progress bar: "212 of 412 · 51%", in the
    // book's unit (percent for an ebook, time for an audiobook, as chosen).
    progress:
      b.currentPage != null && b.status !== ReadingStatus.WANT_TO_READ
        ? progressFigure(b.currentPage, unitFor(b, prefs))
        : null,
    // Stored out of 10, shown as stars out of 5 in halves.
    rating: b.rating == null ? null : b.rating / 2,
    started: b.dateStarted ? calendarDay(b.dateStarted, timeZone) : null,
    finished: b.dateFinished ? calendarDay(b.dateFinished, timeZone) : null,
    isbn: b.isbn,
    series: b.seriesName,
    seriesNumber: b.seriesNumber,
    tags: b.tags,
    language: b.language,
    coverUrl: b.coverUrl,
    added: b.createdAt.toISOString(),
  };
}

export type ApiBook = ReturnType<typeof apiBook>;
