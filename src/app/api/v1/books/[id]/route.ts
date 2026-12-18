import { prisma } from "@/lib/prisma";
import { readerPrefs } from "@/lib/reading-log-write";
import { apiBook, apiBookSelect, apiError, apiJson, withApiKey } from "@/lib/api-v1";

export const dynamic = "force-dynamic";

/** GET /api/v1/books/<id> — one book; 404 if it isn't this account's. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiKey(req, {}, async ({ userId }) => {
    const { id } = await params;
    const [prefs, book] = await Promise.all([
      readerPrefs(userId),
      id.length <= 64 ? prisma.book.findFirst({ where: { id, userId }, select: apiBookSelect }) : null,
    ]);
    if (!book) return apiError(404, "Not found");
    return apiJson({ book: apiBook(book, prefs) });
  });
}
