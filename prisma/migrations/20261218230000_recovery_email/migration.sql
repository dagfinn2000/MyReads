-- Forgotten passwords by email: the confirmed address reset links go to,
-- and the site it was confirmed from (lib/password-reset.ts).
ALTER TABLE "User" ADD COLUMN "recoveryEmail" TEXT;
ALTER TABLE "User" ADD COLUMN "recoverySite" TEXT;
