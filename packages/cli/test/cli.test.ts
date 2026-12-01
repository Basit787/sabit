import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { run } from "../src/index.ts";
import { captureOutput, tempProject } from "./helpers.ts";

describe("sabit", () => {
  it("prints help listing every command", async () => {
    const out = captureOutput();

    expect(await run([], { out })).toBe(0);
    const help = out.lines.join("\n");

    for (const name of ["init", "dev", "add", "routes", "generate"]) expect(help).toContain(name);
  });

  it("prints command help", async () => {
    const out = captureOutput();

    expect(await run(["add", "--help"], { out })).toBe(0);
    expect(out.lines[0]).toMatch(/^Usage: sabit add <resource/);
  });

  it("rejects unknown commands and options", async () => {
    const out = captureOutput();

    expect(await run(["deploy"], { out })).toBe(1);
    expect(out.errors[0]).toMatch(/Unknown command "deploy"/);
    expect(await run(["add", "users", "--nope"], { out })).toBe(1);
    expect(out.errors[1]).toMatch(/Unknown option '--nope'/);
  });

  describe("add + routes", () => {
    it("scaffolds resources into src/routes and lists them", async () => {
      const cwd = await tempProject();
      const out = captureOutput();

      expect(await run(["add", "users", "posts"], { cwd, out })).toBe(0);
      expect(out.lines).toEqual([
        "  created  src/routes/users/api.ts  →  GET, POST /users",
        "  created  src/routes/users/[id]/api.ts  →  GET, PUT, PATCH, DELETE /users/:id",
        "  created  src/routes/users/schema.ts",
        "  created  src/lib/async-handler.ts",
        "  created  src/lib/http-errors.ts",
        "  created  test/request.ts",
        "  created  test/routes/users/api.test.ts",
        "  created  test/routes/users/[id]/api.test.ts",
        "  created  src/routes/posts/api.ts  →  GET, POST /posts",
        "  created  src/routes/posts/[id]/api.ts  →  GET, PUT, PATCH, DELETE /posts/:id",
        "  created  src/routes/posts/schema.ts",
        "  created  test/routes/posts/api.test.ts",
        "  created  test/routes/posts/[id]/api.test.ts",
      ]);

      const list = captureOutput();

      expect(await run(["routes"], { cwd, out: list })).toBe(0);
      expect(list.lines).toEqual([
        "METHODS                   PATH         FILE",
        "GET, POST                 /posts       posts/api.ts",
        "GET, PUT, PATCH, DELETE   /posts/:id   posts/[id]/api.ts",
        "GET, POST                 /users       users/api.ts",
        "GET, PUT, PATCH, DELETE   /users/:id   users/[id]/api.ts",
        "",
        "4 routes in src/routes",
      ]);
    });

    it("accepts generate route as the long form", async () => {
      const cwd = await tempProject();
      const out = captureOutput();

      expect(await run(["generate", "route", "orders", "--no-item"], { cwd, out })).toBe(0);
      expect(out.lines).toEqual([
        "  created  src/routes/orders/api.ts  →  GET, POST /orders",
        "  created  src/routes/orders/schema.ts",
        "  created  src/lib/async-handler.ts",
        "  created  src/lib/http-errors.ts",
        "  created  test/request.ts",
        "  created  test/routes/orders/api.test.ts",
      ]);
    });

    it("explains invalid names without a stack trace", async () => {
      const cwd = await tempProject();
      const out = captureOutput();

      expect(await run(["add", "user-[id]"], { cwd, out })).toBe(1);
      expect(out.errors[0]).toMatch(/mixes static text and a dynamic segment/);
    });

    it("reports route problems from routes", async () => {
      const cwd = await tempProject();

      await run(["add", "users"], { cwd, out: captureOutput() });
      await writeFile(join(cwd, "src/routes/users/index.ts"), "export const GET = () => 1;\n");
      const out = captureOutput();

      expect(await run(["routes"], { cwd, out })).toBe(1);
      expect(out.errors[0]).toMatch(/conflicts with/);
    });
  });

  describe("init", () => {
    const expectedFiles = {
      express: [
        "src/index.ts",
        "src/routes/api.ts",
        "eslint.config.ts",
        ".prettierrc",
        ".gitignore",
      ],
      hono: ["src/index.ts", "src/routes/api.ts", "eslint.config.ts", ".prettierrc", ".gitignore"],
      fastify: [
        "src/index.ts",
        "src/routes/api.ts",
        "eslint.config.ts",
        ".prettierrc",
        ".gitignore",
      ],
      nest: [
        "src/main.ts",
        "src/middleware.ts",
        "src/app.module.ts",
        "src/sabit.route.ts",
        "src/routes/api.ts",
        "test/app.e2e-spec.ts",
        "nest-cli.json",
        "vitest.config.ts",
        ".gitignore",
      ],
    } as const;

    it.each(["express", "hono", "fastify", "nest"] as const)(
      "creates the %s starter",
      async (framework) => {
        const cwd = await tempProject();
        const out = captureOutput();

        expect(await run(["init", "my-app", "--framework", framework], { cwd, out })).toBe(0);
        const dir = join(cwd, "my-app");

        for (const file of expectedFiles[framework])
          expect(existsSync(join(dir, file)), file).toBe(true);

        expect(existsSync(join(dir, "_gitignore"))).toBe(false);

        const pkg = JSON.parse(await readFile(join(dir, "package.json"), "utf8"));

        expect(pkg.name).toBe("my-app");
        expect(pkg.type).toBe("module");
        expect(pkg.scripts.dev).toMatch(/^sabit dev/);
        expect(pkg.dependencies[`@sabit/${framework}`]).toBe("workspace:*");
        expect(JSON.stringify(pkg)).not.toContain("{{");

        expect(out.lines).toContain("  created  src/routes/users/api.ts");
        expect(out.lines).toContain("  created  src/middleware.ts");
        expect(existsSync(join(dir, "src/routes/docs"))).toBe(false);
        expect(await readFile(join(dir, "src/sabit.route.ts"), "utf8")).toContain(
          'apiDocs: { title: "my-app API" }',
        );
        expect(out.lines).toContain("  pnpm sabit setup");
        expect(JSON.parse(await readFile(join(dir, ".sabit/state.json"), "utf8")).features).toEqual(
          {
            extras: [],
          },
        );
      },
    );

    it("wires file routes into the Nest AppModule and runs nest through dev", async () => {
      const cwd = await tempProject();

      await run(["init", "--framework", "nest"], { cwd, out: captureOutput() });
      const appModule = await readFile(join(cwd, "src/app.module.ts"), "utf8");

      expect(appModule).toContain("FileRoutesModule.forRoot");
      const pkg = JSON.parse(await readFile(join(cwd, "package.json"), "utf8"));

      expect(pkg.scripts.dev).toBe('sabit dev --run "nest start --watch"');
    });

    it("replaces the default linter with Biome", async () => {
      const cwd = await tempProject();

      await run(["init", "--framework", "express", "--lint", "biome"], {
        cwd,
        out: captureOutput(),
      });
      expect(existsSync(join(cwd, "biome.json"))).toBe(true);
      expect(existsSync(join(cwd, "eslint.config.ts"))).toBe(false);
      expect(existsSync(join(cwd, ".prettierrc"))).toBe(false);
      const pkg = JSON.parse(await readFile(join(cwd, "package.json"), "utf8"));

      expect(pkg.scripts.lint).toBe("biome check .");
      expect(pkg.devDependencies["@biomejs/biome"]).toMatch(/^\^2\./);
      expect(pkg.devDependencies.eslint).toBeUndefined();
      expect(pkg.devDependencies.prettier).toBeUndefined();
    });

    it("enables parameter decorators when Nest uses Biome", async () => {
      const cwd = await tempProject();

      await run(["init", "--framework", "nest", "--lint", "biome"], { cwd, out: captureOutput() });
      const biome = JSON.parse(await readFile(join(cwd, "biome.json"), "utf8"));

      expect(biome.javascript.parser.unsafeParameterDecoratorsEnabled).toBe(true);
      expect(existsSync(join(cwd, ".oxlintrc.json"))).toBe(false);
      const pkg = JSON.parse(await readFile(join(cwd, "package.json"), "utf8"));

      expect(pkg.devDependencies.oxlint).toBeUndefined();
    });

    it("can skip linting entirely", async () => {
      const cwd = await tempProject();

      await run(["init", "--framework", "hono", "--lint", "none"], { cwd, out: captureOutput() });
      const pkg = JSON.parse(await readFile(join(cwd, "package.json"), "utf8"));

      expect(pkg.scripts.lint).toBeUndefined();
      expect(pkg.scripts.format).toBeUndefined();
      expect(existsSync(join(cwd, "biome.json"))).toBe(false);
    });

    it("rejects unknown package managers", async () => {
      const cwd = await tempProject();
      const out = captureOutput();

      expect(await run(["init", "--framework", "hono", "--pm", "deno"], { cwd, out })).toBe(1);
      expect(out.errors[0]).toMatch(/Unknown package manager "deno"/);
    });

    it("rejects unknown linters", async () => {
      const cwd = await tempProject();
      const out = captureOutput();

      expect(await run(["init", "--framework", "hono", "--lint", "tslint"], { cwd, out })).toBe(1);
      expect(out.errors[0]).toMatch(/Unknown --lint "tslint"/);
    });

    it("needs --framework when it can't prompt", async () => {
      const cwd = await tempProject();
      const out = captureOutput();

      expect(await run(["init"], { cwd, out, interactive: false })).toBe(1);
      expect(out.errors[0]).toMatch(/--framework/);
    });

    it("keeps existing files and merges into an existing package.json", async () => {
      const cwd = await tempProject();

      await writeFile(
        join(cwd, "package.json"),
        JSON.stringify({ name: "mine", type: "module", scripts: { dev: "my-dev" } }),
      );
      await run(["init", "--framework", "hono"], { cwd, out: captureOutput() });
      const out = captureOutput();

      expect(await run(["init", "--framework", "express"], { cwd, out })).toBe(0);

      expect(await readFile(join(cwd, "src/index.ts"), "utf8")).toContain("hono");
      const pkg = JSON.parse(await readFile(join(cwd, "package.json"), "utf8"));

      expect(pkg.name).toBe("mine");
      expect(pkg.scripts.dev).toBe("my-dev");
      expect(Object.keys(pkg.dependencies)).toEqual(
        expect.arrayContaining(["@sabit/hono", "@sabit/express", "express", "hono"]),
      );
      expect(existsSync(join(cwd, "src/routes/users/api.ts.sabit-new"))).toBe(false);
    });
  });

  describe("setup", () => {
    it("refuses outside a sabit project", async () => {
      const cwd = await tempProject();
      const out = captureOutput();

      expect(await run(["setup", "auth", "--no-install"], { cwd, out })).toBe(1);
      expect(out.errors[0]).toMatch(/No sabit project here/);
    });

    it("asks for feature names when there is no terminal for the menu", async () => {
      const cwd = await tempProject();

      await run(["init", "--framework", "hono"], { cwd, out: captureOutput() });
      const out = captureOutput();

      expect(await run(["setup", "--no-install"], { cwd, out })).toBe(1);
      expect(out.errors[0]).toMatch(/Name what to add/);
    });

    it("adds auth and Docker to a plain project and records them", async () => {
      const cwd = await tempProject();

      await run(["init", "--framework", "hono"], { cwd, out: captureOutput() });
      const out = captureOutput();

      expect(await run(["setup", "auth", "docker", "--no-install"], { cwd, out })).toBe(0);

      expect(await readFile(join(cwd, "src/lib/auth/utils/jwt.ts"), "utf8")).toContain(
        "jsonwebtoken",
      );
      expect(existsSync(join(cwd, "src/routes/auth/login/api.ts"))).toBe(true);
      expect(existsSync(join(cwd, "Dockerfile"))).toBe(true);
      expect(existsSync(join(cwd, "docker-compose.yml"))).toBe(true);
      const state = JSON.parse(await readFile(join(cwd, ".sabit/state.json"), "utf8"));

      expect(state.features.auth).toBe("jwt");
      expect(state.features.docker).toEqual({ dockerfile: true, compose: true, app: true });
      expect(out.lines).toContain("  pnpm sabit setup");
    });

    it("keeps a file you changed and writes sabit's version next to it", async () => {
      const cwd = await tempProject();

      await run(["init", "--framework", "express"], { cwd, out: captureOutput() });
      await writeFile(join(cwd, "src/lib/auth/index.ts"), "export const mine = true;\n");
      const out = captureOutput();

      expect(await run(["setup", "auth", "--no-install"], { cwd, out })).toBe(0);

      expect(await readFile(join(cwd, "src/lib/auth/index.ts"), "utf8")).toBe(
        "export const mine = true;\n",
      );
      expect(await readFile(join(cwd, "src/lib/auth/index.ts.sabit-new"), "utf8")).toContain(
        "Custom JWT",
      );
      expect(out.lines.join("\n")).toMatch(/kept {5}src\/lib\/auth\/index.ts \(you changed it\)/);
    });

    it("adds Better Auth on the project's database", async () => {
      const cwd = await tempProject();

      await run(["init", "--framework", "express"], { cwd, out: captureOutput() });
      const args = ["setup", "auth", "--auth", "better-auth", "--no-install"];
      const refused = captureOutput();

      expect(await run(args, { cwd, out: refused })).toBe(1);
      expect(refused.errors[0]).toMatch(/Better Auth keeps accounts in a database/);

      const out = captureOutput();

      expect(await run([...args, "--db", "postgres", "--orm", "drizzle"], { cwd, out })).toBe(0);
      expect(await readFile(join(cwd, "src/lib/auth/database.ts"), "utf8")).toContain(
        "drizzleAdapter",
      );
      expect(await readFile(join(cwd, "src/lib/db/schema.ts"), "utf8")).toContain(
        "export const sessions = pgTable(",
      );
      expect(existsSync(join(cwd, "src/routes/auth/login/api.ts"))).toBe(true);
      expect(await readFile(join(cwd, "src/middleware.ts"), "utf8")).toContain('"/auth/me": true');
      const pkg = JSON.parse(await readFile(join(cwd, "package.json"), "utf8"));

      expect(pkg.dependencies["better-auth"]).toBeDefined();
      expect(await readFile(join(cwd, ".env.example"), "utf8")).toContain(
        "BETTER_AUTH_SECRET=replace-with",
      );
      expect(out.lines.join("\n")).toContain("POST /auth/login");
      expect(await readFile(join(cwd, ".env.example"), "utf8")).not.toContain("ADMIN_");

      // Access rules admins change at runtime: the table, the lookup and admin-only routes.
      expect(await readFile(join(cwd, "src/lib/db/schema.ts"), "utf8")).toContain(
        "export const accessRules = pgTable(",
      );
      expect(await readFile(join(cwd, "src/lib/auth/access.ts"), "utf8")).toContain(
        "accessRuleRepository",
      );
      expect(existsSync(join(cwd, "src/routes/admin/access/[id]/api.ts"))).toBe(true);
      const middleware = await readFile(join(cwd, "src/middleware.ts"), "utf8");

      expect(middleware).toContain('"/admin/access": "access:manage"');
      // Roles and permissions: stored in the database, managed through /admin/roles.
      expect(await readFile(join(cwd, "src/lib/auth/roles.ts"), "utf8")).toContain(
        "roleRepository",
      );
      expect(existsSync(join(cwd, "src/routes/admin/roles/[id]/api.ts"))).toBe(true);
      expect(await readFile(join(cwd, "src/lib/db/schema.ts"), "utf8")).toContain(
        'pgTable(\n  "roles"',
      );
      expect(middleware).toContain("await accessFor(ctx, access[ctx.route as RoutePattern])");
      expect(await readFile(join(cwd, "test/request.ts"), "utf8")).toContain(
        "access-rules.repository.pattern",
      );
    });

    it("says so when there is nothing to add", async () => {
      const cwd = await tempProject();

      await run(["init", "--framework", "fastify"], { cwd, out: captureOutput() });
      await run(["setup", "auth", "--no-install"], { cwd, out: captureOutput() });
      const out = captureOutput();

      expect(await run(["setup", "auth", "--no-install"], { cwd, out })).toBe(0);
      expect(out.lines).toContain("Nothing to set up.");
    });
  });

  describe("dev", () => {
    it("explains a missing entry", async () => {
      const cwd = await tempProject();
      const out = captureOutput();

      expect(await run(["dev", "--no-scaffold"], { cwd, out })).toBe(1);
      expect(out.errors[0]).toMatch(/looked for src\/index.ts, src\/server.ts, src\/main.ts/);
    });

    it("runs a custom command with --run and returns its exit code", async () => {
      const cwd = await tempProject();
      const out = captureOutput();
      const code = await run(["dev", "--no-scaffold", "--run", 'node -e "process.exit(3)"'], {
        cwd,
        out,
      });

      expect(code).toBe(3);
    });
  });
});
