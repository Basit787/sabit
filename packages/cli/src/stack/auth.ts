import { randomBytes } from "node:crypto";

import { authFiles, betterAuthDatabaseFile } from "../auth-files/index.ts";
import {
  MEMORY_REPOSITORY,
  REPOSITORY_PATHS,
  REPOSITORY_PATTERN_SUFFIX,
  repositoryPatternFile,
} from "./repository.ts";
import type { Database, Orm, StackContext, StackPlan } from "./types.ts";
import { memoryUsersPattern } from "./users.ts";

/*
 * Custom JWT: accounts in the users repository (in memory without a database), cookie sessions with
 * rotated refresh tokens, and a seed that creates the first admin on the first start outside production
 * (prisma/seed.mjs with Prisma).
 */
export function jwtPlan(
  plan: StackPlan,
  { ext, nest }: StackContext,
  orm: Orm | undefined,
  database?: Database,
): void {
  addRefreshTokens(plan, orm, ext);
  plan.dependencies.jsonwebtoken = "^9.0.3";
  plan.devDependencies["@types/jsonwebtoken"] = "^9.0.10";
  plan.env.push(
    `ACCESS_TOKEN_SECRET=${randomBytes(48).toString("base64url")}`,
    `REFRESH_TOKEN_SECRET=${randomBytes(48).toString("base64url")}`,
  );

  if (!orm) {
    plan.files.push(
      ["src/lib/db/repository.ts", MEMORY_REPOSITORY],
      [`src/routes/users/users${REPOSITORY_PATTERN_SUFFIX}`, memoryUsersPattern(ext)],
      [
        `src/routes/auth/refresh/refresh-tokens${REPOSITORY_PATTERN_SUFFIX}`,
        MEMORY_REFRESH_TOKENS(ext),
      ],
    );
  }

  addSeed(plan, authFiles("jwt", ext, nest), orm, prismaSeed("jwt", database));
}

/*
 * Better Auth: accounts and sessions in the project's database (its ORM's adapter), the admin seed,
 * and every endpoint under /auth through one catch-all route.
 */
export function betterAuthPlan(
  plan: StackPlan,
  { ext, nest }: StackContext,
  orm: Orm | undefined,
  database: Database | undefined,
): void {
  if (!orm) throw new Error("Better Auth needs a database");
  plan.dependencies["better-auth"] = "^1.7.25";
  if (orm === "kysely") plan.dependencies["@better-auth/kysely-adapter"] = "^1.7.25";
  plan.env.push(
    `BETTER_AUTH_SECRET=${randomBytes(32).toString("base64url")}`,
    "BETTER_AUTH_URL=http://localhost:3000",
  );
  plan.files.push([
    "src/lib/auth/database.ts",
    betterAuthDatabaseFile(orm, database === "mongodb", ext),
  ]);
  addSeed(plan, authFiles("better-auth", ext, nest), orm, prismaSeed("better-auth", database));
}

/*
 * The admin seed: src/lib/auth/seed.ts, imported by the server so it runs on start, or with Prisma
 * prisma/seed.mjs next to the schema, run by `npm run db:seed` (and `sabit dev` after migrating).
 */
function addSeed(
  plan: StackPlan,
  files: Array<[string, string]>,
  orm: Orm | undefined,
  seed: string,
): void {
  if (orm !== "prisma") {
    plan.entryImports.push("lib/auth/seed");
    plan.files.push(...files);
    return;
  }

  plan.files.push(...files.filter(([path]) => path !== "src/lib/auth/seed.ts"));
  plan.files.push(["prisma/seed.mjs", seed]);
  plan.scripts["db:seed"] = `node --env-file-if-exists=.env ${PRISMA_SEED}`;
}

export const PRISMA_SEED = "prisma/seed.mjs";

// prisma/seed.mjs: plain JavaScript on the generated client, so it runs with node alone.
function prismaSeed(kind: "jwt" | "better-auth", database: Database | undefined): string {
  const mongo = database === "mongodb";
  const imports =
    kind === "jwt"
      ? 'import { randomBytes, scrypt } from "node:crypto";\nimport { promisify } from "node:util";\n\n'
      : 'import { hashPassword } from "better-auth/crypto";\n';
  const client = mongo
    ? 'import { PrismaClient } from "@prisma/client";\n'
    : 'import { PrismaPg } from "@prisma/adapter-pg";\nimport { PrismaClient } from "@prisma/client";\n';
  const hashing =
    kind === "jwt"
      ? `
const hash = promisify(scrypt);

// The format of src/lib/auth/lib/password.ts: "scrypt$<salt>$<hash>".
async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await hash(password, salt, 64);

  return \`scrypt$\${salt.toString("base64")}$\${key.toString("base64")}\`;
}
`
      : "";
  const create =
    kind === "jwt"
      ? `    await prisma.user.create({
      data: {
        name: "Admin",
        email: "admin@example.com",
        passwordHash: await hashPassword("12345678"),
        role: "admin",
      },
    });`
      : `    const user = await prisma.user.create({
      data: { name: "Admin", email: "admin@example.com", role: "admin" },
    });

    // Better Auth keeps the password on the account ("credential" = email and password).
    await prisma.account.create({
      data: {
        accountId: user.id,
        providerId: "credential",
        userId: user.id,
        password: await hashPassword("12345678"),
      },
    });`;
  return `/*
 * The first admin account, admin@example.com / 12345678, created when there's no admin yet. Run it
 * with \`npm run db:seed\`; \`sabit dev\` runs it after each migration. Change the email and password
 * after signing in; it isn't created again. Never runs in production.
 */
${imports}${client}${hashing}
if (process.env.NODE_ENV === "production") process.exit(0);

const prisma = new PrismaClient(${mongo ? "" : "{\n  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),\n}"});

try {
  const admin = await prisma.user.findFirst({ where: { role: "admin" } });

  if (!admin) {
${create}

    console.log("Created the admin account: admin@example.com / 12345678 (change the password)");
  }
} finally {
  await prisma.$disconnect();
}
`;
}

const MEMORY_REFRESH_TOKENS = (
  _ext: string,
) => `import { createRepository } from "@/lib/db/repository";

export interface RefreshToken {
  id: string;
  userId: string;
  // SHA-256 of the token: the token itself is never stored.
  tokenHash: string;
  expiresAt: Date;
  // Set when the token was used (rotated) or the session logged out.
  revokedAt?: Date | null;
  createdAt: Date;
}

export type NewRefreshToken = Omit<RefreshToken, "id" | "createdAt">;

export const refreshTokenRepository = createRepository<RefreshToken, NewRefreshToken>();
`;

/*
 * Where refresh tokens are kept, per ORM: a RefreshToken model (SHA-256 of the
 * token, its user, expiry, revocation) and its repository. Rotation and reuse
 * detection in src/auth.ts work the same on PostgreSQL, MongoDB and in memory.
 */
function addRefreshTokens(plan: StackPlan, orm: Orm | undefined, _ext: string): void {
  if (!orm) return;
  const edit = (file: string, change: (content: string) => string) => {
    plan.files.forEach((entry, index) => {
      if (entry[0] === file) plan.files[index] = [file, change(entry[1])];
    });
  };

  if (orm === "prisma") {
    edit("prisma/schema.prisma", (content) => {
      const id = content.includes('provider = "mongodb"')
        ? 'String    @id @default(auto()) @map("_id") @db.ObjectId'
        : "String    @id @default(uuid())";

      return `${content}
model RefreshToken {
  id        ${id}
  userId    String
  tokenHash String    @unique
  expiresAt DateTime
  revokedAt DateTime?
  createdAt DateTime  @default(now())

  @@index([userId])
}
`;
    });
  } else if (orm === "drizzle") {
    edit(
      "src/lib/db/schema.ts",
      (content) => `${content}
// Refresh tokens: only their SHA-256 is stored. Rotated on every refresh.
export const refreshTokens = pgTable("refresh_tokens", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  userId: text("user_id").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  revokedAt: timestamp("revoked_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
`,
    );
  } else if (orm === "kysely") {
    edit("src/lib/db/index.ts", (content) =>
      content.replace(
        "    created_at: Generated<Date>;\n  };\n}",
        "    created_at: Generated<Date>;\n  };\n  refreshTokens: {\n    id: Generated<string>;\n    userId: string;\n    tokenHash: string;\n    expiresAt: Date;\n    revokedAt: Date | null;\n    created_at: Generated<Date>;\n  };\n}",
      ),
    );
    plan.files.push([
      "src/lib/db/migrations/0002_create_refresh_tokens.ts",
      `import { type Kysely, sql } from "kysely";

// Refresh tokens: only their SHA-256 is stored. Rotated on every refresh.
export async function up(db: Kysely<unknown>) {
  await db.schema
    .createTable("refreshTokens")
    .addColumn("id", "text", (col) => col.primaryKey().defaultTo(sql\`gen_random_uuid()::text\`))
    .addColumn("userId", "text", (col) => col.notNull())
    .addColumn("tokenHash", "text", (col) => col.notNull().unique())
    .addColumn("expiresAt", "timestamptz", (col) => col.notNull())
    .addColumn("revokedAt", "timestamptz")
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql\`now()\`))
    .execute();
  await db.schema.createIndex("refresh_tokens_user_id").on("refreshTokens").column("userId").execute();
}

export async function down(db: Kysely<unknown>) {
  await db.schema.dropTable("refreshTokens").execute();
}
`,
    ]);
  } else if (orm === "mongoose") {
    plan.files.push([
      "src/lib/db/models/refreshToken.ts",
      `import { model, Schema } from "mongoose";

// Refresh tokens: only their SHA-256 is stored. Rotated on every refresh; MongoDB
// deletes expired ones by itself (the TTL index on expiresAt).
const refreshTokenSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true, expires: 0 },
    revokedAt: { type: Date },
  },
  { timestamps: true },
);

export const RefreshTokenModel = model("RefreshToken", refreshTokenSchema);
`,
    ]);
  } else if (orm === "typegoose") {
    plan.files.push([
      "src/lib/db/models/refreshToken.ts",
      `import { getModelForClass, modelOptions, prop } from "@typegoose/typegoose";

// Refresh tokens: only their SHA-256 is stored. Rotated on every refresh; MongoDB
// deletes expired ones by itself (the TTL index on expiresAt).
@modelOptions({ schemaOptions: { timestamps: true } })
export class RefreshToken {
  @prop({ type: String, required: true, index: true })
  public userId!: string;

  @prop({ type: String, required: true, unique: true })
  public tokenHash!: string;

  @prop({ type: Date, required: true, expires: 0 })
  public expiresAt!: Date;

  @prop({ type: Date })
  public revokedAt?: Date;
}

export const RefreshTokenModel = getModelForClass(RefreshToken);
`,
    ]);
  }

  plan.files.push([
    `src/routes/auth/refresh/refresh-tokens${REPOSITORY_PATTERN_SUFFIX}`,
    repositoryPatternFile(orm, "refresh-tokens", REPOSITORY_PATHS, ""),
  ]);
}

/*
 * Turns the users model into Better Auth's (email, role, ban fields, createdAt, updatedAt)
 * and adds its sessions, accounts and verifications, per ORM.
 */
export function addBetterAuthModels(plan: StackPlan, orm: Orm): void {
  const edit = (file: string, change: (content: string) => string) => {
    plan.files.forEach((entry, index) => {
      if (entry[0] === file) plan.files[index] = [file, change(entry[1])];
    });
  };

  if (orm === "prisma") {
    edit("prisma/schema.prisma", (content) => {
      const mongo = content.includes('provider = "mongodb"');
      const id = mongo
        ? 'String    @id @default(auto()) @map("_id") @db.ObjectId'
        : "String    @id @default(uuid())";
      const ref = mongo ? "String    @db.ObjectId" : "String";
      const model = content.slice(content.indexOf("model User {"));

      return content.replace(
        model,
        `// Accounts, sessions and sign-in records, managed by Better Auth (src/lib/auth/).
model User {
  id              ${id}
  name            String
  email           String    @unique
  emailVerified   Boolean   @default(false)
  image           String?
  role            String?   @default("user")
  banned          Boolean?  @default(false)
  banReason       String?
  banExpires      DateTime?
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @default(now()) @updatedAt
  sessions        Session[]
  accounts        Account[]
}

model Session {
  id             ${id}
  token          String    @unique
  expiresAt      DateTime
  ipAddress      String?
  userAgent      String?
  impersonatedBy String?
  userId         ${ref}
  user           User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  createdAt      DateTime  @default(now())
  updatedAt      DateTime  @updatedAt

  @@index([userId])
}

model Account {
  id                    ${id}
  accountId             String
  providerId            String
  userId                ${ref}
  user                  User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  accessToken           String?
  refreshToken          String?
  idToken               String?
  accessTokenExpiresAt  DateTime?
  refreshTokenExpiresAt DateTime?
  scope                 String?
  password              String?
  createdAt             DateTime  @default(now())
  updatedAt             DateTime  @updatedAt

  @@index([userId])
}

model Verification {
  id         ${id}
  identifier String
  value      String
  expiresAt  DateTime
  createdAt  DateTime @default(now())
  updatedAt  DateTime @updatedAt

  @@index([identifier])
}
`,
      );
    });
  } else if (orm === "drizzle") {
    edit("src/lib/db/schema.ts", (content) => {
      const users = content.slice(content.indexOf("export const users"));

      return content
        .replace(
          'import { pgTable, text, timestamp } from "drizzle-orm/pg-core";',
          'import { boolean, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";',
        )
        .replace(
          users,
          `const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const timestamps = {
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

// Accounts, sessions and sign-in records, managed by Better Auth (src/lib/auth/).
export const users = pgTable("users", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role").default("user"),
  banned: boolean("banned").default(false),
  banReason: text("ban_reason"),
  banExpires: timestamp("ban_expires"),
  ...timestamps,
});

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    impersonatedBy: text("impersonated_by"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ...timestamps,
  },
  (table) => [index("sessions_user_id").on(table.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (table) => [index("accounts_user_id").on(table.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: id(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    ...timestamps,
  },
  (table) => [index("verifications_identifier").on(table.identifier)],
);
`,
        );
    });
  } else if (orm === "kysely") {
    edit("src/lib/db/index.ts", (content) =>
      content.replace(
        "    name: string;\n    created_at: Generated<Date>;\n  };\n}",
        `    name: string;
    email: string;
    emailVerified: Generated<boolean>;
    image: string | null;
    role: Generated<string | null>;
    banned: Generated<boolean | null>;
    banReason: string | null;
    banExpires: Date | null;
    createdAt: Generated<Date>;
    updatedAt: Generated<Date>;
  };
  // Managed by Better Auth (src/lib/auth/), like the account fields above.
  sessions: {
    id: string;
    token: string;
    expiresAt: Date;
    ipAddress: string | null;
    userAgent: string | null;
    impersonatedBy: string | null;
    userId: string;
    createdAt: Generated<Date>;
    updatedAt: Generated<Date>;
  };
  accounts: {
    id: string;
    accountId: string;
    providerId: string;
    userId: string;
    accessToken: string | null;
    refreshToken: string | null;
    idToken: string | null;
    accessTokenExpiresAt: Date | null;
    refreshTokenExpiresAt: Date | null;
    scope: string | null;
    password: string | null;
    createdAt: Generated<Date>;
    updatedAt: Generated<Date>;
  };
  verifications: {
    id: string;
    identifier: string;
    value: string;
    expiresAt: Date;
    createdAt: Generated<Date>;
    updatedAt: Generated<Date>;
  };
}`,
      ),
    );
    plan.files.push(["src/lib/db/migrations/0002_better_auth.ts", KYSELY_BETTER_AUTH_MIGRATION]);
  } else {
    edit("src/lib/db/models/user.ts", (content) =>
      orm === "mongoose"
        ? content.replace(
            "  { name: { type: String, required: true, trim: true } },",
            `  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    emailVerified: { type: Boolean, default: false },
    image: { type: String },
    role: { type: String, default: "user" },
    banned: { type: Boolean, default: false },
    banReason: { type: String },
    banExpires: { type: Date },
  },`,
          )
        : content.replace(
            "  public name!: string;\n",
            `  public name!: string;

  @prop({ type: String, required: true, unique: true, lowercase: true, trim: true })
  public email!: string;

  @prop({ type: Boolean, default: false })
  public emailVerified!: boolean;

  @prop({ type: String })
  public image?: string;

  @prop({ type: String, default: "user" })
  public role?: string;

  @prop({ type: Boolean, default: false })
  public banned?: boolean;

  @prop({ type: String })
  public banReason?: string;

  @prop({ type: Date })
  public banExpires?: Date;
`,
          ),
    );
  }
}

// Better Auth's columns on users (created_at becomes createdAt) and its other tables, for Kysely.
const KYSELY_BETTER_AUTH_MIGRATION = `import { type ColumnDefinitionBuilder, type Kysely, sql } from "kysely";

// The user a row belongs to; deleting the user deletes the row.
const user = (col: ColumnDefinitionBuilder) => col.notNull().references("users.id").onDelete("cascade");

export async function up(db: Kysely<unknown>) {
  await db.schema.alterTable("users").renameColumn("created_at", "createdAt").execute();
  await db.schema
    .alterTable("users")
    .addColumn("email", "text", (col) => col.unique())
    .addColumn("emailVerified", "boolean", (col) => col.notNull().defaultTo(false))
    .addColumn("image", "text")
    .addColumn("role", "text", (col) => col.defaultTo("user"))
    .addColumn("banned", "boolean", (col) => col.defaultTo(false))
    .addColumn("banReason", "text")
    .addColumn("banExpires", "timestamptz")
    .addColumn("updatedAt", "timestamptz", (col) => col.notNull().defaultTo(sql\`now()\`))
    .execute();
  await db.schema
    .createTable("sessions")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("token", "text", (col) => col.notNull().unique())
    .addColumn("expiresAt", "timestamptz", (col) => col.notNull())
    .addColumn("ipAddress", "text")
    .addColumn("userAgent", "text")
    .addColumn("impersonatedBy", "text")
    .addColumn("userId", "text", user)
    .addColumn("createdAt", "timestamptz", (col) => col.notNull().defaultTo(sql\`now()\`))
    .addColumn("updatedAt", "timestamptz", (col) => col.notNull().defaultTo(sql\`now()\`))
    .execute();
  await db.schema
    .createTable("accounts")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("accountId", "text", (col) => col.notNull())
    .addColumn("providerId", "text", (col) => col.notNull())
    .addColumn("userId", "text", user)
    .addColumn("accessToken", "text")
    .addColumn("refreshToken", "text")
    .addColumn("idToken", "text")
    .addColumn("accessTokenExpiresAt", "timestamptz")
    .addColumn("refreshTokenExpiresAt", "timestamptz")
    .addColumn("scope", "text")
    .addColumn("password", "text")
    .addColumn("createdAt", "timestamptz", (col) => col.notNull().defaultTo(sql\`now()\`))
    .addColumn("updatedAt", "timestamptz", (col) => col.notNull().defaultTo(sql\`now()\`))
    .execute();
  await db.schema
    .createTable("verifications")
    .addColumn("id", "text", (col) => col.primaryKey())
    .addColumn("identifier", "text", (col) => col.notNull())
    .addColumn("value", "text", (col) => col.notNull())
    .addColumn("expiresAt", "timestamptz", (col) => col.notNull())
    .addColumn("createdAt", "timestamptz", (col) => col.notNull().defaultTo(sql\`now()\`))
    .addColumn("updatedAt", "timestamptz", (col) => col.notNull().defaultTo(sql\`now()\`))
    .execute();
  await db.schema.createIndex("sessions_user_id").on("sessions").column("userId").execute();
  await db.schema.createIndex("accounts_user_id").on("accounts").column("userId").execute();
}

export async function down(db: Kysely<unknown>) {
  for (const table of ["verifications", "accounts", "sessions"]) {
    await db.schema.dropTable(table).execute();
  }
}
`;
