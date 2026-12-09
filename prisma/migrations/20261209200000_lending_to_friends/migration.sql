-- Lending between friends: a loan can name a friend on this server and the
-- copy that appeared in their library, and friends can ask to borrow.

-- AlterTable
ALTER TABLE "Loan" ADD COLUMN "borrowerBookId" TEXT,
ADD COLUMN "borrowerId" TEXT;

-- CreateTable
CREATE TABLE "BorrowRequest" (
    "id" TEXT NOT NULL,
    "bookId" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BorrowRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BorrowRequest_requesterId_idx" ON "BorrowRequest"("requesterId");

-- CreateIndex
CREATE UNIQUE INDEX "BorrowRequest_bookId_requesterId_key" ON "BorrowRequest"("bookId", "requesterId");

-- CreateIndex
CREATE UNIQUE INDEX "Loan_borrowerBookId_key" ON "Loan"("borrowerBookId");

-- CreateIndex
CREATE INDEX "Loan_borrowerId_returnedAt_idx" ON "Loan"("borrowerId", "returnedAt");

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_borrowerId_fkey" FOREIGN KEY ("borrowerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Loan" ADD CONSTRAINT "Loan_borrowerBookId_fkey" FOREIGN KEY ("borrowerBookId") REFERENCES "Book"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BorrowRequest" ADD CONSTRAINT "BorrowRequest_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BorrowRequest" ADD CONSTRAINT "BorrowRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
