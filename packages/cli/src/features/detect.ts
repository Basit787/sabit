import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { FRAMEWORKS } from "../frameworks.ts";
import type { PackageManager } from "../project.ts";
import { detectAlias, detectImportExtension, detectQuoteStyle } from "../scaffold.ts";
import { detectOrm } from "../stack/index.ts";
import type { Features, Project, State } from "./types.ts";

export const sha = (content: string) => createHash("sha256").update(content).digest("hex");

// Where older projects kept the state, inside the project; moved out on the next write.
const LEGACY_STATE_FILES = [".sabit/state.json", "sabit.json"];

/*
 * Where sabit keeps what it set up (features, and a fingerprint of every file it wrote): outside the
 * project, in ~/.sabit/projects/<id of the project folder>/state.json (SABIT_HOME moves ~/.sabit).
 * Without it (another machine, a fresh clone) sabit reads the features from the project's files.
 */
export function stateFile(dir: string): string {
  const root = resolve(dir);
  const id = sha(existsSync(root) ? realpathSync(root) : root).slice(0, 16);

  return join(process.env.SABIT_HOME ?? join(homedir(), ".sabit"), "projects", id, "state.json");
}

export function readState(dir: string): State | undefined {
  const file = [stateFile(dir), ...LEGACY_STATE_FILES.map((name) => join(dir, name))].find(
    existsSync,
  );

  if (!file) return undefined;

  const state = JSON.parse(readFileSync(file, "utf8")) as Partial<State>;

  return { features: state.features ?? { extras: [] }, files: state.files ?? {} };
}

// Saves the state outside the project (stateFile), removing a copy an older sabit kept inside it.
export function writeState(dir: string, state: State): void {
  const file = stateFile(dir);

  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ project: resolve(dir), ...state }, null, 2)}\n`);
  for (const name of LEGACY_STATE_FILES) rmSync(join(dir, name), { force: true });
  const legacyDir = join(dir, ".sabit");
  if (existsSync(legacyDir) && readdirSync(legacyDir).length === 0)
    rmSync(legacyDir, { recursive: true });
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
      ["ws", "websocket"],
    ] as const
  ).flatMap(([dep, extra]) => (deps[dep] ? [extra] : []));
  const legacy = join(dir, "src/auth.ts");
  const jwt =
    existsSync(join(dir, "src/lib/auth/lib/jwt.ts")) ||
    existsSync(join(dir, "src/lib/auth/utils/jwt.ts")) ||
    existsSync(join(dir, "src/auth/utils/jwt.ts")) ||
    (existsSync(legacy) && readFileSync(legacy, "utf8").includes('"jose"'));
  const docker = existsSync(join(dir, "Dockerfile")) || existsSync(join(dir, "docker-compose.yml"));

  return {
    database: orm ? (mongo ? "mongodb" : "postgres") : undefined,
    orm,
    extras: extras.filter((e) => e !== "redis" || !extras.includes("bullmq")),
    auth: deps["better-auth"] ? "better-auth" : jwt ? "jwt" : undefined,
    roles: existsSync(join(dir, "src/routes/admin/roles"))
      ? "database"
      : deps["better-auth"] || jwt
        ? "code"
        : undefined,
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
