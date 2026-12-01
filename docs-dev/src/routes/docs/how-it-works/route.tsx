import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, DocLink, H2 } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        sabit has two jobs: <strong>discover</strong> your routes from the filesystem at startup,
        and <strong>run</strong> the right handler for each incoming request. Here is the whole
        path, end to end.
      </p>

      <H2>At startup</H2>
      <ol>
        <li>
          <strong>Discover.</strong> <C>loadRoutes(dir)</C> scans <C>src/routes</C>, reads every{" "}
          <C>api.ts</C>, and builds a list of routes. Each <C>[name]</C> folder becomes a path
          param, catch-all and optional segments are expanded, and route groups like <C>(admin)</C>{" "}
          are stripped from the URL.
        </li>
        <li>
          <strong>Validate the tree.</strong> Conflicts (two files claiming the same URL) and other
          mistakes are collected and reported together, each naming the file — so you fix your tree
          in one pass.
        </li>
        <li>
          <strong>Register.</strong> The adapter for your framework walks the route list and
          registers one native route per method. <C>src/sabit.route.ts</C> is a generated snapshot
          of this list.
        </li>
      </ol>
      <Code title="src/index.ts" lang="ts">{`import express from "express";
import { loadRoutes } from "@sabit/router/fs";
import { createRouter } from "@sabit/express";

const app = express();
app.use(createRouter(await loadRoutes(new URL("./routes", import.meta.url))));
app.listen(3000);`}</Code>

      <H2>On each request</H2>
      <ol>
        <li>
          <strong>Match.</strong> The framework matches the URL to a registered route and pulls out
          the path params. More specific routes win: <C>/users/new</C> beats <C>/users/[id]</C>.
        </li>
        <li>
          <strong>Access check.</strong> The app middleware (<C>src/middleware.ts</C>) runs first
          and decides whether the caller may proceed — public, signed-in, or a specific role. See{" "}
          <DocLink to="auth-secured-routes">Auth &amp; secured routes</DocLink>.
        </li>
        <li>
          <strong>Validate the body.</strong> For <C>POST</C>/<C>PUT</C>/<C>PATCH</C>, the nearest{" "}
          <C>schema.ts</C> checks the body. A bad body is answered with <C>400</C> listing every
          problem; the handler receives the cleaned body.
        </li>
        <li>
          <strong>Run the handler.</strong> Your exported function for that method runs with a typed
          context: <C>params</C>, <C>query</C>, <C>body</C>, <C>headers</C>, <C>method</C>,{" "}
          <C>path</C> and <C>state</C>.
        </li>
        <li>
          <strong>Shape the response.</strong> Whatever you return is sent as JSON with <C>200</C>
          {";"}
          returning nothing sends <C>204</C>; <C>new CreatedResponse(body)</C> (or{" "}
          <C>HttpResponse(status, body)</C>) sets another status; throwing{" "}
          <C>HttpError(code, message)</C> sends that error.
        </li>
      </ol>

      <Callout>
        The routing, params, access checks, validation, error handling and response shaping all live
        in the engine — not the adapter. That's why the behaviour is identical on all four
        frameworks.
      </Callout>

      <H2>Escape hatches</H2>
      <p>
        Nothing is hidden. Every handler can reach the native request and response for its framework
        (<C>getExpress</C>, <C>getHono</C>, <C>getFastify</C>, <C>getNest</C>), and framework-native
        middleware keeps working alongside sabit.
      </p>
    </>
  );
}

export const Route = createFileRoute("/docs/how-it-works")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="how-it-works">
      <Content />
    </DocPage>
  );
}
