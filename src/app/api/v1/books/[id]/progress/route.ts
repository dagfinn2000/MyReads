import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { readBodyCapped } from "@/lib/capped-read";
import { percentToPage } from "@/lib/progress-units";
import { logPageAs, readerPrefs } from "@/lib/reading-log-write";
import { apiBook, apiBookSelect, apiError, apiJson, withApiKey } from "@/lib/api-v1";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    page: z.number().int().optional(),
    percent: z.number().min(0).max(100).optional(),
    minutes: z.number().int().optional(),
    day: z.string().max(20).optional(),
  })
  .refine((b) => (b.page === undefined) !== (b.percent === undefined), "Send either page or percent");

/**
 * POST /api/v1/books/<id>/progress — logs where the reader is in a book
 * they're reading, as the reading log on its page does (logPageAs in
 * lib/reading-log-write.ts has the rules): `{ "page": 120 }` or
 * `{ "percent": 45 }`, with `minutes` read and the `day` ("today",
 * "yesterday" or "YYYY-MM-DD"; today when left out). Needs a key that can
 * log reading. Answers with the message the app would show and the book.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiKey(req, { write: true }, async ({ userId }) => {
    if (!req.headers.get("content-type")?.startsWith("application/json")) {
      return apiError(415, "Send JSON, with Content-Type: application/json");
    }
    const bytes = await readBodyCapped(req, 10_000);
    if (!bytes) return apiError(413, "Too large");
    let raw: unknown;
    try {
      raw = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return apiError(400, "Not JSON");
    }
    const body = bodySchema.safeParse(raw);
    if (!body.success) return apiError(400, body.error.issues[0]?.message ?? "Invalid input");

    const { id } = await params;
    const book =
      id.length <= 64
        ? await prisma.book.findFirst({ where: { id, userId }, select: { pageCount: true } })
        : null;
    if (!book) return apiError(404, "Not found");

    let page = body.data.page;
    if (body.data.percent !== undefined) {
      if (!book.pageCount) return apiError(400, "This book has no page count, so log a page instead of a percent.");
      page = percentToPage(body.data.percent, book.pageCount);
    }
    const result = await logPageAs(userId, id, {
      page,
      day: body.data.day ?? "today",
      value: body.data.percent,
      minutes: body.data.minutes,
    });
    if ("error" in result) {
      return apiError(result.error === "Book not found" ? 404 : 400, result.error);
    }
    revalidatePath(`/books/${id}`);
    revalidatePath("/books");
    revalidatePath("/reading");
    revalidatePath("/stats");

    const [prefs, updated] = await Promise.all([
      readerPrefs(userId),
      prisma.book.findFirstOrThrow({ where: { id, userId }, select: apiBookSelect }),
    ]);
    return apiJson({ message: result.message, book: apiBook(updated, prefs) });
  });
}
