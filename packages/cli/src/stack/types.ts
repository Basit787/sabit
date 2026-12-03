import type { AuthKind } from "../auth-files/index.ts";

/*
 * What `sabit init` can add: a database with its ORM, extra services and auth. Each adds dependencies,
 * scripts, .env entries and plain modules that routes import directly, the same in every framework.
 */

export type Database = "postgres" | "mongodb";
export type Orm = "prisma" | "drizzle" | "kysely" | "mongoose" | "typegoose";
export type Extra = "redis" | "bullmq" | "kafka" | "rabbitmq" | "mailpit" | "websocket";
// Where roles live: the typed ROLES list in code, or a roles table with permissions (auth + database).
export type RolesStore = "code" | "database";

// The ORMs offered for each database, first one is the default.
export const ORMS: Record<Database, readonly Orm[]> = {
  postgres: ["prisma", "drizzle", "kysely"],
  mongodb: ["mongoose", "typegoose", "prisma"],
};

/*
 * The chosen stack: database, ORM, extras, and `auth` (custom JWT in cookies, refresh tokens rotated in
 * the database).
 */
export interface Stack {
  readonly database?: Database | undefined;
  readonly orm?: Orm | undefined;
  readonly extras: readonly Extra[];
  readonly auth?: AuthKind | undefined;
  readonly roles?: RolesStore | undefined;
}

/*
 * What a stack adds: files, package.json imports and dependencies, scripts, .env lines, ignored paths,
 * entry imports (queue workers), commands before dev/build, pnpm install-script approvals, and
 * `prismaEngine` (Prisma 6 on MongoDB: images regenerate the client and need OpenSSL).
 */
export interface StackPlan {
  readonly files: Array<[string, string]>;
  readonly imports: Record<string, string>;
  readonly dependencies: Record<string, string>;
  readonly devDependencies: Record<string, string>;
  readonly scripts: Record<string, string>;
  readonly env: string[];
  readonly ignore: string[];
  readonly entryImports: string[];
  readonly prepare: string[];
  readonly builds: Record<string, boolean>;
  prismaEngine: boolean;
}

/*
 * The project name (database name, client ids), its import extension (.ts, or .js for NestJS) and whether
 * it's NestJS (compiled to dist/ by tsc, so scripts run the compiled files).
 */
export interface StackContext {
  readonly name: string;
  readonly ext: ".ts" | ".js";
  readonly nest: boolean;
}
