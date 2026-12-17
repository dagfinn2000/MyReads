import { redirect } from "next/navigation";
import { getSession } from "@/lib/current-user";
import { usableInvite } from "@/lib/friends";
import { hasAccounts, registrationMode, registrationOpen } from "@/lib/registration";
import { searchParam } from "@/lib/utils";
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
  return (
    <RegisterForm
      invite={invite ? { token: invite.id, inviter: invite.inviter } : null}
      inviteGone={!!token && !invite}
      closed={!open}
      first={first ? (registrationMode() === "first" ? "then-invites" : "plain") : null}
    />
  );
}
