import { C, Callout, Code, DocLink, H2, Table } from "@/components/doc";

type Framework = "express" | "hono" | "fastify" | "nest";

const NAMES: Record<Framework, string> = {
  express: "Express",
  hono: "Hono",
  fastify: "Fastify",
  nest: "NestJS",
};

/*
 * Everything about a project made with `npm create sabit` for one framework: where files go, the
 * commands, writing an endpoint, errors, access and roles, the database, tests and production.
 */
export function ProjectGuide({ framework }: { framework: Framework }) {
  const nest = framework === "nest";
  const name = NAMES[framework];
  const q = (text: string) => (nest ? text.replaceAll('"', "'") : text);
  const entry = nest ? "src/main.ts, src/app.module.ts" : "src/index.ts";

  return (
    <>
      <H2>{`A ${name} project from npm create sabit`}</H2>
      <Code lang="sh">{`npm create sabit@latest my-api -- --framework ${framework}`}</Code>
      <Code lang="text">{`src/
  routes/              your endpoints: a folder is a URL, api.ts its handlers
    products/
      api.ts           GET, POST /products
      [id]/api.ts      GET, PUT, PATCH, DELETE /products/:id
      schema.ts        what each method's body may contain (validation + types)
  lib/
    async-handler.ts   try/catch around every handler
    http-errors.ts     notFound(), badRequest(), database errors → 400/409
    config/env.ts      ENV: every key of .env, typed (generated)
    auth/              sign-in, sessions, roles.ts (with auth)
      utils/           cookies, tokens, passwords
    db/                database client, models, *.repository.pattern.ts (with a database)
    redis.ts, kafka.ts, queues/ ...   services you added
  middleware.ts        who may call each route (the access list)
  sabit.route.ts       generated: every route, and the Context type
${nest ? "  main.ts, app.module.ts   the Nest app (sabit's routes are a module)" : "  index.ts             the server"}
test/                  route tests, run without a database
prisma/                schema.prisma, migrations/, seed.mjs (with Prisma)
.sabit/state.json      what sabit set up (commit it; don't edit it)`}</Code>

      <H2>Commands</H2>
      <Table
        head={["Command", "What it does"]}
        rows={[
          [
            <C key="a">npm run dev</C>,
            <span key="b">
              Starts the server with reload. It also turns new route folders into endpoints, keeps
              the access list, <C>schema.ts</C> files and <C>sabit.route.ts</C> up to date, and
              migrates the database when the schema changes.
            </span>,
          ],
          [<C key="c">npm test</C>, "Runs the tests; databases are replaced with in-memory ones."],
          [
            <C key="d">npm run build</C>,
            nest ? "Compiles to dist/ (nest build)." : "Type-checks, then bundles to dist/ (tsup).",
          ],
          [<C key="e">{nest ? "npm run start:prod" : "npm start"}</C>, "Runs the build."],
          [
            <C key="f">npx sabit add orders</C>,
            "Adds /orders and /orders/:id with schema and tests.",
          ],
          [
            <C key="g">npx sabit setup</C>,
            "Adds a database, auth, Redis, queues, email or Docker.",
          ],
          [<C key="h">npm run routes</C>, "Lists every endpoint."],
        ]}
      />

      <H2>Write an endpoint</H2>
      <p>
        Create a folder under <C>src/routes</C> while <C>npm run dev</C> runs (or{" "}
        <C>npx sabit add orders</C>). Each export named after an HTTP method handles that method;
        what it returns is sent as JSON.
      </p>
      <Code title="src/routes/orders/api.ts" lang="ts">
        {q(`import { CreatedResponse } from "@sabit/router";

import { asyncHandler } from "@/lib/async-handler";
import { orderRepository } from "@/lib/db/orders.repository.pattern";
import type { Context } from "@/sabit.route";

// GET /orders
export const GET = asyncHandler(async () => {
  return await orderRepository.findAll();
});

// POST /orders: body is typed from ./schema.ts and already checked.
export const POST = asyncHandler(async ({ body }: Context<"/orders", "POST">) => {
  const order = await orderRepository.create(body);

  return new CreatedResponse(order);
});`)}
      </Code>
      <Table
        head={["To", "Write"]}
        rows={[
          [
            "Type params and body",
            <C key="a">{'({ params, body }: Context<"/orders/[id]", "PATCH">)'}</C>,
          ],
          ["Answer 200", "return the value"],
          [
            "Answer 201 / 202 / 204",
            <C key="b">new CreatedResponse(x) · new AcceptedResponse(x) · return nothing</C>,
          ],
          ["Set headers or cookies", <C key="c">new OkResponse(body, headers)</C>],
          [
            "Answer 404 / 400",
            nest ? (
              <C key="d">throw new NotFoundException("Order not found") · notFound("Order")</C>
            ) : (
              <C key="d">notFound("Order") · badRequest("…") · throw new HttpError(409, "…")</C>
            ),
          ],
          ["Import your code", <C key="e">import {"{ redis }"} from "@/lib/redis"</C>],
        ]}
      />
      <ul>
        <li>
          <C>@/</C> is <C>src/</C>: <C>@/lib/redis</C> is <C>src/lib/redis.ts</C>.{" "}
          {nest
            ? "The Nest build rewrites these imports, so nothing extra is needed."
            : "tsconfig.json tells TypeScript, src/lib/config/aliases.ts tells Node (npm run dev loads it), and the build resolves them itself."}
        </li>
        <li>
          <C>asyncHandler</C> wraps each handler in try/catch: errors meant for the caller keep
          their status, a malformed id or duplicate value becomes <C>400</C>/<C>409</C>, anything
          else is logged and answers <C>500</C>.
        </li>
        {nest ? (
          <li>
            In Nest projects the generated code throws Nest's own exceptions (
            <C>UnauthorizedException</C>, <C>ConflictException</C>, …); they keep their status.
          </li>
        ) : null}
      </ul>

      <H2>Validate bodies</H2>
      <p>
        <C>schema.ts</C> in a route folder lists each endpoint and method. One definition both
        checks the body (<C>400</C> listing every wrong field) and types <C>body</C> in{" "}
        <C>Context</C>. Examples show up in the API docs at <C>/docs</C>.
      </p>
      <Code title="src/routes/orders/schema.ts" lang="ts">
        {q(`import { defineSchemas } from "@sabit/schema";

export default defineSchemas({
  "/orders": {
    POST: {
      product: { type: String, required: true, example: "Desk lamp" },
      quantity: { type: Number, required: true, min: 1, example: 2 },
      email: { type: String, email: true, example: "ada@example.com" },
    },
  },
  // sabit adds new endpoints above this line.
});`)}
      </Code>
      <p>
        More: <DocLink to="validation">Validating bodies</DocLink>.
      </p>

      <H2>Who may call what</H2>
      <p>
        Every route is listed in <C>src/middleware.ts</C>. A route or method left out needs a
        signed-in user; only <C>false</C> is public.
      </p>
      <Code title="src/middleware.ts" lang="ts">
        {q(`export const access: Partial<Record<RoutePattern, AuthExport>> = {
  "/orders": { GET: false, POST: true },              // public reads, signed-in writes
  "/orders/[id]": { GET: false, DELETE: "orders:delete" }, // a permission
  "/users": "users:manage",
};`)}
      </Code>
      <p>
        A rule with a colon is a <strong>permission</strong>. Roles get permissions in the database
        through <C>/admin/roles</C>, so a new role never needs code changes. More:{" "}
        <DocLink to="middleware">Middleware &amp; roles</DocLink>.
      </p>

      <H2>Use the database</H2>
      <ol>
        <li>
          Change the model (<C>prisma/schema.prisma</C>, <C>src/lib/db/schema.ts</C> or{" "}
          <C>src/lib/db/models/</C>). <C>npm run dev</C> migrates it.
        </li>
        <li>
          Create an empty <C>src/lib/db/orders.repository.pattern.ts</C>; it's filled in.
        </li>
        <li>
          Use <C>orderRepository</C> in the routes, as <C>src/routes/products/</C> does.
        </li>
      </ol>
      <p>
        More: <DocLink to="database">Database &amp; models</DocLink>.
      </p>

      <H2>Tests</H2>
      <p>
        Each route gets a test in <C>test/routes/</C>. <C>test/request.ts</C> calls routes the way
        the server does and keeps repositories in memory; add a line there for each repository you
        create:
      </p>
      <Code title="test/request.ts" lang="ts">
        {q(`vi.mock("@/lib/db/orders.repository.pattern", async () => {
  const { memoryRepository } = await import("#test/memory${nest ? ".js" : ".ts"}");
  return { orderRepository: memoryRepository() };
});`)}
      </Code>

      <H2>Production</H2>
      <ul>
        <li>
          <C>npm run build</C>, then <C>{nest ? "npm run start:prod" : "npm start"}</C>. Set the
          variables of <C>.env</C> in the environment (they win over the file).
        </li>
        <li>
          <C>npx sabit setup docker</C> adds a Dockerfile and <C>docker-compose.yml</C>.
        </li>
        <li>
          Entry point: <C>{entry}</C>.
        </li>
      </ul>

      <Callout>
        Stuck? <C>npm run routes</C> lists every endpoint, and <C>/docs</C> on the running server
        shows each one with its body, examples and who may call it.
      </Callout>
    </>
  );
}
