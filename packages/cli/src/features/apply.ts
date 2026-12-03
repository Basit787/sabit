import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import {
  ACCOUNTS_SCHEMA,
  AUTH_ACCESS,
  adminHint,
  authPlaceholderFile,
  LEGACY_AUTH_FILES,
  OLD_AUTH_ROUTES,
} from "../auth-files/index.ts";
import type { Output } from "../command.ts";
import { execBin, runScript } from "../project.ts";
import {
  addAccessRules,
  COLLECTION_ACCESS,
  LIB_DIR,
  OLD_PERMISSION_ITEM_ACCESS,
  OLD_USERS_ACCESS,
  planScaffold,
  replaceAccessRule,
  testLocation,
} from "../scaffold.ts";
import {
  ACCESS_ADMIN_RULES,
  DATABASE_ACCOUNTS_SCHEMA,
  type Extra,
  planStack,
  ROLES_ACCESS,
  ROLES_FILE,
  usersCollectionRoute,
  usersItemRoute,
} from "../stack/index.ts";
import {
  authFlowTest,
  collectionRouteTest,
  composeFile,
  dockerfile,
  dockerignoreFile,
  itemRouteTest,
  MEMORY_TEST_REPOSITORY,
  OLD_DOCS_FILES,
  requestHelperFile,
  type Service,
} from "../templates/index.ts";
import { readState, sha, writeState } from "./detect.ts";
import {
  addEntryImports,
  appendLines,
  mergeEnv,
  mergePackageJson,
  mergePnpmBuilds,
  sourceFiles,
} from "./merge.ts";
import type { Features, Project, State } from "./types.ts";

/*
 * Writes files without overwriting your changes: a file is written when it's missing or still exactly
 * what sabit last wrote (its fingerprint in sabit's state); otherwise sabit's version goes next to it.
 */
class Writer {
  readonly dir: string;
  readonly state: State;
  readonly out: Output;

  constructor(dir: string, state: State, out: Output) {
    this.dir = dir;
    this.state = state;
    this.out = out;
  }

  async write(file: string, content: string): Promise<void> {
    const target = join(this.dir, file);

    if (existsSync(target)) {
      const current = await readFile(target, "utf8");

      if (current === content) {
        this.state.files[file] = sha(content);

        return;
      }

      if (this.state.files[file] !== sha(current)) {
        await writeFile(`${target}.sabit-new`, content);
        this.out.log(`  kept     ${file} (you changed it); sabit's version: ${file}.sabit-new`);

        return;
      }

      await writeFile(target, content);
      this.state.files[file] = sha(content);
      this.out.log(`  updated  ${file}`);

      return;
    }

    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
    this.state.files[file] = sha(content);
    this.out.log(`  created  ${file}`);
  }

  async remove(file: string): Promise<void> {
    const target = join(this.dir, file);

    if (!existsSync(target)) return;

    if (this.state.files[file] !== sha(await readFile(target, "utf8"))) {
      this.out.log(`  kept     ${file} (you changed it); it no longer fits, remove it if unused`);

      return;
    }

    await rm(target);
    delete this.state.files[file];
    this.out.log(`  removed  ${file}`);
  }
}

// Containers docker-compose.yml runs for the extras (BullMQ brings Redis).
function composeServices(extras: readonly Extra[]): Service[] {
  const services: Service[] = [];

  if (extras.includes("redis") || extras.includes("bullmq")) services.push("redis");

  for (const service of ["kafka", "rabbitmq", "mailpit"] as const) {
    if (extras.includes(service)) services.push(service);
  }

  return services;
}

/*
 * Brings the project to `features`: its files (users routes for memory, a database or accounts; auth;
 * stack; Docker), package.json, .env, ignore files, entry imports and pnpm settings, then sabit's state.
 * Returns the next steps to print. Files you changed are kept (see Writer).
 */
export async function applyFeatures(
  project: Project,
  features: Features,
  out: Output,
): Promise<Array<[string, string]>> {
  const { dir, ext, framework, pm } = project;
  const nest = framework.id === "nest";
  const quoted = (source: string) => (project.single ? source.replaceAll('"', "'") : source);
  const state = readState(dir) ?? { features: { extras: [] }, files: {} };
  const writer = new Writer(dir, state, out);
  const stack = {
    database: features.database,
    orm: features.orm,
    extras: features.extras,
    auth: features.auth,
    roles: features.roles,
  };
  const databaseRoles = Boolean(features.auth && features.orm && features.roles === "database");
  const plan = planStack(stack, { name: project.name, ext, nest });
  const services = composeServices(features.extras);
  const docker = features.docker;
  const compose = docker?.compose && (docker.app || features.database || services.length > 0);

  if (compose) {
    plan.scripts["docker:up"] = docker?.app
      ? "docker compose up --build --renew-anon-volumes"
      : "docker compose up -d";
    plan.scripts["docker:down"] = "docker compose down";
  }

  for (const [file, content] of plan.files) {
    if (file === "src/lib/config/env.ts") continue;
    await writer.write(file, file.endsWith(".ts") ? quoted(content) : content);
  }

  if (!features.auth) await writer.write("src/lib/auth/index.ts", quoted(authPlaceholderFile()));
  // Roles in code (the typed ROLES list); with database roles the plan wrote src/lib/auth/roles.ts.
  if (!databaseRoles) await writer.write("src/lib/auth/roles.ts", quoted(ROLES_FILE));
  for (const file of LEGACY_AUTH_FILES) await writer.remove(file);
  for (const file of [...OLD_DOCS_FILES, ...OLD_AUTH_ROUTES]) await writer.remove(file);

  for (const folder of [
    "src/routes/docs/openapi.json",
    "src/routes/docs",
    "src/routes/auth/[...all]",
  ]) {
    await removeIfEmpty(join(dir, folder));
  }

  await exportAccessList(dir, out);
  await useAuthFolder(writer, ext, out);
  await useAccessFor(dir, out);

  const suffix = nest ? ".spec.ts" : ".test.ts";
  const style = {
    importExtension: ext,
    quote: project.single ? "single" : "double",
    alias: project.alias,
    nest,
  } as const;

  for (const file of planScaffold("users", { ...style, authIn: "middleware" })) {
    const item = file.file.includes("[");
    const route = `src/routes/${file.file}`;
    const test = `test/routes/${file.file.replace(/\.ts$/, suffix)}`;

    if (file.file.startsWith(LIB_DIR)) {
      await writer.write(`src/lib/${file.file.slice(LIB_DIR.length)}`, file.content);
    } else if (features.auth) {
      if (file.kind !== "route")
        await writer.write(
          route,
          quoted(databaseRoles ? DATABASE_ACCOUNTS_SCHEMA : ACCOUNTS_SCHEMA),
        );
      else await writer.remove(test);
    } else if (features.orm && file.kind === "route") {
      await writer.write(route, quoted(item ? usersItemRoute(ext) : usersCollectionRoute(ext)));
      const at = testLocation(file.file, ext, undefined, project.alias);

      await writer.write(
        test,
        quoted((item ? itemRouteTest : collectionRouteTest)(file.pattern, "user", at)),
      );
    } else {
      await writer.write(route, file.content);
      if (file.test) await writer.write(test, file.test);
    }
  }

  const treeImport =
    project.alias === "@"
      ? "@/sabit.route"
      : project.alias
        ? `#src/sabit.route${ext}`
        : `../src/sabit.route${ext}`;
  const accessRules = Boolean(features.auth && features.orm);
  // Without auth, the users routes use the database; test/request.ts keeps them in memory.
  const usersInMemory = Boolean(features.orm && !features.auth);

  await writer.write(
    "test/request.ts",
    quoted(
      requestHelperFile(
        treeImport,
        features.auth,
        accessRules,
        usersInMemory,
        Boolean(features.orm),
        ext,
        databaseRoles,
      ),
    ),
  );

  if (features.auth === "jwt" || features.orm) {
    await writer.write("test/memory.ts", quoted(MEMORY_TEST_REPOSITORY));
  }

  // The /products example (projects with a database): its tests, like those of `sabit add`.
  if (features.orm) {
    for (const file of planScaffold("products", { ...style, authIn: "middleware" })) {
      if (file.kind !== "route") continue;
      const at = testLocation(file.file, ext, undefined, project.alias);
      const test = file.file.includes("[") ? itemRouteTest : collectionRouteTest;

      await writer.write(
        `test/routes/${file.file.replace(/\.ts$/, suffix)}`,
        quoted(test(file.pattern, "product", at)),
      );
    }
  }

  if (features.auth) {
    await writer.write(`test/routes/auth/flow${suffix}`, quoted(authFlowTest(ext, features.auth)));
  }

  // Who may call what: the users routes' rules, and the auth routes when there's authentication.
  const routesDir = join(dir, "src/routes");
  const quote = project.single ? "single" : "double";
  const users = planScaffold("users", { ...style, authIn: "middleware" });

  await addAccessRules(routesDir, users, quote);

  if (features.orm) {
    await addAccessRules(
      routesDir,
      planScaffold("products", { ...style, authIn: "middleware" }),
      quote,
    );
  }

  if (features.auth) {
    const access: Record<string, string> = {
      ...AUTH_ACCESS[features.auth],
      ...(accessRules ? ACCESS_ADMIN_RULES : {}),
      ...(databaseRoles ? ROLES_ACCESS : {}),
    };

    await replaceAccessRule(
      routesDir,
      "/users",
      ["{ POST: true }", COLLECTION_ACCESS, OLD_USERS_ACCESS],
      access["/users"] as string,
      quote,
    );
    await replaceAccessRule(
      routesDir,
      "/users/[id]",
      [
        '{ PUT: true, PATCH: true, DELETE: "admin" }',
        OLD_USERS_ACCESS,
        OLD_PERMISSION_ITEM_ACCESS("users"),
      ],
      access["/users/[id]"] as string,
      quote,
    );
    await addAccessRules(
      routesDir,
      Object.entries(access).map(([pattern, access]) => ({
        file: "",
        kind: "route" as const,
        pattern,
        methods: [],
        content: "",
        access,
      })),
      quote,
    );
  }

  if (docker?.dockerfile) {
    const main = nest ? "dist/main.js" : "dist/index.js";
    const options = { prismaEngine: plan.prismaEngine, localRegistry: project.localRegistry };

    await writer.write("Dockerfile", dockerfile(pm, main, options));
    await writer.write(".dockerignore", dockerignoreFile());
  }

  if (compose) {
    const choice = {
      app: docker?.app ?? false,
      database: features.database,
      services,
      localRegistry: project.localRegistry,
      websocket: features.extras.includes("websocket"),
    };

    await writer.write("docker-compose.yml", composeFile(project.name, choice));
  }

  await mergePackageJson(dir, plan, out);
  await mergeEnv(dir, plan.env, out);
  await appendLines(dir, ".gitignore", plan.ignore);
  await appendLines(dir, ".prettierignore", plan.ignore);
  await addEntryImports(dir, nest, ext, project.single, plan.entryImports, out);
  const builds = { ...(nest ? {} : { esbuild: false }), ...plan.builds };

  if (pm === "pnpm" && !project.repo) await mergePnpmBuilds(dir, builds);

  state.features = features;
  writeState(dir, state);

  const steps: Array<[string, string]> = [];

  if (compose && docker?.app) {
    steps.push([runScript(pm, "docker:up"), "run everything in Docker, reloading on save"]);
  } else if (compose) {
    steps.push([runScript(pm, "docker:up"), "start the database and services"]);
  } else if (features.database || features.extras.length > 0) {
    steps.push([
      "",
      `Point the URLs in .env at running servers, or let Docker run them: ${execBin(pm)} setup docker`,
    ]);
  }

  if (features.orm === "drizzle") {
    steps.push([
      `${runScript(pm, "db:generate")} && ${runScript(pm, "db:migrate")}`,
      "create the tables",
    ]);
  } else if (
    (features.orm === "prisma" && features.database === "postgres") ||
    features.orm === "kysely"
  ) {
    steps.push([
      runScript(pm, "db:migrate"),
      `create the tables (${runScript(pm, "dev")} also does it)`,
    ]);
  }

  if (features.auth) steps.push(["", adminHint(features.auth)]);

  return steps;
}

/*
 * Projects from before src/auth/ import src/auth.ts and src/db/seed.ts: points every import in src/
 * and test/ at src/lib/auth/ instead. Only the paths change; files sabit wrote keep their fingerprint.
 */
async function useAuthFolder(writer: Writer, ext: string, out: Output): Promise<void> {
  const moves: Array<[RegExp, string]> = [
    [new RegExp(`(["'])(#src|\\.)/auth\\${ext}\\1`, "g"), `$1$2/lib/auth/index${ext}$1`],
    [new RegExp(`(["'])(#src|\\.)/db/seed\\${ext}\\1`, "g"), `$1$2/lib/auth/seed${ext}$1`],
  ];

  for (const name of await sourceFiles(writer.dir, ["src", "test"])) {
    const content = await readFile(join(writer.dir, name), "utf8");
    const moved = moves.reduce((text, [from, to]) => text.replace(from, to), content);

    if (moved === content) continue;
    await writeFile(join(writer.dir, name), moved);
    if (writer.state.files[name] === sha(content)) writer.state.files[name] = sha(moved);
    out.log(`  updated  ${name}`);
  }
}

// Removes `dir` if it's an empty folder (one the old docs or auth files left behind).
async function removeIfEmpty(dir: string): Promise<void> {
  if (existsSync(dir) && (await readdir(dir)).length === 0) await rm(dir, { recursive: true });
}

// The API docs read the access list, so src/middleware.ts from before them gets `export` on it.
async function exportAccessList(dir: string, out: Output): Promise<void> {
  const file = join(dir, "src/middleware.ts");

  if (!existsSync(file)) return;
  const content = await readFile(file, "utf8");

  if (!/^const access\b/m.test(content)) return;
  await writeFile(file, content.replace(/^const access\b/m, "export const access"));
  out.log("  updated  src/middleware.ts");
}

/*
 * src/middleware.ts from before src/lib/auth/ answered `accessFor` asks it for each request's rule (the
 * database's, when admins changed it), so rules set through /admin/access apply.
 */
async function useAccessFor(dir: string, out: Output): Promise<void> {
  const file = join(dir, "src/middleware.ts");
  const auth = join(dir, "src/lib/auth/index.ts");

  if (!existsSync(file) || !existsSync(auth)) return;
  if (!(await readFile(auth, "utf8")).includes("accessFor")) return;
  const content = await readFile(file, "utf8");
  const check = "checkAccess(ctx, access[ctx.route as RoutePattern]);";
  const currentUser = /import \{ currentUser \} from (["'])\.\/auth\/index/;

  if (!content.includes(check) || !currentUser.test(content)) return;
  await writeFile(
    file,
    content
      .replace(check, "checkAccess(ctx, await accessFor(ctx, access[ctx.route as RoutePattern]));")
      .replace(currentUser, "import { accessFor, currentUser } from $1./auth/index"),
  );
  out.log("  updated  src/middleware.ts");
}
