import { confirmLinkClaim } from "@/lib/password-reset-links";
import { searchParam } from "@/lib/utils";
import { ConfirmEmailCard } from "@/components/password-reset-forms";

export const dynamic = "force-dynamic";
export const metadata = { title: "Email for password resets · MyReads" };

/** Where the link that confirms an address for resets opens: it asks
 *  first, so a mail scanner opening the link changes nothing. */
export default async function ConfirmEmailPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const token = searchParam((await searchParams).token);
  return <ConfirmEmailCard token={token} claim={await confirmLinkClaim(token)} />;
}
