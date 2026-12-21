import { prisma } from "@/lib/prisma";
import { tidyLanguage } from "@/lib/languages";

/**
 * Every language the reader's books name, read in or translated from, A to
 * Z: what the form suggests and what a newly typed language is matched
 * against, so it's spelt the way the reader already spells it.
 */
export async function knownLanguages(userId: string): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ name: string }[]>`
    SELECT DISTINCT name FROM (
      SELECT "language" AS name FROM "Book" WHERE "userId" = ${userId} AND "language" IS NOT NULL
      UNION
      SELECT "translatedFrom" FROM "Book" WHERE "userId" = ${userId} AND "translatedFrom" IS NOT NULL
    ) l`;
  return rows.map((r) => r.name).sort((a, b) => a.localeCompare(b, "en"));
}

/** What a form's language boxes come to (bookSchema's `language`,
 *  `translatedFrom`, `translators` and `narrators`): undefined where a box
 *  wasn't sent, so it stays as it was. */
export interface LanguageInput {
  language?: string | null;
  translatedFrom?: string | null;
  translators?: string[];
  narrators?: string[];
}

/**
 * The columns to write for a form's language boxes, each language spelt as
 * the reader spells it already. A book "translated from" the language it's
 * read in isn't a translation, so that is dropped. Only the boxes that were
 * sent are written.
 */
export async function languageColumns(
  userId: string,
  input: LanguageInput,
): Promise<{ language?: string | null; translatedFrom?: string | null; translators?: string[]; narrators?: string[] }> {
  const typed = input.language !== undefined || input.translatedFrom !== undefined;
  const known = typed && (input.language || input.translatedFrom) ? await knownLanguages(userId) : [];
  const language = input.language === undefined ? undefined : tidyLanguage(input.language, known);
  let translatedFrom = input.translatedFrom === undefined ? undefined : tidyLanguage(input.translatedFrom, known);
  if (translatedFrom && language && translatedFrom === language) translatedFrom = null;
  return {
    ...(language !== undefined && { language }),
    ...(translatedFrom !== undefined && { translatedFrom }),
    ...(input.translators !== undefined && { translators: input.translators }),
    ...(input.narrators !== undefined && { narrators: input.narrators }),
  };
}
