import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, DocLink, Ext, H2 } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        Open <Ext href="http://localhost:3000/docs">http://localhost:3000/docs</Ext> while your app
        runs: Swagger UI for every route. It's built into sabit — there's no <C>docs</C> folder in{" "}
        <C>src/routes</C> — and it's generated from the routes the server loaded, so a new folder or
        a changed <C>schema.ts</C> shows up as soon as the dev server reloads.
      </p>

      <H2>What it shows</H2>
      <ul>
        <li>
          every path and method, with <C>[id]</C> folders as path params;
        </li>
        <li>
          request bodies from <C>schema.ts</C>
          {";"}
        </li>
        <li>
          a lock on routes the access list protects (the <strong>Authorize</strong> button takes a
          Bearer token).
        </li>
      </ul>
      <p>
        The raw OpenAPI 3.1 document is at <C>/docs/openapi.json</C>.
      </p>

      <H2>Summaries and hiding routes</H2>
      <p>
        Add a <C>docs</C> export to an <C>api.ts</C> to label or hide its methods:
      </p>
      <Code
        title="src/routes/products/api.ts"
        lang="ts"
      >{`export const docs = { GET: "List products", POST: "Create a product" };
// or hide the whole file from the docs:
export const docs = false;`}</Code>

      <Callout type="warning">
        In production <C>/docs</C> answers <C>404</C> unless you set <C>API_DOCS=true</C>. The URL{" "}
        <C>/docs</C> is reserved, so <C>src/routes/docs</C> isn't allowed — nested folders like{" "}
        <C>src/routes/products/docs</C> are fine.
      </Callout>

      <p>
        Next: the <DocLink to="cli">CLI commands</DocLink>.
      </p>
    </>
  );
}

export const Route = createFileRoute("/docs/api-docs")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="api-docs">
      <Content />
    </DocPage>
  );
}
