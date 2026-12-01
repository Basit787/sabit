import { createFileRoute } from "@tanstack/react-router";

import { C, Code, H2 } from "@/components/doc";
import { DocPage } from "@/components/doc-page";
import { ProjectGuide } from "@/components/project-guide";

function Content() {
  return (
    <>
      <p>
        <C>@sabit/fastify</C> registers your file-based routes on a <strong>Fastify 5</strong>{" "}
        instance as a plugin.
      </p>
      <Code lang="sh">{`npm install @sabit/router @sabit/fastify fastify`}</Code>
      <Code title="src/index.ts" lang="ts">{`import Fastify from "fastify";
import { loadRoutes } from "@sabit/router/fs";
import { fileRoutes } from "@sabit/fastify";

const app = Fastify();
await app.register(fileRoutes, {
  routes: await loadRoutes(new URL("./routes", import.meta.url)),
  prefix: "/api",
});
await app.listen({ port: 3000 });`}</Code>

      <H2>How it fits Fastify</H2>
      <ul>
        <li>
          Registers one Fastify route per exported method, so <C>app.hasRoute</C>,{" "}
          <C>printRoutes</C> and Fastify hooks see them.
        </li>
        <li>
          Fastify parses JSON and <C>text/plain</C>. The plugin adds URL-encoded and <C>text/*</C>{" "}
          parsers inside its own encapsulated scope, unless the app already has them.
        </li>
        <li>
          Errors other than <C>HttpError</C> go to Fastify's error handler.
        </li>
        <li>
          <C>getFastify(ctx)</C> returns the native <C>{"{ request, reply }"}</C>.
        </li>
      </ul>

      <ProjectGuide framework="fastify" />
    </>
  );
}

export const Route = createFileRoute("/docs/adapters/fastify")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="adapters/fastify">
      <Content />
    </DocPage>
  );
}
