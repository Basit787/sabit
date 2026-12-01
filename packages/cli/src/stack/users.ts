import type { StackPlan } from "./types.ts";

// `users/api.ts`: reads and writes users through `userRepository`.
export function usersCollectionRoute(_ext: string): string {
  return `// Endpoints for /users. Each export named after an HTTP method handles that
// method; what it returns is sent as JSON. Users are stored through
// userRepository (src/lib/db/users.repository.pattern.ts). Bodies are checked
// against ./schema.ts.
import { CreatedResponse } from "@sabit/router";
import { userRepository } from "@/lib/db/users.repository.pattern";
import type { Context } from "@/sabit.route";
import { asyncHandler } from "@/lib/async-handler";

// GET /users: list users
export const GET = asyncHandler(async () => {
  return await userRepository.findAll();
});

// POST /users: create a user
export const POST = asyncHandler(async ({ body }: Context<"/users", "POST">) => {
  const user = await userRepository.create(body);

  return new CreatedResponse(user);
});
`;
}

// `users/[id]/api.ts`: reads and writes one user through `userRepository`.
export function usersItemRoute(_ext: string): string {
  return `// Endpoints for /users/:id. params.id is the :id part of the URL.
import { userRepository } from "@/lib/db/users.repository.pattern";
import type { Context } from "@/sabit.route";
import { asyncHandler } from "@/lib/async-handler";
import { notFound } from "@/lib/http-errors";

// GET /users/:id: get one user
export const GET = asyncHandler(async ({ params }: Context<"/users/[id]">) => {
  const user = await userRepository.findById(params.id);

  return user ?? notFound("User");
});

// PUT /users/:id: replace a user
export const PUT = asyncHandler(async ({ params, body }: Context<"/users/[id]", "PUT">) => {
  const user = await userRepository.update(params.id, body);

  return user ?? notFound("User");
});

// PATCH /users/:id: change some fields of a user
export const PATCH = asyncHandler(async ({ params, body }: Context<"/users/[id]", "PATCH">) => {
  const user = await userRepository.update(params.id, body);

  return user ?? notFound("User");
});

// DELETE /users/:id: delete a user
export const DELETE = asyncHandler(async ({ params }: Context<"/users/[id]">) => {
  const deleted = await userRepository.delete(params.id);

  if (!deleted) notFound("User");
});
`;
}

/*
 * Adds what an account needs to the users model of whichever ORM generated it:
 * a unique email (the sign-in name), the password hash and a role ("user"
 * by default). Refresh tokens get their own model: see addRefreshTokens.
 */
export function addAccountFields(plan: StackPlan): void {
  const edits: Record<string, Array<[string, string]>> = {
    "prisma/schema.prisma": [
      [
        "  name      String\n",
        '  name         String\n  email        String   @unique\n  passwordHash String\n  role         String   @default("user")\n',
      ],
    ],
    "src/lib/db/schema.ts": [
      [
        '  name: text("name").notNull(),\n',
        '  name: text("name").notNull(),\n  email: text("email").notNull().unique(),\n  passwordHash: text("password_hash").notNull(),\n  role: text("role").notNull().default("user"),\n',
      ],
    ],
    "src/lib/db/index.ts": [
      [
        "    name: string;\n    created_at: Generated<Date>;",
        "    name: string;\n    email: string;\n    passwordHash: string;\n    role: Generated<string>;\n    created_at: Generated<Date>;",
      ],
    ],
    "src/lib/db/migrations/0001_create_users.ts": [
      [
        '    .addColumn("name", "text", (col) => col.notNull())\n',
        '    .addColumn("name", "text", (col) => col.notNull())\n    .addColumn("email", "text", (col) => col.notNull().unique())\n    .addColumn("passwordHash", "text", (col) => col.notNull())\n    .addColumn("role", "text", (col) => col.notNull().defaultTo("user"))\n',
      ],
    ],
    "src/lib/db/models/user.ts": [
      [
        "  { name: { type: String, required: true, trim: true } },",
        '  {\n    name: { type: String, required: true, trim: true },\n    email: { type: String, required: true, unique: true, trim: true, lowercase: true },\n    passwordHash: { type: String, required: true },\n    role: { type: String, default: "user" },\n  },',
      ],
      [
        "  public name!: string;\n",
        '  public name!: string;\n\n  @prop({ type: String, required: true, unique: true, trim: true, lowercase: true })\n  public email!: string;\n\n  @prop({ type: String, required: true })\n  public passwordHash!: string;\n\n  @prop({ type: String, default: "user" })\n  public role!: string;\n',
      ],
    ],
  };

  plan.files.forEach((entry, index) => {
    let content = entry[1];

    for (const [from, to] of edits[entry[0]] ?? []) content = content.replace(from, to);
    plan.files[index] = [entry[0], content];
  });
}

export function memoryUsersPattern(ext: string): string {
  return `import { createRepository } from "./repository${ext}";

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: string;
  createdAt: Date;
}

export type NewUser = Omit<User, "id" | "createdAt">;

// The User repository, in memory. Switch to a database later and only this file changes.
export const userRepository = createRepository<User, NewUser>();
`;
}
