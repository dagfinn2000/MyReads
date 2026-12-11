import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getPreferences, signedInUser } from "@/lib/current-user";
import { friendIds } from "@/lib/friends";
import { parseSharing } from "@/lib/sharing";
import { parseYear } from "@/lib/year-review";
import { YearReview } from "@/components/year-review";
import { YearShareButton } from "@/components/year-share";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ year: string }>;
}) {
  const { year } = await params;
  // Same check as the page, so /stats/year/abc isn't titled "abc in books".
  const parsed = parseYear(year);
  return { title: parsed === null ? "Not found · MyReads" : `${parsed} in books · MyReads` };
}

/**
 * The reader's own year in review (components/year-review.tsx), linked from
 * the per-year bars on Stats, with a way to share it with friends once
 * there are some.
 */
export default async function YearInReviewPage({
  params,
}: {
  params: Promise<{ year: string }>;
}) {
  const { id: userId } = await signedInUser();
  const year = parseYear((await params).year);
  if (year === null) notFound();
  const [prefs, friends, me] = await Promise.all([
    getPreferences(),
    friendIds(userId),
    prisma.user.findUnique({ where: { id: userId }, select: { username: true, sharing: true } }),
  ]);
  return (
    <YearReview
      ownerId={userId}
      year={year}
      prefs={prefs}
      share={
        friends.length > 0 &&
        me && <YearShareButton year={year} username={me.username} shared={parseSharing(me.sharing).year} />
      }
    />
  );
}
