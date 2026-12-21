import type { Prisma } from "@prisma/client";

/**
 * What goes across when a friend's book becomes one in the reader's own
 * library (taken from a friend's page, or lent): its catalogue details,
 * never the friend's reading, rating, notes or shelves.
 */
export const CATALOGUE_SELECT = {
  title: true,
  authors: true,
  isbn: true,
  description: true,
  coverUrl: true,
  pageCount: true,
  lengthMinutes: true,
  publishedDate: true,
  seriesName: true,
  seriesNumber: true,
  openLibraryId: true,
  format: true,
  language: true,
  translatedFrom: true,
  translators: true,
  narrators: true,
} as const;

/** A book's catalogue details, as CATALOGUE_SELECT reads them. */
export type CatalogueBook = Prisma.BookGetPayload<{ select: typeof CATALOGUE_SELECT }>;
