import { REPOSITORY_PATTERN_SUFFIX, repositoryPatternFile } from "./repository.ts";
import type { Orm, StackPlan } from "./types.ts";

const COMMENT =
  "Roles and their permissions, managed through /admin/roles (src/lib/auth/roles.ts).";

/*
 * Roles for projects with auth: src/lib/auth/roles.ts (built-in admin and user, plus with a database
 * the Role model, its repository and /admin/roles). Access rules can then require a permission
 * ("products:delete") instead of naming roles, so a new role only needs the right permissions.
 */
export function addRoles(plan: StackPlan, orm: Orm | undefined, ext: string): void {
  if (!orm) {
    plan.files.push(["src/lib/auth/roles.ts", STATIC_ROLES]);

    return;
  }

  addRoleModel(plan, orm);
  plan.files.push(
    [
      `src/lib/db/roles${REPOSITORY_PATTERN_SUFFIX}`,
      repositoryPatternFile(orm, "roles", { repository: "./repository", models: "./models" }, ext),
    ],
    ["src/lib/auth/roles.ts", DATABASE_ROLES],
    ["src/routes/admin/roles/api.ts", ROLES_ROUTE],
    ["src/routes/admin/roles/[id]/api.ts", ROLE_ROUTE],
    ["src/routes/admin/roles/schema.ts", ROLES_SCHEMA],
  );
}

// Who may call the roles endpoints (merged into src/middleware.ts's access list).
export const ROLES_ACCESS = {
  "/admin/roles": '"roles:manage"',
  "/admin/roles/[id]": '"roles:manage"',
};

function addRoleModel(plan: StackPlan, orm: Orm): void {
  const edit = (file: string, change: (content: string) => string) => {
    plan.files.forEach((entry, index) => {
      if (entry[0] === file) plan.files[index] = [file, change(entry[1])];
    });
  };

  if (orm === "prisma") {
    edit("prisma/schema.prisma", (content) => {
      const id = content.includes('provider = "mongodb"')
        ? 'String   @id @default(auto()) @map("_id") @db.ObjectId'
        : "String   @id @default(uuid())";

      return `${content}
// ${COMMENT}
model Role {
  id          ${id}
  name        String   @unique
  description String?
  permissions String[]
  createdAt   DateTime @default(now())
}
`;
    });

    return;
  }

  if (orm === "drizzle") {
    edit("src/lib/db/schema.ts", (content) => {
      const imports = content.replace(
        /import \{ ([^}]*) \} from "drizzle-orm\/pg-core";/,
        (_line, names: string) => {
          const all = [...new Set([...names.split(", "), "unique"])].sort();

          return `import { ${all.join(", ")} } from "drizzle-orm/pg-core";`;
        },
      );

      return `${imports}
// ${COMMENT}
export const roles = pgTable(
  "roles",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    name: text("name").notNull(),
    description: text("description"),
    permissions: text("permissions").array().notNull().default([]),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [unique().on(table.name)],
);
`;
    });

    return;
  }

  if (orm === "kysely") {
    edit("src/lib/db/index.ts", (content) =>
      content.replace(
        "\n}\n\nexport const db",
        `\n  roles: {\n    id: Generated<string>;\n    name: string;\n    description: string | null;\n    permissions: string[];\n    created_at: Generated<Date>;\n  };\n}\n\nexport const db`,
      ),
    );
    plan.files.push([
      "src/lib/db/migrations/0005_create_roles.ts",
      `import { type Kysely, sql } from "kysely";

// ${COMMENT}
export async function up(db: Kysely<unknown>) {
  await db.schema
    .createTable("roles")
    .addColumn("id", "text", (col) => col.primaryKey().defaultTo(sql\`gen_random_uuid()::text\`))
    .addColumn("name", "text", (col) => col.notNull().unique())
    .addColumn("description", "text")
    .addColumn("permissions", sql\`text[]\`, (col) => col.notNull().defaultTo(sql\`'{}'\`))
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql\`now()\`))
    .execute();
}

export async function down(db: Kysely<unknown>) {
  await db.schema.dropTable("roles").execute();
}
`,
    ]);

    return;
  }

  if (orm === "mongoose") {
    plan.files.push([
      "src/lib/db/models/role.ts",
      `import { type InferSchemaType, model, Schema } from "mongoose";

// ${COMMENT}
const roleSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    description: String,
    permissions: { type: [String], default: [] },
  },
  { timestamps: true },
);

export type RoleDocument = InferSchemaType<typeof roleSchema>;
export const RoleModel = model("Role", roleSchema);
`,
    ]);

    return;
  }

  plan.files.push([
    "src/lib/db/models/role.ts",
    `import { getModelForClass, modelOptions, prop } from "@typegoose/typegoose";

// ${COMMENT}
@modelOptions({ schemaOptions: { timestamps: true } })
export class Role {
  @prop({ type: String, required: true, unique: true, trim: true })
  public name!: string;

  @prop({ type: String })
  public description?: string;

  @prop({ type: [String], default: [] })
  public permissions!: string[];
}

export const RoleModel = getModelForClass(Role);
`,
  ]);
}

const PERMISSIONS_DOC = `/*
 * Roles, and what each may do. A permission is "<resource>:<action>" ("products:delete"),
 * "products:*" for every action on products, or "*" for everything. Access rules (src/middleware.ts,
 * /admin/access) can require a permission instead of naming roles, so a new role only needs the
 * right permissions. Signed-in users get their role's permissions in ctx.state.user.permissions.
 */`;

const STATIC_ROLES = `${PERMISSIONS_DOC}

// The roles and their permissions; add your own here.
export const DEFAULT_ROLES: Record<string, readonly string[]> = {
  admin: ["*"],
  user: [],
};

// The permissions of a role; none for a role that doesn't exist.
export async function permissionsFor(role: string): Promise<string[]> {
  return [...(DEFAULT_ROLES[role] ?? [])];
}

// Whether a role exists (PATCH /users/:id checks it before assigning one).
export async function roleExists(role: string): Promise<boolean> {
  return role in DEFAULT_ROLES;
}
`;

const DATABASE_ROLES = `import { roleRepository } from "@/lib/db/roles.repository.pattern";

${PERMISSIONS_DOC}

/*
 * Built in, and used until the database has a role of the same name. "admin" always has every
 * permission (/admin/roles can't change it), so nobody gets locked out.
 */
export const DEFAULT_ROLES: Record<string, readonly string[]> = {
  admin: ["*"],
  user: [],
};

// Roles are read from the database at most every 30 seconds; /admin/roles clears the cache.
const CACHE_MS = 30_000;
let cache: { at: number; roles: Map<string, string[]> } | undefined;

async function roles(): Promise<Map<string, string[]>> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.roles;

  try {
    const all = new Map(Object.entries(DEFAULT_ROLES).map(([name, list]) => [name, [...list]]));

    for (const role of await roleRepository.findAll()) {
      if (role.name !== "admin") all.set(role.name, [...(role.permissions ?? [])]);
    }

    cache = { at: Date.now(), roles: all };

    return all;
  } catch (error) {
    // The database is down: keep the last roles read, if there are any.
    if (cache) return cache.roles;
    throw error;
  }
}

// The permissions of a role; none for a role that doesn't exist.
export async function permissionsFor(role: string): Promise<string[]> {
  return (await roles()).get(role) ?? [];
}

// Whether a role exists (PATCH /users/:id checks it before assigning one).
export async function roleExists(role: string): Promise<boolean> {
  return (await roles()).has(role);
}

// Drops the cached roles, so a change made through /admin/roles applies to the next request.
export function clearRoleCache(): void {
  cache = undefined;
}
`;

const ROLES_ROUTE = `// Roles and their permissions, changed without a deploy. Needs the "roles:manage" permission.
import { CreatedResponse } from "@sabit/router";

import { asyncHandler } from "@/lib/async-handler";
import { clearRoleCache, DEFAULT_ROLES } from "@/lib/auth/roles";
import { roleRepository } from "@/lib/db/roles.repository.pattern";
import { badRequest } from "@/lib/http-errors";
import type { Context } from "@/sabit.route";

// GET /admin/roles: the roles stored in the database (admin and user are built in).
export const GET = asyncHandler(async () => {
  return { builtIn: DEFAULT_ROLES, roles: await roleRepository.findAll() };
});

// POST /admin/roles: a new role, e.g. { name: "editor", permissions: ["products:*"] }.
export const POST = asyncHandler(async ({ body }: Context<"/admin/roles", "POST">) => {
  if (body.name === "admin") badRequest("admin is built in and always has every permission");
  if (await roleRepository.findOne({ name: body.name })) badRequest(\`The role \${body.name} exists\`);

  const role = await roleRepository.create(body);
  clearRoleCache();

  return new CreatedResponse(role);
});
`;

const ROLE_ROUTE = `// One stored role. Needs the "roles:manage" permission.
import { asyncHandler } from "@/lib/async-handler";
import { clearRoleCache } from "@/lib/auth/roles";
import { roleRepository } from "@/lib/db/roles.repository.pattern";
import { notFound } from "@/lib/http-errors";
import type { Context } from "@/sabit.route";

// GET /admin/roles/:id: one role.
export const GET = asyncHandler(async ({ params }: Context<"/admin/roles/[id]">) => {
  const role = await roleRepository.findById(params.id);

  return role ?? notFound("Role");
});

// PATCH /admin/roles/:id: change its description or permissions; applies to the next request.
export const PATCH = asyncHandler(async ({ params, body }: Context<"/admin/roles/[id]", "PATCH">) => {
  const role = await roleRepository.update(params.id, body);
  clearRoleCache();

  return role ?? notFound("Role");
});

// DELETE /admin/roles/:id: remove it; users with this role then have no permissions.
export const DELETE = asyncHandler(async ({ params }: Context<"/admin/roles/[id]">) => {
  const deleted = await roleRepository.delete(params.id);
  clearRoleCache();

  if (!deleted) notFound("Role");
});
`;

const ROLES_SCHEMA = `import { defineSchemas } from "@sabit/schema";

// What /admin/roles accepts. Permissions look like "products:delete", "products:*" or "*".
export default defineSchemas({
  "/admin/roles": {
    POST: {
      name: { type: String, required: true, trim: true, match: /^[a-z][a-z0-9-]*$/, example: "editor" },
      description: { type: String, maxLength: 200, example: "Writes the catalog" },
      permissions: [String],
    },
  },
  "/admin/roles/[id]": {
    PATCH: {
      description: { type: String, maxLength: 200 },
      permissions: [String],
    },
  },
  // sabit adds new endpoints above this line.
});
`;
