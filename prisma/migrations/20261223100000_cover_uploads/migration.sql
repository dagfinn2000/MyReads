-- Who uploaded each photo in the cover cache (security report L6, L16).
CREATE TABLE "CoverUpload" (
    "filename" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CoverUpload_pkey" PRIMARY KEY ("filename","userId")
);

CREATE INDEX "CoverUpload_userId_idx" ON "CoverUpload"("userId");

ALTER TABLE "CoverUpload" ADD CONSTRAINT "CoverUpload_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Photos uploaded before this was kept belong to every reader who names
-- one now, on a book, in Recently deleted or behind their pages: who
-- uploaded it wasn't written down, and a friend's copy of a book shared
-- the file. So whoever was shown a photo until now still is; from now on
-- only an upload, or a copy of the photo made for a friend's copy, adds one.
INSERT INTO "CoverUpload" ("filename", "userId", "createdAt")
SELECT "filename", "userId", min("at")
FROM (
    SELECT substring("coverUrl" FROM '^/api/covers/(upload-[A-Za-z0-9._-]+)') AS "filename", "userId", "createdAt" AS "at"
    FROM "Book"
    UNION ALL
    SELECT substring("coverUrl" FROM '^/api/covers/(upload-[A-Za-z0-9._-]+)'), "userId", "deletedAt"
    FROM "DeletedBook"
    UNION ALL
    SELECT substring("preferences"->'wallpaper'->>'url' FROM '^/api/covers/(upload-[A-Za-z0-9._-]+)'), "id", "createdAt"
    FROM "User"
) AS "named"
WHERE "filename" IS NOT NULL
GROUP BY "filename", "userId";
