import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { authSecretProblem } from "@/lib/auth-secret";

/**
 * Runs once when the server starts (Next's instrumentation hook). It first
 * checks AUTH_SECRET, and a production server with a missing, example or
 * guessable one stops here (lib/auth-secret.ts): with it anyone could make
 * a session cookie for any reader. A development server only warns, so a
 * quick local setup still runs. Then it starts the server's own timer for
 * its jobs: Recently deleted's hourly sweep, the nightly backup
 * (BACKUP_DIR) and reading reminders (on unless READING_REMINDERS is off).
 *
 * Only on the Node.js runtime, where the jobs' file and database access
 * work, and not while `next build` prerenders pages, which can load this
 * hook too. The import sits inside the runtime check, as in Next's guide,
 * so the build for the Edge runtime leaves the jobs out.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.NEXT_PHASE === PHASE_PRODUCTION_BUILD) return;
    const problem = authSecretProblem(process.env.AUTH_SECRET);
    if (problem && process.env.NODE_ENV === "production") {
      console.error(`[myreads] ${problem}`);
      process.exit(1);
    }
    if (problem) console.warn(`[myreads] ${problem} (A production server would not start.)`);
    const { startServerJobsFromEnv } = await import("@/lib/server-jobs-start");
    await startServerJobsFromEnv();
  }
}
