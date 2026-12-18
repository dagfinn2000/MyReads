import { prisma } from "@/lib/prisma";
import { apiJson, withApiKey } from "@/lib/api-v1";

export const dynamic = "force-dynamic";

/**
 * GET /api/v1/me — whose key this is and what it may do: the quickest way
 * to check a key works (docs/API.md).
 */
export async function GET(req: Request) {
  return withApiKey(req, {}, async ({ userId, keyId, canWrite }) => {
    const [user, key] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { username: true } }),
      prisma.apiKey.findUniqueOrThrow({ where: { id: keyId }, select: { name: true } }),
    ]);
    return apiJson({ username: user.username, key: { name: key.name, canWrite } });
  });
}
