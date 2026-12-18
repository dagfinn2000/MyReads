import { resetLinkAccount } from "@/lib/password-reset-links";
import { searchParam } from "@/lib/utils";
import { ResetPasswordForm } from "@/components/password-reset-forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Choose a new password · MyReads" };

/** Where an emailed reset link opens: the new password's form while the
 *  link works, else a way to ask for another. Opening it changes nothing. */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const token = searchParam((await searchParams).token);
  const account = await resetLinkAccount(token);
  return <ResetPasswordForm token={token} username={account?.username ?? null} />;
}
