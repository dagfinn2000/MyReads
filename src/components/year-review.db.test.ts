import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { prisma } from "@/lib/prisma";
import { ReadingStatus } from "@/lib/enums";
import { DEFAULT_PREFERENCES, type Preferences } from "@/lib/preferences";
import type { YearWrapped } from "@/lib/year-wrapped";

// The page's client parts import server actions, which import the session.
vi.mock("@/auth", () => ({ auth: async () => null, signOut: async () => {} }));

const { YearReview } = await import("@/components/year-review");
const { YearStoryButton } = await import("@/components/year-story");

/**
 * What a year in review hands to the browser for its story. The story is a
 * client component, so everything in its `wrapped` reaches the reader's
 * browser whether a slide shows it or not: a friend's year must not carry
 * the friend's ratings when they don't share them.
 */

/** The story button's `wrapped`, found anywhere in the page's tree. */
function storyOf(tree: unknown): YearWrapped | null {
  const seen = new Set<unknown>();
  const walk = (node: unknown): YearWrapped | null => {
    if (node === null || typeof node !== "object" || seen.has(node)) return null;
    seen.add(node);
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = walk(child);
        if (found) return found;
      }
      return null;
    }
    if (!isValidElement(node)) return null;
    const el = node as ReactElement<Record<string, unknown>>;
    if (el.type === YearStoryButton) return el.props.wrapped as YearWrapped;
    for (const value of Object.values(el.props)) {
      const found = walk(value);
      if (found) return found;
    }
    return null;
  };
  return walk(tree);
}

const YEAR = 2025;
let owner: { id: string; username: string };

beforeEach(async () => {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  owner = await prisma.user.create({
    data: { username: `yr-${stamp}`, passwordHash: "x" },
    select: { id: true, username: true },
  });
  await prisma.book.createMany({
    data: [
      { title: "Loved", rating: 10, day: "03-10" },
      { title: "Liked", rating: 6, day: "06-21" },
      { title: "Unrated", rating: null, day: "09-02" },
    ].map((b) => ({
      userId: owner.id,
      title: b.title,
      authors: ["Someone"],
      searchText: b.title.toLowerCase(),
      status: ReadingStatus.READ,
      rating: b.rating,
      pageCount: 200,
      dateStarted: new Date(`${YEAR}-01-02T12:00:00Z`),
      dateFinished: new Date(`${YEAR}-${b.day}T12:00:00Z`),
    })),
  });
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: owner.id } });
});

const prefs = (ratingStyle: Preferences["ratingStyle"]): Preferences => ({
  ...DEFAULT_PREFERENCES,
  timeZone: "UTC",
  ratingStyle,
});

async function story(ratingStyle: Preferences["ratingStyle"], friend: boolean) {
  const tree = await YearReview({
    ownerId: owner.id,
    year: YEAR,
    prefs: prefs(ratingStyle),
    friend: friend ? { username: owner.username } : null,
  });
  const wrapped = storyOf(tree);
  expect(wrapped).not.toBeNull();
  return wrapped!;
}

describe("the year's story data", () => {
  it("carries no ratings of a friend who doesn't share them", async () => {
    // The friend page asks with ratings "off" when ratings aren't shared.
    const wrapped = await story("off", true);
    expect(wrapped.ratings).toBe(false);
    expect(wrapped.top).toEqual([]);
    expect(wrapped.finishes.map((f) => f.book.title)).toEqual(["Loved", "Liked", "Unrated"]);
    expect(wrapped.finishes.map((f) => f.rating)).toEqual([null, null, null]);
  });

  it("keeps a friend's ratings when they share them, and the reader's own", async () => {
    for (const friend of [true, false]) {
      const wrapped = await story("half", friend);
      expect(wrapped.ratings).toBe(true);
      expect(wrapped.finishes.map((f) => f.rating)).toEqual([10, 6, null]);
      expect(wrapped.top.map((f) => f.book.title)).toEqual(["Loved", "Liked"]);
    }
  });
});
