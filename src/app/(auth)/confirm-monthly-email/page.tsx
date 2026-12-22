import { monthlyConfirmClaim } from "@/lib/monthly-email-confirm";
import { searchParam } from "@/lib/utils";
import { ConfirmMonthlyEmailCard } from "@/components/password-reset-forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Monthly email · MyReads" };

/** Where the link that confirms the monthly email's address opens: it asks
 *  first, so a mail scanner opening the link changes nothing. */
export default async function ConfirmMonthlyEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const token = searchParam((await searchParams).token);
  return <ConfirmMonthlyEmailCard token={token} claim={await monthlyConfirmClaim(token)} />;
}
