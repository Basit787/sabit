import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, DocLink, H2 } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        The folder structure under <C>src/routes</C> is your routing table. Each folder is a URL
        segment; an <C>api.ts</C> in a folder is the endpoint for that URL.
      </p>

      <H2>Routing rules</H2>
      <Code title="Route tree → URL" lang="text">{`routes/api.ts                   →  /
routes/users/api.ts             →  /users
routes/users/[id]/api.ts        →  /users/:id            params { id: "42" }
routes/files/[...path]/api.ts   →  /files/a/b            params { path: ["a","b"] }
routes/docs/[[...slug]]/api.ts  →  /docs, /docs/a        params { slug: [] | ["a"] }
routes/(admin)/stats/api.ts     →  /stats               (groups add nothing to the URL)`}</Code>
      <ul>
        <li>
          <strong>Dynamic segment</strong>: a <C>[name]</C> folder captures one segment into{" "}
          <C>params.name</C>.
        </li>
        <li>
          <strong>Catch-all</strong>: <C>[...name]</C> captures the rest of the path as a string
          array.
        </li>
        <li>
          <strong>Optional catch-all</strong>: <C>[[...name]]</C> also matches the bare parent path.
        </li>
        <li>
          <strong>Route groups</strong>: a <C>(name)</C> folder organises files without adding to
          the URL.
        </li>
      </ul>

      <H2>Precedence</H2>
      <p>
        Static segments beat dynamic ones, so <C>/users/new</C> wins over <C>/users/[id]</C> — and
        it resolves the same way on every framework.
      </p>

      <H2>What is not a route</H2>
      <p>sabit ignores files and folders that aren't meant to be endpoints:</p>
      <ul>
        <li>
          names starting with <C>_</C> (<C>_lib/</C>, <C>_utils.ts</C>);
        </li>
        <li>
          files with a dot in the name (<C>user.dto.ts</C>, <C>api.test.ts</C>);
        </li>
        <li>
          <C>schema.ts</C> and <C>middleware.ts</C> (they configure routes, they aren't routes).
        </li>
      </ul>
      <Code title="routes/" lang="text">{`routes/
├── products/
│   ├── api.ts          → /products
│   ├── schema.ts       validates bodies (not a route)
│   ├── _helpers.ts     shared code (not a route)
│   └── [id]/
│       └── api.ts      → /products/:id`}</Code>

      <H2>Conflicts are caught at startup</H2>
      <p>
        Two files claiming the same URL is an error when the server starts, and the message names
        both files. A <C>middleware.ts</C> inside a routes folder runs for that folder only.
      </p>

      <Callout type="warning">
        The URL <C>/docs</C> is reserved for the built-in <DocLink to="api-docs">API docs</DocLink>,
        so <C>src/routes/docs</C> isn't allowed. Nested folders such as{" "}
        <C>src/routes/products/docs</C> are fine.
      </Callout>

      <p>
        Next: <DocLink to="writing-endpoints">write an endpoint</DocLink>.
      </p>
    </>
  );
}

export const Route = createFileRoute("/docs/file-based-routing")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="file-based-routing">
      <Content />
    </DocPage>
  );
}
