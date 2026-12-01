import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { FRAMEWORKS } from "../frameworks.ts";
import type { PackageManager } from "../project.ts";
import { detectAlias, detectImportExtension, detectQuoteStyle } from "../scaffold.ts";
import { detectOrm } from "../stack/index.ts";
import type { Features, Project, State } from "./types.ts";

export const sha = (content: string) => createHash("sha256").update(content).digest("hex");

/*
 * Where sabit keeps what it set up (features, and a fingerprint of every file it wrote): out of the
 * project root, in a dot folder that's committed with the project. Older projects had sabit.json.
 */
export const STATE_FILE = ".sabit/state.json";
const LEGACY_STATE_FILE = "sabit.json";

export function readState(dir: string): State | undefined {
  const file = [STATE_FILE, LEGACY_STATE_FILE].map((name) => join(dir, name)).find(existsSync);

  if (!file) return undefined;

  const state = JSON.parse(readFileSync(file, "utf8")) as Partial<State>;

  return { features: state.features ?? { extras: [] }, files: state.files ?? {} };
}

// Saves the state to .sabit/state.json, removing an old root sabit.json.
export function writeState(dir: string, state: State): void {
  const file = join(dir, STATE_FILE);

  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
  rmSync(join(dir, LEGACY_STATE_FILE), { force: true });
}

/*
 * The features of a project without .sabit/state.json (made before it existed), read from its
 * dependencies and files.
 */
export function detectFeatures(dir: string): Features {
  const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as {
    dependencies?: Record<string, string>;
  };
  const deps = pkg.dependencies ?? {};
  const orm = detectOrm(deps);
  const schema = join(dir, "prisma/schema.prisma");
  const mongo =
    orm === "mongoose" ||
    orm === "typegoose" ||
    (orm === "prisma" && existsSync(schema) && readFileSync(schema, "utf8").includes('"mongodb"'));
  const extras = (
    [
      ["ioredis", "redis"],
      ["bullmq", "bullmq"],
      ["kafkajs", "kafka"],
      ["amqplib", "rabbitmq"],
      ["nodemailer", "mailpit"],
    ] as const
  ).flatMap(([dep, extra]) => (deps[dep] ? [extra] : []));
  const legacy = join(dir, "src/auth.ts");
  const jwt =
    existsSync(join(dir, "src/lib/auth/utils/jwt.ts")) ||
    existsSync(join(dir, "src/auth/utils/jwt.ts")) ||
    (existsSync(legacy) && readFileSync(legacy, "utf8").includes('"jose"'));
  const docker = existsSync(join(dir, "Dockerfile")) || existsSync(join(dir, "docker-compose.yml"));

  return {
    database: orm ? (mongo ? "mongodb" : "postgres") : undefined,
    orm,
    extras: extras.filter((e) => e !== "redis" || !extras.includes("bullmq")),
    auth: deps["better-auth"] ? "better-auth" : jwt ? "jwt" : undefined,
    docker: docker
      ? {
          dockerfile: existsSync(join(dir, "Dockerfile")),
          compose: existsSync(join(dir, "docker-compose.yml")),
          app: existsSync(join(dir, "docker-compose.yml")),
        }
      : undefined,
  };
}

const PACKAGE_MANAGERS: readonly PackageManager[] = ["pnpm", "yarn", "bun", "npm"];

// The sabit project in `dir`: undefined when there's no package.json with a @sabit adapter.
export function detectProject(dir: string): Project | undefined {
  const file = join(dir, "package.json");

  if (!existsSync(file)) return undefined;
  const pkg = JSON.parse(readFileSync(file, "utf8")) as {
    name?: string;
    packageManager?: string;
    dependencies?: Record<string, string>;
  };
  const framework = FRAMEWORKS.find((f) => pkg.dependencies?.[`@sabit/${f.id}`]);

  if (!framework) return undefined;
  const lockfiles: Array<[string, PackageManager]> = [
    ["pnpm-lock.yaml", "pnpm"],
    ["pnpm-workspace.yaml", "pnpm"],
    ["yarn.lock", "yarn"],
    ["bun.lock", "bun"],
    ["package-lock.json", "npm"],
  ];
  const pm =
    lockfiles.find(([lock]) => existsSync(join(dir, lock)))?.[1] ??
    PACKAGE_MANAGERS.find((m) => pkg.packageManager?.startsWith(`${m}@`)) ??
    PACKAGE_MANAGERS.find((m) => process.env.npm_config_user_agent?.startsWith(`${m}/`)) ??
    "npm";
  const npmrc = join(dir, ".npmrc");
  const registry = existsSync(npmrc) ? readFileSync(npmrc, "utf8") : "";

  return {
    dir,
    name: pkg.name ?? "app",
    framework,
    pm,
    ext: detectImportExtension(dir),
    single: detectQuoteStyle(dir) === "single",
    alias: detectAlias(dir),
    repo: Object.values(pkg.dependencies ?? {}).some((v) => v.startsWith("workspace:")),
    localRegistry: /\/\/(localhost|127\.0\.0\.1)[:/]/.test(registry),
  };
}
