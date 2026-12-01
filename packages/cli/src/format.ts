import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { readState, STATE_FILE, sha, writeState } from "./features/detect.ts";

/*
 * Formats files with the project's own formatter (Biome when biome.json is there, else Prettier), so
 * generated code looks the way `npm run format` would leave it. `paths` are relative to `dir` ("." for
 * everything). Does nothing while the formatter isn't installed; returns whether it ran.
 */
export function formatFiles(dir: string, paths: readonly string[]): boolean {
  const existing = paths.filter((path) => existsSync(join(dir, path)));

  if (existing.length === 0) return false;

  const bin = (name: string) => join(dir, "node_modules", ".bin", name);
  const biome = existsSync(join(dir, "biome.json")) && existsSync(bin("biome"));
  const command = biome
    ? [bin("biome"), "check", "--write", "--no-errors-on-unmatched", ...existing]
    : existsSync(bin("prettier"))
      ? [bin("prettier"), "--write", "--ignore-unknown", "--log-level", "silent", ...existing]
      : undefined;

  if (!command) return false;

  const [program, ...args] = command as [string, ...string[]];

  spawnSync(program, args, { cwd: dir, stdio: "ignore", shell: process.platform === "win32" });

  return true;
}

/*
 * Formats a project after sabit wrote to it: `everything` for a new project, else only the files sabit
 * wrote that you haven't changed since. Their fingerprints in .sabit/state.json follow the formatting, so a
 * formatted file still counts as sabit's and `sabit setup` may update it later.
 */
export function formatProject(dir: string, everything = false): void {
  const state = readState(dir);
  const ours = Object.keys(state?.files ?? {}).filter((file) => {
    const path = join(dir, file);

    return existsSync(path) && state?.files[file] === sha(readFileSync(path, "utf8"));
  });

  if (!formatFiles(dir, everything ? ["."] : ours) || !state) return;

  if (ours.length > 0) {
    for (const file of ours) state.files[file] = sha(readFileSync(join(dir, file), "utf8"));
    writeState(dir, state);
  }

  formatFiles(dir, [STATE_FILE]);
}
