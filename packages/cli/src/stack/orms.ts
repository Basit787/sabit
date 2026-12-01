import { databaseName } from "./plan.ts";
import type { Database, Orm, StackContext, StackPlan } from "./types.ts";

/*
 * Dependencies, scripts and files per ORM. Prisma's client is generated into node_modules/@prisma/client
 * (no output path to configure); its engine install script is allowed, esbuild's (drizzle-kit) skipped;
 * Typegoose pins the Mongoose versions it supports.
 */
export const ORM_PLANS: Record<
  Orm,
  (plan: StackPlan, context: StackContext, database: Database | undefined) => void
> = {
  prisma(plan, { name, ext }, database) {
    if (database === "mongodb") {
      prismaMongoPlan(plan, { name });

      return;
    }

    plan.dependencies["@prisma/client"] = "^7.10.1";
    plan.dependencies["@prisma/adapter-pg"] = "^7.10.1";
    plan.devDependencies.prisma = "^7.10.1";
    plan.scripts["db:generate"] = "prisma generate";
    plan.scripts["db:migrate"] = "prisma migrate dev";
    plan.scripts["db:studio"] = "prisma studio";
    plan.env.push(postgresUrl(name));
    plan.prepare.push("prisma generate");
    plan.builds["@prisma/engines"] = true;
    plan.builds.prisma = true;
    plan.files.push(
      [
        "prisma/schema.prisma",
        `// Your data model. After a change, run \`npm run db:migrate\` to update the database.
// https://www.prisma.io/docs/orm/prisma-schema

// The client is generated into node_modules/@prisma/client (\`npm run db:generate\`).
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  // Prisma 7 takes the URL from prisma.config.ts (DATABASE_URL in .env), not from here.
}

model User {
  id        String   @id @default(uuid())
  name      String
  createdAt DateTime @default(now())
}
`,
      ],
      [
        "prisma.config.ts",
        `import { ENV } from "./src/lib/config/env${ext}";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Not needed to generate the client, so a missing DATABASE_URL is fine there.
  datasource: { url: ENV.DATABASE_URL ?? "" },
});
`,
      ],
      [
        "src/lib/db/index.ts",
        `import { ENV } from "@/lib/config/env";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";

// The client is generated from prisma/schema.prisma (\`npm run db:generate\`).
export const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: ENV.DATABASE_URL }),
});
`,
      ],
    );
  },

  drizzle(plan, { name, ext }) {
    plan.dependencies["drizzle-orm"] = "^0.45.4";
    plan.dependencies.pg = "^8.23.1";
    plan.devDependencies["drizzle-kit"] = "^0.31.11";
    plan.builds.esbuild = false;
    plan.devDependencies["@types/pg"] = "^8.23.1";
    plan.scripts["db:generate"] = "drizzle-kit generate";
    plan.scripts["db:migrate"] = "drizzle-kit migrate";
    plan.scripts["db:studio"] = "drizzle-kit studio";
    plan.env.push(postgresUrl(name));
    plan.files.push(
      [
        "drizzle.config.ts",
        `import { ENV } from "./src/lib/config/env${ext}";
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/lib/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: ENV.DATABASE_URL ?? "" },
});
`,
      ],
      [
        "src/lib/db/schema.ts",
        `import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Your tables. After a change, run \`npm run db:generate\` and \`npm run db:migrate\`.
export const users = pgTable("users", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
`,
      ],
      [
        "src/lib/db/index.ts",
        `import { ENV } from "@/lib/config/env";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema${ext}";

export const db = drizzle(ENV.DATABASE_URL ?? "", { schema });
`,
      ],
    );
  },

  kysely(plan, { name, ext, nest }) {
    plan.dependencies.kysely = "^0.29.9";
    plan.dependencies.pg = "^8.23.1";
    plan.devDependencies["@types/pg"] = "^8.23.1";
    plan.scripts["db:migrate"] = nest
      ? "nest build && node dist/lib/db/migrate.js"
      : "node --import ./src/lib/config/aliases.ts src/lib/db/migrate.ts";
    plan.env.push(postgresUrl(name));
    plan.files.push(
      [
        "src/lib/db/index.ts",
        `import { ENV } from "@/lib/config/env";
import { type Generated, Kysely, PostgresDialect } from "kysely";
import pg from "pg";

// Your tables, as TypeScript types. Change them together with a migration in
// src/lib/db/migrations, then run \`npm run db:migrate\`.
export interface Database {
  users: {
    id: Generated<string>;
    name: string;
    created_at: Generated<Date>;
  };
}

export const db = new Kysely<Database>({
  dialect: new PostgresDialect({
    pool: new pg.Pool({ connectionString: ENV.DATABASE_URL }),
  }),
});
`,
      ],
      [
        "src/lib/db/migrations/0001_create_users.ts",
        `import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>) {
  await db.schema
    .createTable("users")
    .addColumn("id", "text", (col) => col.primaryKey().defaultTo(sql\`gen_random_uuid()::text\`))
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql\`now()\`))
    .execute();
}

export async function down(db: Kysely<unknown>) {
  await db.schema.dropTable("users").execute();
}
`,
      ],
      [
        "src/lib/db/migrate.ts",
        `import { promises as fs } from "node:fs";
import path from "node:path";
import { FileMigrationProvider, Migrator } from "kysely/migration";
import { db } from "./index${ext}";

// Applies every migration in ./migrations that hasn't run yet.
const migrator = new Migrator({
  db,
  provider: new FileMigrationProvider({
    fs,
    path,
    migrationFolder: path.join(import.meta.dirname, "migrations"),
  }),
});
const { error, results } = await migrator.migrateToLatest();
for (const result of results ?? []) {
  console.log(\`  \${result.status === "Success" ? "applied" : "failed "}  \${result.migrationName}\`);
}
await db.destroy();
if (error) {
  console.error(error);
  process.exitCode = 1;
}
`,
      ],
    );
  },

  mongoose(plan, context) {
    plan.dependencies.mongoose = "^9.12.2";
    mongoPlan(
      plan,
      context,
      `import { type InferSchemaType, model, Schema } from "mongoose";

const userSchema = new Schema(
  { name: { type: String, required: true, trim: true } },
  { timestamps: true },
);

export type UserDocument = InferSchemaType<typeof userSchema>;
export const UserModel = model("User", userSchema);
`,
    );
  },

  typegoose(plan, context) {
    plan.dependencies["@typegoose/typegoose"] = "^13.5.0";
    plan.dependencies.mongoose = "~9.9.5";
    mongoPlan(
      plan,
      context,
      `import { getModelForClass, modelOptions, prop } from "@typegoose/typegoose";

@modelOptions({ schemaOptions: { timestamps: true } })
export class User {
  @prop({ type: String, required: true, trim: true })
  public name!: string;

  // Set by the timestamps option.
  public createdAt?: Date;
}

export const UserModel = getModelForClass(User);
`,
    );
  },
};

// Local MongoDB URL. directConnection: the replica set Docker runs is reachable as localhost.
function mongoUrl(name: string): string {
  return `MONGODB_URI=mongodb://localhost:27017/${databaseName(name)}?directConnection=true`;
}

/*
 * Prisma 7 has no MongoDB driver adapter yet, so MongoDB projects use Prisma 6. `prisma` is a dependency,
 * not a dev dependency: the production image runs `prisma generate`.
 */
function prismaMongoPlan(plan: StackPlan, { name }: Pick<StackContext, "name">) {
  plan.dependencies["@prisma/client"] = "^6.19.3";
  plan.dependencies.prisma = "^6.19.3";
  plan.scripts["db:generate"] = "prisma generate";
  plan.scripts["db:push"] = "prisma db push";
  plan.scripts["db:studio"] = "prisma studio";
  plan.env.push(mongoUrl(name));
  plan.prepare.push("prisma generate");
  plan.builds["@prisma/client"] = true;
  plan.builds["@prisma/engines"] = true;
  plan.builds.prisma = true;
  plan.prismaEngine = true;
  plan.files.push(
    [
      "prisma/schema.prisma",
      `// Your data model. MongoDB creates collections on first write; after adding
// indexes (@unique, @@index) run \`npm run db:push\`.
// Prisma needs MongoDB to run as a replica set; docker-compose.dev.yaml starts one.
// https://www.prisma.io/docs/orm/overview/databases/mongodb

generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "mongodb"
  url      = env("MONGODB_URI")
}

model User {
  id        String   @id @default(auto()) @map("_id") @db.ObjectId
  name      String
  createdAt DateTime @default(now())
}
`,
    ],
    [
      "src/lib/db/index.ts",
      `import "@/lib/config/env";
import { PrismaClient } from "@prisma/client";

// Connects with MONGODB_URI (see prisma/schema.prisma). The client is generated by
// \`npm run db:generate\`, which \`npm run dev\` and the build run for you.
export const prisma = new PrismaClient();
`,
    ],
  );
}

function mongoPlan(plan: StackPlan, { name }: StackContext, model: string) {
  plan.env.push(mongoUrl(name));
  plan.files.push(
    [
      "src/lib/db/index.ts",
      `import { ENV } from "@/lib/config/env";
import mongoose from "mongoose";

await mongoose.connect(ENV.MONGODB_URI ?? "mongodb://localhost:27017/app");
`,
    ],
    ["src/lib/db/models/user.ts", model],
  );
}

function postgresUrl(name: string): string {
  return `DATABASE_URL=postgres://postgres:postgres@localhost:5432/${databaseName(name)}`;
}
