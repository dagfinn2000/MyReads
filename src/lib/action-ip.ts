import { headers } from "next/headers";
import { clientIp } from "@/lib/rate-limit";

/** The client address of the request a server action is answering, for
 *  the security log (lib/security-log.ts); undefined when it's called
 *  outside a request, as by a script or a test. */
export async function actionIp(): Promise<string | undefined> {
  try {
    return clientIp(await headers());
  } catch {
    return undefined;
  }
}
