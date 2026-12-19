-- A view and theme of their own for status tabs and shelves (lib/shelf-views.ts).
ALTER TABLE "User" ADD COLUMN "shelfViews" JSONB;
