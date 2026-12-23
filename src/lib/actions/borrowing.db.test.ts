import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { friendPair } from "@/lib/friends-rules";

/**
 * Lending between friends: a book lent to a friend shows up in their
 * library as borrowed (their own copy if they had one that isn't theirs
 * to keep), its due date follows their copy as a Finish by day, and giving
 * it back marks their copy gone. Friends ask to borrow what they can see
 * and the owner owns; the ask is answered by lending it or "Not now".
 */

let currentUserId: string | null = null;
vi.mock("@/auth", () => ({
  auth: async () => (currentUserId ? { user: { id: currentUserId } } : null),
  signOut: async () => {},
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ set: () => {} }) }));

const { lendBook, setLoanDue, returnLoan, letGoOfLoan } = await import("@/lib/actions/loans");
const { askToBorrow, cancelBorrowAsk, lendToAsker, turnDownBorrowAsk } = await import("@/lib/actions/borrowing");
const { removeFriend } = await import("@/lib/actions/friends");
const { friendsBadge, friendByName } = await import("@/lib/friends");
const { canSeeFriendBook } = await import("@/lib/shelf-sharing");
const { BORROW_ASKS_MAX, LENT_UNASKED_MAX, lendingWithFriends } = await import("@/lib/friend-loans");
const { binBooks, restoreBooks } = await import("@/lib/recently-deleted");

type U = { id: string; username: string };
let ann: U, bob: U, cat: U;

const as = (u: U) => {
  currentUserId = u.id;
};
const befriend = (a: U, b: U) =>
  prisma.friendship.create({ data: { ...friendPair(a.id, b.id), requestedById: a.id, acceptedAt: new Date() } });
const book = (owner: U, data: Record<string, unknown> = {}) =>
  prisma.book.create({
    data: { userId: owner.id, title: "Dune", authors: ["Frank Herbert"], searchText: "dune frank herbert", ...data },
  });
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const lend = (bookId: string, fields: Record<string, string>) => lendBook(bookId, {}, form(fields));
const openLoan = (bookId: string) =>
  prisma.loan.findFirstOrThrow({ where: { bookId, returnedAt: null } });
const copyOf = (id: string | null) => prisma.book.findUniqueOrThrow({ where: { id: id! } });

beforeEach(async () => {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  [ann, bob, cat] = await Promise.all(
    ["ann", "bob", "cat"].map((n) =>
      prisma.user.create({ data: { username: `bw${n}-${stamp}`, passwordHash: "x" }, select: { id: true, username: true } }),
    ),
  );
  await befriend(ann, bob);
  as(ann);
});

afterEach(async () => {
  await prisma.user.deleteMany({ where: { id: { in: [ann.id, bob.id, cat.id] } } });
});

describe("lending to a friend", () => {
  it("puts the book in their library as borrowed, with its catalogue details only", async () => {
    const dune = await book(ann, { isbn: "9780441013593", pageCount: 600, rating: 5, review: "Mine", tags: ["sf"] });
    expect(await lend(dune.id, { friendId: bob.id, dueAt: "2027-01-15" })).toEqual({ success: true });

    const loan = await openLoan(dune.id);
    expect(loan).toMatchObject({ borrower: bob.username, borrowerId: bob.id });
    const theirs = await copyOf(loan.borrowerBookId);
    expect(theirs).toMatchObject({
      userId: bob.id,
      title: "Dune",
      isbn: "9780441013593",
      pageCount: 600,
      status: "WANT_TO_READ",
      ownership: "BORROWED",
      borrowedFrom: ann.username,
      rating: null,
      review: null,
      tags: [],
    });
    expect(theirs.finishBy?.toISOString().slice(0, 10)).toBe("2027-01-15");
    expect(theirs.searchText).toContain("dune");
  });

  it("uses the copy they had if it isn't one they own, and none if it is", async () => {
    const dune = await book(ann, { isbn: "0441013597" });
    // Same edition, the other ISBN form, on their wishlist.
    const wished = await book(bob, { isbn: "9780441013593", ownership: "WISHLIST" });
    await lend(dune.id, { friendId: bob.id });
    expect((await openLoan(dune.id)).borrowerBookId).toBe(wished.id);
    expect((await copyOf(wished.id)).ownership).toBe("BORROWED");

    // A book whose title only contains this one's is another book.
    const messiah = await book(ann, { title: "Dune Messiah", searchText: "dune messiah frank herbert" });
    await book(bob, { ownership: "WISHLIST" });
    await lend(messiah.id, { friendId: bob.id });
    const loan = await openLoan(messiah.id);
    expect((await copyOf(loan.borrowerBookId)).title).toBe("Dune Messiah");

    // Their own copy stays theirs.
    const owned = await book(ann, { title: "Emma", authors: ["Jane Austen"], searchText: "emma jane austen" });
    const theirEmma = await book(bob, { title: "Emma", authors: ["Jane Austen"], searchText: "emma jane austen" });
    await lend(owned.id, { friendId: bob.id });
    expect((await openLoan(owned.id)).borrowerBookId).toBeNull();
    expect((await copyOf(theirEmma.id)).ownership).toBe("OWNED");
  });

  it("only lends to friends", async () => {
    const dune = await book(ann);
    expect(await lend(dune.id, { friendId: cat.id })).toEqual({ error: "You aren’t friends with them any more." });
    expect(await prisma.loan.count({ where: { bookId: dune.id } })).toBe(0);
    expect(await prisma.book.count({ where: { userId: cat.id } })).toBe(0);

    // Lent by name, it's an ordinary loan.
    expect(await lend(dune.id, { borrower: "Grandma" })).toEqual({ success: true });
    expect(await openLoan(dune.id)).toMatchObject({ borrower: "Grandma", borrowerId: null, borrowerBookId: null });
  });

  it("moves their Finish by with the due date, unless they changed it", async () => {
    const dune = await book(ann);
    await lend(dune.id, { friendId: bob.id, dueAt: "2027-01-15" });
    const loan = await openLoan(dune.id);
    expect(await setLoanDue(loan.id, "2027-02-01")).toBeUndefined();
    expect((await copyOf(loan.borrowerBookId)).finishBy?.toISOString().slice(0, 10)).toBe("2027-02-01");

    await prisma.book.update({ where: { id: loan.borrowerBookId! }, data: { finishBy: new Date("2027-01-20") } });
    await setLoanDue(loan.id, "2027-03-01");
    expect((await copyOf(loan.borrowerBookId)).finishBy?.toISOString().slice(0, 10)).toBe("2027-01-20");
  });

  it("marks their copy gone when it comes back, and lets them borrow it again", async () => {
    const dune = await book(ann);
    await lend(dune.id, { friendId: bob.id, dueAt: "2027-01-15" });
    const first = await openLoan(dune.id);
    await returnLoan(first.id);
    const theirs = await copyOf(first.borrowerBookId);
    expect(theirs.ownership).toBe("GIVEN_AWAY");
    expect(theirs.finishBy).toBeNull();

    // Lent again: the same copy, now linked to the new loan.
    await lend(dune.id, { friendId: bob.id });
    const second = await openLoan(dune.id);
    expect(second.borrowerBookId).toBe(theirs.id);
    expect((await copyOf(theirs.id)).ownership).toBe("BORROWED");
    expect((await prisma.loan.findUniqueOrThrow({ where: { id: first.id } })).borrowerBookId).toBeNull();
  });

  it("lists what's lent either way, and lets the borrower open the book", async () => {
    const dune = await book(ann);
    const bobSees = await friendByName(bob.id, ann.username);
    expect(await canSeeFriendBook(bob.id, bobSees!, dune.id)).toBe(false);
    await lend(dune.id, { friendId: bob.id });
    expect(await canSeeFriendBook(bob.id, bobSees!, dune.id)).toBe(true);

    expect((await lendingWithFriends(ann.id)).lentOut.map((l) => l.book.title)).toEqual(["Dune"]);
    const bobs = await lendingWithFriends(bob.id);
    expect(bobs.lentToMe.map((l) => [l.book.title, l.book.user.username])).toEqual([["Dune", ann.username]]);
  });

  it("keeps the loan by name, letting go of the borrower's account, when the friendship or the borrower goes", async () => {
    const dune = await book(ann);
    await lend(dune.id, { friendId: bob.id });
    const copy = (await openLoan(dune.id)).borrowerBookId;
    await removeFriend(bob.id);
    expect(await openLoan(dune.id)).toMatchObject({ borrower: bob.username, borrowerId: null, borrowerBookId: null });
    // Off the former friend's list; their copy is theirs to keep or delete.
    expect((await lendingWithFriends(bob.id)).lentToMe).toHaveLength(0);
    expect(await prisma.book.count({ where: { id: copy! } })).toBe(1);

    const emma = await book(ann, { title: "Emma" });
    await befriend(ann, cat);
    await lend(emma.id, { friendId: cat.id });
    await prisma.user.delete({ where: { id: cat.id } });
    expect(await openLoan(emma.id)).toMatchObject({ borrower: cat.username, borrowerId: null, borrowerBookId: null });
  });

  it("lets the borrower take a loan off their list, and only theirs", async () => {
    const dune = await book(ann);
    await lend(dune.id, { friendId: bob.id });
    const loan = await openLoan(dune.id);
    as(cat);
    await letGoOfLoan(loan.id);
    as(ann);
    await letGoOfLoan(loan.id);
    expect((await openLoan(dune.id)).borrowerId).toBe(bob.id);
    as(bob);
    await letGoOfLoan(loan.id);
    expect(await openLoan(dune.id)).toMatchObject({ borrower: bob.username, borrowerId: null, borrowerBookId: null });
    expect((await lendingWithFriends(bob.id)).lentToMe).toHaveLength(0);
    // The lender still knows who has it.
    expect((await openLoan(dune.id)).returnedAt).toBeNull();
  });

  it("lends at most fifty books a friend didn't ask for", async () => {
    await prisma.book.createMany({
      data: Array.from({ length: LENT_UNASKED_MAX + 1 }, (_, i) => ({ userId: ann.id, title: `Book ${i}`, authors: ["A"] })),
    });
    const books = await prisma.book.findMany({ where: { userId: ann.id }, select: { id: true }, orderBy: { title: "asc" } });
    const answers = await Promise.all(books.map((b) => lend(b.id, { friendId: bob.id })));
    expect(answers.filter((a) => a.success)).toHaveLength(LENT_UNASKED_MAX);
    expect(answers.find((a) => a.error)?.error).toMatch(/50 books out with .* already/);
    // Lent to someone not on the server, it's only a note.
    const last = books.find((_, i) => !answers[i].success)!;
    expect(await lend(last.id, { borrower: "Kim" })).toEqual({ success: true });
  });

  it("keeps text that turns words round out of the copy in their library", async () => {
    const trick = await book(ann, { title: "\u202Efdp.exe\u202C Notes", authors: ["\u2067Ann\u2069"], seriesName: "\u202BX" });
    await lend(trick.id, { friendId: bob.id });
    const copy = await copyOf((await openLoan(trick.id)).borrowerBookId);
    expect(copy).toMatchObject({ title: "fdp.exe Notes", authors: ["Ann"], seriesName: "X" });
    expect(copy.searchText).not.toMatch(/[\u202A-\u202E\u2066-\u2069]/);
  });

  it("restores a deleted book's loan with the links that are still there", async () => {
    const dune = await book(ann);
    await lend(dune.id, { friendId: bob.id });
    const { borrowerBookId } = await openLoan(dune.id);
    expect(await binBooks(ann.id, [dune.id])).toBe(1);
    expect(await restoreBooks(ann.id, [dune.id])).toEqual({ restored: 1 });
    expect(await openLoan(dune.id)).toMatchObject({ borrowerId: bob.id, borrowerBookId });

    // Their copy deleted meanwhile: the loan comes back without it.
    await binBooks(ann.id, [dune.id]);
    await prisma.book.delete({ where: { id: borrowerBookId! } });
    expect(await restoreBooks(ann.id, [dune.id])).toEqual({ restored: 1 });
    expect(await openLoan(dune.id)).toMatchObject({ borrowerId: bob.id, borrowerBookId: null });
  });
});

describe("a borrowed copy in Recently deleted", () => {
  it("is that loan's copy again when it comes back", async () => {
    const dune = await book(ann);
    await lend(dune.id, { friendId: bob.id, dueAt: "2027-01-15" });
    const { borrowerBookId } = await openLoan(dune.id);
    expect(await binBooks(bob.id, [borrowerBookId!])).toBe(1);
    expect((await openLoan(dune.id)).borrowerBookId).toBeNull();
    expect(await restoreBooks(bob.id, [borrowerBookId!])).toEqual({ restored: 1 });
    expect((await openLoan(dune.id)).borrowerBookId).toBe(borrowerBookId);

    // Returned while it was deleted: back as no longer theirs.
    await binBooks(bob.id, [borrowerBookId!]);
    as(ann);
    await returnLoan((await openLoan(dune.id)).id);
    expect(await restoreBooks(bob.id, [borrowerBookId!])).toEqual({ restored: 1 });
    expect(await copyOf(borrowerBookId)).toMatchObject({ ownership: "GIVEN_AWAY", finishBy: null });
    const loan = await prisma.loan.findFirstOrThrow({ where: { bookId: dune.id } });
    expect(loan.borrowerBookId).toBe(borrowerBookId);
  });
});

describe("asking to borrow", () => {
  it("asks for a copy the friend owns and shares, once", async () => {
    const dune = await book(ann);
    as(bob);
    // Nothing shared: as good as not there.
    expect(await askToBorrow(ann.username, dune.id)).toEqual({ error: "Book not found" });

    await prisma.user.update({ where: { id: ann.id }, data: { sharing: { library: true } } });
    expect(await askToBorrow(ann.username, dune.id)).toEqual({});
    expect(await askToBorrow(ann.username, dune.id)).toEqual({});
    expect(await prisma.borrowRequest.count({ where: { bookId: dune.id } })).toBe(1);

    const wish = await book(ann, { title: "Emma", ownership: "WISHLIST" });
    expect((await askToBorrow(ann.username, wish.id)).error).toMatch(/no copy to lend/);

    expect(await friendsBadge(ann.id)).toEqual({ show: true, waiting: 1 });
    expect((await lendingWithFriends(bob.id)).asksOut.map((a) => a.book.title)).toEqual(["Dune"]);

    await cancelBorrowAsk(dune.id);
    expect(await prisma.borrowRequest.count({ where: { bookId: dune.id } })).toBe(0);
  });

  it("stops at the most asks at once", async () => {
    await prisma.user.update({ where: { id: ann.id }, data: { sharing: { library: true } } });
    const books = await Promise.all(Array.from({ length: BORROW_ASKS_MAX + 1 }, (_, i) => book(ann, { title: `B${i}` })));
    as(bob);
    for (const b of books.slice(0, BORROW_ASKS_MAX)) expect(await askToBorrow(ann.username, b.id)).toEqual({});
    expect((await askToBorrow(ann.username, books[BORROW_ASKS_MAX].id)).error).toMatch(/already/);
  });

  it("is answered by lending it, due after the owner's usual time", async () => {
    await prisma.user.update({
      where: { id: ann.id },
      data: { sharing: { library: true }, preferences: { loanPeriod: "14" } },
    });
    const dune = await book(ann);
    as(bob);
    await askToBorrow(ann.username, dune.id);
    const ask = await prisma.borrowRequest.findFirstOrThrow({ where: { bookId: dune.id } });

    // Only the owner can answer.
    expect(await lendToAsker(ask.id)).toEqual({ error: "That ask has gone." });
    as(ann);
    expect(await lendToAsker(ask.id)).toEqual({});
    const loan = await openLoan(dune.id);
    expect(loan.borrowerId).toBe(bob.id);
    expect(loan.dueAt).not.toBeNull();
    const days = (loan.dueAt!.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(12);
    expect(days).toBeLessThan(15);
    expect(await prisma.borrowRequest.count({ where: { bookId: dune.id } })).toBe(0);
    expect((await copyOf(loan.borrowerBookId)).ownership).toBe("BORROWED");

    // Asking again while it's with them is refused.
    as(bob);
    expect((await askToBorrow(ann.username, dune.id)).error).toMatch(/lent it to you already/);
  });

  it("can't be lent while the book is out, and \"Not now\" lets it go", async () => {
    await befriend(ann, cat);
    await prisma.user.update({ where: { id: ann.id }, data: { sharing: { library: true } } });
    const dune = await book(ann);
    as(bob);
    await askToBorrow(ann.username, dune.id);
    as(cat);
    await askToBorrow(ann.username, dune.id);
    as(ann);
    const [bobs, cats] = await Promise.all(
      [bob, cat].map((u) => prisma.borrowRequest.findFirstOrThrow({ where: { requesterId: u.id } })),
    );
    expect(await lendToAsker(bobs.id)).toEqual({});
    // Cat's ask waits for its turn.
    expect((await lendToAsker(cats.id)).error).toMatch(/lent to .* right now/);
    await turnDownBorrowAsk(cats.id);
    expect(await prisma.borrowRequest.count({ where: { bookId: dune.id } })).toBe(0);
  });

  it("goes when the two stop being friends", async () => {
    await prisma.user.update({ where: { id: ann.id }, data: { sharing: { library: true } } });
    const dune = await book(ann);
    as(bob);
    await askToBorrow(ann.username, dune.id);
    await removeFriend(ann.id);
    expect(await prisma.borrowRequest.count({ where: { bookId: dune.id } })).toBe(0);
  });
});
