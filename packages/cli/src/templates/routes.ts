import { capitalize, displayPath, type ResourceNames, resourceNames } from "./names.ts";

// `users/schema.ts`: what a user looks like; bodies in this folder are checked against it.
// The marker line of a schema.ts made with defineSchemas: sabit lists new endpoints above it.
export const SCHEMA_MARKER = "// sabit adds new endpoints above this line.";

const BODY_METHODS = ["POST", "PUT", "PATCH"];

/*
 * One endpoint's entry in a schema.ts, a starter schema per method that takes a body (POST and PUT
 * need the fields, PATCH takes any of them). An endpoint with none of those gets `{}`: add a method
 * (DELETE too) when it takes a body.
 */
export function schemaEntry(pattern: string, methods: readonly string[]): string {
  const lines = methods
    .filter((method) => BODY_METHODS.includes(method))
    .map((method) =>
      method === "PATCH"
        ? '    PATCH: { name: { type: String, trim: true, minLength: 1, example: "New name" } },\n'
        : `    ${method}: { name: { type: String, required: true, trim: true, minLength: 1, example: "Example" } },\n`,
    );

  return lines.length > 0
    ? `  ${JSON.stringify(pattern)}: {\n${lines.join("")}  },\n`
    : `  ${JSON.stringify(pattern)}: {},\n`;
}

/*
 * `users/schema.ts`: what each endpoint of the folder (and below) accepts, per method. `endpoints`
 * are the first entries (pattern, methods); sabit adds later ones above SCHEMA_MARKER.
 */
export function folderSchemaFile(
  endpoints: ReadonlyArray<readonly [string, readonly string[]]> = [],
): string {
  return `import { defineSchemas } from "@sabit/schema";

/*
 * What each endpoint of this folder (and below) accepts, per method. A body that doesn't match
 * answers 400 listing every wrong field; a method left out isn't checked. sabit lists the folder's
 * endpoints here as you add them. Fields, Mongoose-style:
 *   { type: String | Number | Boolean | Date, required, default, enum,
 *     min, max, minLength, maxLength, match, email, trim, lowercase,
 *     example (shown in the API docs at /docs) }
 *   [String] for a list, { city: String } for a nested object.
 */
export default defineSchemas({
${endpoints.map(([pattern, methods]) => schemaEntry(pattern, methods)).join("")}  ${SCHEMA_MARKER}
});
`;
}

/*
 * The `auth` export of a generated route: who may call which method. The
 * project's src/middleware.ts (a guard) says who is calling.
 */
export function authExport(value: string): string {
  return `
// Who may call what: true = any signed-in user, "orders:delete" = that permission
// (roles in src/lib/auth/roles.ts), "admin" = that role. Leave a method out to make it public.
export const auth = ${value};
`;
}

// `users/api.ts`: the data, list and create. `handler`: the import path of asyncHandler.
export function collectionRoute(
  pattern: string,
  names: ResourceNames,
  auth = true,
  handler = "@/lib/async-handler",
): string {
  const { entity, data, label } = names;
  const url = displayPath(pattern);

  return `// Endpoints for ${url}. Each export named after an HTTP method (GET, POST, ...)
// handles that method; what it returns is sent as JSON. Bodies are checked
// against ./schema.ts.
import { CreatedResponse } from "@sabit/router";
import { asyncHandler } from "${handler}";
import type { Context } from "${handler.replace("lib/async-handler", "sabit.route")}";
${auth ? authExport("{ POST: true }") : ""}
export type ${entity} = { id: string; name: string };

// Sample data kept in memory; replace with your database.
export const ${data}: ${entity}[] = [
  { id: "1", name: "Sample ${label} 1" },
  { id: "2", name: "Sample ${label} 2" },
];

// GET ${url}: list ${label}s
export const GET = asyncHandler(() => {
  return ${data};
});

// POST ${url}: create a ${label}
export const POST = asyncHandler(({ body }: Context<"${pattern}", "POST">) => {
  const created = { ...body, id: crypto.randomUUID() };
  ${data}.push(created);

  return new CreatedResponse(created);
});
`;
}

// `users/[id]/api.ts`: get, replace, update and delete one item.
export function itemRoute(
  pattern: string,
  names: ResourceNames,
  param: string,
  ext: string,
  auth = true,
  handler = "@/lib/async-handler",
): string {
  const { data, label } = names;
  const url = displayPath(pattern);

  return `// Endpoints for ${url}. params.${param} is the :${param} part of the URL.
import { asyncHandler } from "${handler}";
import { notFound } from "${handler.replace("async-handler", "http-errors")}";
import type { Context } from "${handler.replace("lib/async-handler", "sabit.route")}";
import { ${data} } from "../api${ext}";
${auth ? authExport(`{ PUT: true, PATCH: true, DELETE: "${data}:delete" }`) : ""}
// GET ${url}: get one ${label}
export const GET = asyncHandler(({ params }: Context<"${pattern}">) => {
  return find(params.${param});
});

// PUT ${url}: replace a ${label}
export const PUT = asyncHandler(({ params, body }: Context<"${pattern}", "PUT">) => {
  const replaced = { ...body, id: params.${param} };
  ${data}[${data}.indexOf(find(params.${param}))] = replaced;

  return replaced;
});

// PATCH ${url}: change some fields of a ${label}
export const PATCH = asyncHandler(({ params, body }: Context<"${pattern}", "PATCH">) => {
  const found = find(params.${param});

  return Object.assign(found, body, { id: params.${param} });
});

// DELETE ${url}: delete a ${label}
export const DELETE = asyncHandler(({ params }: Context<"${pattern}">) => {
  ${data}.splice(${data}.indexOf(find(params.${param})), 1);
});

function find(${param}: string) {
  return ${data}.find((item) => item.id === ${param}) ?? notFound("${capitalize(label)}");
}
`;
}

// The resource a dynamic route belongs to, for its permission: `orders` for /orders/[orderId].
function ownerOf(pattern: string): string {
  const folders = pattern.split("/").filter((part) => part && !/^[[(]/.test(part));

  return resourceNames(folders.at(-1) ?? "items").data;
}

// A dynamic folder created on its own (e.g. `orders/[orderId]`): standalone handlers.
export function standaloneItemRoute(
  pattern: string,
  param: string,
  auth = true,
  handler = "@/lib/async-handler",
): string {
  const url = displayPath(pattern);

  return `import type { RouteContext } from "@sabit/router";
import { asyncHandler } from "${handler}";

type Context = RouteContext<"${pattern}">;
${auth ? authExport(`{ PATCH: true, DELETE: "${ownerOf(pattern)}:delete" }`) : ""}
// GET ${url}
export const GET = asyncHandler(async ({ params }: Context) => {
  // TODO: load the item
  return { data: { ${param}: params.${param} } };
});

// PATCH ${url}
export const PATCH = asyncHandler(async ({ params, body }: Context) => {
  // TODO: update the item
  return { data: { ...(body as object), ${param}: params.${param} } };
});

// DELETE ${url}
export const DELETE = asyncHandler(async ({ params }: Context) => {
  // TODO: delete the item
  return { data: { ${param}: params.${param}, deleted: true } };
});
`;
}

// A catch-all folder (`[...path]`) gets a read-only handler.
export function catchAllRoute(
  pattern: string,
  param: string,
  handler = "@/lib/async-handler",
): string {
  const url = displayPath(pattern);

  return `import type { RouteContext } from "@sabit/router";
import { asyncHandler } from "${handler}";

// GET ${url}
export const GET = asyncHandler(async ({ params }: RouteContext<"${pattern}">) => {
  return { ${param}: params.${param} };
});
`;
}
