/**
 * This browser's subscription to reading reminders, as the browser keeps
 * it. Client-side; the account's own list is lib/push-devices.ts.
 */

/** The subscription, or null when this browser has none. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker?.getRegistration("/");
  return (await reg?.pushManager?.getSubscription()) ?? null;
}

/** Long enough for any browser to look up its own subscription; signing out
 *  shouldn't wait on one that never answers. */
const PATIENCE_MS = 1500;

/** The subscription's address, or null when there's none, or the browser
 *  can't say in time. */
export async function currentEndpoint(): Promise<string | null> {
  const late = new Promise<null>((done) => setTimeout(done, PATIENCE_MS, null));
  return Promise.race([currentSubscription().then((s) => s?.endpoint ?? null), late]).catch(() => null);
}
