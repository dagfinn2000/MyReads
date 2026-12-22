import { redirect } from "next/navigation";
import { getSession } from "@/lib/current-user";
import { usableInvite } from "@/lib/friends";
import { announceSetupCode, hasAccounts, registrationMode, registrationOpen } from "@/lib/registration";
import { searchParam } from "@/lib/utils";
import { ssoConfig } from "@/lib/sso-rules";
import { RegisterForm } from "@/components/register-form";

export const dynamic = "force-dynamic";

/** Same reasoning as the login page: only the full auth config can tell a
 *  live session from a revoked one, so the "already signed in" redirect
 *  belongs here and not in the middleware.
 *
 *  An invite link (?invite=, lib/friends.ts) says who sent it, and opens
 *  the form even while registration is closed. Someone already signed in
 *  who opens one is taken to Friends, which offers to be friends with the
 *  sender instead. */
export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const token = searchParam((await searchParams).invite);
  const session = await getSession();
  if (session?.user?.id) {
    redirect(token ? `/friends?invite=${encodeURIComponent(token)}` : "/");
  }

  const invite = token ? await usableInvite(token) : null;
  const [open, first] = await Promise.all([registrationOpen(), hasAccounts().then((any) => !any)]);
  // Single sign-on makes accounts of its own (OIDC_NEW_ACCOUNTS), whatever
  // REGISTRATION says; an invite's account is made by the form, which
  // makes the two friends.
  const sso = ssoConfig();
  // The first account asks for the setup code, which the log shows again.
  const askCode = first && !invite && registrationMode() === "first";
  if (askCode) await announceSetupCode();
  return (
    <RegisterForm
      askSetupCode={askCode}
      sso={sso?.newAccounts && !invite ? { name: sso.name } : null}
      invite={invite ? { token: invite.id, inviter: invite.inviter } : null}
      inviteGone={!!token && !invite}
      closed={!open}
      first={first ? (registrationMode() === "first" ? "then-invites" : "plain") : null}
    />
  );
}
