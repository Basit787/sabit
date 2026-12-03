import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";

import type { Output } from "../command.ts";
import type { planStack } from "../stack/index.ts";

// The .ts files under these folders of `dir`, as paths relative to it.
export async function sourceFiles(dir: string, folders: readonly string[]): Promise<string[]> {
  const files: string[] = [];

  for (const folder of folders) {
    if (!existsSync(join(dir, folder))) continue;
    const entries = await readdir(join(dir, folder), { recursive: true, withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".ts")) continue;
      files.push(relative(dir, join(entry.parentPath, entry.name)).split(sep).join("/"));
    }
  }

  return files;
}

// Adds the stack's imports, dependencies and scripts to package.json, keeping what's there.
export async function mergePackageJson(
  dir: string,
  plan: ReturnType<typeof planStack>,
  out: Output,
): Promise<void> {
  const file = join(dir, "package.json");
  const pkg = JSON.parse(await readFile(file, "utf8")) as {
    imports?: Record<string, unknown>;
    scripts?: Record<string, string>;
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const before = JSON.stringify(pkg);
  const sorted = (deps: Record<string, string>) =>
    Object.fromEntries(Object.entries(deps).sort(([a], [b]) => a.localeCompare(b)));

  pkg.imports = { ...plan.imports, ...pkg.imports };
  if (Object.keys(pkg.imports).length === 0) delete pkg.imports;
  pkg.scripts = { ...plan.scripts, ...pkg.scripts };
  const prepare = plan.prepare.map((command) => `${command} && `).join("");

  if (prepare && pkg.scripts.build && !pkg.scripts.build.startsWith(prepare)) {
    pkg.scripts.build = prepare + pkg.scripts.build;
  }

  pkg.dependencies = sorted({ ...plan.dependencies, ...pkg.dependencies });
  pkg.devDependencies = sorted({ ...plan.devDependencies, ...pkg.devDependencies });
  if (JSON.stringify(pkg) === before) return;
  await writeFile(file, `${JSON.stringify(pkg, null, 2)}\n`);
  out.log("  updated  package.json");
}

// Adds missing keys to .env and .env.example (which gets a placeholder instead of a secret).
export async function mergeEnv(dir: string, lines: readonly string[], out: Output): Promise<void> {
  for (const name of [".env", ".env.example"]) {
    const file = join(dir, name);
    const current = existsSync(file) ? await readFile(file, "utf8") : "";
    const keys = new Set(current.split("\n").map((line) => line.split("=")[0]?.trim()));
    const missing = lines
      .filter((line) => !keys.has(line.split("=")[0]))
      .map((line) => (name === ".env.example" ? placeholderSecret(line) : line));

    if (missing.length === 0) continue;
    const separator = current === "" || current.endsWith("\n") ? "" : "\n";

    await writeFile(file, `${current}${separator}${missing.join("\n")}\n`);
    out.log(`  ${current ? "updated" : "created"}  ${name}`);
  }
}

// .env.example gets placeholders, never the generated secrets.
function placeholderSecret(line: string): string {
  const key = line.split("=")[0];

  if (
    key === "ACCESS_TOKEN_SECRET" ||
    key === "REFRESH_TOKEN_SECRET" ||
    key === "JWT_SECRET" ||
    key === "BETTER_AUTH_SECRET"
  ) {
    return `${key}=replace-with-a-random-string-of-32-or-more-characters`;
  }

  return line;
}

// Appends lines a file doesn't have yet, under a "# Generated code" heading.
export async function appendLines(
  dir: string,
  name: string,
  lines: readonly string[],
): Promise<void> {
  const file = join(dir, name);

  if (!existsSync(file) || lines.length === 0) return;
  const current = await readFile(file, "utf8");
  const missing = lines.filter((line) => !current.split("\n").includes(line));

  if (missing.length === 0) return;
  await writeFile(file, `${current.trimEnd()}\n\n# Generated code\n${missing.join("\n")}\n`);
}

// Adds side-effect imports (queue workers, the admin seed) after the server entry's last import.
export async function addEntryImports(
  dir: string,
  nest: boolean,
  ext: string,
  single: boolean,
  paths: readonly string[],
  out: Output,
): Promise<void> {
  const name = nest ? "src/main.ts" : "src/index.ts";
  const file = join(dir, name);

  if (!existsSync(file) || paths.length === 0) return;
  const content = await readFile(file, "utf8");
  const q = single ? "'" : '"';
  const missing = paths
    .map((path) => `import ${q}./${path}${ext}${q};`)
    .filter((line) => !content.includes(line));

  if (missing.length === 0) return;
  const lines = content.split("\n");
  const lastImport = lines.findLastIndex((line) => line.startsWith("import "));

  lines.splice(lastImport + 1, 0, ...missing);
  await writeFile(file, lines.join("\n"));
  out.log(`  updated  ${name}`);
}

// Records which dependencies' install scripts pnpm may run (true) or skip (false).
export async function mergePnpmBuilds(dir: string, builds: Record<string, boolean>): Promise<void> {
  const file = join(dir, "pnpm-workspace.yaml");
  const entries = Object.entries(builds);

  if (entries.length === 0) return;
  const current = existsSync(file) ? await readFile(file, "utf8") : "";
  const missing = entries.filter(([name]) => !new RegExp(`^\\s+"?${name}"?:`, "m").test(current));

  if (missing.length === 0) return;
  const lines = missing.map(([name, allow]) => `  "${name}": ${allow}`).join("\n");
  const next = current.includes("allowBuilds:")
    ? current.replace("allowBuilds:", `allowBuilds:\n${lines}`)
    : `${current}${current && !current.endsWith("\n") ? "\n" : ""}allowBuilds:\n${lines}\n`;

  await writeFile(file, next);
}
