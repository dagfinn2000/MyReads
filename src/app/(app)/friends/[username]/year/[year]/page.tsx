import { notFound } from "next/navigation";
import { getPreferences, signedInUser } from "@/lib/current-user";
import { friendByName } from "@/lib/friends";
import { ownerPrefs } from "@/lib/shelf-sharing";
import { parseYear } from "@/lib/year-review";
import { YearReview } from "@/components/year-review";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ username: string; year: string }> }) {
  const { username, year } = await params;
  const parsed = parseYear(year);
  return {
    title:
      parsed === null
        ? "Not found · MyReads"
        : `${decodeURIComponent(username)}’s ${parsed} in books · Friends · MyReads`,
  };
}

/**
 * A friend's year in review, when they share theirs (Friends › What friends
 * can see › My year in review). Counted by the friend's own "What counts"
 * settings and in their time zone, so it shows what their own page shows;
 * written the reader's way (dates, numbers, stars). Stars only when the
 * friend shares their ratings. Anyone who isn't a friend sharing it, or no
 * reader at all, is "not found", as on the friend's other pages.
 */
export default async function FriendYearPage({
  params,
}: {
  params: Promise<{ username: string; year: string }>;
}) {
  const { id: userId } = await signedInUser();
  const { username, year: rawYear } = await params;
  const year = parseYear(rawYear);
  const friend = await friendByName(userId, decodeURIComponent(username));
  if (year === null || !friend || !friend.sharing.year) notFound();

  const [mine, theirs] = await Promise.all([getPreferences(), ownerPrefs(friend.id)]);
  const prefs = {
    ...theirs,
    dateFormat: mine.dateFormat,
    numberFormat: mine.numberFormat,
    weekStart: mine.weekStart,
    heatmapScale: mine.heatmapScale,
    ratingStyle: friend.sharing.ratings ? mine.ratingStyle : "off",
  } as const;

  return <YearReview ownerId={friend.id} year={year} prefs={prefs} friend={{ username: friend.username }} />;
}
