import {
  REPOSITORY_PATHS,
  REPOSITORY_PATTERN_SUFFIX,
  repositoryPatternFile,
} from "./repository.ts";
import type { Orm, StackPlan } from "./types.ts";

/*
 * `src/lib/auth/roles.ts` when roles live in code: the one typed list of roles. The access list in
 * src/middleware.ts and a user's role only accept names from it, so a typo is a type error.
 */
export const ROLES_FILE = `import type { HttpMethod } from "@sabit/router";

/*
 * Every role a user can have. Add yours here ("editor", ...), then use it in src/middleware.ts:
 * { GET: false, POST: "manager", DELETE: ["admin", "manager"] }.
 */
export const ROLES = ["admin", "manager", "user"] as const;

export type Role = (typeof ROLES)[number];

// One method's rule: false = public, true = any signed-in user, a role, or any of these roles.
export type Rule = boolean | Role | readonly Role[];

// A route's rule: one for every method, or per method ({ GET: false, DELETE: "admin" }).
export type Access = Rule | Partial<Record<HttpMethod, Rule>>;

// Whether a role exists (PUT /admin/access checks the roles a rule names).
export async function roleExists(name: string): Promise<boolean> {
  return (ROLES as readonly string[]).includes(name);
}
`;

const COMMENT =
  "Roles and their permissions, managed through /admin/roles (src/lib/auth/roles.ts).";

// Who may call the roles endpoints (merged into src/middleware.ts's access list).
export const ROLES_ACCESS: Record<string, string> = {
  "/admin/roles": '"admin"',
  "/admin/roles/[id]": '"admin"',
};

// `users/schema.ts` with database roles: any role name; PATCH /users/:id checks that it exists.
export const DATABASE_ACCOUNTS_SCHEMA = `import { defineSchema } from "@sabit/schema";

// What PATCH /users/:id may change. Anything else (password, email) is dropped.
export default defineSchema({
  name: { type: String, trim: true, minLength: 1, maxLength: 100, example: "Ada Lovelace" },
  // A built-in role (ROLES) or one created through /admin/roles; checked when it's set.
  role: { type: String, trim: true, match: /^[a-z][a-z0-9-]*$/, example: "editor" },
});
`;

/*
 * Roles in the database: the Role model (name, permissions), its repository, src/lib/auth/roles.ts
 * (built-in roles plus the table, cached), /admin/roles, and signed-in users get their role's
 * permissions so the access list can name a permission ("products:delete") as well as a role.
 */
export function addDatabaseRoles(plan: StackPlan, orm: Orm, ext: string): void {
  addRoleModel(plan, orm);
  edit(plan, "src/lib/auth/session.ts", (content) =>
    content
      .replace(/((?:^import .*\n)+)/m, `$1import { permissionsFor } from "./roles${ext}";\n`)
      .replace(
        "    return { id: String(user.id), role: user.role };",
        "    // What the user's role may do (src/lib/auth/roles.ts), for permission rules.\n    return { id: String(user.id), role: user.role, permissions: await permissionsFor(user.role) };",
      )
      .replace(
        "    return { id: session.user.id, role };",
        "    // What the role may do (src/lib/auth/roles.ts), for permission rules.\n    return { id: session.user.id, role, permissions: await permissionsFor(role) };",
      ),
  );
  edit(plan, "src/routes/users/[id]/api.ts", (content) =>
    content
      .replace(
        'import { asyncHandler } from "@/lib/async-handler";\n',
        'import { asyncHandler } from "@/lib/async-handler";\nimport { roleExists } from "@/lib/auth/roles";\n',
      )
      .replace(
        'import { notFound } from "@/lib/http-errors";',
        'import { badRequest, notFound } from "@/lib/http-errors";',
      )
      .replace(
        'import { roleExists } from "@/lib/auth/roles";\n\ntype',
        'import { roleExists } from "@/lib/auth/roles";\nimport { badRequest } from "@/lib/http-errors";\n\ntype',
      )
      .replace(
        "  const changes = body as Partial<NewUser>;\n",
        // biome-ignore lint/suspicious/noTemplateCurlyInString: the generated route uses a template literal
        "  const changes = body as Partial<NewUser>;\n\n  if (changes.role && !(await roleExists(changes.role))) badRequest(`There's no role ${changes.role}`);\n",
      )
      .replace(
        "  const data = body as { name?: string; role?: string };\n",
        // biome-ignore lint/suspicious/noTemplateCurlyInString: the generated route uses a template literal
        "  const data = body as { name?: string; role?: string };\n\n  if (data.role && !(await roleExists(data.role))) badRequest(`There's no role ${data.role}`);\n",
      ),
  );
  plan.files.push(
    [
      `src/routes/admin/roles/roles${REPOSITORY_PATTERN_SUFFIX}`,
      repositoryPatternFile(orm, "roles", REPOSITORY_PATHS, ""),
    ],
    ["src/lib/auth/roles.ts", DATABASE_ROLES],
    ["src/routes/admin/roles/api.ts", ROLES_ROUTE],
    ["src/routes/admin/roles/[id]/api.ts", ROLE_ROUTE],
    ["src/routes/admin/roles/schema.ts", ROLES_SCHEMA],
  );
}

// Rewrites one planned file's content.
function edit(plan: StackPlan, file: string, change: (content: string) => string): void {
  plan.files.forEach((entry, index) => {
    if (entry[0] === file) plan.files[index] = [file, change(entry[1])];
  });
}

function addRoleModel(plan: StackPlan, orm: Orm): void {
  if (orm === "prisma") {
    edit(plan, "prisma/schema.prisma", (content) => {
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
    edit(plan, "src/lib/db/schema.ts", (content) => {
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
    edit(plan, "src/lib/db/index.ts", (content) =>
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

const DATABASE_ROLES = `import type { HttpMethod } from "@sabit/router";
import { roleRepository } from "@/routes/admin/roles/roles.repository";

/*
 * Roles live in the database (/admin/roles). These built-in ones always exist; the access list in
 * src/middleware.ts can name them, or a permission: "<resource>:<action>" ("products:delete").
 * A role's permissions can also be "products:*" (every action on products) or "*" (everything).
 */
export const ROLES = ["admin", "manager", "user"] as const;

export type Role = (typeof ROLES)[number];

// A permission a rule asks for: "products:delete".
export type Permission = \`\${string}:\${string}\`;

// One method's rule: false = public, true = any signed-in user, a built-in role, a permission, or any of these.
export type Rule = boolean | Role | Permission | readonly (Role | Permission)[];

// A route's rule: one for every method, or per method ({ GET: false, DELETE: "products:delete" }).
export type Access = Rule | Partial<Record<HttpMethod, Rule>>;

/*
 * The built-in roles' permissions, until the database has a role of the same name. "admin" always has
 * every permission (/admin/roles can't change it), so nobody gets locked out.
 */
export const DEFAULT_PERMISSIONS: Record<Role, readonly string[]> = {
  admin: ["*"],
  manager: [],
  user: [],
};

// Roles are read from the database at most every 30 seconds; /admin/roles clears the cache.
const CACHE_MS = 30_000;
let cache: { at: number; roles: Map<string, string[]> } | undefined;

async function roles(): Promise<Map<string, string[]>> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.roles;

  try {
    const all = new Map(Object.entries(DEFAULT_PERMISSIONS).map(([name, list]) => [name, [...list]]));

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

// Whether a role exists, built in or in the database (PATCH /users/:id, PUT /admin/access).
export async function roleExists(name: string): Promise<boolean> {
  return (await roles()).has(name);
}

// Drops the cached roles, so a change made through /admin/roles applies to the next request.
export function clearRoleCache(): void {
  cache = undefined;
}
`;

const ROLES_ROUTE = `// Roles and their permissions, changed without a deploy. Admin-only (src/middleware.ts).
import { CreatedResponse } from "@sabit/router";

import { asyncHandler } from "@/lib/async-handler";
import { clearRoleCache, DEFAULT_PERMISSIONS } from "@/lib/auth/roles";
import { badRequest } from "@/lib/http-errors";
import { roleRepository } from "@/routes/admin/roles/roles.repository";
import type { Context } from "@/sabit.route";

// GET /admin/roles: the built-in roles and the ones stored in the database.
export const GET = asyncHandler(async () => {
  return { builtIn: DEFAULT_PERMISSIONS, roles: await roleRepository.findAll() };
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

const ROLE_ROUTE = `// One stored role. Admin-only (src/middleware.ts).
import { asyncHandler } from "@/lib/async-handler";
import { clearRoleCache } from "@/lib/auth/roles";
import { notFound } from "@/lib/http-errors";
import { roleRepository } from "@/routes/admin/roles/roles.repository";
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
