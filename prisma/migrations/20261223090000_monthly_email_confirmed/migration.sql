-- The monthly email now goes only to an address its reader confirmed, by a
-- link sent to it (src/lib/monthly-email-confirm.ts). Addresses given
-- before it asked count as confirmed, so nobody's email stops on upgrade.
UPDATE "User"
SET "preferences" = "preferences" || jsonb_build_object('emailConfirmed', "preferences"->>'emailAddress')
WHERE jsonb_typeof("preferences") = 'object'
  AND COALESCE("preferences"->>'emailAddress', '') <> '';
