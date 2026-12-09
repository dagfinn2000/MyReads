-- MyReads 3.0 baseline: the database as the 38 migrations of MyReads 2.x
-- (20260712000000_init to 20261123150000_monthly_email) left it, in one
-- file. Generated with `prisma migrate diff --from-empty --to-migrations`
-- against those migrations, so a new database made from this file and one
-- brought up to date by 2.5 have the same tables, columns (in the same
-- order), indexes and keys.
--
-- A database that already ran those 38 migrations never runs this file:
-- scripts/upgrade-database.mjs records it as applied instead (and refuses
-- a database that stopped short of 2.5). See docs/UPGRADING.md.
--
-- Change nothing here. A change to the database goes in a new migration
-- folder after this one; editing this file would leave new and upgraded
-- databases different.

-- CreateEnum
CREATE TYPE "BookFormat" AS ENUM ('PHYSICAL', 'EBOOK', 'AUDIOBOOK');

-- CreateEnum
CREATE TYPE "BookOwnership" AS ENUM ('OWNED', 'WISHLIST', 'BORROWED', 'GIVEN_AWAY');

-- CreateEnum
CREATE TYPE "GoalSpan" AS ENUM ('YEAR', 'MONTH');

-- CreateEnum
CREATE TYPE "GoalUnit" AS ENUM ('BOOKS', 'PAGES', 'DAYS');

-- CreateEnum
CREATE TYPE "ReadingStatus" AS ENUM ('WANT_TO_READ', 'READING', 'READ', 'DNF');

-- CreateTable
CREATE TABLE "Book" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "authors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isbn" TEXT,
    "description" TEXT,
    "coverUrl" TEXT,
    "pageCount" INTEGER,
    "publishedDate" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "format" "BookFormat" NOT NULL DEFAULT 'PHYSICAL',
    "openLibraryId" TEXT,
    "status" "ReadingStatus" NOT NULL DEFAULT 'WANT_TO_READ',
    "rating" INTEGER,
    "review" TEXT,
    "dateStarted" TIMESTAMP(3),
    "dateFinished" TIMESTAMP(3),
    "timesRead" INTEGER NOT NULL DEFAULT 0,
    "searchText" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "seriesName" TEXT,
    "seriesNumber" DOUBLE PRECISION,
    "currentPage" INTEGER,
    "ownership" "BookOwnership" NOT NULL DEFAULT 'OWNED',
    "lengthMinutes" INTEGER,
    "reviewSearchText" TEXT NOT NULL DEFAULT '',
    "upNextRank" INTEGER,
    "statusKey" TEXT,
    "fieldSearchText" TEXT NOT NULL DEFAULT '',
    "fields" JSONB,
    "plotRating" INTEGER,
    "charactersRating" INTEGER,
    "writingRating" INTEGER,
    "moods" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "finishBy" TIMESTAMP(3),
    "borrowedFrom" TEXT,
    "stopReason" TEXT,
    "stickers" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "Book_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookNote" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "page" INTEGER,
    "chapter" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BookNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Challenge" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "target" INTEGER NOT NULL,
    "query" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Challenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CoverColour" (
    "file" TEXT NOT NULL,
    "colour" TEXT NOT NULL,

    CONSTRAINT "CoverColour_pkey" PRIMARY KEY ("file")
);

-- CreateTable
CREATE TABLE "DeletedBook" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "authors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "coverUrl" TEXT,
    "data" JSONB NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeletedBook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Loan" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "borrower" TEXT NOT NULL,
    "lentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "returnedAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dueAt" TIMESTAMP(3),

    CONSTRAINT "Loan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetadataCache" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetadataCache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Passkey" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "publicKey" BYTEA NOT NULL,
    "algorithm" INTEGER NOT NULL,
    "signCount" BIGINT NOT NULL DEFAULT 0,
    "transports" TEXT[],
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "Passkey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgressEntry" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "page" INTEGER NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "minutes" INTEGER,
    "clientId" TEXT,

    CONSTRAINT "ProgressEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quote" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "page" INTEGER,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "chapter" TEXT,

    CONSTRAINT "Quote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Read" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "dateStarted" TIMESTAMP(3),
    "dateFinished" TIMESTAMP(3),
    "rating" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,

    CONSTRAINT "Read_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReadingGoal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "target" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "unit" "GoalUnit" NOT NULL DEFAULT 'BOOKS',
    "countRereads" BOOLEAN NOT NULL DEFAULT true,
    "span" "GoalSpan" NOT NULL DEFAULT 'YEAR',

    CONSTRAINT "ReadingGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedView" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedView_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServerSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,

    CONSTRAINT "ServerSetting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "Shelf" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Shelf_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SmartShelf" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rules" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SmartShelf_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "theme" TEXT,
    "libraryView" JSONB,
    "tokenVersion" INTEGER NOT NULL DEFAULT 0,
    "preferences" JSONB,
    "lastBackupAt" TIMESTAMP(3),
    "lastReminderDay" TEXT,
    "lastMonthlyEmail" TEXT,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_BookToShelf" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,

    CONSTRAINT "_BookToShelf_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE INDEX "Book_moods_idx" ON "Book" USING GIN ("moods" array_ops);

-- CreateIndex
CREATE INDEX "Book_tags_idx" ON "Book" USING GIN ("tags" array_ops);

-- CreateIndex
CREATE INDEX "Book_userId_createdAt_idx" ON "Book"("userId" ASC, "createdAt" ASC);

-- CreateIndex
CREATE INDEX "Book_userId_dateFinished_idx" ON "Book"("userId" ASC, "dateFinished" ASC);

-- CreateIndex
CREATE INDEX "Book_userId_isbn_idx" ON "Book"("userId" ASC, "isbn" ASC);

-- CreateIndex
CREATE INDEX "Book_userId_status_idx" ON "Book"("userId" ASC, "status" ASC);

-- CreateIndex
CREATE INDEX "BookNote_bookId_idx" ON "BookNote"("bookId" ASC);

-- CreateIndex
CREATE INDEX "Challenge_userId_year_idx" ON "Challenge"("userId" ASC, "year" ASC);

-- CreateIndex
CREATE INDEX "DeletedBook_userId_deletedAt_idx" ON "DeletedBook"("userId" ASC, "deletedAt" ASC);

-- CreateIndex
CREATE INDEX "Loan_bookId_lentAt_idx" ON "Loan"("bookId" ASC, "lentAt" ASC);

-- CreateIndex
CREATE INDEX "Loan_bookId_returnedAt_idx" ON "Loan"("bookId" ASC, "returnedAt" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "MetadataCache_source_query_key" ON "MetadataCache"("source" ASC, "query" ASC);

-- CreateIndex
CREATE INDEX "Passkey_userId_idx" ON "Passkey"("userId" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "ProgressEntry_bookId_clientId_key" ON "ProgressEntry"("bookId" ASC, "clientId" ASC);

-- CreateIndex
CREATE INDEX "ProgressEntry_bookId_date_idx" ON "ProgressEntry"("bookId" ASC, "date" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "PushDevice_endpoint_key" ON "PushDevice"("endpoint" ASC);

-- CreateIndex
CREATE INDEX "PushDevice_userId_idx" ON "PushDevice"("userId" ASC);

-- CreateIndex
CREATE INDEX "Quote_bookId_createdAt_idx" ON "Quote"("bookId" ASC, "createdAt" ASC);

-- CreateIndex
CREATE INDEX "Quote_bookId_idx" ON "Quote"("bookId" ASC);

-- CreateIndex
CREATE INDEX "Read_bookId_dateFinished_idx" ON "Read"("bookId" ASC, "dateFinished" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "ReadingGoal_userId_year_span_key" ON "ReadingGoal"("userId" ASC, "year" ASC, "span" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "SavedView_userId_name_key" ON "SavedView"("userId" ASC, "name" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "Shelf_userId_name_key" ON "Shelf"("userId" ASC, "name" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "SmartShelf_userId_name_key" ON "SmartShelf"("userId" ASC, "name" ASC);

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username" ASC);

-- CreateIndex
CREATE INDEX "_BookToShelf_B_index" ON "_BookToShelf"("B" ASC);

-- AddForeignKey
ALTER TABLE "Book" ADD CONSTRAINT "Book_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookNote" ADD CONSTRAINT "BookNote_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Challenge" ADD CONSTRAINT "Challenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeletedBook" ADD CONSTRAINT "DeletedBook_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Passkey" ADD CONSTRAINT "Passkey_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgressEntry" ADD CONSTRAINT "ProgressEntry_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushDevice" ADD CONSTRAINT "PushDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quote" ADD CONSTRAINT "Quote_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Read" ADD CONSTRAINT "Read_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingGoal" ADD CONSTRAINT "ReadingGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedView" ADD CONSTRAINT "SavedView_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Shelf" ADD CONSTRAINT "Shelf_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SmartShelf" ADD CONSTRAINT "SmartShelf_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_BookToShelf" ADD CONSTRAINT "_BookToShelf_A_fkey" FOREIGN KEY ("A") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_BookToShelf" ADD CONSTRAINT "_BookToShelf_B_fkey" FOREIGN KEY ("B") REFERENCES "Shelf"("id") ON DELETE CASCADE ON UPDATE CASCADE;

