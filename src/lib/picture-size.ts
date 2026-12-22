/**
 * The most pixels a picture the server reads may have: 32 megapixels, room
 * for a photo from any phone's usual camera (an iPhone's default is 24) and
 * more than any cover needs. Turning a picture into a thumbnail, a colour
 * or a palette costs time in proportion to its pixels, and a picture's
 * pixels have little to do with its bytes: a 16,000 × 16,000 PNG of one
 * colour is under a megabyte and took half a second of the server's time
 * for each smaller copy. sharp's own ceiling is eight times this one.
 */
export const MAX_PICTURE_PIXELS = 32_000_000;

/** What every sharp call is opened with, so a bigger picture is refused
 *  before it's decoded rather than decoded at whatever it costs. */
export const PICTURE_LIMITS = { limitInputPixels: MAX_PICTURE_PIXELS } as const;

/**
 * Whether `picture` has more pixels than MAX_PICTURE_PIXELS, from its
 * header alone (nothing is decoded, so asking is cheap whatever its size).
 * False when sharp can't say or isn't there: the picture is then kept as
 * before, and every later read of it is still held to PICTURE_LIMITS.
 */
export async function pictureTooBig(picture: Buffer): Promise<boolean> {
  try {
    const { default: sharp } = await import("sharp");
    const { width, height, pageHeight } = await sharp(picture, { limitInputPixels: false }).metadata();
    if (!width || !height) return false;
    return width * (pageHeight ?? height) > MAX_PICTURE_PIXELS;
  } catch {
    return false;
  }
}

/** What a reader is told when their picture is over the limit. */
export const PICTURE_TOO_BIG = `That picture is too big (over ${MAX_PICTURE_PIXELS / 1_000_000} megapixels). Try a smaller copy.`;
