-- A shelf's emoji and colour (lib/shelf-look.ts), on both kinds of shelf.
ALTER TABLE "Shelf" ADD COLUMN "emoji" TEXT, ADD COLUMN "colour" TEXT;
ALTER TABLE "SmartShelf" ADD COLUMN "emoji" TEXT, ADD COLUMN "colour" TEXT;
