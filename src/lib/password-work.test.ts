import { describe, expect, it } from "vitest";
import { passwordWork, passwordWorkLoad, PasswordWorkBusy, RUNNING_MAX, WAITING_MAX } from "@/lib/password-work";

/** Work that finishes when the test says so. */
function held() {
  let finish!: () => void;
  const done = new Promise<void>((resolve) => (finish = resolve));
  let started = false;
  const work = () => {
    started = true;
    return done.then(() => "checked");
  };
  return { work, finish, started: () => started };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("passwordWork", () => {
  it("runs a few at once, queues a few more, and turns the rest away without running them", async () => {
    const jobs = Array.from({ length: RUNNING_MAX + WAITING_MAX }, held);
    const answers = jobs.map((j) => passwordWork(j.work));
    await tick();
    expect(jobs.filter((j) => j.started())).toHaveLength(RUNNING_MAX);
    expect(passwordWorkLoad()).toEqual({ running: RUNNING_MAX, waiting: WAITING_MAX });

    let ran = false;
    await expect(passwordWork(async () => (ran = true))).rejects.toBeInstanceOf(PasswordWorkBusy);
    expect(ran).toBe(false);

    // One finishing hands its turn to the first in line.
    jobs[0].finish();
    await expect(answers[0]).resolves.toBe("checked");
    await tick();
    expect(jobs[RUNNING_MAX].started()).toBe(true);
    expect(passwordWorkLoad()).toEqual({ running: RUNNING_MAX, waiting: WAITING_MAX - 1 });

    for (const j of jobs) j.finish();
    await Promise.all(answers);
    expect(passwordWorkLoad()).toEqual({ running: 0, waiting: 0 });
  });

  it("gives the turn back when the work throws", async () => {
    await expect(
      passwordWork(async () => {
        throw new Error("bad hash");
      }),
    ).rejects.toThrow("bad hash");
    expect(passwordWorkLoad()).toEqual({ running: 0, waiting: 0 });
    await expect(passwordWork(async () => 1)).resolves.toBe(1);
  });
});
