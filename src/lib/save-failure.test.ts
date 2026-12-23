import { afterEach, describe, expect, it, vi } from "vitest";
import { redirect } from "next/navigation";
import {
  DATABASE_UNAVAILABLE,
  currentSaveFailure,
  dismissSaveFailure,
  isDatabaseUnavailable,
  keepOnFailure,
  saveError,
  saveFailedText,
  saved,
  saving,
  subscribeSaveFailure,
} from "@/lib/save-failure";

/**
 * A save that fails has to say why where the reader is, and must never
 * reject into the error screen, except for Next.js's own redirect, which
 * the router needs to see.
 */

const dbDown = Object.assign(new Error("An error occurred in the Server Components render."), {
  digest: DATABASE_UNAVAILABLE,
});
const dropped = new TypeError("Failed to fetch");
// As Next 16.5 words it in the browser (its server says "Server Action unavailable.").
const stale = new Error(
  'Server Action "7f3a" was not found on the server. \nRead more: https://nextjs.org/docs/messages/failed-to-find-server-action',
);
const serverError = Object.assign(new Error("An error occurred in the Server Components render."), {
  digest: "1234567890",
});

/** What redirect() throws, as a server action's rejection carries it. */
function redirection(): unknown {
  try {
    redirect("/login");
  } catch (err) {
    return err;
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  dismissSaveFailure();
});

describe("saveFailedText", () => {
  it("names the reason", () => {
    expect(saveFailedText(dbDown)).toMatch(/couldn.t reach its database/);
    expect(saveFailedText(dropped)).toMatch(/couldn.t be reached/);
    expect(saveFailedText(stale)).toMatch(/updated since this page opened.*Reload/);
    expect(saveFailedText(serverError)).toMatch(/went wrong on the server/);
    expect(saveFailedText("anything")).toMatch(/went wrong on the server/);
  });

  it("says offline first, whatever the error", () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(saveFailedText(serverError)).toMatch(/You.re offline/);
    expect(saveFailedText(dbDown)).toMatch(/You.re offline/);
  });

  it("always says the save didn't go through", () => {
    for (const err of [dbDown, dropped, stale, serverError]) expect(saveFailedText(err)).toMatch(/wasn.t saved/);
  });
});

describe("isDatabaseUnavailable", () => {
  it("goes by the digest alone", () => {
    expect(isDatabaseUnavailable(dbDown)).toBe(true);
    expect(isDatabaseUnavailable({ digest: DATABASE_UNAVAILABLE })).toBe(true);
    expect(isDatabaseUnavailable(serverError)).toBe(false);
    expect(isDatabaseUnavailable(null)).toBe(false);
    expect(isDatabaseUnavailable("MYREADS_DATABASE_UNAVAILABLE")).toBe(false);
  });
});

describe("keepOnFailure", () => {
  it("passes an answer through", async () => {
    const action = keepOnFailure(async (_s: { error?: string; ok?: boolean }, n: number) => ({ ok: n > 0 }));
    expect(await action({}, 1)).toEqual({ ok: true });
  });

  it("turns a failure into the form's error", async () => {
    const action = keepOnFailure(async (_s: { error?: string }, _p: FormData) => {
      throw dropped;
    });
    expect(await action({}, new FormData())).toEqual({ error: expect.stringMatching(/couldn.t be reached/) });
  });

  it("lets a redirect through", async () => {
    const err = redirection();
    const action = keepOnFailure(async (_s: { error?: string }, _p: null) => {
      throw err;
    });
    await expect(action({}, null)).rejects.toBe(err);
  });
});

describe("saved and saveError", () => {
  it("answer as the action did when it went through", async () => {
    expect(await saved(Promise.resolve<{ count?: number; error?: string }>({ count: 2 }))).toEqual({ count: 2 });
    expect(await saved(Promise.resolve({ error: "Name taken" }))).toEqual({ error: "Name taken" });
    expect(await saveError(Promise.resolve())).toBeNull();
  });

  it("say why when it didn't", async () => {
    expect(await saved(Promise.reject(dbDown))).toEqual({ error: expect.stringMatching(/database/) });
    expect(await saveError(Promise.reject(serverError))).toMatch(/went wrong on the server/);
  });

  it("let a redirect through", async () => {
    const err = redirection();
    await expect(saved(Promise.reject(err))).rejects.toBe(err);
    await expect(saveError(Promise.reject(err))).rejects.toBe(err);
  });
});

describe("saving and the notice", () => {
  it("resolves true and says nothing when the save went through", async () => {
    const heard = vi.fn();
    const stop = subscribeSaveFailure(heard);
    expect(await saving(Promise.resolve("ok"))).toBe(true);
    expect(heard).not.toHaveBeenCalled();
    expect(currentSaveFailure()).toBeNull();
    stop();
  });

  it("resolves false and puts the reason in the notice when it didn't", async () => {
    const heard = vi.fn();
    const stop = subscribeSaveFailure(heard);
    expect(await saving(Promise.reject(dropped))).toBe(false);
    expect(heard).toHaveBeenCalledTimes(1);
    expect(currentSaveFailure()?.text).toMatch(/couldn.t be reached/);
    dismissSaveFailure();
    expect(currentSaveFailure()).toBeNull();
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    await saving(Promise.reject(dropped));
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("lets a redirect through without a notice", async () => {
    const err = redirection();
    await expect(saving(Promise.reject(err))).rejects.toBe(err);
    expect(currentSaveFailure()).toBeNull();
  });
});

describe("a failure that passes", () => {
  it("is one where the server or its database didn't answer", async () => {
    for (const [err, passes] of [[dropped, true], [dbDown, true], [stale, false], [serverError, false]] as const) {
      await saving(Promise.reject(err));
      expect(currentSaveFailure()?.passes).toBe(passes);
    }
  });
});
