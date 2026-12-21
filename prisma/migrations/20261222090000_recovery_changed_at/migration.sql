-- When the password-reset address last changed, so links emailed before
-- then stop working (lib/password-reset.ts).
ALTER TABLE "User" ADD COLUMN "recoveryChangedAt" TIMESTAMP(3);
