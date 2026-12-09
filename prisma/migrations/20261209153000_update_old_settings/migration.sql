-- MyReads 3.0 stops reading two kinds of setting that 2.x still
-- understood from older versions, so the saved ones are brought up to
-- date here, once.

-- 1. Themes retired in 2.x (as lookalikes of another, or too busy).
-- 2.x showed the theme that replaced each one; that's now saved instead,
-- as the account's theme and as a part of the app's own theme. Either
-- can be one id ("gruvbox") or an automatic pair ("auto:<light>:<dark>"),
-- so each ':'-separated part is replaced on its own.
CREATE TEMPORARY TABLE retired_theme (old TEXT PRIMARY KEY, new TEXT NOT NULL);
INSERT INTO retired_theme (old, new) VALUES
  ('catppuccin-mocha', 'dracula'),
  ('kanagawa', 'dracula'),
  ('rose-pine', 'synthwave'),
  ('zenburn', 'dark'),
  ('gruvbox', 'dark'),
  ('obsidian', 'high-contrast-dark'),
  ('evergreen', 'everforest'),
  ('catppuccin-latte', 'lilac'),
  ('rose-pine-dawn', 'lilac'),
  ('selenized-light', 'solarized-light'),
  ('everforest-light', 'sage'),
  ('kanagawa-lotus', 'kraft'),
  ('gruvbox-light', 'solarized-light'),
  ('apricot', 'solarized-light'),
  ('sea-glass', 'porcelain'),
  ('contour', 'ink-wash'),
  ('leadlight', 'material-you');

CREATE FUNCTION pg_temp.current_theme(setting TEXT) RETURNS TEXT LANGUAGE sql STABLE AS $$
  SELECT string_agg(coalesce(r.new, part.id), ':' ORDER BY part.n)
  FROM unnest(string_to_array(setting, ':')) WITH ORDINALITY AS part(id, n)
  LEFT JOIN retired_theme r ON r.old = part.id
$$;

UPDATE "User"
SET "theme" = pg_temp.current_theme("theme")
WHERE "theme" <> '' AND "theme" IS DISTINCT FROM pg_temp.current_theme("theme");

UPDATE "User" u
SET "preferences" = jsonb_set(u."preferences", '{partThemes}', fixed.parts)
FROM (
  SELECT "id", jsonb_object_agg(part.key, CASE
           WHEN jsonb_typeof(part.value) = 'string' AND part.value #>> '{}' <> ''
           THEN to_jsonb(pg_temp.current_theme(part.value #>> '{}'))
           ELSE part.value
         END) AS parts
  FROM "User", jsonb_each("preferences" -> 'partThemes') AS part
  WHERE jsonb_typeof("preferences" -> 'partThemes') = 'object'
  GROUP BY "id"
) fixed
WHERE u."id" = fixed."id" AND u."preferences" -> 'partThemes' IS DISTINCT FROM fixed.parts;

DROP FUNCTION pg_temp.current_theme(TEXT);
DROP TABLE retired_theme;

-- 2. Importing a book's subjects as tags. Before it had three choices it
-- was on or off (importTags); an account that turned it off keeps it off.
UPDATE "User"
SET "preferences" = jsonb_set("preferences" - 'importTags', '{importTagsMode}', '"off"')
WHERE jsonb_typeof("preferences") = 'object'
  AND "preferences" -> 'importTags' = 'false'
  AND NOT "preferences" ? 'importTagsMode';

UPDATE "User"
SET "preferences" = "preferences" - 'importTags'
WHERE jsonb_typeof("preferences") = 'object' AND "preferences" ? 'importTags';
