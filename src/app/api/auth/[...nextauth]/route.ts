import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { handlers } from "@/auth";
import { LINK_COOKIE, linkFlowIn, linkProofParts } from "@/lib/sso-rules";

/**
 * Auth.js's own addresses. Starting a sign-in (/api/auth/signin/…) that
 * isn't the one the Account page's Link button started takes away the
 * proof of a link started in this browser (lib/sso-rules.ts): otherwise
 * the next person to sign in with single sign-on on a shared computer
 * would finish the last person's link, and be signed in to their account
 * from then on. The Link button's sign-in comes back to an address with
 * the proof's own flow in it; any other, or none, doesn't.
 */
async function forgetStrayLink(req: NextRequest): Promise<void> {
  const url = new URL(req.url);
  if (!url.pathname.startsWith("/api/auth/signin/")) return;
  const jar = await cookies();
  const proof = linkProofParts(jar.get(LINK_COOKIE)?.value);
  if (!jar.has(LINK_COOKIE)) return;
  let callbackUrl: unknown = url.searchParams.get("callbackUrl");
  if (req.method === "POST") {
    const form = await req
      .clone()
      .formData()
      .catch(() => null);
    callbackUrl = form?.get("callbackUrl") ?? callbackUrl;
  }
  if (!proof || linkFlowIn(callbackUrl) !== proof.flow) jar.delete(LINK_COOKIE);
}

export async function GET(req: NextRequest) {
  await forgetStrayLink(req);
  return handlers.GET(req);
}

export async function POST(req: NextRequest) {
  await forgetStrayLink(req);
  return handlers.POST(req);
}
