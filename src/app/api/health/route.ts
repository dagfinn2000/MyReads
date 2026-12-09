import { NextResponse } from "next/server";
import { databaseAnswers } from "@/lib/database-health";

export const dynamic = "force-dynamic";

/**
 * GET /api/health — whether MyReads can serve pages: 200 when its database
 * answers, 503 when it doesn't. Needs no session, so the error pages and the
 * sign-in form can tell a database that's down from any other failure, and
 * a monitor or a container healthcheck can ask too. It says nothing else.
 */
export async function GET() {
  const ok = await databaseAnswers();
  return NextResponse.json(
    ok ? { ok: true } : { ok: false, database: "not answering" },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
