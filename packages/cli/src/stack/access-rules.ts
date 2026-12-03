import {
  REPOSITORY_PATHS,
  REPOSITORY_PATTERN_SUFFIX,
  repositoryPatternFile,
} from "./repository.ts";
import type { Orm, StackPlan } from "./types.ts";

// The rules of the admin-only routes that manage access rules: always from src/middleware.ts.
export const ACCESS_ADMIN_RULES: Record<string, string> = {
  "/admin/access": '"admin"',
  "/admin/access/[id]": '"admin"',
};

/*
 * Access rules admins change at runtime: an AccessRule model per ORM (route, method, rule; one per
 * route and method), its repository, src/lib/auth/access.ts (the middleware asks it for each request's
 * rule) and the admin routes under /admin/access. Without a database, src/lib/auth/access.ts only
 * passes the code list through.
 */
export function addAccessRuleStore(plan: StackPlan, orm: Orm | undefined, ext: string): void {
  if (!orm) {
    plan.files.push(["src/lib/auth/access.ts", PASS_THROUGH_ACCESS]);

    return;
  }

  const edit = (file: string, change: (content: string) => string) => {
    plan.files.forEach((entry, index) => {
      if (entry[0] === file) plan.files[index] = [file, change(entry[1])];
    });
  };
  const comment =
    "Access rules set at runtime (/admin/access): each replaces src/middleware.ts's rule for one route and method.";

  if (orm === "prisma") {
    edit("prisma/schema.prisma", (content) => {
      const id = content.includes('provider = "mongodb"')
        ? 'String   @id @default(auto()) @map("_id") @db.ObjectId'
        : "String   @id @default(uuid())";

      return `${content}
// ${comment}
model AccessRule {
  id        ${id}
  route     String
  method    String
  rule      String
  createdAt DateTime @default(now())

  @@unique([route, method])
}
`;
    });
  } else if (orm === "drizzle") {
    edit("src/lib/db/schema.ts", (content) => {
      const withUnique = content.replace(
        /import \{ ([^}]*) \} from "drizzle-orm\/pg-core";/,
        (_line, names: string) => {
          const all = [...new Set([...names.split(", "), "unique"])].sort();

          return `import { ${all.join(", ")} } from "drizzle-orm/pg-core";`;
        },
      );

      return `${withUnique}
// ${comment}
export const accessRules = pgTable(
  "access_rules",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    route: text("route").notNull(),
    method: text("method").notNull(),
    rule: text("rule").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [unique().on(table.route, table.method)],
);
`;
    });
  } else if (orm === "kysely") {
    edit("src/lib/db/index.ts", (content) =>
      content.replace(
        "\n}\n\nexport const db",
        `\n  accessRules: {\n    id: Generated<string>;\n    route: string;\n    method: string;\n    rule: string;\n    created_at: Generated<Date>;\n  };\n}\n\nexport const db`,
      ),
    );
    plan.files.push([
      "src/lib/db/migrations/0003_create_access_rules.ts",
      `import { type Kysely, sql } from "kysely";

// ${comment}
export async function up(db: Kysely<unknown>) {
  await db.schema
    .createTable("accessRules")
    .addColumn("id", "text", (col) => col.primaryKey().defaultTo(sql\`gen_random_uuid()::text\`))
    .addColumn("route", "text", (col) => col.notNull())
    .addColumn("method", "text", (col) => col.notNull())
    .addColumn("rule", "text", (col) => col.notNull())
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql\`now()\`))
    .addUniqueConstraint("access_rules_route_method", ["route", "method"])
    .execute();
}

export async function down(db: Kysely<unknown>) {
  await db.schema.dropTable("accessRules").execute();
}
`,
    ]);
  } else if (orm === "mongoose") {
    plan.files.push([
      "src/lib/db/models/accessRule.ts",
      `import { model, Schema } from "mongoose";

// ${comment}
const accessRuleSchema = new Schema(
  {
    route: { type: String, required: true },
    method: { type: String, required: true },
    rule: { type: String, required: true },
  },
  { timestamps: true },
);
accessRuleSchema.index({ route: 1, method: 1 }, { unique: true });

export const AccessRuleModel = model("AccessRule", accessRuleSchema);
`,
    ]);
  } else {
    plan.files.push([
      "src/lib/db/models/accessRule.ts",
      `import { getModelForClass, index, modelOptions, prop } from "@typegoose/typegoose";

// ${comment}
@modelOptions({ schemaOptions: { timestamps: true } })
@index({ route: 1, method: 1 }, { unique: true })
export class AccessRule {
  @prop({ type: String, required: true })
  public route!: string;

  @prop({ type: String, required: true })
  public method!: string;

  @prop({ type: String, required: true })
  public rule!: string;
}

export const AccessRuleModel = getModelForClass(AccessRule);
`,
    ]);
  }

  plan.files.push(
    [
      `src/routes/admin/access/access-rules${REPOSITORY_PATTERN_SUFFIX}`,
      repositoryPatternFile(orm, "access-rules", REPOSITORY_PATHS, ""),
    ],
    ["src/lib/auth/access.ts", databaseAccessFile(ext)],
    ["src/routes/admin/access/api.ts", accessRulesRoute(ext)],
    ["src/routes/admin/access/schema.ts", ACCESS_RULE_SCHEMA],
    ["src/routes/admin/access/[id]/api.ts", accessRuleItemRoute(ext)],
  );
}

const PASS_THROUGH_ACCESS = `import type { AuthExport, RouteContext } from "@sabit/router";

/*
 * The rule for a request: the access list of src/middleware.ts as it is. With a database
 * (\`sabit setup\`), admins can change rules at runtime and this reads them from there.
 */
export const accessFor = async (_ctx: RouteContext, rule: AuthExport | undefined) => rule;
`;

function databaseAccessFile(_ext: string): string {
  return `import type { AuthExport, RouteContext } from "@sabit/router";
import { accessRuleRepository } from "@/routes/admin/access/access-rules.repository";

/*
 * Access rules admins change at runtime (/admin/access), kept in the database. A rule replaces the
 * access list of src/middleware.ts for its route and method ("*" = every method); routes without one
 * keep the code list. The routes under /admin/access always use the code list, so nobody can lock
 * admins out or let themselves in through the API.
 */
export const MANAGED_ROUTES = /^\\/admin\\/access(\\/|$)/;

// How long rules are reused before the database is read again (other servers see changes this late).
const CACHE_MS = 30_000;
let cache: { rules: Map<string, AuthExport>; at: number } | undefined;

// A stored rule as the access list writes it: "public" → false, "signed-in" → true, "a,b" → roles.
export function parseRule(rule: string): AuthExport {
  if (rule === "public") return false;
  if (rule === "signed-in") return true;
  const roles = rule.split(",").map((role) => role.trim());
  return roles.length === 1 ? (roles[0] as string) : roles;
}

// Rules are read again on the next request (after a change through /admin/access).
export function clearAccessCache(): void {
  cache = undefined;
}

async function rules(): Promise<Map<string, AuthExport>> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.rules;
  try {
    const rows = await accessRuleRepository.findAll();
    const rules = new Map(rows.map((row) => [\`\${row.method} \${row.route}\`, parseRule(row.rule)]));
    cache = { rules, at: Date.now() };
  } catch (error) {
    // Never read yet: fail the request (500) rather than guess. Otherwise keep the last rules.
    if (!cache) throw error;
  }
  return cache.rules;
}

// The rule for this request: its route and method's database rule, else the route's "*" rule, else \`rule\`.
export async function accessFor(
  ctx: RouteContext,
  rule: AuthExport | undefined,
): Promise<AuthExport | undefined> {
  if (MANAGED_ROUTES.test(ctx.route)) return rule;
  const stored = await rules();
  return (
    stored.get(\`\${ctx.method} \${ctx.route}\`) ??
    (ctx.method === "HEAD" ? stored.get(\`GET \${ctx.route}\`) : undefined) ??
    stored.get(\`* \${ctx.route}\`) ??
    rule
  );
}
`;
}

function accessRulesRoute(_ext: string): string {
  return `import { clearAccessCache, MANAGED_ROUTES } from "@/lib/auth/access";
import { roleExists } from "@/lib/auth/roles";
import { accessRuleRepository } from "@/routes/admin/access/access-rules.repository";
import { asyncHandler } from "@/lib/async-handler";
import { badRequest } from "@/lib/http-errors";
import type { Context } from "@/sabit.route";

// Who may call what, changed without a deploy. Admin-only (the access list in src/middleware.ts).

// GET /admin/access: the rules set here; every other route follows src/middleware.ts.
export const GET = asyncHandler(async () => {
  return await accessRuleRepository.findAll();
});

/*
 * PUT /admin/access: { route: "/products", method: "DELETE" or "*", rule: "public" | "signed-in" |
 * "admin" | "admin,manager" } (admin/access/schema.ts; roles from src/lib/auth/roles.ts). Replaces
 * that route and method's rule.
 */
export const PUT = asyncHandler(async ({ body }: Context<"/admin/access", "PUT">) => {
  const { route, method, rule } = body;

  if (MANAGED_ROUTES.test(route)) {
    badRequest("The rules of /admin/access are set in src/middleware.ts");
  }
  // Every role the rule names must exist; names with a colon are permissions.
  for (const name of rule === "public" || rule === "signed-in" ? [] : rule.split(",")) {
    if (!name.includes(":") && !(await roleExists(name.trim()))) {
      badRequest(\`There's no role \${name.trim()} (src/lib/auth/roles.ts)\`);
    }
  }

  const existing = await accessRuleRepository.findOne({ route, method });
  const saved = existing
    ? await accessRuleRepository.update(existing.id, { rule })
    : await accessRuleRepository.create({ route, method, rule });
  clearAccessCache();

  return saved;
});
`;
}

const ACCESS_RULE_SCHEMA = `import { defineSchema } from "@sabit/schema";

// One access rule (PUT /admin/access).
export default defineSchema({
  route: { type: String, required: true, trim: true, match: /^\\/\\S*$/, example: "/products" },
  method: {
    type: String,
    required: true,
    enum: ["*", "GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    example: "DELETE",
  },
  rule: {
    type: String,
    required: true,
    trim: true,
    match: /^(public|signed-in|[\\w:*-]+(,[\\w:*-]+)*)$/,
    example: "admin,manager",
  },
});
`;

function accessRuleItemRoute(_ext: string): string {
  return `import { clearAccessCache } from "@/lib/auth/access";
import { accessRuleRepository } from "@/routes/admin/access/access-rules.repository";
import { asyncHandler } from "@/lib/async-handler";
import { notFound } from "@/lib/http-errors";
import type { Context } from "@/sabit.route";

// DELETE /admin/access/:id: remove a rule; its route follows src/middleware.ts again. Admin-only.
export const DELETE = asyncHandler(async ({ params }: Context<"/admin/access/[id]">) => {
  const deleted = await accessRuleRepository.delete(params.id);

  if (!deleted) notFound("Access rule");
  clearAccessCache();
});
`;
}
