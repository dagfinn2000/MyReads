import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";

/**
 * Saving the picked theme on the account (the palette menu), so every
 * browser the reader signs in from paints it on first load. What's saved
 * ends up in every page's <html>, so only a real theme, or a real
 * light-and-dark pair, is kept; a retired theme is kept as the one that
 * replaced it; and the sign-in page's picker (no account yet) saves nothing.
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
}));

const { saveTheme } = await import("@/lib/actions/theme");

let userId: string;
const saved = async () => (await prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { theme: true } })).theme;

beforeEach(async () => {
  const user = await prisma.user.create({
    data: { username: `theme-${Date.now()}-${Math.random()}`, passwordHash: "x", theme: "light" },
  });
  userId = user.id;
  currentUserId = userId;
});

afterEach(async () => {
  await prisma.user.delete({ where: { id: userId } });
});

describe("saveTheme", () => {
  it("keeps a theme, or a light-and-dark pair that follows the device", async () => {
    await saveTheme("dracula");
    expect(await saved()).toBe("dracula");
    await saveTheme("auto:sepia-light:sepia");
    expect(await saved()).toBe("auto:sepia-light:sepia");
  });

  it("keeps a retired theme as the one that took its place", async () => {
    await saveTheme("kanagawa");
    expect(await saved()).toBe("dracula");
  });

  it("ignores anything that isn't a theme, or a pair the wrong way round", async () => {
    for (const value of ['dark" onload="alert(1)', "no-such-theme", "", "auto:dark:light", "auto:light", "auto:light:no-such-theme"]) {
      await saveTheme(value);
    }
    expect(await saved()).toBe("light");
  });

  it("saves nothing for a visitor who isn't signed in", async () => {
    currentUserId = null;
    await saveTheme("dracula");
    expect(await saved()).toBe("light");
  });
});
