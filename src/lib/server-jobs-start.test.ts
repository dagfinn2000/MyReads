import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Which of the server's own jobs start with it (instrumentation.ts), by
 * its settings: Recently deleted's sweep always (books in the bin must go
 * after 30 days whatever else is set), forgetting ended signed-out
 * sessions and old catalogue answers always (or the tables only grow), nightly backups only with
 * BACKUP_DIR, reading reminders unless READING_REMINDERS is off, and the
 * monthly email only once SMTP is set up. A job that doesn't start is a
 * feature silently missing; one that starts without its settings fails
 * every run.
 */

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const ENV = ["BACKUP_DIR", "BACKUP_HOUR", "BACKUP_KEEP", "READING_REMINDERS", "SMTP_HOST", "SMTP_PORT", "SMTP_FROM", "SMTP_USER"];

async function startWith(env: Record<string, string>) {
  for (const key of ENV) delete process.env[key];
  Object.assign(process.env, env);
  const register = vi.fn();
  vi.resetModules();
  vi.doMock("@/lib/server-jobs", () => ({
    registerServerJob: (job: { name: string; everyMinutes: number }) => register(job.name, job.everyMinutes),
    startServerJobs: () => true,
  }));
  const { startServerJobsFromEnv } = await import("@/lib/server-jobs-start");
  await startServerJobsFromEnv();
  return register.mock.calls.map(([name]) => name).sort();
}

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
});

afterEach(() => {
  for (const key of ENV) delete process.env[key];
  vi.restoreAllMocks();
  vi.doUnmock("@/lib/server-jobs");
});

describe("startServerJobsFromEnv", () => {
  it("always sweeps Recently deleted, signed-out sessions and old catalogue answers, and sends reminders unless they're off", async () => {
    expect(await startWith({})).toEqual([
      "old catalogue answers",
      "reading reminders",
      "recently deleted",
      "signed-out sessions",
    ]);
    expect(await startWith({ READING_REMINDERS: " OFF " })).toEqual([
      "old catalogue answers",
      "recently deleted",
      "signed-out sessions",
    ]);
  });

  it("backs up each night once BACKUP_DIR is set", async () => {
    expect(await startWith({ BACKUP_DIR: "/backups", READING_REMINDERS: "off" })).toEqual([
      "nightly backup",
      "old catalogue answers",
      "recently deleted",
      "signed-out sessions",
    ]);
    expect(await startWith({ BACKUP_DIR: "  ", READING_REMINDERS: "off" })).toEqual([
      "old catalogue answers",
      "recently deleted",
      "signed-out sessions",
    ]);
  });

  it("sends the monthly email only once mail is set up, with a sender", async () => {
    expect(await startWith({ SMTP_HOST: "smtp.example.org", SMTP_FROM: "MyReads <books@example.org>", READING_REMINDERS: "off" })).toContain(
      "monthly email",
    );
    // A host but no address to send from: nothing that could be sent.
    expect(await startWith({ SMTP_HOST: "smtp.example.org", READING_REMINDERS: "off" })).not.toContain("monthly email");
  });

  it("says why a backup setting it can't use is ignored", async () => {
    await startWith({ BACKUP_DIR: "/backups", BACKUP_HOUR: "25" });
    expect(vi.mocked(console.warn).mock.calls.flat().join("\n")).toMatch(/BACKUP_HOUR/);
  });
});
