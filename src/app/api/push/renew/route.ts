import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { noSessionResponse } from "@/lib/database-health";
import { readBodyCapped } from "@/lib/capped-read";
import { renewPushDevice } from "@/lib/push-devices";
import { remindersEnabled } from "@/lib/reminders";

/**
 * POST /api/push/renew — from the service worker (public/sw.js)
 * when the browser's push service moves its subscription to a new address,
 * so reminders keep coming without a visit to Preferences. The body is
 * `{ oldEndpoint, subscription }`; the row for the old address is moved to
 * the new one, when it's this account's.
 */
export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) {
    return noSessionResponse();
  }
  if (!remindersEnabled()) return NextResponse.json({ error: "Reminders are off" }, { status: 404 });
  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ error: "Expected JSON" }, { status: 415 });
  }
  // Read with a ceiling, not all of whatever is sent: three bytes for each
  // of the 10,000 characters allowed, the most UTF-8 can take for them.
  const bytes = await readBodyCapped(req, 3 * 10_000);
  const text = bytes ? new TextDecoder().decode(bytes) : null;
  if (text === null || text.length > 10_000) return NextResponse.json({ error: "Too large" }, { status: 413 });
  let body: { oldEndpoint?: unknown; subscription?: unknown };
  try {
    body = JSON.parse(text) ?? {};
  } catch {
    return NextResponse.json({ error: "Not JSON" }, { status: 400 });
  }
  const old = typeof body.oldEndpoint === "string" ? body.oldEndpoint : null;
  const res = await renewPushDevice(session.user.id, body.subscription, req.headers.get("user-agent"), old);
  return res.error
    ? NextResponse.json({ error: res.error }, { status: 400 })
    : NextResponse.json({ ok: true });
}
