import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteCachedCover, deleteCachedCovers } from "@/lib/covers";
import { prisma } from "@/lib/prisma";

/**
 * What may be deleted from the cover cache, against a real database: only
 * pictures nothing uses. Book covers, covers of books in Recently deleted
 * and the photo a reader has behind their pages all live there, and a file
 * deleted by mistake can't be fetched again.
 */

let dir: string;
let userId: string;
const files = { cover: "", photo: "", orphan: "" };

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "covers-"));
  vi.stubEnv("COVERS_DIR", dir);
  // Older than the day the script leaves new uploads alone.
  const before = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
  for (const key of ["cover", "photo", "orphan"] as const) {
    files[key] = `upload-${crypto.randomUUID()}.png`;
    await fs.writeFile(path.join(dir, files[key]), "x");
    await fs.utimes(path.join(dir, files[key]), before, before);
  }
  const user = await prisma.user.create({
    data: {
      username: `cov-${Date.now()}-${Math.random()}`,
      passwordHash: "x",
      preferences: { background: "photo", wallpaper: { url: `/api/covers/${files.photo}` } },
      books: { create: { title: "T", searchText: "t", coverUrl: `/api/covers/${files.cover}` } },
    },
  });
  userId = user.id;
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await prisma.user.deleteMany({ where: { id: userId } });
  await fs.rm(dir, { recursive: true, force: true });
});

const left = async () => (await fs.readdir(dir)).sort();
const used = () => [files.cover, files.photo].sort();

describe("clearing out the cover cache", () => {
  it("prune-covers deletes what nothing uses, and keeps the photo behind the pages", async () => {
    const script = path.join(process.cwd(), "scripts/prune-covers.mjs");
    const run = (...args: string[]) => promisify(execFile)(process.execPath, [script, ...args], { env: process.env });
    expect((await run()).stdout).toMatch(/1 orphaned cover/);
    expect(await left()).toHaveLength(3);
    await run("--yes");
    expect(await left()).toEqual(used());
  });

  it("deleteCachedCover and deleteCachedCovers keep it too, and what other books use", async () => {
    const urls = Object.values(files).map((f) => `/api/covers/${f}`);
    await deleteCachedCovers(urls);
    expect(await left()).toEqual(used());
    for (const url of urls) await deleteCachedCover(url);
    expect(await left()).toEqual(used());

    // Once the photo is swapped for another, or gone, nothing keeps it.
    await prisma.user.update({ where: { id: userId }, data: { preferences: {} } });
    await deleteCachedCover(`/api/covers/${files.photo}`);
    expect(await left()).toEqual([files.cover]);
  });
});
