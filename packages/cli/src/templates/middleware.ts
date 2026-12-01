/*
 * `src/middleware.ts`: signs the caller in with src/lib/auth/ and checks the access list of every
 * route. `routes` are the list's first entries (pattern, rule); `ext` the import extension.
 */
export function appMiddlewareFile(
  routes: ReadonlyArray<readonly [string, string]> = [],
  ext = ".ts",
): string {
  const entries = routes
    .map(([pattern, rule]) => `  ${JSON.stringify(pattern)}: ${rule},\n`)
    .join("");

  return `import { type AuthExport, checkAccess, type Middleware } from "@sabit/router";
import { accessFor, currentUser } from "./lib/auth/index${ext}";
import type { RoutePattern } from "./sabit.route${ext}";
import { toHttpError } from "./lib/http-errors${ext}";

/*
 * Who may call each route (RoutePattern lists them all): false = public, true = signed in,
 * "products:delete" = that permission (a colon; roles get permissions in src/lib/auth/roles.ts),
 * "admin" = that role, { GET: false, DELETE: "products:delete" } = per method. A route or method left out
 * needs a signed-in user; only false is public. No user: 401; no role: 403.
 */
export const access: Partial<Record<RoutePattern, AuthExport>> = {
${entries}  ${ACCESS_MARKER}
};

/*
 * Runs before every request, like app.use() in Express: signs the caller in (src/lib/auth/), checks
 * the access list, then the route runs. Errors go through toHttpError (src/lib/http-errors.ts):
 * 4xx answer as they are; anything else is logged, then 500.
 */
const middleware: Middleware = async (ctx, next) => {
  try {
    ctx.state.user = await currentUser(ctx);
    checkAccess(ctx, await accessFor(ctx, access[ctx.route as RoutePattern]));

    return await next();
  } catch (error) {
    throw toHttpError(error, \`\${ctx.method} \${ctx.path}\`);
  }
};

export default middleware;
`;
}

// Docs routes an earlier sabit wrote into src/routes/docs/; the API docs are built in now.
export const OLD_DOCS_FILES = ["src/routes/docs/api.ts", "src/routes/docs/openapi.json/api.ts"];

// Line in src/middleware.ts's access list that new routes are added above.
export const ACCESS_MARKER = "// sabit adds new routes above this line.";

// A routes folder's `middleware.ts`: runs before the routes in that folder and below.
export function folderMiddlewareFile(): string {
  return `import { HttpError, isHttpError, type Middleware } from "@sabit/router";

/*
 * Runs before every route in this folder and below, after src/middleware.ts (ctx.state.user is set).
 * Check what you need, e.g. throw new HttpError(401, "Missing API key") without an x-api-key header,
 * then call next(). HttpErrors answer as they are; anything else is logged, then 500.
 */
const middleware: Middleware = async (ctx, next) => {
  try {
    return await next();
  } catch (error) {
    if (isHttpError(error)) throw error;
    console.error(\`\${ctx.method} \${ctx.path} failed:\`, error);
    throw new HttpError(500, "Something went wrong");
  }
};

export default middleware;
`;
}
