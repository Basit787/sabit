import { createFileRoute } from "@tanstack/react-router";

import { C, Code, H2 } from "@/components/doc";
import { DocPage } from "@/components/doc-page";
import { ProjectGuide } from "@/components/project-guide";

function Content() {
  return (
    <>
      <p>
        <C>@sabit/express</C> registers your file-based routes on an <strong>Express 5</strong> app
        or router.
      </p>
      <Code lang="sh">{`npm install @sabit/router @sabit/express express`}</Code>
      <Code title="src/index.ts" lang="ts">{`import express from "express";
import { loadRoutes } from "@sabit/router/fs";
import { createRouter } from "@sabit/express";

const app = express();
app.use("/api", createRouter(await loadRoutes(new URL("./routes", import.meta.url))));
app.listen(3000);`}</Code>

      <H2>How it fits Express</H2>
      <ul>
        <li>
          <C>createRouter(routes, {"{ bodyParser }"})</C> returns an <C>express.Router</C>. It
          parses JSON, URL-encoded and <C>text/*</C> bodies for file routes only (default limit{" "}
          <C>100kb</C>; <C>bodyParser: {'{ limit: "1mb" }'}</C> to change it, <C>false</C> to
          disable). Bodies already parsed by app-level middleware are reused.
        </li>
        <li>
          Errors other than <C>HttpError</C> are passed to <C>next(err)</C>, so your Express error
          handlers see them.
        </li>
        <li>
          <C>getExpress(ctx)</C> returns the native <C>{"{ req, res }"}</C>.
        </li>
      </ul>
      <Code
        title="src/routes/products/api.ts"
        lang="ts"
      >{`import { getExpress } from "@sabit/express";

export const GET = (ctx) => {
  const { req, res } = getExpress(ctx);
  // ...use Express directly
};`}</Code>

      <ProjectGuide framework="express" />
    </>
  );
}

export const Route = createFileRoute("/docs/adapters/express")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="adapters/express">
      <Content />
    </DocPage>
  );
}
