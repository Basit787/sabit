import { EMAIL, errorStyle } from "./shared.ts";

export function betterAuthFiles(ext: string, nest = false): Array<[string, string]> {
  const E = errorStyle(nest);

  return [
    [
      "src/lib/auth/index.ts",
      `// Sign-in with Better Auth (https://better-auth.com). Routes and src/middleware.ts
// import from here; each part lives in its own file next to this one.
export { accessFor } from "./access${ext}";
export { auth } from "./better-auth${ext}";
export { login, logout, me, register } from "./handlers${ext}";
export { currentUser } from "./session${ext}";
export { callAuth } from "./utils/errors${ext}";
`,
    ],
    [
      "src/lib/auth/better-auth.ts",
      `import { betterAuth } from "better-auth";
import { admin, bearer } from "better-auth/plugins";
import { ENV } from "@/lib/config/env";
import { database, generateId } from "./database${ext}";

// Where the API runs; Better Auth builds its URLs and checks request origins with it.
export const BASE_URL = ENV.BETTER_AUTH_URL ?? "http://localhost:3000";

/*
 * Email and password; sessions live in the database behind an HttpOnly cookie
 * (Authorization: Bearer <token> for API clients); roles "user" and "admin". Routes: src/routes/auth/.
 */
export const auth = betterAuth({
  baseURL: BASE_URL,
  basePath: "/auth",
  secret: ENV.BETTER_AUTH_SECRET,
  trustedOrigins: (process.env.CORS_ORIGIN ?? "").split(",").filter(Boolean),
  database,
  emailAndPassword: { enabled: true, minPasswordLength: 8 },
  plugins: [admin(), bearer()],
  advanced: { database: { generateId } },
});
`,
    ],
    [
      "src/lib/auth/session.ts",
      `import type { RouteContext } from "@sabit/router";
import { ${E.wrap} } from "@/lib/http-errors";
import { auth } from "./better-auth${ext}";
import { permissionsFor } from "./roles${ext}";

// Who is calling: the session cookie, or Authorization: Bearer <token>. Undefined when nobody is.
export async function currentUser(ctx: RouteContext) {
  try {
    const session = await auth.api.getSession({ headers: ctx.headers });
    if (!session) return undefined;

    const role = session.user.role ?? "user";

    // What the role may do, from the roles (src/lib/auth/roles.ts), for permission rules.
    return { id: session.user.id, role, permissions: await permissionsFor(role) };
  } catch (error) {
    throw ${E.wrap}(error, "Reading the session");
  }
}
`,
    ],
    [
      "src/lib/auth/seed.ts",
      `import { auth } from "./better-auth${ext}";

/*
 * The first admin account, admin@example.com / 12345678, created when there's no admin yet (the first
 * start). Change its email and password after signing in; it isn't created again.
 */
export async function seed(): Promise<void> {
  const { adapter } = await auth.$context;
  const admin = await adapter.findOne({ model: "user", where: [{ field: "role", value: "admin" }] });
  if (admin) return;
  await auth.api.createUser({
    body: {
      name: "Admin",
      email: "admin@example.com",
      password: "12345678",
      role: "admin",
    },
  });
  console.log("Created the admin account: admin@example.com / 12345678 (change the password)");
}

if (process.env.NODE_ENV !== "production") {
  await seed().catch((error) => console.error("Seeding the admin account failed:", error));
}
`,
    ],
    [
      "src/lib/auth/utils/request.ts",
      `import type { RouteContext } from "@sabit/router";

// The request as a web Request to \`url\`, which Better Auth's handler takes; the parsed body is re-sent as JSON.
export function toRequest(ctx: RouteContext, url: URL): Request {
  for (const [key, value] of Object.entries(ctx.query)) {
    for (const item of [value].flat()) url.searchParams.append(key, String(item));
  }
  const headers = new Headers(ctx.headers);
  headers.delete("content-length");
  if (ctx.method === "GET" || ctx.method === "HEAD") {
    return new Request(url, { method: ctx.method, headers });
  }
  headers.set("content-type", "application/json");
  return new Request(url, { method: ctx.method, headers, body: JSON.stringify(ctx.body ?? {}) });
}
`,
    ],
    [
      "src/lib/auth/handlers.ts",
      `import type { RouteContext } from "@sabit/router";
import { ${E.wrap} } from "@/lib/http-errors";
import { auth, BASE_URL } from "./better-auth${ext}";
import { toRequest } from "./utils/request${ext}";

/*
 * Runs one Better Auth endpoint for this request (https://better-auth.com/docs): cookies, errors and
 * all. Its own answers (401 wrong password, 422 email taken) come back as responses; only a failure
 * to run it at all (the database is down) throws.
 */
async function call(ctx: RouteContext, endpoint: string): Promise<Response> {
  try {
    return await auth.handler(toRequest(ctx, new URL(\`/auth\${endpoint}\`, BASE_URL)));
  } catch (error) {
    throw ${E.wrap}(error, \`Better Auth \${endpoint}\`);
  }
}

// Creates an account (role "user") and signs it in.
export const register = (ctx: RouteContext) => call(ctx, "/sign-up/email");

// Signs in with the email and password.
export const login = (ctx: RouteContext) => call(ctx, "/sign-in/email");

// Ends the session (the cookie, or Authorization: Bearer <token>).
export const logout = (ctx: RouteContext) => call(ctx, "/sign-out");

// The signed-in account and its session.
export const me = (ctx: RouteContext) => call(ctx, "/get-session");
`,
    ],
    [
      "src/lib/auth/utils/errors.ts",
      `${nest ? 'import { HttpException } from "@nestjs/common";' : 'import { HttpError } from "@sabit/router";'}
import { APIError } from "better-auth/api";
import { ${E.wrap} } from "@/lib/http-errors";

/*
 * Runs a Better Auth server call (auth.api.*). Its errors become ${nest ? "Nest exceptions" : "HttpErrors"} with the same
 * status; anything else goes through ${E.wrap} (logged, then 500).
 */
export async function callAuth<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof APIError) {
      const message = error.body?.message ?? error.message;
      throw ${nest ? "new HttpException(message, error.statusCode)" : "new HttpError(error.statusCode, message)"};
    }

    throw ${E.wrap}(error, "Better Auth");
  }
}
`,
    ],
    [
      "src/routes/auth/register/api.ts",
      `import { register } from "@/lib/auth";
import { asyncHandler } from "@/lib/async-handler";

// POST /auth/register: create an account (role "user") and sign it in; sets the session cookie.
export const POST = asyncHandler(register);
`,
    ],
    [
      "src/routes/auth/register/schema.ts",
      `import { defineSchema } from "@sabit/schema";

export default defineSchema({
  name: { type: String, required: true, trim: true, minLength: 1, maxLength: 100, example: "Ada Lovelace" },
  email: ${EMAIL},
  password: { type: String, required: true, minLength: 8, maxLength: 128, example: "correct-horse-battery" },
});
`,
    ],
    [
      "src/routes/auth/login/api.ts",
      `import { login } from "@/lib/auth";
import { asyncHandler } from "@/lib/async-handler";

// POST /auth/login: email and password in; sets the session cookie.
export const POST = asyncHandler(login);
`,
    ],
    [
      "src/routes/auth/login/schema.ts",
      `import { defineSchema } from "@sabit/schema";

export default defineSchema({
  email: { type: String, required: true, trim: true, lowercase: true, example: "admin@example.com" },
  password: { type: String, required: true, maxLength: 128, example: "12345678" },
});
`,
    ],
    [
      "src/routes/auth/logout/api.ts",
      `import { logout } from "@/lib/auth";
import { asyncHandler } from "@/lib/async-handler";

// POST /auth/logout: ends the session and clears the cookie.
export const POST = asyncHandler(logout);
`,
    ],
    [
      "src/routes/auth/me/api.ts",
      `import { me } from "@/lib/auth";
import { asyncHandler } from "@/lib/async-handler";

// GET /auth/me: the signed-in account and its session.
export const GET = asyncHandler(me);
`,
    ],
    [
      "src/routes/users/api.ts",
      `import type { RouteContext } from "@sabit/router";
import { auth, callAuth } from "@/lib/auth";
import { asyncHandler } from "@/lib/async-handler";

// GET /users: every account. Admin-only (the access list in src/middleware.ts).
export const GET = asyncHandler(async ({ headers }: RouteContext) => {
  const { users } = await callAuth(() => auth.api.listUsers({ query: {}, headers }));

  return users;
});
`,
    ],
    [
      "src/routes/users/[id]/api.ts",
      `import type { RouteContext } from "@sabit/router";
import { auth, callAuth } from "@/lib/auth";
import { roleExists } from "@/lib/auth/roles";
import { asyncHandler } from "@/lib/async-handler";
import { badRequest } from "@/lib/http-errors";

type Context = RouteContext<"/users/[id]">;

// GET /users/:id: one account. Admin-only, like every /users route.
export const GET = asyncHandler(async ({ params, headers }: Context) => {
  return await callAuth(() => auth.api.getUser({ query: { id: params.id }, headers }));
});

// PATCH /users/:id: change the name or role (users/schema.ts).
export const PATCH = asyncHandler(async ({ params, body, headers }: Context) => {
  const data = body as { name?: string; role?: string };

  if (data.role && !(await roleExists(data.role))) badRequest(\`There's no role \${data.role}\`);

  return await callAuth(() =>
    auth.api.adminUpdateUser({ body: { userId: params.id, data }, headers }),
  );
});

// DELETE /users/:id: delete the account and its sessions.
export const DELETE = asyncHandler(async ({ params, headers }: Context) => {
  await callAuth(() => auth.api.removeUser({ body: { userId: params.id }, headers }));
});
`,
    ],
  ];
}

/*
 * `src/lib/auth/database.ts` for Better Auth: the ORM's adapter. Tables are plural (users, sessions,
 * accounts, verifications) like the rest of the project; Prisma uses its model names.
 */
export function betterAuthDatabaseFile(orm: string, mongo: boolean, _ext: string): string {
  const header = "// Where Better Auth keeps accounts and sessions: this project's database.\n";
  const ids =
    orm === "prisma" && mongo
      ? "\n// MongoDB makes the ids: the schema's ids are ObjectIds (@db.ObjectId).\nexport const generateId = false;\n"
      : "\n// Better Auth makes the ids.\nexport const generateId: false | undefined = undefined;\n";

  if (orm === "prisma") {
    return `import { prismaAdapter } from "better-auth/adapters/prisma";
import { prisma } from "@/lib/db";

${header}export const database = prismaAdapter(prisma, { provider: "${mongo ? "mongodb" : "postgresql"}" });
${ids}`;
  }

  if (orm === "drizzle") {
    return `import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "@/lib/db";
import * as schema from "@/lib/db/schema";

${header}export const database = drizzleAdapter(db, { provider: "pg", schema, usePlural: true });
${ids}`;
  }

  if (orm === "kysely") {
    return `import { kyselyAdapter } from "@better-auth/kysely-adapter";
import { db } from "@/lib/db";

${header}export const database = kyselyAdapter(db, { type: "postgres", usePlural: true });
${ids}`;
  }

  return `import { mongodbAdapter } from "better-auth/adapters/mongodb";
import mongoose from "mongoose";
import "@/lib/db";

${header}export const database = mongodbAdapter(mongoose.connection.getClient().db(), { usePlural: true });
${ids}`;
}
