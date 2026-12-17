import type { MetadataRoute } from "next";

/**
 * A MyReads server is one household's library: nothing on it is meant to be
 * found by a search engine, and a listed sign-in page only tells the world
 * where one is (docs/PRIVACY.md). Well-behaved crawlers are asked to stay
 * away, and the pages themselves say not to index them (app/layout.tsx).
 */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
