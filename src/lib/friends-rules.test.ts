import { describe, expect, it } from "vitest";
import { friendPair, inviteLeft, invitePath, looksLikeInvite, otherInPair } from "@/lib/friends-rules";
import { DEFAULT_SHARING, parseSharing } from "@/lib/sharing";

describe("friendPair", () => {
  it("puts the smaller id first whoever asks, so a pair has one row", () => {
    expect(friendPair("b", "a")).toEqual({ userAId: "a", userBId: "b" });
    expect(friendPair("a", "b")).toEqual({ userAId: "a", userBId: "b" });
  });

  it("names the other reader in a pair", () => {
    const row = friendPair("x", "y");
    expect(otherInPair(row, "x")).toBe("y");
    expect(otherInPair(row, "y")).toBe("x");
  });
});

describe("invite links", () => {
  it("only takes what 32 random bytes make in base64url", () => {
    const token = "A".repeat(42) + "_";
    expect(looksLikeInvite(token)).toBe(true);
    expect(looksLikeInvite(token.slice(1))).toBe(false);
    expect(looksLikeInvite(`${token.slice(1)}=`)).toBe(false);
    expect(looksLikeInvite(`${token.slice(1)}/`)).toBe(false);
    expect(looksLikeInvite(42)).toBe(false);
    expect(looksLikeInvite(undefined)).toBe(false);
  });

  it("opens the sign-up page", () => {
    expect(invitePath("abc-_")).toBe("/register?invite=abc-_");
  });

  it("says how long a link has left in days, then hours", () => {
    const now = new Date("2026-12-09T12:00:00Z");
    const at = (hours: number) => new Date(now.getTime() + hours * 3_600_000);
    expect(inviteLeft(at(7 * 24), now)).toBe("Works for 7 more days");
    expect(inviteLeft(at(30), now)).toBe("Works for another day");
    expect(inviteLeft(at(22.5), now)).toBe("Works for 23 more hours");
    expect(inviteLeft(at(5), now)).toBe("Works for 5 more hours");
    expect(inviteLeft(at(0.2), now)).toBe("Works for another hour");
    expect(inviteLeft(at(-1), now)).toBe("Expired");
  });
});

describe("parseSharing", () => {
  it("fills in the defaults for anything missing or not a switch", () => {
    expect(parseSharing(null)).toEqual(DEFAULT_SHARING);
    expect(parseSharing("yes")).toEqual(DEFAULT_SHARING);
    expect(parseSharing([true])).toEqual(DEFAULT_SHARING);
    expect(parseSharing({ reading: "no" })).toEqual(DEFAULT_SHARING);
  });

  it("keeps a stored switch and drops what it doesn't know", () => {
    expect(parseSharing({ reading: false, secret: true })).toEqual({ ...DEFAULT_SHARING, reading: false });
  });
});
