/**
 * The reading calendar's addresses (lib/calendar-feed.ts), apart from its
 * keys so a page can use them.
 */

/** The feed's address on this site. */
export function calendarPath(key: string): string {
  return `/api/calendar/${key}.ics`;
}

/** The same address for "Add to calendar": webcal:// asks the system's
 *  calendar app to subscribe, where https:// would download it once. */
export function webcalUrl(httpsUrl: string): string {
  return httpsUrl.replace(/^https?:\/\//, "webcal://");
}
