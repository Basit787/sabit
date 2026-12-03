import type { AuthKind } from "../auth-files/index.ts";
import { displayPath } from "./names.ts";

// A concrete URL for a pattern, for tests: `[id]` → `1`, `[...path]` → `a/b`.
function samplePath(pattern: string): string {
  return pattern.replace(/\[\[?\.\.\.\w+\]?\]/g, "a/b").replace(/\[\w+\]/g, "1");
}

/*
 * `test/request.ts`: calls routes in-process, shared by every generated test. `accessRules`: the
 * project keeps access rules in its database (src/lib/auth/access.ts), kept in memory during tests.
 */
export function requestHelperFile(
  routeTreeImport: string,
  auth?: AuthKind,
  accessRules = false,
  usersInMemory = false,
  productsInMemory = false,
  importExtension?: string,
  databaseRoles = false,
): string {
  const ext = importExtension ?? (routeTreeImport.endsWith(".js") ? ".js" : ".ts");
  const usersMock = usersInMemory
    ? `// Users are kept in memory during tests, not in the database, so every test runs without one.
vi.mock("@/routes/users/users.repository", async () => {
  const { memoryRepository } = await import("#test/memory${ext}");
  return { userRepository: memoryRepository() };
});

`
    : "";
  const productsMock = productsInMemory
    ? `// The /products example's repository, in memory too. Mock your own repositories the same way.
vi.mock("@/routes/products/products.repository", async () => {
  const { memoryRepository } = await import("#test/memory${ext}");
  return { productRepository: memoryRepository() };
});

`
    : "";
  const accessMock = accessRules
    ? `// Access rules set through /admin/access are kept in memory during tests, not in the database.
vi.mock("@/routes/admin/access/access-rules.repository", async () => {
  const { memoryRepository } = await import("#test/memory${ext}");
  return { accessRuleRepository: memoryRepository() };
});
${
  databaseRoles
    ? `// Roles created through /admin/roles too.
vi.mock("@/routes/admin/roles/roles.repository", async () => {
  const { memoryRepository } = await import("#test/memory${ext}");
  return { roleRepository: memoryRepository() };
});
`
    : ""
}
`
    : "";
  const adminToken =
    auth === "jwt"
      ? `// Accounts and refresh tokens are kept in memory during tests, not in the database, so every
// test (not only the auth flow) runs without one.
vi.mock("@/routes/users/users.repository", async () => {
  const { memoryRepository } = await import("#test/memory${ext}");
  return { userRepository: memoryRepository() };
});
vi.mock("@/routes/auth/refresh/refresh-tokens.repository", async () => {
  const { memoryRepository } = await import("#test/memory${ext}");
  return { refreshTokenRepository: memoryRepository() };
});

// The app signs people in with JWTs carrying only their id (src/lib/auth/); the tests add an admin
// account to the in-memory users and sign its token with the same secret.
process.env.ACCESS_TOKEN_SECRET ??= "test-access-secret-for-the-generated-tests-only";
process.env.REFRESH_TOKEN_SECRET ??= "test-refresh-secret-for-the-generated-tests-only";
const { userRepository } = await import("@/routes/users/users.repository");
const admin = await userRepository.create({
  name: "Admin",
  email: "admin@test.local",
  passwordHash: "",
  role: "admin",
});
export const ADMIN_TOKEN = jwt.sign({ sub: String(admin.id) }, process.env.ACCESS_TOKEN_SECRET, {
  algorithm: "HS256",
  expiresIn: "1h",
});
`
      : auth === "better-auth"
        ? `// Better Auth keeps accounts in memory during tests, not in the database.
vi.mock("@/lib/auth/database", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  const database = memoryAdapter({ user: [], session: [], account: [], verification: [] });
  return { database, generateId: undefined };
});

// An admin, signed in; its session token works as a Bearer token.
const { auth } = await import("@/lib/auth");
const admin = { email: "admin@example.com", password: "12345678" };

await auth.api.createUser({ body: { ...admin, name: "Admin", role: "admin" } });
export const ADMIN_TOKEN = (await auth.api.signInEmail({ body: admin })).token;
`
        : `export const ADMIN_TOKEN = "test-admin-token";
process.env.ADMIN_TOKEN = ADMIN_TOKEN;
`;
  const imports =
    (auth === "jwt" ? 'import jwt from "jsonwebtoken";\n' : "") +
    (auth || accessRules || usersInMemory || productsInMemory
      ? 'import { vi } from "vitest";\n'
      : "");

  return `import {
  createContext,
  createMatcher,
  executeRoute,
  type HttpMethod,
  resolveRoutes,
} from "@sabit/router";
${imports}import { routeTree } from "${routeTreeImport}";

// Calls routes the way the server does (src/middleware.ts, folder middleware and
// schema.ts checks included) without starting it, so the tests work with every
// framework. The tests sign in as an admin with ADMIN_TOKEN.
${usersMock}${productsMock}${accessMock}${adminToken}
const match = createMatcher(await resolveRoutes(routeTree));

export interface TestResponse {
  status: number;
  body: unknown;
  headers: Headers;
}

export async function request(
  method: HttpMethod,
  path: string,
  options: { body?: unknown; token?: string; cookie?: string } = {},
): Promise<TestResponse> {
  const found = match(path.split("?")[0] ?? path);
  if (!found) return { status: 404, body: undefined, headers: new Headers() };
  const headers = new Headers();
  if (options.token) headers.set("authorization", \`Bearer \${options.token}\`);
  if (options.cookie) headers.set("cookie", options.cookie);
  // Browsers send it; auth checks it on cookie requests (CSRF).
  headers.set("origin", "http://localhost:3000");
  const ctx = createContext(found.route, {
    method,
    url: path,
    params: found.params,
    headers,
    body: options.body,
    raw: { framework: "test" },
  });
  const outcome = await executeRoute(found.route, method, ctx);
  const text = outcome.body === null ? "" : await new Response(outcome.body as BodyInit).text();
  return {
    status: outcome.status,
    body: text ? JSON.parse(text) : undefined,
    headers: outcome.headers,
  };
}
`;
}

// `test/memory.ts`: an in-memory repository for tests (the API of src/lib/db/repository.ts).
export const MEMORY_TEST_REPOSITORY = `/** An in-memory repository with the API of src/lib/db/repository.ts, for tests. */
export function memoryRepository<T extends { id: string }>() {
  const rows = new Map<string, T>();
  const matches = (row: T, where: Partial<T>) =>
    Object.entries(where).every(([key, value]) => (row as Record<string, unknown>)[key] === value);
  return {
    findAll: async () => [...rows.values()],
    findById: async (id: string) => rows.get(id) ?? null,
    findOne: async (where: Partial<T>) => [...rows.values()].find((row) => matches(row, where)) ?? null,
    async create(data: Omit<T, "id">) {
      const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data } as unknown as T;
      rows.set(row.id, row);
      return row;
    },
    async update(id: string, data: Partial<T>) {
      const row = rows.get(id);
      return row ? Object.assign(row, data) : null;
    },
    delete: async (id: string) => rows.delete(id),
    async deleteMany(where: Partial<T>) {
      let count = 0;
      for (const [id, row] of rows) if (matches(row, where) && rows.delete(id)) count++;
      return count;
    },
  };
}
`;

// `test/routes/auth/flow.test.ts`: sign-up, cookies, sign-out, admin access; per kind of auth.
export function authFlowTest(ext: string, kind: AuthKind = "jwt"): string {
  if (kind === "better-auth") return betterAuthFlowTest(ext);

  return `import { describe, expect, it } from "vitest";
import { request, type TestResponse } from "#test/request${ext}";

// Accounts and refresh tokens are kept in memory during tests (test/request.ts).

// The cookies a response set, as the Cookie header of the next request.
const cookiesOf = (res: TestResponse) =>
  res.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

describe("auth", () => {
  it("signs up, reads /auth/me with the cookie, rotates the refresh token", async () => {
    const body = { name: "Ada", email: "ada@example.com", password: "correct horse" };
    const registered = await request("POST", "/auth/register", { body });
    expect(registered.status).toBe(201);
    expect(registered.body).toMatchObject({ user: { email: "ada@example.com", role: "user" } });
    expect(JSON.stringify(registered.body)).not.toContain("passwordHash");
    const cookie = cookiesOf(registered);
    expect(cookie).toContain("accessToken=");
    expect(cookie).toContain("refreshToken=");

    expect((await request("GET", "/auth/me", { cookie })).body).toMatchObject({ email: "ada@example.com" });
    expect((await request("GET", "/auth/me")).status).toBe(401);

    const refreshed = await request("POST", "/auth/refresh", { cookie });
    expect(refreshed.status).toBe(200);
    // The old refresh token is spent: using it again ends every session of the account.
    expect((await request("POST", "/auth/refresh", { cookie })).status).toBe(401);
    expect((await request("POST", "/auth/refresh", { cookie: cookiesOf(refreshed) })).status).toBe(401);
  });

  it("refuses wrong passwords and taken emails; logout revokes the session", async () => {
    const body = { name: "Bob", email: "bob@example.com", password: "a good password" };
    expect((await request("POST", "/auth/register", { body })).status).toBe(201);
    expect((await request("POST", "/auth/register", { body })).status).toBe(409);
    const wrong = { email: "bob@example.com", password: "wrong password" };
    expect((await request("POST", "/auth/login", { body: wrong })).status).toBe(401);

    const login = await request("POST", "/auth/login", { body: { email: body.email, password: body.password } });
    expect(login.status).toBe(200);
    expect((await request("POST", "/auth/logout", { cookie: cookiesOf(login) })).status).toBe(204);
    expect((await request("POST", "/auth/refresh", { cookie: cookiesOf(login) })).status).toBe(401);
  });

  it("lets an admin list accounts, which other users cannot do", async () => {
    const { hashPassword } = await import("@/lib/auth");
    const { userRepository } = await import("@/routes/users/users.repository");
    const password = "12345678";

    await userRepository.create({
      name: "Admin",
      email: "admin@example.com",
      passwordHash: await hashPassword(password),
      role: "admin",
    });

    const admin = await request("POST", "/auth/login", { body: { email: "admin@example.com", password } });
    expect(admin.status).toBe(200);
    const users = await request("GET", "/users", { cookie: cookiesOf(admin) });
    expect(users.status).toBe(200);
    expect(JSON.stringify(users.body)).not.toContain("passwordHash");

    const bob = await request("POST", "/auth/login", { body: { email: "bob@example.com", password: "a good password" } });
    expect((await request("GET", "/users", { cookie: cookiesOf(bob) })).status).toBe(403);
  });
});
`;
}

function betterAuthFlowTest(ext: string): string {
  return `import { describe, expect, it } from "vitest";
import { request, type TestResponse } from "#test/request${ext}";

// The cookies a response set, as the Cookie header of the next request.
const cookiesOf = (res: TestResponse) =>
  res.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

const ada = { name: "Ada", email: "ada@example.com", password: "correct horse" };

describe("auth", () => {
  it("signs up, reads the session with the cookie, signs out", async () => {
    const signedUp = await request("POST", "/auth/register", { body: ada });
    expect(signedUp.status).toBe(200);
    expect(signedUp.body).toMatchObject({ user: { email: "ada@example.com", role: "user" } });
    const cookie = cookiesOf(signedUp);
    expect(cookie).toContain("better-auth.session_token=");

    const session = await request("GET", "/auth/me", { cookie });
    expect(session.body).toMatchObject({ user: { email: "ada@example.com" } });
    expect((await request("POST", "/auth/logout", { cookie })).status).toBe(200);
    expect((await request("GET", "/auth/me", { cookie })).status).toBe(401);
  });

  it("refuses a wrong password", async () => {
    const body = { email: "ada@example.com", password: "wrong password" };
    expect((await request("POST", "/auth/login", { body })).status).toBe(401);
  });

  it("lets an admin list accounts, which other users cannot do", async () => {
    // test/request.ts created this admin.
    const password = "12345678";
    const admin = await request("POST", "/auth/login", { body: { email: "admin@example.com", password } });
    expect(admin.status).toBe(200);
    const users = await request("GET", "/users", { cookie: cookiesOf(admin) });
    expect(users.status).toBe(200);
    expect(JSON.stringify(users.body)).toContain("ada@example.com");

    const signedIn = await request("POST", "/auth/login", { body: { email: ada.email, password: ada.password } });
    expect((await request("GET", "/users", { cookie: cookiesOf(signedIn) })).status).toBe(403);
  });
});
`;
}

/*
 * Where a route's test lives: `helper` is the path to test/request.ts (no extension), `ext` the import
 * extension, `mock` the module the test replaces with an in-memory stand-in.
 */
export interface TestLocation {
  readonly helper: string;
  readonly ext: string;
  readonly mock?: string | undefined;
}

function testHeader({ helper, ext, mock }: TestLocation, imports = "ADMIN_TOKEN, request"): string {
  if (!mock) {
    return `import { describe, expect, it } from "vitest";
import { ${imports} } from "${helper}${ext}";
`;
  }

  return `import { describe, expect, it, vi } from "vitest";
import { ${imports} } from "${helper}${ext}";

// An in-memory userRepository instead of the database, so the tests run without one.
vi.mock("${mock}${ext}", () => {
  const users = new Map<string, { id: string; name: string }>();
  return {
    userRepository: {
      findAll: async () => [...users.values()],
      findById: async (id: string) => users.get(id) ?? null,
      create: async (data: { name: string }) => {
        const user = { id: crypto.randomUUID(), name: data.name };
        users.set(user.id, user);
        return user;
      },
      update: async (id: string, data: { name?: string }) => {
        const user = users.get(id);
        return user ? Object.assign(user, data) : null;
      },
      delete: async (id: string) => users.delete(id),
    },
  };
});
`;
}

// Test for a collection route (`users/api.ts`): list, create, auth.
export function collectionRouteTest(
  pattern: string,
  label: string,
  at: TestLocation,
  auth = true,
): string {
  const path = samplePath(pattern);

  return `${testHeader(at)}
describe("${displayPath(pattern)}", () => {
  it("GET lists ${label}s", async () => {
    const res = await request("GET", "${path}");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it("POST creates a ${label}", async () => {
    const body = { name: "Test ${label}" };
    const res = await request("POST", "${path}", { body, token: ADMIN_TOKEN });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject(body);
  });

${
  auth
    ? `
  it("POST needs a signed-in user", async () => {
    const res = await request("POST", "${path}", { body: { name: "Test ${label}" } });
    expect(res.status).toBe(401);
  });
`
    : ""
}});
`;
}

// Test for an item route (`users/[id]/api.ts`): get, replace, change, delete, 404.
export function itemRouteTest(pattern: string, label: string, at: TestLocation): string {
  const collection = samplePath(pattern.slice(0, pattern.lastIndexOf("/")));

  return `${testHeader(at)}
describe("${displayPath(pattern)}", () => {
  // Each test works on a ${label} it creates first.
  async function create() {
    const body = { name: "Test ${label}" };
    const res = await request("POST", "${collection}", { body, token: ADMIN_TOKEN });
    return (res.body as { id: string }).id;
  }

  it("GET returns one ${label}", async () => {
    const id = await create();
    const res = await request("GET", \`${collection}/\${id}\`);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, name: "Test ${label}" });
  });

  it("GET answers 404 for an unknown ${label}", async () => {
    const res = await request("GET", "${collection}/unknown-id");
    expect(res.status).toBe(404);
  });

  it("PUT replaces a ${label}", async () => {
    const id = await create();
    const body = { name: "Replaced ${label}" };
    const res = await request("PUT", \`${collection}/\${id}\`, { body, token: ADMIN_TOKEN });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, ...body });
  });

  it("PATCH changes some fields of a ${label}", async () => {
    const id = await create();
    const body = { name: "Changed ${label}" };
    const res = await request("PATCH", \`${collection}/\${id}\`, { body, token: ADMIN_TOKEN });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ id, ...body });
  });

  it("DELETE removes a ${label}", async () => {
    const id = await create();
    const res = await request("DELETE", \`${collection}/\${id}\`, { token: ADMIN_TOKEN });
    expect(res.status).toBe(204);
    expect((await request("GET", \`${collection}/\${id}\`)).status).toBe(404);
  });
});
`;
}

// Test for a dynamic folder created on its own (`orders/[orderId]/api.ts`).
export function standaloneItemRouteTest(pattern: string, param: string, at: TestLocation): string {
  const path = samplePath(pattern);

  return `${testHeader(at)}
describe("${displayPath(pattern)}", () => {
  it("GET returns the item", async () => {
    const res = await request("GET", "${path}");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { ${param}: "1" } });
  });

  it("PATCH changes the item", async () => {
    const res = await request("PATCH", "${path}", { body: { note: "hi" }, token: ADMIN_TOKEN });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { note: "hi", ${param}: "1" } });
  });

  it("DELETE deletes the item", async () => {
    const res = await request("DELETE", "${path}", { token: ADMIN_TOKEN });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { ${param}: "1", deleted: true } });
  });
});
`;
}

// Test for a catch-all folder (`files/[...path]/api.ts`).
export function catchAllRouteTest(pattern: string, param: string, at: TestLocation): string {
  return `${testHeader(at, "request")}
describe("${displayPath(pattern)}", () => {
  it("GET receives every segment after the prefix", async () => {
    const res = await request("GET", "${samplePath(pattern)}");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ${param}: ["a", "b"] });
  });
});
`;
}
