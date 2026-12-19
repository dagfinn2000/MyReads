-- Looks shared with friends or everyone on the server (lib/shared-looks.ts).
CREATE TYPE "LookAudience" AS ENUM ('FRIENDS', 'EVERYONE');

CREATE TABLE "SharedLook" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "lookId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "look" JSONB NOT NULL,
    "audience" "LookAudience" NOT NULL,
    "copies" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SharedLook_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SharedLook_userId_lookId_key" ON "SharedLook"("userId", "lookId");
CREATE INDEX "SharedLook_audience_updatedAt_idx" ON "SharedLook"("audience", "updatedAt");

ALTER TABLE "SharedLook" ADD CONSTRAINT "SharedLook_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
