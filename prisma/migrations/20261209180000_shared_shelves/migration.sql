-- Shared shelves: who a shelf, hand or smart, is shared with.

-- CreateEnum
CREATE TYPE "ShelfSharing" AS ENUM ('PRIVATE', 'FRIENDS', 'CHOSEN');

-- AlterTable
ALTER TABLE "Shelf" ADD COLUMN "sharing" "ShelfSharing" NOT NULL DEFAULT 'PRIVATE';

-- AlterTable
ALTER TABLE "SmartShelf" ADD COLUMN "sharing" "ShelfSharing" NOT NULL DEFAULT 'PRIVATE';

-- CreateTable
CREATE TABLE "ShelfShare" (
    "id" TEXT NOT NULL,
    "shelfId" TEXT,
    "smartShelfId" TEXT,
    "friendId" TEXT NOT NULL,

    CONSTRAINT "ShelfShare_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShelfShare_friendId_idx" ON "ShelfShare"("friendId");

-- CreateIndex
CREATE UNIQUE INDEX "ShelfShare_shelfId_friendId_key" ON "ShelfShare"("shelfId", "friendId");

-- CreateIndex
CREATE UNIQUE INDEX "ShelfShare_smartShelfId_friendId_key" ON "ShelfShare"("smartShelfId", "friendId");

-- AddForeignKey
ALTER TABLE "ShelfShare" ADD CONSTRAINT "ShelfShare_shelfId_fkey" FOREIGN KEY ("shelfId") REFERENCES "Shelf"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShelfShare" ADD CONSTRAINT "ShelfShare_smartShelfId_fkey" FOREIGN KEY ("smartShelfId") REFERENCES "SmartShelf"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShelfShare" ADD CONSTRAINT "ShelfShare_friendId_fkey" FOREIGN KEY ("friendId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
