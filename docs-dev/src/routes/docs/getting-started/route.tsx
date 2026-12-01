import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, DocLink, H2, Table } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <H2>Create a project</H2>
      <Code lang="sh">{`npm create sabit@latest`}</Code>
      <p>
        It asks for a folder name, the framework (Express, Hono, Fastify or NestJS), your package
        manager, a linter, and whether to install dependencies and set up git. Then:
      </p>
      <Code lang="sh">{`cd my-api
npm run dev          # http://localhost:3000`}</Code>
      <p>You can skip the questions with flags:</p>
      <Code lang="sh">{`npm create sabit my-api -- --framework hono --pm pnpm --lint biome --install --git`}</Code>

      <H2>What goes where</H2>
      <p>A new project has a small, flat shape:</p>
      <Code title="Project structure" lang="text">{`src/
├── index.ts            starts the server (NestJS: main.ts + app.module.ts)
├── middleware.ts       who may call what; runs before every route
├── sabit.route.ts      generated list of all routes (don't edit)
└── routes/             your API: folder = URL
    ├── api.ts          GET /
    └── products/
        ├── api.ts      GET /products, POST /products
        ├── schema.ts   what a product looks like (request bodies are checked)
        └── [id]/
            └── api.ts  GET, PUT, PATCH, DELETE /products/:id`}</Code>
      <Table
        head={["You want to…", "Put it in"]}
        rows={[
          ["add an endpoint", <C key="a">src/routes/&lt;path&gt;/api.ts</C>],
          [
            "use a value from the URL",
            <span key="b">
              a <C>[name]</C> folder → <C>params.name</C>
            </span>,
          ],
          [
            "check request bodies",
            <span key="c">
              <C>schema.ts</C> in that folder
            </span>,
          ],
          ["decide who may call what", <C key="d">src/middleware.ts</C>],
          ["share code (helpers, db, clients)", <C key="e">src/lib/</C>],
          [
            "keep a helper next to a route",
            <span key="f">
              a name starting with <C>_</C>, like <C>routes/_utils.ts</C>
            </span>,
          ],
        ]}
      />

      <H2>Add an endpoint</H2>
      <p>Either run the generator:</p>
      <Code lang="sh">{`npx sabit add products`}</Code>
      <p>
        …or just create the folder while <C>npm run dev</C> is running:
      </p>
      <Code lang="sh">{`mkdir src/routes/products`}</Code>
      <p>
        Both create <C>api.ts</C>, <C>[id]/api.ts</C> and <C>schema.ts</C> with working sample data.
        Delete a folder and its routes disappear. Nested folders give nested URLs:{" "}
        <C>src/routes/admin/reports</C> → <C>/admin/reports</C>.
      </p>

      <Callout>
        VS Code runs the watcher for you when you open the project, so new folders become endpoints
        without a terminal open.
      </Callout>

      <p>
        Next: learn the <DocLink to="file-based-routing">file-based routing rules</DocLink>, or see{" "}
        <DocLink to="how-it-works">how a request flows</DocLink> through sabit.
      </p>
    </>
  );
}

export const Route = createFileRoute("/docs/getting-started")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="getting-started">
      <Content />
    </DocPage>
  );
}
