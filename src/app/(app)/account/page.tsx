import { Suspense } from "react";
import Link from "next/link";
import { FileDown, FileSpreadsheet, HardDriveDownload } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, getPreferences, getSession, signedInUser } from "@/lib/current-user";
import { backupStatusText } from "@/lib/backup";
import { formatDate, formatDayKey, formatFileSize, formatNumber } from "@/lib/display";
import { orderByIds } from "@/lib/library-order";
import { googleBooksEnabled } from "@/lib/metadata/googlebooks";
import { DEFAULT_PREFERENCES, serverTimeZone } from "@/lib/preferences";
import { mailEnabled } from "@/lib/mail";
import { lastMonth, nextMonthlyEmail } from "@/lib/monthly-email";
import { remindersEnabled } from "@/lib/reminders";
import { serverBackupConfig, serverBackupNote } from "@/lib/server-backups";
import { listServerBackups } from "@/lib/server-backups-run";
import { ssoIdentityFor } from "@/lib/sso";
import { hasPassword, signedInRecently, ssoConfig, ssoRefusalText } from "@/lib/sso-rules";
import { searchParam } from "@/lib/utils";
import {
  BackupDownloadButton,
  BackupReminderSetting,
  ServerBackupList,
} from "@/components/backup-download";
import { ChangePasswordForm } from "@/components/change-password-form";
import { DeleteAccount } from "@/components/delete-account";
import { PasskeySettings, SignOutEverywhereElse } from "@/components/passkey-settings";
import { SsoSettings } from "@/components/sso-settings";
import { ApiKeySettings } from "@/components/api-key-settings";
import { RecoveryEmailSettings } from "@/components/recovery-email-settings";
import { PreferencesForm } from "@/components/preferences-form";
import { SettingsFinder } from "@/components/settings-finder";
import { RestoreBackup } from "@/components/restore-backup";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { mySharedLooks, sharedLooksFor } from "@/lib/shared-looks";

export const dynamic = "force-dynamic";
export const metadata = { title: "Account · MyReads" };

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id: userId } = await signedInUser();

  // Null with server backups off, and then the card is as it always was.
  const serverBackups = serverBackupConfig();
  // Null without single sign-on (OIDC_* settings), and then neither is
  // its section.
  const sso = ssoConfig();
  const asked = await searchParams;

  const [
    user,
    bookCount,
    current,
    prefs,
    savedViews,
    copies,
    pushDevices,
    passkeys,
    identity,
    session,
    apiKeys,
    myShares,
    sharedHere,
  ] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        username: true,
        createdAt: true,
        lastBackupAt: true,
        lastMonthlyEmail: true,
        passwordHash: true,
        recoveryEmail: true,
      },
    }),
    prisma.book.count({ where: { userId } }),
    getCurrentUser(),
    getPreferences(),
    prisma.savedView.findMany({
      where: { userId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    serverBackups ? listServerBackups(serverBackups, userId) : [],
    prisma.pushDevice.findMany({
      where: { userId },
      select: { id: true, label: true, endpoint: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.passkey.findMany({
      where: { userId },
      select: { id: true, name: true, createdAt: true, lastUsedAt: true },
      orderBy: { createdAt: "asc" },
    }),
    sso ? ssoIdentityFor(userId, sso) : null,
    getSession(),
    prisma.apiKey.findMany({
      where: { userId },
      select: { id: true, name: true, start: true, canWrite: true, createdAt: true, lastUsedAt: true },
      orderBy: { createdAt: "asc" },
    }),
    mySharedLooks(userId),
    sharedLooksFor(userId),
  ]);
  if (!user) return null;
  // An account single sign-on made has no password: a sign-in in the last
  // ten minutes stands in for it (lib/password-check.ts).
  const noPassword = hasPassword(user)
    ? null
    : { name: sso?.name ?? "single sign-on", fresh: signedInRecently(session?.signedInAt) };
  // Back from linking: that it worked, or why not.
  const ssoNotice = !sso
    ? null
    : searchParam(asked.linked) === "1"
      ? { text: `Linked. You can now sign in with ${sso.name}.`, error: false }
      : (() => {
          const text = ssoRefusalText(searchParam(asked.sso), sso.name);
          return text ? { text, error: true } : null;
        })();
  // As stored, so the form can tell "never set" from a chosen zone.
  const stored = current?.preferences ?? DEFAULT_PREFERENCES;
  const timeZones = [...new Set(["UTC", ...Intl.supportedValuesOf("timeZone")])];
  const zone = prefs.timeZone || serverTimeZone();
  const now = new Date();

  return (
    <div className="grid grid-cols-1 gap-6" data-settings-root="">
      <div className="grid gap-3 sm:grid-cols-[1fr_minmax(0,22rem)] sm:items-center">
        <h1 className="text-2xl font-semibold tracking-tight">Account</h1>
        <Suspense>
          <SettingsFinder />
        </Suspense>
      </div>

      {/* Keyed on the zone: the first visit fills it in from the
          browser, and the form should show the zone it picked. */}
      <PreferencesForm
        key={stored.timeZone}
        initial={stored}
        serverTimeZone={serverTimeZone()}
        timeZones={timeZones}
        googleAvailable={googleBooksEnabled()}
        savedViews={orderByIds(savedViews, prefs.savedViewOrder)}
        reminders={{
          available: remindersEnabled(),
          devices: pushDevices.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() })),
        }}
        monthlyEmail={{
          available: mailEnabled(),
          lastSent: user.lastMonthlyEmail,
          next: nextMonthlyEmail(user.lastMonthlyEmail, now, zone),
          latest: lastMonth(now, zone),
        }}
        username={user.username}
        sharedLooks={{ mine: myShares, others: sharedHere }}
        account={
          <>
            <Card>
              <CardHeader>
                <CardTitle>{user.username}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  Member since {formatDate(user.createdAt, prefs)} ·{" "}
                  {formatNumber(bookCount, prefs)} book{bookCount === 1 ? "" : "s"} in
                  the library
                </p>
                <p className="mt-2 text-sm" data-setting="Friends and sharing">
                  <Link href="/friends" className="underline underline-offset-4">
                    Friends and sharing
                  </Link>
                  <span className="text-muted-foreground">
                    {" "}· other readers on this server, invite links, and what they can see
                  </span>
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{noPassword ? "Set a password" : "Change password"}</CardTitle>
              </CardHeader>
              <CardContent>
                <ChangePasswordForm noPassword={noPassword} />
              </CardContent>
            </Card>

            <Card id="signing-in" className="scroll-mt-20">
              <CardHeader>
                <CardTitle>Signing in</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-6">
                <section className="grid gap-3" data-setting="Passkeys">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Passkeys</h3>
                  <PasskeySettings
                    prefs={prefs}
                    noPassword={noPassword}
                    passkeys={passkeys.map((p) => ({
                      id: p.id,
                      name: p.name,
                      createdAt: p.createdAt.toISOString(),
                      lastUsedAt: p.lastUsedAt?.toISOString() ?? null,
                    }))}
                  />
                </section>
                {sso && (
                  <section id="single-sign-on" className="grid scroll-mt-20 gap-3" data-setting="Single sign-on">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      Single sign-on
                    </h3>
                    <SsoSettings
                      name={sso.name}
                      identity={
                        identity && {
                          label: identity.label,
                          createdAt: identity.createdAt.toISOString(),
                          lastUsedAt: identity.lastUsedAt?.toISOString() ?? null,
                        }
                      }
                      hasPassword={!noPassword}
                      notice={ssoNotice}
                      prefs={prefs}
                    />
                  </section>
                )}
                {mailEnabled() && (
                  <section className="grid gap-3" data-setting="Password reset by email">
                    <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                      Password reset by email
                    </h3>
                    <RecoveryEmailSettings
                      address={user.recoveryEmail}
                      suggested={prefs.emailAddress}
                      noPassword={noPassword}
                    />
                  </section>
                )}
                <section className="grid gap-3" data-setting="Sign out everywhere else">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Other devices</h3>
                  <SignOutEverywhereElse />
                </section>
              </CardContent>
            </Card>

            <Card id="api-keys" className="scroll-mt-20">
              <CardHeader>
                <CardTitle>API keys</CardTitle>
              </CardHeader>
              <CardContent>
                <ApiKeySettings
                  prefs={prefs}
                  noPassword={noPassword}
                  keys={apiKeys.map((k) => ({
                    id: k.id,
                    name: k.name,
                    start: k.start,
                    canWrite: k.canWrite,
                    createdAt: k.createdAt.toISOString(),
                    lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
                  }))}
                />
              </CardContent>
            </Card>

            {/* scroll-mt clears the sticky top bar for /account#backup, where
                the backup reminder links. */}
            <Card id="backup" className="scroll-mt-20">
              <CardHeader>
                <CardTitle>Backup</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                <p className="text-sm text-muted-foreground">
                  Download your library (books, notes, quotes, shelves, goals — cover
                  images included) as a zip, or restore a backup made by any
                  version of MyReads. Restoring merges: books you already have
                  are skipped.
                </p>
                <p className="text-sm" aria-live="polite">
                  {backupStatusText(user.lastBackupAt, new Date(), prefs)}
                </p>
                <div className="flex flex-wrap items-start gap-2">
                  <BackupDownloadButton lastBackupAt={user.lastBackupAt?.toISOString() ?? null} />
                  <RestoreBackup />
                </div>
                {serverBackups && (
                  <ServerBackupList
                    note={serverBackupNote(serverBackups, new Date(), prefs.timeZone, serverTimeZone())}
                    copies={copies.map((copy) => ({
                      name: copy.name,
                      date: formatDayKey(copy.day, prefs.dateFormat),
                      size: formatFileSize(copy.bytes, prefs),
                    }))}
                    lastBackupAt={user.lastBackupAt?.toISOString() ?? null}
                  />
                )}
                <div
                  data-setting="Goodreads and StoryGraph"
                  className="grid gap-1.5 sm:grid-cols-[14rem_1fr] sm:items-center sm:gap-4"
                >
                  <div>
                    <p className="text-sm font-medium">Goodreads and StoryGraph</p>
                    <p className="text-xs text-muted-foreground">
                      Your books, ratings, reviews and shelves as a CSV file in
                      Goodreads’ layout. StoryGraph imports it too.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button asChild variant="outline" size="sm">
                      {/* A plain link: the file comes from a route, not a page. */}
                      <a href="/api/export/goodreads" download>
                        <FileDown data-slot="icon" />
                        Download CSV
                      </a>
                    </Button>
                    <Button asChild variant="outline" size="sm">
                      <Link href="/books/import">
                        <FileSpreadsheet data-slot="icon" />
                        Import their file
                      </Link>
                    </Button>
                  </div>
                </div>
                <BackupReminderSetting initial={stored.backupReminder} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Delete account</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4">
                <p className="text-sm text-muted-foreground">
                  Deleting your account removes your entire library from this
                  instance — permanently. A backup zip restores into any MyReads
                  instance, so grab one first if there’s any doubt.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="outline">
                    <a href="/api/export">
                      <HardDriveDownload data-slot="icon" />
                      Download backup
                    </a>
                  </Button>
                  <DeleteAccount bookCount={bookCount} noPassword={noPassword} />
                </div>
              </CardContent>
            </Card>
          </>
        }
      />
    </div>
  );
}
