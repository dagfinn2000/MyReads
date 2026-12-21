import { z } from "zod";
import { BookFormat, BookOwnership, ReadingStatus } from "@/lib/enums";
import { normalizeIsbn } from "@/lib/isbn";
import { CHAPTER_MAX, tidyChapter } from "@/lib/book-notes";
import { parseStopReason } from "@/lib/stop-reasons";
import { DAY_MS } from "@/lib/dates";
import { passwordProblem } from "@/lib/password-rules";
import { LANGUAGE_MAX, peopleList } from "@/lib/languages";
import { RECOMMENDER_MAX } from "@/lib/recommended";
import { CHARACTER_NAME_MAX, CHARACTER_NOTE_MAX } from "@/lib/whos-who";
import { MEANING_MAX, WORD_MAX } from "@/lib/words";

/**
 * What a stored cover URL may be: a cover kept on this server
 * ("/api/covers/<file>") or an http(s) URL. Not `javascript:` or `data:`,
 * and not a protocol-relative `//host/x` or `/\host/x`, which start with
 * "/" but point off-site. Not any other address of the app's own either:
 * the reader's browser asks for a cover with their session, and a friend
 * sees the covers of the books they share, so a cover of /api/export
 * would have a friend's browser build their whole backup. Shared by the
 * book form, the shelf scan and the backup import.
 */
export function isAllowedCoverUrl(s: string): boolean {
  return s === "" || /^\/api\/covers\/[^/\\]+$/.test(s) || /^https?:\/\//i.test(s);
}

/** bcrypt reads only a password's first 72 bytes and ignores the rest. */
export const PASSWORD_MAX_BYTES = 72;

/** A password's length as bcrypt counts it: UTF-8 bytes, so "æ", "ø" and
 *  "å" take two and most emoji four. */
export function passwordBytes(password: string): number {
  return new TextEncoder().encode(password).length;
}

/** Shared by registration and the change-password form: at least 15
 *  characters and not a common or easily guessed one (lib/password-rules.ts),
 *  which also checks it against the username where that's known. */
export const passwordSchema = z
  .string()
  // bcrypt only uses the first 72 bytes; reject rather than silently
  // truncate. Counted in bytes, not characters: 40 "ø"s are 80 bytes, and
  // bcrypt would treat any password starting with the same 36 as this one.
  .max(PASSWORD_MAX_BYTES, "Password must be at most 72 characters")
  .refine(
    (p) => passwordBytes(p) <= PASSWORD_MAX_BYTES,
    "Password must be at most 72 characters (æ, ø and å count as two, emoji as four)",
  )
  .superRefine((p, ctx) => {
    const problem = passwordProblem(p);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  });

export const registerSchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(3, "Username must be at least 3 characters")
      .max(32, "Username must be at most 32 characters")
      .regex(
        /^[a-zA-Z0-9._-]+$/,
        "Username may only contain letters, numbers, and . _ -",
      ),
    password: passwordSchema,
  })
  .superRefine(({ username, password }, ctx) => {
    // Only what the username adds: the password's own problems are
    // reported once, above.
    const problem = passwordProblem(password) ? null : passwordProblem(password, username);
    if (problem) ctx.addIssue({ code: "custom", path: ["password"], message: problem });
  });

/** Account page: change password. The current password re-proves identity —
 *  a stolen session cookie alone must not be enough to take the account. */
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: passwordSchema,
});

/** Shared shape for creating and editing books. Forms submit strings; this
 *  schema does the coercion so server actions can pass FormData through.
 *  Length limits the form doesn't enforce itself (here and on the review)
 *  name the field, so the message says what to shorten. */
export const bookSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Title is required")
    .max(500, "Title must be at most 500 characters"),
  /** Comma-separated in the form; stored as an array. */
  authors: z
    .string()
    .transform((s) =>
      s
        .split(",")
        .map((a) => a.trim())
        .filter(Boolean),
    ),
  /** Kept as normalizeIsbn writes it (no spaces or hyphens, a capital X),
   *  the form every ISBN lookup compares with. */
  isbn: z
    .string()
    .trim()
    .max(20, "ISBN must be at most 20 characters")
    .transform((s) => normalizeIsbn(s) || null)
    .nullable()
    .optional(),
  description: z
    .string()
    .trim()
    .max(10000, "Description must be at most 10,000 characters")
    .transform((s) => s || null)
    .nullable()
    .optional(),
  /**
   * Either a local cache path ("/api/covers/…") or a remote image URL the
   * user pasted. Bounded like every other free-text field — this was the one
   * that had no `.max()`, while the import schema capped the same field at
   * 2000 — and restricted to http(s) so a `javascript:` or `data:` value
   * can't be stored and later rendered into an attribute.
   */
  coverUrl: z
    .string()
    .trim()
    .max(2000, "Cover URL must be at most 2000 characters")
    .refine(isAllowedCoverUrl, "Cover URL must be an http(s) URL")
    .transform((s) => s || null)
    .nullable()
    .optional(),
  /** Blank is "not known". A number out of range is reported, like the
   *  audiobook's length below: it used to be dropped without a word, so
   *  saving a typo emptied the field. */
  pageCount: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.coerce
      .number("Pages must be a number")
      .int("Pages must be a whole number")
      .min(1, "Pages must be at least 1")
      .max(100000, "Pages must be at most 100,000")
      .nullable()
      .optional(),
  ),
  /** An audiobook's running time in whole minutes (the form's hours and
   *  minutes, added up). Blank is "not known". Same bounds as the backup
   *  import, and a bad value is reported rather than quietly dropped. */
  lengthMinutes: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.coerce
      .number()
      .int("Length must be whole minutes")
      .min(1, "Length must be at least 1 minute")
      .max(60000, "Length must be at most 1,000 hours")
      .nullable()
      .optional(),
  ),
  publishedDate: z
    .string()
    .trim()
    .max(20, "Published date must be at most 20 characters")
    .transform((s) => s || null)
    .nullable()
    .optional(),
  tags: z
    .string()
    .transform((s) => [
      // Deduped: metadata subjects often differ only in case ("Fiction",
      // "fiction"), which collide after lowercasing — and duplicate tags
      // break React keys wherever tags render.
      ...new Set(
        s
          .split(",")
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
      ),
    ])
    // The limit bulk edit and a backup's restore hold tags to. A longer one
    // saved here couldn't be filtered on or removed in bulk, and a restore
    // lost it.
    .refine((tags) => tags.every((t) => t.length <= 50), "Tags can be at most 50 characters."),
  /** The language it's read in, as typed; tidied (lib/languages.ts
   *  tidyLanguage) by the action, which knows the reader's spellings. Left
   *  out, as by a form without the box, it stays as it was. */
  language: languageField("Language"),
  /** The language a translation was written in, likewise. */
  translatedFrom: languageField("Translated from"),
  /** Comma-separated names; left out, they stay as they were. */
  translators: peopleField(),
  narrators: peopleField(),
  seriesName: z
    .string()
    .trim()
    .max(200, "Series name must be at most 200 characters")
    .transform((s) => s || null)
    .nullable()
    .optional(),
  /** Position in a series; float so novellas can slot in at 1.5. A blank
   *  field is no number, not #0: `z.coerce` alone turns "" into 0, and 0 is
   *  a real position (prequels are often numbered 0). */
  seriesNumber: z.preprocess(
    (v) => (typeof v === "string" && v.trim() === "" ? null : v),
    z.coerce.number().min(0).max(10000).nullable().optional().catch(null),
  ),
  format: z.enum(BookFormat),
  /** Defaults to OWNED so a form that omits the field (or sends something
   *  unexpected) still saves as an ordinary book on your shelf. */
  ownership: z.enum(BookOwnership).catch(BookOwnership.OWNED),
  /** Who a borrowed copy is from. The form has the box only while the
   *  ownership is Borrowed: left out, it stays as it was. Blank clears it. */
  borrowedFrom: z
    .string()
    .trim()
    .max(200, "Keep who it’s borrowed from to 200 characters or fewer")
    .transform((s) => s || null)
    .nullable()
    .optional(),
  /** The day to finish it by, from the box the form has for a borrowed
   *  copy. Left out, it stays as it was; blank clears it. */
  finishBy: finishByField(),
  /** Who recommended it (lib/recommended.ts). Left out, it stays as it
   *  was; blank clears it. */
  recommendedBy: z
    .string()
    .trim()
    .max(RECOMMENDER_MAX, `Keep who recommended it to ${RECOMMENDER_MAX} characters or fewer`)
    .transform((s) => s || null)
    .nullable()
    .optional(),
  openLibraryId: z
    .string()
    .trim()
    .transform((s) => s || null)
    .nullable()
    .optional(),
});

/** A language box: left out = unchanged (undefined), blank = none. */
function languageField(label: string) {
  return z
    .string()
    .max(LANGUAGE_MAX * 2)
    .optional()
    .catch(undefined)
    .transform((v) => (v === undefined ? undefined : v.trim() ? v : null))
    .refine((v) => !v || v.trim().length <= LANGUAGE_MAX, `${label} must be at most ${LANGUAGE_MAX} characters`);
}

/** Translators or narrators, comma-separated: left out = unchanged. */
function peopleField() {
  return z
    .string()
    .max(4000)
    .optional()
    .catch(undefined)
    .transform((v) => (v === undefined ? undefined : peopleList(v)));
}

/** A finish-by day (lib/finish-by.ts): left out = unchanged (undefined),
 *  blank or unreadable = none (null), else the day. Any day will do, past
 *  ones too: a book club that has already met is still worth knowing. */
function finishByField() {
  return z
    .string()
    .max(40)
    .optional()
    .catch(undefined)
    .transform((v) => (v === undefined ? undefined : parseDateOrNull(v)));
}

/** "" → null, unparseable → null, otherwise a valid Date. */
function parseDateOrNull(s: string): Date | null {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Started/finished dates must make sense together: no finishing before you
 * started (it shows up as a negative "fastest read"), and nothing in the
 * future. "Future" allows a day's slack, because the form sends a calendar
 * date read as midnight UTC, which is already tomorrow east of UTC.
 */
function checkReadDates(
  d: { dateStarted?: Date | null; dateFinished?: Date | null },
  ctx: z.RefinementCtx,
) {
  const latest = Date.now() + 86_400_000;
  if (d.dateStarted && d.dateStarted.getTime() > latest) {
    ctx.addIssue({ code: "custom", path: ["dateStarted"], message: "Start date is in the future" });
  }
  if (d.dateFinished && d.dateFinished.getTime() > latest) {
    ctx.addIssue({ code: "custom", path: ["dateFinished"], message: "Finish date is in the future" });
  }
  if (d.dateStarted && d.dateFinished && d.dateFinished < d.dateStarted) {
    ctx.addIssue({
      code: "custom",
      path: ["dateFinished"],
      message: "Finish date is before the start date",
    });
  }
}

/** The plot, characters or writing rating (lib/rating-breakdown.ts), 1–10
 *  half-star units. Left out of the form, as when the breakdown is switched
 *  off, it stays as it is (undefined); empty or 0 clears it (0). */
const aspectRating = z
  .preprocess(
    (v) => (v === undefined ? undefined : v === "" ? 0 : Number(v)),
    z.number().int().min(0).max(10).optional(),
  )
  .catch(undefined);

/** Personal reading data, editable from the book detail page. */
export const readingSchema = z.object({
  status: z.enum(ReadingStatus),
  /** 1–10 half-star units; empty string/0 clears the rating. */
  rating: z.coerce.number().int().min(0).max(10).nullable().optional().catch(null),
  plotRating: aspectRating,
  charactersRating: aspectRating,
  writingRating: aspectRating,
  review: z
    .string()
    .trim()
    .max(20000, "Review must be at most 20,000 characters")
    .transform((s) => s || null)
    .nullable()
    .optional(),
  dateStarted: z
    .string()
    .transform(parseDateOrNull)
    .nullable()
    .optional(),
  dateFinished: z
    .string()
    .transform(parseDateOrNull)
    .nullable()
    .optional(),
  /** Reading progress; empty string/0 clears it. */
  currentPage: z.coerce
    .number()
    .int()
    .min(0)
    .max(100000)
    .nullable()
    .optional()
    .catch(null),
  /** The day to finish by, while the book is to read or being read; the
   *  card has no box otherwise, and finishing or stopping clears it. */
  finishBy: finishByField(),
  /** Why it was put down, from the menu the card has while the book is Did
   *  Not Finish: a reason's key, or "none". Left out, it stays as it was. */
  stopReason: z
    .string()
    .max(40)
    .optional()
    .catch(undefined)
    .transform((v) => (v === undefined ? undefined : parseStopReason(v))),
  /** The "Don't remember" box next to the finish date: a ticked checkbox
   *  sends "on", an unticked one sends nothing. */
  finishedUnknown: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
}).superRefine(checkReadDates);

/** A past read of a book (the read-history card). Everything is optional:
 *  "I know I read this in 2019" and a fully undated "read it before" are
 *  both valid entries. */
export const pastReadSchema = z.object({
  dateStarted: z
    .string()
    .transform(parseDateOrNull)
    .nullable()
    .optional(),
  dateFinished: z
    .string()
    .transform(parseDateOrNull)
    .nullable()
    .optional(),
  /** 1–10 half-star units; empty string/0 means "unrated that time". */
  rating: z.coerce.number().int().min(0).max(10).nullable().optional().catch(null),
  /** "Read it aloud to the kids"; empty clears it. Same limit as restore. */
  note: z
    .string()
    .trim()
    .max(2000, "Keep the note to 2000 characters or fewer.")
    .transform((s) => s || null)
    .nullable()
    .optional(),
}).superRefine(checkReadDates);

/** Page reference on a quote or a note; empty string/0 means "no page". */
const entryPage = z.coerce.number().int().min(0).max(100000).nullable().optional().catch(null);

/** The chapter a quote or a note is from, as typed; empty means none. */
const chapterTooLong = `Keep the chapter to ${CHAPTER_MAX} characters or fewer.`;
const entryChapter = z
  .string()
  .max(2000, chapterTooLong)
  .transform((s) => tidyChapter(s))
  .refine((s) => s === null || s.length <= CHAPTER_MAX, chapterTooLong)
  .nullable()
  .optional();

/** A quote/highlight from the book detail page. Forms submit strings. */
export const quoteSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Quote text is required")
    .max(5000, "Quote must be at most 5000 characters"),
  page: entryPage,
  chapter: entryChapter,
  note: z
    .string()
    .trim()
    .max(2000)
    .transform((s) => s || null)
    .nullable()
    .optional(),
});

/** A note of the reader's own on a book, from its Notes & quotes card. */
export const noteSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Write the note first.")
    .max(5000, "Keep the note to 5000 characters or fewer."),
  page: entryPage,
  chapter: entryChapter,
});

/** Someone on a book's Who's who card (lib/whos-who.ts). */
export const characterSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give them a name first.")
    .max(CHARACTER_NAME_MAX, `Keep the name to ${CHARACTER_NAME_MAX} characters or fewer.`),
  note: z
    .string()
    .trim()
    .max(CHARACTER_NOTE_MAX, `Keep who they are to ${CHARACTER_NOTE_MAX} characters or fewer.`)
    .transform((s) => s || null)
    .nullable()
    .optional(),
  page: entryPage,
});

/** A word saved from a book (lib/words.ts). */
export const wordSchema = z.object({
  word: z
    .string()
    .trim()
    .min(1, "Write the word first.")
    .max(WORD_MAX, `Keep the word to ${WORD_MAX} characters or fewer.`),
  meaning: z
    .string()
    .trim()
    .max(MEANING_MAX, `Keep the meaning to ${MEANING_MAX} characters or fewer.`)
    .transform((s) => s || null)
    .nullable()
    .optional(),
  page: entryPage,
});

/** Highlights from a Kindle's My Clippings.txt, one book's worth (or part
 *  of one) per call, as the quotes page's import sends them. */
export const kindleQuotesSchema = z
  .array(
    z.object({
      // A single highlight over 5,000 characters (a long passage from a
      // sideloaded PDF, say) is truncated rather than rejected, so it never
      // fails the whole book's import.
      text: z
        .string()
        .trim()
        .min(1)
        .transform((s) => (s.length > 5000 ? s.slice(0, 5000) : s)),
      page: z.number().int().min(1).max(100000).nullable().catch(null),
      note: z.string().trim().max(2000).nullable().catch(null).transform((s) => s || null),
      /** When it was highlighted; anything unreadable dates from the import. */
      addedAt: z.iso.datetime().nullable().catch(null),
    }),
  )
  .min(1)
  .max(500);

/** Lending a copy out. Only the borrower is required — "I lent it to Kari"
 *  is a complete thought, and the date defaults to today. */
export const loanSchema = z.object({
  borrower: z
    .string()
    .trim()
    .min(1, "Who has it?")
    .max(100, "Name must be at most 100 characters"),
  lentAt: z
    .string()
    .transform(parseDateOrNull)
    .nullable()
    .optional(),
  /** When it's due back; empty = no date agreed. */
  dueAt: z
    .string()
    .transform(parseDateOrNull)
    .nullable()
    .optional(),
  note: z
    .string()
    .trim()
    .max(500)
    .transform((s) => s || null)
    .nullable()
    .optional(),
}).superRefine((d, ctx) => {
  // A day's slack, as for the read dates: a date field's day is midnight
  // UTC, which is already tomorrow east of UTC.
  if (d.lentAt && d.lentAt.getTime() > Date.now() + DAY_MS) {
    ctx.addIssue({ code: "custom", path: ["lentAt"], message: "You can’t have lent it on a day still to come." });
  }
  // Same calendar-day comparison as the read dates: both are midnight UTC.
  if (d.dueAt && d.lentAt && d.dueAt < d.lentAt) {
    ctx.addIssue({ code: "custom", path: ["dueAt"], message: "It can’t be due back before you lent it." });
  }
});

/** A new due date for an open loan: a date field's "2026-11-30", or "" to
 *  clear it. */
export const loanDueSchema = z.union([
  z.literal("").transform(() => null),
  z.iso.date().transform((s) => new Date(s)),
]);

export const shelfNameSchema = z
  .string()
  .trim()
  .min(1, "Shelf name is required")
  .max(50, "Shelf name must be at most 50 characters");
