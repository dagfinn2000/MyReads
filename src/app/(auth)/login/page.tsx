import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/current-user";
import { hasAccounts } from "@/lib/registration";
import { returnPath } from "@/lib/return-path";
import { ssoConfig } from "@/lib/sso-rules";
import { searchParam } from "@/lib/utils";
import { LoginForm } from "@/components/login-form";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";

/**
 * Sends an already-signed-in visitor to the library, or to the page the
 * sign-in was asked from (lib/return-path.ts), and the first visitor to a
 * server with no accounts yet to make one.
 *
 * This check lives here rather than in the middleware because only the full
 * auth config resolves a session against the database. The middleware sees
 * just the decoded JWT, so it cannot tell a live session from one revoked by
 * a password change or a deleted account — and when it made this decision, a
 * revoked session bounced between /login and /books forever.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSession();
  if (session?.user?.id) redirect(returnPath(searchParam((await searchParams).callbackUrl)));
  // A new server has nobody to sign in: its first visitor is the person
  // setting it up, who needs the first account. (A database that isn't
  // answering just shows the form, which says so when it's used.)
  if (!(await hasAccounts().catch(() => true))) redirect("/register");

  // Single sign-on's button, when the server has it (OIDC_* settings).
  const sso = ssoConfig();

  // useSearchParams needs a Suspense boundary to keep this page
  // prerenderable; the fallback is the same card without the notice.
  return (
    <Suspense fallback={<Card className="w-full max-w-sm" />}>
      <LoginForm sso={sso ? { name: sso.name } : null} />
    </Suspense>
  );
}
