import { NextResponse, type NextRequest } from "next/server";
import { shouldTouch } from "@/lib/api-keys";
import { calendarKeyFrom, calendarText, hashCalendarKey } from "@/lib/calendar-feed";
import { databaseAnswers } from "@/lib/database-health";
import { calendarEvents } from "@/lib/plan-query";
import { parsePreferences, serverTimeZone } from "@/lib/preferences";
import { prisma } from "@/lib/prisma";
import { limitAddress } from "@/lib/ip-address";
import { apiKeyLimiter, apiUseLimiter, clientIp } from "@/lib/rate-limit";
import { securityLog } from "@/lib/security-log";

/**
 * /api/calendar/cal_….ics: the reading calendar (lib/calendar-feed.ts),
 * read by a calendar app every few hours with no session. The key in the
 * address is the only thing that says whose it is, so the proxy lets the
 * address through (proxy.ts) and this checks it. A wrong key counts
 * against the address it came from, as a wrong API key does.
 */

const HEADERS = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex",
};

function refuse(status: number, text: string, extra: Record<string, string> = {}): NextResponse {
  return new NextResponse(text, {
    status,
    headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8", ...extra },
  });
}

/** Where MyReads is, for links back to each book: AUTH_URL when it's set,
 *  else the address the calendar app asked. */
function siteOf(req: NextRequest): string | null {
  const configured = process.env.AUTH_URL || process.env.NEXTAUTH_URL;
  try {
    if (configured) return new URL(configured).origin;
    const host =
      req.headers.get("x-forwarded-host")?.split(",")[0].trim() || req.headers.get("host") || req.nextUrl.host;
    const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim() || req.nextUrl.protocol.replace(":", "");
    return host ? new URL(`${proto}://${host}`).origin : null;
  } catch {
    return null;
  }
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ feed: string }> }) {
  const ip = clientIp(req.headers);
  const failKey = `calendar-key:ip:${limitAddress(ip)}`;
  if (apiKeyLimiter.blocked(failKey)) {
    return refuse(429, "Too many wrong calendar links. Wait a few minutes.", { "Retry-After": "900" });
  }
  try {
    const key = calendarKeyFrom((await params).feed);
    const feed = key
      ? await prisma.calendarFeed.findUnique({
          where: { hash: await hashCalendarKey(key) },
          select: {
            id: true,
            plan: true,
            lastUsedAt: true,
            user: { select: { id: true, preferences: true } },
          },
        })
      : null;
    if (!feed) {
      apiKeyLimiter.hit(failKey);
      securityLog("api-key-refused", { ip, reason: "unknown calendar link", path: "/api/calendar" });
      return refuse(404, "This calendar link no longer works. Make a new one on MyReads’ Plan ahead page.");
    }
    apiKeyLimiter.clear(failKey);

    const useKey = `calendar:${feed.id}`;
    if (apiUseLimiter.blocked(useKey)) {
      return refuse(429, "Too many requests for this calendar. Wait a minute.", { "Retry-After": "60" });
    }
    apiUseLimiter.hit(useKey);
    if (shouldTouch(feed.id, feed.lastUsedAt)) {
      void prisma.calendarFeed
        .update({ where: { id: feed.id }, data: { lastUsedAt: new Date() } })
        .catch(() => {});
    }

    const now = new Date();
    const stored = parsePreferences(feed.user.preferences);
    // As getPreferences does: the server's zone until the reader's is known.
    const prefs = { ...stored, timeZone: stored.timeZone || serverTimeZone() };
    const events = await calendarEvents(feed.user.id, prefs, { plan: feed.plan, site: siteOf(req) }, now);
    return new NextResponse(calendarText(events, now), {
      headers: {
        ...HEADERS,
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="myreads.ics"',
      },
    });
  } catch (err) {
    if (!(await databaseAnswers())) {
      return refuse(503, "MyReads can’t reach its database right now.", { "Retry-After": "300" });
    }
    throw err;
  }
}
