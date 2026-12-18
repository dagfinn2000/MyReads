import { prisma } from "@/lib/prisma";
import { readerPrefs } from "@/lib/reading-log-write";
import { apiBook, apiBookSelect, apiError, apiJson, statusFromApi, withApiKey } from "@/lib/api-v1";

export const dynamic = "force-dynamic";

const MAX_LIMIT = 100;

/**
 * GET /api/v1/books — the library, newest added first, a page at a time:
 * `?status=reading` (or want-to-read, read, stopped), `?limit=` (1–100,
 * default 50) and `?offset=`. `total` is how many match, for paging.
 */
export async function GET(req: Request) {
  return withApiKey(req, {}, async ({ userId }) => {
    const params = new URL(req.url).searchParams;
    const statusName = params.get("status");
    const status = statusName === null ? null : statusFromApi(statusName);
    if (statusName !== null && !status) {
      return apiError(400, "status must be want-to-read, reading, read or stopped");
    }
    const limit = whole(params.get("limit"), 50);
    const offset = whole(params.get("offset"), 0);
    if (limit === null || limit < 1 || limit > MAX_LIMIT) return apiError(400, `limit must be 1 to ${MAX_LIMIT}`);
    if (offset === null) return apiError(400, "offset must be 0 or more");

    const where = { userId, ...(status ? { status } : {}) };
    const [prefs, total, books] = await Promise.all([
      readerPrefs(userId),
      prisma.book.count({ where }),
      prisma.book.findMany({
        where,
        select: apiBookSelect,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        take: limit,
        skip: offset,
      }),
    ]);
    return apiJson({ books: books.map((b) => apiBook(b, prefs)), total, limit, offset });
  });
}

/** A whole number of 0 or more from the address, the fallback when it's
 *  missing, or null for anything else. */
function whole(raw: string | null, fallback: number): number | null {
  if (raw === null || raw === "") return fallback;
  if (!/^\d{1,9}$/.test(raw)) return null;
  return Number(raw);
}
