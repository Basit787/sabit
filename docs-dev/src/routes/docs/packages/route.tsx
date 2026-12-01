import { createFileRoute } from "@tanstack/react-router";

import { C, H2, Table } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        sabit is a small set of focused packages. You normally install the CLI to scaffold a
        project, which pulls in the router and one adapter for you.
      </p>
      <Table
        head={["Package", "What it is"]}
        rows={[
          [<C key="a">create-sabit</C>, "npm create sabit — scaffolds a new project"],
          [<C key="b">sabit</C>, "the sabit CLI (add, dev, setup, routes, generate)"],
          [
            <C key="c">@sabit/router</C>,
            "the routing engine — conventions, discovery, matching, the handler contract",
          ],
          [<C key="d">@sabit/schema</C>, "defineSchema for schema.ts body validation"],
          [<C key="e">@sabit/express</C>, "adapter for Express 5"],
          [<C key="f">@sabit/hono</C>, "adapter for Hono 4"],
          [<C key="g">@sabit/fastify</C>, "adapter for Fastify 5"],
          [<C key="h">@sabit/nest</C>, "adapter for NestJS 12 on platform-express"],
          [
            <C key="i">@sabit/adapter-common</C>,
            "shared adapter pieces: safe 500s, rate limit, body limit, CORS origins",
          ],
        ]}
      />

      <H2>The engine is framework-agnostic</H2>
      <p>
        <C>@sabit/router</C> imports no framework and has zero runtime dependencies. It exposes
        separate entry points so runtime code never pulls in Node-only code:
      </p>
      <Table
        head={["Import", "Contents", "Runtime"]}
        rows={[
          [
            <C key="a">@sabit/router</C>,
            "RouteContext, HttpError, HttpResponse, compilation and matching",
            "any (web APIs only)",
          ],
          [<C key="b">@sabit/router/fs</C>, "loadRoutes(dir), scanRoutes(dir)", "Node.js"],
          [
            <C key="c">@sabit/router/node</C>,
            "helpers for adapters built on Node's http module",
            "Node.js",
          ],
        ]}
      />
      <p>
        Adapters are glue: they use the router's <C>formatPaths</C>, <C>createContext</C>,{" "}
        <C>executeRoute</C> and <C>fallbackMethods</C>, and never import each other. That's how the
        same routes behave identically on every framework.
      </p>
    </>
  );
}

export const Route = createFileRoute("/docs/packages")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="packages">
      <Content />
    </DocPage>
  );
}
