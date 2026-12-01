import { betterAuthFiles } from "./better-auth.ts";
import { jwtFiles } from "./jwt.ts";

/*
 * The files authentication adds to a project, all in src/lib/auth/: index.ts (what routes and middleware
 * import), session.ts (who is calling), seed.ts (the development admin) and utils/, the small
 * helpers (cookies, tokens, passwords), one per file. Routes stay in src/routes/auth/, since their
 * folders are the URLs.
 */

export type AuthKind = "jwt" | "better-auth";

/*
 * How generated auth code throws: sabit's helpers, or Nest's exception classes in NestJS projects.
 * `wrap` is what each catch block throws through (src/lib/http-errors.ts).
 */
export function errorStyle(nest: boolean) {
  const text = (message: string) => JSON.stringify(message);

  return {
    wrap: nest ? "toHttpException" : "toHttpError",
    unauthorized: (message: string) =>
      nest ? `new UnauthorizedException(${text(message)})` : `unauthorized(${text(message)})`,
    conflict: (message: string) =>
      nest ? `new ConflictException(${text(message)})` : `new HttpError(409, ${text(message)})`,
  };
}

const ADMIN_HINT: Record<AuthKind, string> = {
  jwt: "POST /auth/login",
  "better-auth": "POST /auth/login",
};

// The next-step line about the seeded admin account.
export function adminHint(kind: AuthKind): string {
  return `Then sign in at ${ADMIN_HINT[kind]} as admin@example.com / 12345678 and change the password (development only)`;
}

/*
 * `src/lib/auth/index.ts` until real authentication is added (`sabit setup`): fixed tokens from the
 * environment, compared in constant time.
 */
export function authPlaceholderFile(): string {
  return `import { timingSafeEqual } from "node:crypto";
import { type AuthExport, type RouteContext, unauthorized } from "@sabit/router";

/*
 * Who is calling. Replace with your real auth, or run \`sabit setup\` and pick Authentication.
 * For now "Authorization: Bearer <ADMIN_TOKEN>" is an admin and "Bearer <AUTH_TOKEN>" a user;
 * no header means nobody is signed in, and any other token answers 401.
 */
export function currentUser(ctx: RouteContext) {
  const header = ctx.headers.get("authorization");
  if (!header) return undefined;
  const token = header.replace(/^Bearer /, "");
  if (sameSecret(token, process.env.ADMIN_TOKEN)) {
    return { id: "admin", role: "admin", permissions: ["*"] };
  }
  if (sameSecret(token, process.env.AUTH_TOKEN)) return { id: "user", role: "user", permissions: [] };
  throw unauthorized("Invalid or expired token");
}

// The rule for a request: the access list of src/middleware.ts as it is.
export const accessFor = async (_ctx: RouteContext, rule: AuthExport | undefined) => rule;

// Compares in constant time, so response timing doesn't reveal the secret.
function sameSecret(given: string | undefined, secret: string | undefined): boolean {
  if (!given || !secret || given.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(secret));
}
`;
}

// What an admin may change on an account (`users/schema.ts`), for both kinds of auth.
export const ACCOUNTS_SCHEMA = `import { defineSchema } from "@sabit/schema";

// What PATCH /users/:id may change. Anything else (password, email) is dropped.
export default defineSchema({
  name: { type: String, trim: true, minLength: 1, maxLength: 100, example: "Ada Lovelace" },
  // Any role that exists (built in or created through /admin/roles); checked when it's set.
  role: { type: String, trim: true, match: /^[a-z][a-z0-9-]*$/, example: "editor" },
});
`;

// Who may call the auth and account routes, for the access list in src/middleware.ts.
export const AUTH_ACCESS: Record<AuthKind, Record<string, string>> = {
  jwt: {
    "/auth/login": "false",
    "/auth/logout": "false",
    "/auth/me": "true",
    "/auth/refresh": "false",
    "/auth/register": "false",
    "/users": '"users:manage"',
    "/users/[id]": '"users:manage"',
  },
  "better-auth": {
    "/auth/login": "false",
    "/auth/logout": "false",
    "/auth/me": "true",
    "/auth/register": "false",
    "/users": '"users:manage"',
    "/users/[id]": '"users:manage"',
  },
};

// Every file of an auth kind, as [path, content]. `ext` is the import extension.
export function authFiles(kind: AuthKind, ext: string, nest = false): Array<[string, string]> {
  return kind === "jwt" ? jwtFiles(ext, nest) : betterAuthFiles(ext, nest);
}

// The files an older sabit wrote for auth, replaced by src/lib/auth/.
export const LEGACY_AUTH_FILES = ["src/auth.ts", "src/lib/db/seed.ts"];

// Better Auth's catch-all route from an earlier sabit, replaced by one folder per endpoint.
export const OLD_AUTH_ROUTES = ["src/routes/auth/[...all]/api.ts"];

// An email address in a schema.ts: required, trimmed, lowercase, roughly checked.
export const EMAIL =
  '{ type: String, required: true, trim: true, lowercase: true, email: true, example: "ada@example.com" }';
