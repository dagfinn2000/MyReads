-- The language a book is read in, the one it was translated from, and who
-- translated or narrates it (lib/languages.ts).
ALTER TABLE "Book" ADD COLUMN "language" TEXT,
ADD COLUMN "translatedFrom" TEXT,
ADD COLUMN "translators" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "narrators" TEXT[] DEFAULT ARRAY[]::TEXT[];
