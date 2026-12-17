-- Sign out ends the session on the server too: each sign-in gets an id of
-- its own, and the ids of sessions signed out of are kept until their
-- cookies would have expired (src/lib/session-ids.ts).

-- CreateTable
CREATE TABLE "SignedOutSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SignedOutSession_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SignedOutSession_userId_idx" ON "SignedOutSession"("userId");

-- CreateIndex
CREATE INDEX "SignedOutSession_expiresAt_idx" ON "SignedOutSession"("expiresAt");

-- AddForeignKey
ALTER TABLE "SignedOutSession" ADD CONSTRAINT "SignedOutSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
