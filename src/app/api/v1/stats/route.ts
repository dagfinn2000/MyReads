import { apiStats } from "@/lib/api-stats";
import { apiJson, withApiKey } from "@/lib/api-v1";

export const dynamic = "force-dynamic";

/** GET /api/v1/stats — the numbers for a dashboard (lib/api-stats.ts). */
export async function GET(req: Request) {
  return withApiKey(req, {}, async ({ userId }) => apiJson(await apiStats(userId)));
}
