import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, H2 } from "@/components/doc";
import { DocPage } from "@/components/doc-page";
import { ProjectGuide } from "@/components/project-guide";

function Content() {
  return (
    <>
      <p>
        <C>@sabit/hono</C> registers your file-based routes on a <strong>Hono 4</strong> app.
      </p>
      <Code lang="sh">{`npm install @sabit/router @sabit/hono hono`}</Code>
      <Code title="src/index.ts" lang="ts">{`import { Hono } from "hono";
import { loadRoutes } from "@sabit/router/fs";
import { registerRoutes } from "@sabit/hono";

const app = registerRoutes(new Hono(), await loadRoutes(new URL("./routes", import.meta.url)));
export default app;`}</Code>

      <H2>How it fits Hono</H2>
      <ul>
        <li>
          Mount under a prefix with Hono's own{" "}
          <C>app.route("/api", registerRoutes(new Hono(), routes))</C>.
        </li>
        <li>
          Parses JSON, URL-encoded and <C>text/*</C> bodies. Other types (such as multipart) are
          left to you: use <C>getHono(ctx).req.parseBody()</C>.
        </li>
        <li>
          Errors other than <C>HttpError</C> propagate to <C>app.onError</C>.
        </li>
        <li>
          Hono always serves <C>HEAD</C> requests through <C>GET</C> routes; the adapter still uses
          a route's <C>HEAD</C> export when it has one.
        </li>
        <li>
          <C>getHono(ctx)</C> returns the native <C>Context</C>.
        </li>
      </ul>

      <Callout>
        <C>@sabit/router/fs</C> needs Node.js. On runtimes without a filesystem (edge workers),
        build the route list with <C>resolveRoutes</C> and static imports instead.
      </Callout>

      <ProjectGuide framework="hono" />
    </>
  );
}

export const Route = createFileRoute("/docs/adapters/hono")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="adapters/hono">
      <Content />
    </DocPage>
  );
}
