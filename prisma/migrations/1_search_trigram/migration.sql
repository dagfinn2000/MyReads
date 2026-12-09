-- Trigram indexes for the two case-insensitive substring lookups the app
-- makes: library search (`searchText contains …`, LIKE '%term%') and the
-- series lookup (`seriesName equals … mode: insensitive`, ILIKE 'name').
-- No btree can serve those patterns; without these they read every book.
--
-- Part of the 3.0 baseline, kept in a file of its own as it was in 2.x:
-- CREATE EXTENSION needs a privilege a managed Postgres may withhold. If it
-- fails there, this is the only migration that fails, the tables stay
-- made, and both lookups work as before, only without the index. The
-- docker-compose Postgres runs as a superuser and applies it fine.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX "Book_searchText_trgm_idx" ON "Book" USING GIN ("searchText" gin_trgm_ops);

CREATE INDEX "Book_seriesName_trgm_idx" ON "Book" USING GIN ("seriesName" gin_trgm_ops);
