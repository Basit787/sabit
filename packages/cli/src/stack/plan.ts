import { envFile } from "../templates/index.ts";
import { addAccessRuleStore } from "./access-rules.ts";
import { addBetterAuthModels, betterAuthPlan, jwtPlan } from "./auth.ts";
import { EXTRA_PLANS } from "./extras.ts";
import { ORM_PLANS } from "./orms.ts";
import { addProductsExample } from "./products.ts";
import {
  REPOSITORY_PATHS,
  REPOSITORY_PATTERN_SUFFIX,
  repositoryFile,
  repositoryPatternFile,
} from "./repository.ts";
import { addDatabaseRoles } from "./roles.ts";
import type { Orm, Stack, StackContext, StackPlan } from "./types.ts";
import { addAccountFields } from "./users.ts";

// Whether a stack needs anything generated.
export function hasStack(stack: Stack): boolean {
  return stack.orm !== undefined || stack.extras.length > 0 || stack.auth !== undefined;
}

export function planStack(stack: Stack, context: StackContext): StackPlan {
  const plan: StackPlan = {
    files: [],
    imports: {},
    dependencies: {},
    devDependencies: {},
    scripts: {},
    env: [],
    ignore: [],
    entryImports: [],
    prepare: [],
    builds: {},
    prismaEngine: false,
  };

  if (!hasStack(stack)) return plan;

  if (stack.orm) {
    ORM_PLANS[stack.orm](plan, context, stack.database);
    if (stack.auth === "jwt") addAccountFields(plan);
    if (stack.auth === "better-auth") addBetterAuthModels(plan, stack.orm);
    plan.files.push(
      ["src/lib/db/repository.ts", repositoryFile(stack.orm, stack.database, context.ext)],
      [
        `src/routes/users/users${REPOSITORY_PATTERN_SUFFIX}`,
        repositoryPatternFile(stack.orm, "users", REPOSITORY_PATHS, ""),
      ],
    );
  }

  if (stack.orm) addProductsExample(plan, stack.orm, context.ext);

  for (const extra of stack.extras) EXTRA_PLANS[extra](plan, context);
  if (stack.auth === "jwt") jwtPlan(plan, context, stack.orm, stack.database);
  if (stack.auth === "better-auth") betterAuthPlan(plan, context, stack.orm, stack.database);
  if (stack.auth) addAccessRuleStore(plan, stack.orm, context.ext);
  // After the auth files, which it extends with permissions.
  if (stack.auth && stack.orm && stack.roles === "database") {
    addDatabaseRoles(plan, stack.orm, context.ext);
  }
  plan.files.unshift([
    "src/lib/config/env.ts",
    envFile(plan.env.map((line) => line.split("=")[0] as string)),
  ]);

  return plan;
}

// Local database name derived from the package name.
export function databaseName(name: string): string {
  return name.replace(/[^a-z0-9_]/g, "_");
}

// The ORM a project uses, from its package.json dependencies.
export function detectOrm(dependencies: Record<string, string>): Orm | undefined {
  if (dependencies["@typegoose/typegoose"]) return "typegoose";
  if (dependencies.mongoose) return "mongoose";
  if (dependencies["drizzle-orm"]) return "drizzle";
  if (dependencies.kysely) return "kysely";
  if (dependencies["@prisma/client"]) return "prisma";

  return undefined;
}
