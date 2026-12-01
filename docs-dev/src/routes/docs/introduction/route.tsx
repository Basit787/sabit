import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, DocLink, Ext, H2, Table } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        <strong>sabit</strong> is a file-based routing engine for backend frameworks. You build an
        API by creating folders: each folder in <C>src/routes</C> is a URL, and the <C>api.ts</C>{" "}
        inside it is the code for that URL. It works with{" "}
        <strong>Express, Hono, Fastify and NestJS</strong>, and behaves the same on each.
      </p>

      <Callout>
        Create a folder, get an endpoint. Delete the folder, and the route is gone. No central route
        file to edit, no decorators to wire up.
      </Callout>

      <H2>Why file-based routing</H2>
      <p>
        Most backend frameworks make you register routes by hand — a growing list of{" "}
        <C>app.get(...)</C> calls, controller classes, or decorator metadata that drifts out of sync
        with the code it points at. sabit takes the convention that frontend frameworks already
        proved: the folder structure <em>is</em> the routing table.
      </p>
      <ul>
        <li>
          <strong>The URL is obvious from the file tree.</strong>{" "}
          <C>src/routes/products/[id]/api.ts</C> is <C>/products/:id</C>. You can read the API off
          the folders.
        </li>
        <li>
          <strong>Nothing to keep in sync.</strong> Adding, moving or deleting a route is a
          filesystem operation. The route list is generated for you.
        </li>
        <li>
          <strong>Typed from the path.</strong> Route params are inferred from <C>[name]</C>{" "}
          folders, and request bodies are typed and validated from an optional <C>schema.ts</C>.
        </li>
      </ul>

      <H2>The same API on four frameworks</H2>
      <p>
        sabit is a routing <em>engine</em> with zero framework dependencies. Thin adapters register
        the routes it discovers onto Express, Hono, Fastify or NestJS. One routing convention and
        one handler contract behave identically on every one of them — verified by a shared
        conformance suite.
      </p>
      <Table
        head={["Framework", "Package", "Version"]}
        rows={[
          ["Express", <C key="e">@sabit/express</C>, "5"],
          ["Hono", <C key="h">@sabit/hono</C>, "4"],
          ["Fastify", <C key="f">@sabit/fastify</C>, "5"],
          ["NestJS", <C key="n">@sabit/nest</C>, "12"],
        ]}
      />
      <p>
        Pick the framework you like. If you change your mind later, your routes, validation and
        access rules come with you.
      </p>

      <H2>What you get</H2>
      <ul>
        <li>
          <strong>Folder = URL</strong> routing with params, catch-all and optional segments.
        </li>
        <li>
          <strong>One handler contract</strong>: return a value and it's sent as JSON; throw{" "}
          <C>HttpError</C> for error responses.
        </li>
        <li>
          <strong>Body validation</strong> from a Mongoose-style <C>schema.ts</C> (or any Standard
          Schema library — <Ext href="https://zod.dev">Zod</Ext>, Valibot, ArkType).
        </li>
        <li>
          <strong>Role-based access</strong> in one line per route via <C>src/middleware.ts</C>.
        </li>
        <li>
          <strong>Swagger UI</strong> at <C>/docs</C>, generated from your routes.
        </li>
        <li>
          <strong>Native escape hatches</strong>: reach the underlying request/response any time.
        </li>
      </ul>

      <p>
        Ready to build? Head to the <DocLink to="getting-started">Quick start</DocLink>.
      </p>
    </>
  );
}

export const Route = createFileRoute("/docs/introduction")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="introduction">
      <Content />
    </DocPage>
  );
}
