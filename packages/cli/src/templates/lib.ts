/*
 * The files of `src/lib/` in a generated project, by name: `async-handler.ts` (try/catch around
 * every GET, POST, ...) and `http-errors.ts` (notFound, badRequest, toHttpError: what a catch block
 * throws). NestJS projects throw Nest's exceptions (NotFoundException, ...) instead of HttpError.
 */
export function libFiles(ext: string, nest = false): Record<string, string> {
  return {
    "async-handler.ts": `import type { RouteContext } from "@sabit/router";
import { toHttpError } from "./http-errors${ext}";

/*
 * Wraps a route handler (GET, POST, ...) in try/catch. What it throws goes through toHttpError:
 * errors meant for the caller (400, 401, 404, ...) keep their status, a database error caused by
 * the request becomes a 4xx that says what to fix, and anything else is logged, then a plain 500.
 */
export function asyncHandler<Context extends RouteContext, Result>(
  handler: (ctx: Context) => Result | Promise<Result>,
): (ctx: Context) => Promise<Result> {
  return async (ctx) => {
    try {
      return await handler(ctx);
    } catch (error) {
      throw toHttpError(error, \`\${ctx.method} \${ctx.path}\`);
    }
  };
}
`,
    "http-errors.ts": nest ? nestHttpErrors() : httpErrors(),
  };
}

// The part of http-errors.ts both versions share: which database errors are the caller's mistake.
function databaseErrors(fail: string): string {
  return `// The fields of a database error that say what went wrong (Postgres, Prisma, MongoDB).
interface DatabaseError {
  name?: string;
  code?: string | number;
  path?: string;
  value?: unknown;
  detail?: string;
  message?: string;
  meta?: { target?: unknown };
  keyValue?: Record<string, unknown>;
  cause?: unknown;
}

/*
 * The error to answer for a database error the request caused, or undefined for a real server
 * error. Looks through \`cause\` too, since Drizzle wraps the driver's error.
 */
export function clientError(error: unknown) {
  let current = error as DatabaseError | undefined;
  for (let depth = 0; current && depth < 5; depth++) {
    const mistake = fromDatabase(current);
    if (mistake) return mistake;

    current = current.cause as DatabaseError | undefined;
  }
  return undefined;
}

function fromDatabase(error: DatabaseError) {
  switch (error.code) {
    case "22P02": // Postgres: a value in the wrong format, e.g. a malformed uuid
    case "P2023": // Prisma: the same
      return ${fail}(400, "A value has the wrong format (check the id in the URL)");
    case "23502": // Postgres: NOT NULL
      return ${fail}(400, "A required field is missing");
    case "23505": // Postgres: unique
      return ${fail}(409, error.detail ?? "This value is already taken");
    case "P2002": // Prisma: unique
      return ${fail}(409, \`This value is already taken: \${fields(error.meta?.target)}\`);
    case 11000: // MongoDB: unique
      return ${fail}(409, \`This value is already taken: \${fields(error.keyValue)}\`);
    case "23503": // Postgres: foreign key
    case "P2003": // Prisma: the same
      return ${fail}(409, "A related record is missing or still in use");
    case "P2025": // Prisma: the record to change doesn't exist
      return ${fail}(404, "Not found");
  }
  if (error.name === "CastError") {
    return ${fail}(400, \`Invalid \${error.path ?? "value"}: \${JSON.stringify(error.value)}\`);
  }
  if (error.name === "ValidationError") return ${fail}(400, error.message ?? "Invalid data");
  return undefined;
}

// "email" from ["email"], "email" or { email: "a@b.c" }.
function fields(target: unknown): string {
  if (Array.isArray(target)) return target.join(", ");
  if (target && typeof target === "object") return Object.keys(target).join(", ");
  return typeof target === "string" ? target : "a unique field";
}
`;
}

function httpErrors(): string {
  return `import { HttpError, isHttpError } from "@sabit/router";

// Throws 404 "<what> not found": a lookup by id found nothing.
export function notFound(what: string): never {
  throw new HttpError(404, \`\${what} not found\`);
}

// Throws 400 with a message that tells the caller what to fix.
export function badRequest(message: string): never {
  throw new HttpError(400, message);
}

/*
 * What a catch block throws: \`catch (error) { throw toHttpError(error, "Signing in"); }\`.
 * HttpErrors (401, 404, ...) pass through; a database error the request caused becomes a 4xx;
 * anything else is logged with what was being done and becomes a plain 500.
 */
export function toHttpError(error: unknown, doing: string): HttpError {
  if (isHttpError(error)) return error;

  const mistake = clientError(error);
  if (mistake) return mistake;

  console.error(\`\${doing} failed:\`, error);
  return new HttpError(500, "Internal Server Error");
}

const fail = (status: number, message: string) => new HttpError(status, message);

${databaseErrors("fail")}`;
}

function nestHttpErrors(): string {
  return `import {
  BadRequestException,
  HttpException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { HttpError, isHttpError } from "@sabit/router";

const logger = new Logger("Routes");

// Throws NotFoundException "<what> not found": a lookup by id found nothing.
export function notFound(what: string): never {
  throw new NotFoundException(\`\${what} not found\`);
}

// Throws BadRequestException with a message that tells the caller what to fix.
export function badRequest(message: string): never {
  throw new BadRequestException(message);
}

/*
 * What a catch block throws: \`catch (error) { throw toHttpException(error, "Signing in"); }\`.
 * Nest exceptions (UnauthorizedException, ...) pass through; a database error the request caused
 * becomes a 4xx; anything else is logged with what was being done and becomes a plain 500.
 */
export function toHttpException(error: unknown, doing: string): HttpException {
  if (error instanceof HttpException) return error;
  if (isHttpError(error)) return new HttpException(error.message, error.status);

  const mistake = clientError(error);
  if (mistake) return mistake;

  logger.error(\`\${doing} failed\`, error instanceof Error ? error.stack : String(error));
  return new InternalServerErrorException();
}

/*
 * The same for the router, which answers HttpErrors: asyncHandler and src/middleware.ts use it,
 * so a Nest exception thrown anywhere in a route keeps its status and message.
 */
export function toHttpError(error: unknown, doing: string): HttpError {
  if (isHttpError(error)) return error;

  const exception = toHttpException(error, doing);
  return new HttpError(exception.getStatus(), exception.message);
}

const fail = (status: number, message: string) => new HttpException(message, status);

${databaseErrors("fail")}`;
}
