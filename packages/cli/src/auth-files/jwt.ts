import { EMAIL, errorStyle } from "./shared.ts";

export function jwtFiles(ext: string, nest = false): Array<[string, string]> {
  const E = errorStyle(nest);
  const schema = (fields: string) =>
    `import { defineSchema } from "@sabit/schema";\n\nexport default defineSchema({\n${fields}});\n`;

  return [
    [
      "src/lib/auth/index.ts",
      `// Custom JWT sign-in. Routes and src/middleware.ts import from here; each part
// lives in its own file next to this one, the small helpers in utils/.
export { accessFor } from "./access${ext}";
export { login, logout, me, refresh, register } from "./handlers${ext}";
export { currentUser } from "./session${ext}";
export { hashPassword, verifyPassword } from "./utils/password${ext}";
export { publicUser } from "./utils/public-user${ext}";
`,
    ],
    [
      "src/lib/auth/session.ts",
      `${
        nest
          ? 'import { UnauthorizedException } from "@nestjs/common";\nimport type { RouteContext } from "@sabit/router";'
          : 'import { type RouteContext, unauthorized } from "@sabit/router";'
      }
import { refreshTokenRepository } from "@/lib/db/refresh-tokens.repository.pattern";
import type { User } from "@/lib/db/users.repository.pattern";
import { ${E.wrap} } from "@/lib/http-errors";
import { permissionsFor } from "./roles${ext}";
import { ACCESS_COOKIE, readCookie, REFRESH_COOKIE, setCookie } from "./utils/cookies${ext}";
import { ACCESS_TOKEN_SECONDS, signAccessToken, verifyAccessToken } from "./utils/jwt${ext}";
import { newRefreshToken, REFRESH_TOKEN_SECONDS, sha256 } from "./utils/refresh-token${ext}";

/*
 * Signs a user in: a 15-minute access JWT and a 30-day refresh JWT (only its SHA-256 is stored),
 * returned as Set-Cookie headers.
 */
export async function startSession(user: User): Promise<Array<[string, string]>> {
  try {
    const refreshToken = newRefreshToken(String(user.id));
    await refreshTokenRepository.create({
      userId: String(user.id),
      tokenHash: sha256(refreshToken),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_SECONDS * 1000),
    });

    return [
      setCookie(ACCESS_COOKIE, signAccessToken(user), ACCESS_TOKEN_SECONDS, "/"),
      setCookie(REFRESH_COOKIE, refreshToken, REFRESH_TOKEN_SECONDS, "/auth"),
    ];
  } catch (error) {
    throw ${E.wrap}(error, "Starting a session");
  }
}

// Set-Cookie headers that remove both session cookies.
export function clearSession(): Array<[string, string]> {
  return [setCookie(ACCESS_COOKIE, "", 0, "/"), setCookie(REFRESH_COOKIE, "", 0, "/auth")];
}

// Who is calling: the access_token cookie, or Authorization: Bearer <token>. Undefined when nobody is.
export async function currentUser(ctx: RouteContext) {
  try {
    const token =
      readCookie(ctx, ACCESS_COOKIE) ?? ctx.headers.get("authorization")?.replace(/^Bearer /i, "");
    if (!token) return undefined;

    const user = verifyAccessToken(token);
    if (!user) throw ${E.unauthorized("Invalid or expired token")};

    // What the user's role may do, from the roles (src/lib/auth/roles.ts), for permission rules.
    return { ...user, permissions: await permissionsFor(user.role) };
  } catch (error) {
    throw ${E.wrap}(error, "Reading the access token");
  }
}
`,
    ],
    [
      "src/lib/auth/handlers.ts",
      `${
        nest
          ? 'import { ConflictException, UnauthorizedException } from "@nestjs/common";\nimport { CreatedResponse, NoContentResponse, OkResponse, type RouteContext } from "@sabit/router";'
          : 'import {\n  CreatedResponse,\n  HttpError,\n  NoContentResponse,\n  OkResponse,\n  type RouteContext,\n  unauthorized,\n} from "@sabit/router";'
      }
import { refreshTokenRepository } from "@/lib/db/refresh-tokens.repository.pattern";
import { userRepository } from "@/lib/db/users.repository.pattern";
import { ${E.wrap} } from "@/lib/http-errors";
import { clearSession, startSession } from "./session${ext}";
import { readCookie, REFRESH_COOKIE } from "./utils/cookies${ext}";
import { checkPassword, hashPassword } from "./utils/password${ext}";
import { publicUser } from "./utils/public-user${ext}";
import { sha256, verifyRefreshToken } from "./utils/refresh-token${ext}";

// Every function catches its errors: 4xx pass through, anything else is logged, then 500.

// POST /auth/register: a new account (role "user"), signed in.
export async function register(input: { name: string; email: string; password: string }) {
  try {
    const existing = await userRepository.findOne({ email: input.email });
    if (existing) {
      throw ${E.conflict("This email is already registered")};
    }

    const user = await userRepository.create({
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      role: "user",
    });

    return new CreatedResponse({ user: publicUser(user) }, await startSession(user));
  } catch (error) {
    throw ${E.wrap}(error, "Registering");
  }
}

// POST /auth/login: email and password in, session cookies out.
export async function login(input: { email: string; password: string }) {
  try {
    const user = await userRepository.findOne({ email: input.email });
    const valid = await checkPassword(input.password, user?.passwordHash);
    if (!valid || !user) {
      throw ${E.unauthorized("Wrong email or password")};
    }

    return new OkResponse({ user: publicUser(user) }, await startSession(user));
  } catch (error) {
    throw ${E.wrap}(error, "Signing in");
  }
}

/*
 * POST /auth/refresh: trades the refresh token (cookie, or { refreshToken } in the body) for new
 * cookies. Each one works once; a spent token used again was stolen, so every session of the account ends.
 */
export async function refresh(ctx: RouteContext) {
  try {
    const body = ctx.body as { refreshToken?: string } | undefined;
    const token = readCookie(ctx, REFRESH_COOKIE) ?? body?.refreshToken;
    if (!token) throw ${E.unauthorized("Sign in again")};
    if (!verifyRefreshToken(token)) throw ${E.unauthorized("Invalid or expired token")};

    const stored = await refreshTokenRepository.findOne({ tokenHash: sha256(token) });
    if (!stored) throw ${E.unauthorized("Invalid or expired token")};

    if (stored.revokedAt) {
      await refreshTokenRepository.deleteMany({ userId: stored.userId });
      throw ${E.unauthorized("Invalid or expired token")};
    }

    const user = await userRepository.findById(stored.userId);
    if (!user || new Date(stored.expiresAt) < new Date()) {
      throw ${E.unauthorized("Invalid or expired token")};
    }

    await refreshTokenRepository.update(String(stored.id), { revokedAt: new Date() });

    return new OkResponse({ user: publicUser(user) }, await startSession(user));
  } catch (error) {
    throw ${E.wrap}(error, "Refreshing the session");
  }
}

// POST /auth/logout: revokes the refresh token and clears both cookies.
export async function logout(ctx: RouteContext) {
  try {
    const token = readCookie(ctx, REFRESH_COOKIE);
    const stored = token && (await refreshTokenRepository.findOne({ tokenHash: sha256(token) }));
    if (stored) await refreshTokenRepository.update(String(stored.id), { revokedAt: new Date() });

    return new NoContentResponse(clearSession());
  } catch (error) {
    throw ${E.wrap}(error, "Signing out");
  }
}

// GET /auth/me: the signed-in account.
export async function me(ctx: RouteContext) {
  try {
    const user = await userRepository.findById((ctx.state.user as { id: string }).id);
    if (!user) throw ${E.unauthorized("This account no longer exists")};

    return publicUser(user);
  } catch (error) {
    throw ${E.wrap}(error, "Loading the account");
  }
}
`,
    ],
    [
      "src/lib/auth/seed.ts",
      `import { userRepository } from "@/lib/db/users.repository.pattern";
import { hashPassword } from "./utils/password${ext}";

/*
 * The first admin account, admin@example.com / 12345678, created when there's no admin yet (the first
 * start). Change its email and password after signing in; it isn't created again. Never runs in production.
 */
export async function seed(): Promise<void> {
  if (await userRepository.findOne({ role: "admin" })) return;
  await userRepository.create({
    name: "Admin",
    email: "admin@example.com",
    passwordHash: await hashPassword("12345678"),
    role: "admin",
  });
  console.log("Created the admin account: admin@example.com / 12345678 (change the password)");
}

if (process.env.NODE_ENV !== "production") {
  await seed().catch((error) => console.error("Seeding the admin account failed:", error));
}
`,
    ],
    [
      "src/lib/auth/utils/password.ts",
      `import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const hash = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;

// A salted scrypt hash, stored as "scrypt$<salt>$<hash>".
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return \`scrypt$\${salt.toString("base64")}$\${(await hash(password, salt, 64)).toString("base64")}\`;
}

// Whether the password matches a stored hash; compared in constant time.
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [, salt, expected] = stored.split("$");
  if (!salt || !expected) return false;
  const actual = await hash(password, Buffer.from(salt, "base64"), 64);
  const wanted = Buffer.from(expected, "base64");
  return actual.length === wanted.length && timingSafeEqual(actual, wanted);
}

// Hashed when there's no account, so an unknown email takes as long as a wrong password.
const NO_ACCOUNT = await hashPassword(randomBytes(16).toString("hex"));

// verifyPassword that also takes a missing account (always false, same timing).
export async function checkPassword(password: string, stored: string | undefined): Promise<boolean> {
  const valid = await verifyPassword(password, stored ?? NO_ACCOUNT);
  return valid && stored !== undefined;
}
`,
    ],
    [
      "src/lib/auth/utils/jwt.ts",
      `import jwt from "jsonwebtoken";
import "@/lib/config/env";

export const ACCESS_TOKEN_SECONDS = 15 * 60;

// The signing key: JWT_SECRET from .env, at least 32 characters.
export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("Set JWT_SECRET in .env to a random string of 32 or more characters");
  }
  return secret;
}

// An access token (HS256) for the user: their id as the subject, their role as a claim.
export function signAccessToken(user: { id: unknown; role: string }): string {
  return jwt.sign({ role: user.role, type: "access" }, jwtSecret(), {
    algorithm: "HS256",
    subject: String(user.id),
    expiresIn: ACCESS_TOKEN_SECONDS,
  });
}

// The user in a valid access token, or undefined when it's invalid, expired or a refresh token.
export function verifyAccessToken(token: string) {
  try {
    const payload = jwt.verify(token, jwtSecret(), { algorithms: ["HS256"] });
    if (typeof payload === "string" || payload.type !== "access") return undefined;
    return { id: String(payload.sub), role: String(payload.role) };
  } catch {
    return undefined;
  }
}
`,
    ],
    [
      "src/lib/auth/utils/cookies.ts",
      `import type { RouteContext } from "@sabit/router";

export const ACCESS_COOKIE = "access_token";
export const REFRESH_COOKIE = "refresh_token";

/*
 * A Set-Cookie header. HttpOnly: page scripts can't read it. SameSite=Lax: other sites can't send
 * it with their POSTs (CSRF). Secure in production: HTTPS only.
 */
export function setCookie(name: string, value: string, maxAge: number, path: string): [string, string] {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return [
    "set-cookie",
    \`\${name}=\${value}; Path=\${path}; Max-Age=\${maxAge}; HttpOnly; SameSite=Lax\${secure}\`,
  ];
}

// A cookie of the request, or undefined.
export function readCookie(ctx: RouteContext, name: string): string | undefined {
  for (const part of (ctx.headers.get("cookie") ?? "").split(";")) {
    const [key, ...value] = part.trim().split("=");
    if (key === name) return decodeURIComponent(value.join("="));
  }
  return undefined;
}
`,
    ],
    [
      "src/lib/auth/utils/refresh-token.ts",
      `import { createHash, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { jwtSecret } from "./jwt${ext}";

export const REFRESH_TOKEN_SECONDS = 30 * 24 * 60 * 60;

// A new refresh token for the user: a JWT (HS256) with its own id, sent to the client once, never stored.
export function newRefreshToken(userId: string): string {
  return jwt.sign({ type: "refresh" }, jwtSecret(), {
    algorithm: "HS256",
    subject: userId,
    jwtid: randomUUID(),
    expiresIn: REFRESH_TOKEN_SECONDS,
  });
}

// Whether a refresh token was signed by this app, hasn't expired and isn't an access token.
export function verifyRefreshToken(token: string): boolean {
  try {
    const payload = jwt.verify(token, jwtSecret(), { algorithms: ["HS256"] });
    return typeof payload !== "string" && payload.type === "refresh";
  } catch {
    return false;
  }
}

// What the database keeps of a refresh token.
export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
`,
    ],
    [
      "src/lib/auth/utils/public-user.ts",
      `import type { User } from "@/lib/db/users.repository.pattern";

// What the API shows of an account: never the password hash.
export function publicUser(user: User) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}
`,
    ],
    [
      "src/routes/auth/register/api.ts",
      `import { register } from "@/lib/auth";
import { asyncHandler } from "@/lib/async-handler";
import type { Context } from "@/sabit.route";

// POST /auth/register: create an account (role "user"); sets the session cookies.
export const POST = asyncHandler(async ({ body }: Context<"/auth/register", "POST">) => {
  return await register(body);
});
`,
    ],
    [
      "src/routes/auth/register/schema.ts",
      schema(
        `  name: { type: String, required: true, trim: true, minLength: 1, maxLength: 100, example: "Ada Lovelace" },\n  email: ${EMAIL},\n  password: { type: String, required: true, minLength: 8, maxLength: 128, example: "correct-horse-battery" },\n`,
      ),
    ],
    [
      "src/routes/auth/login/api.ts",
      `import { login } from "@/lib/auth";
import { asyncHandler } from "@/lib/async-handler";
import type { Context } from "@/sabit.route";

// POST /auth/login: email and password in; sets the session cookies.
export const POST = asyncHandler(async ({ body }: Context<"/auth/login", "POST">) => {
  return await login(body);
});
`,
    ],
    [
      "src/routes/auth/login/schema.ts",
      schema(
        `  email: { type: String, required: true, trim: true, lowercase: true, example: "admin@example.com" },\n  password: { type: String, required: true, maxLength: 128, example: "12345678" },\n`,
      ),
    ],
    [
      "src/routes/auth/refresh/api.ts",
      `import { refresh } from "@/lib/auth";
import { asyncHandler } from "@/lib/async-handler";

// POST /auth/refresh: new session cookies for the refresh_token cookie (rotated).
export const POST = asyncHandler(refresh);
`,
    ],
    [
      "src/routes/auth/logout/api.ts",
      `import { logout } from "@/lib/auth";
import { asyncHandler } from "@/lib/async-handler";

// POST /auth/logout: revokes the refresh token and clears the session cookies.
export const POST = asyncHandler(logout);
`,
    ],
    [
      "src/routes/auth/me/api.ts",
      `import { me } from "@/lib/auth";
import { asyncHandler } from "@/lib/async-handler";

// GET /auth/me: the signed-in account.
export const GET = asyncHandler(me);
`,
    ],
    [
      "src/routes/users/api.ts",
      `import { publicUser } from "@/lib/auth";
import { userRepository } from "@/lib/db/users.repository.pattern";
import { asyncHandler } from "@/lib/async-handler";

// GET /users: every account. Admin-only (the access list in src/middleware.ts).
export const GET = asyncHandler(async () => {
  const users = await userRepository.findAll();

  return users.map(publicUser);
});
`,
    ],
    [
      "src/routes/users/[id]/api.ts",
      `import type { RouteContext } from "@sabit/router";
import { publicUser } from "@/lib/auth";
import { roleExists } from "@/lib/auth/roles";
import { type NewUser, userRepository } from "@/lib/db/users.repository.pattern";
import { asyncHandler } from "@/lib/async-handler";
import { badRequest, notFound } from "@/lib/http-errors";

type Context = RouteContext<"/users/[id]">;

// GET /users/:id: one account. Admin-only, like every /users route.
export const GET = asyncHandler(async ({ params }: Context) => {
  const user = await userRepository.findById(params.id);

  return publicUser(user ?? notFound("User"));
});

// PATCH /users/:id: change the name or role (users/schema.ts); never the password hash.
export const PATCH = asyncHandler(async ({ params, body }: Context) => {
  const changes = body as Partial<NewUser>;

  if (changes.role && !(await roleExists(changes.role))) badRequest(\`There's no role \${changes.role}\`);
  const user = await userRepository.update(params.id, changes);

  return publicUser(user ?? notFound("User"));
});

// DELETE /users/:id: delete the account.
export const DELETE = asyncHandler(async ({ params }: Context) => {
  const deleted = await userRepository.delete(params.id);

  if (!deleted) notFound("User");
});
`,
    ],
  ];
}
