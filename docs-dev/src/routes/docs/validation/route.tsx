import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, DocLink, Ext, H2 } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        Put a <C>schema.ts</C> in a route folder and sabit checks request bodies against it.{" "}
        <C>POST</C> and <C>PUT</C> bodies for every route in that folder (and below) must match;{" "}
        <C>PATCH</C> checks only the fields sent.
      </p>
      <Code
        title="src/routes/products/schema.ts"
        lang="ts"
      >{`import { defineSchema } from "@sabit/schema";

export default defineSchema({
  name: { type: String, required: true, trim: true },
  price: { type: Number, min: 0 },
  status: { type: String, enum: ["draft", "live"], default: "draft" },
  tags: [String], // a list
  size: { width: Number }, // a nested object
});`}</Code>
      <p>Fields are written like a Mongoose model, with autocomplete for the options.</p>

      <H2>What validation does for you</H2>
      <ul>
        <li>
          A body that doesn't match is answered with <C>400</C> listing <strong>every</strong>{" "}
          problem at once — not just the first.
        </li>
        <li>
          The handler receives the <strong>cleaned</strong> body: defaults filled in, unknown fields
          dropped.
        </li>
        <li>
          <C>body</C> is typed from the schema, so <C>body.price</C> is a <C>number</C> in your
          handler.
        </li>
      </ul>

      <Callout>
        Create an empty <C>schema.ts</C> while <C>sabit dev</C> is running and sabit fills it with
        every endpoint of its folder (see below).
      </Callout>

      <H2>A schema per endpoint and method</H2>
      <p>
        When each method needs its own rules, use <C>defineSchemas</C>. Every key is an endpoint
        (its URL pattern) and every endpoint lists its methods. New projects and <C>sabit add</C>{" "}
        write <C>schema.ts</C> this way.
      </p>
      <Code
        title="src/routes/products/schema.ts"
        lang="ts"
      >{`import { defineSchemas } from "@sabit/schema";

export default defineSchemas({
  "/products": {
    POST: { name: { type: String, required: true }, price: { type: Number, min: 0 } },
  },
  "/products/[id]": {
    PUT: { name: { type: String, required: true }, price: { type: Number, min: 0 } },
    PATCH: { price: { type: Number, min: 0 } }, // only the price may change
    DELETE: { reason: { type: String, required: true } }, // DELETE with a body
  },
  "/products/[id]/reviews": {
    POST: { stars: { type: Number, required: true, min: 1, max: 5 }, text: String },
  },
  // sabit adds new endpoints above this line.
});`}</Code>
      <ul>
        <li>
          Each method is checked against its own schema only; a method left out isn't checked.
          Fields are optional unless <C>required</C>, in every method.
        </li>
        <li>
          One <C>schema.ts</C> covers its folder and every folder below it, so it lists all of those
          endpoints.
        </li>
        <li>
          <strong>Listed for you:</strong> create an empty <C>schema.ts</C>, or add a route under
          one, while <C>sabit dev</C> runs. Every endpoint is listed with a starter schema for its{" "}
          <C>POST</C>, <C>PUT</C> and <C>PATCH</C>. Delete a route and its entry goes too.
        </li>
        <li>
          A typo is caught at startup: a key that isn't one of the folder's endpoints (
          <C>"/product"</C>) or an unknown method stops the server with the endpoints it could have
          meant. sabit never deletes such an entry, so your schema isn't lost.
        </li>
      </ul>

      <H2>Which schema a handler gets</H2>
      <p>
        You don't connect a schema to a handler: the endpoint and the method do it. In sabit every{" "}
        <C>api.ts</C> is exactly one endpoint (its folder is the URL), with at most one function per
        method. So <C>"/products/[id]"</C> → <C>PATCH</C> can only mean the <C>PATCH</C> export of{" "}
        <C>src/routes/products/[id]/api.ts</C>.
      </p>
      <p>
        Two <C>POST</C>s therefore live in two folders, and each gets its own entry. For example,{" "}
        <C>POST /products</C> and <C>POST /products/[id]/reviews</C> above are{" "}
        <C>products/api.ts</C> and <C>products/[id]/reviews/api.ts</C>.
      </p>
      <p>
        The same schema also types the handler: one definition validates the body and gives it its
        TypeScript type. Annotate the handler with <C>Context</C> from the generated{" "}
        <C>src/sabit.route.ts</C>, naming the URL pattern and the method:
      </p>
      <Code
        title="src/routes/products/api.ts"
        lang="ts"
      >{`import { CreatedResponse } from "@sabit/router";

import { asyncHandler } from "@/lib/async-handler";
import { prisma } from "@/lib/db/index";
import type { Context } from "@/sabit.route";

// POST /products: body is { name: string; price: number; quantity: number; ... }, already checked.
export const POST = asyncHandler(async ({ body }: Context<"/products", "POST">) => {
  const product = await prisma.product.create({
    data: { name: body.name, price: body.price, quantity: body.quantity },
  });

  return new CreatedResponse(product);
});`}</Code>
      <ul>
        <li>
          A field marked <C>required</C> or with a <C>default</C> is always there (
          <C>body.name: string</C>); the others are optional (<C>body.price?: number</C>).
        </li>
        <li>
          Using a field the schema doesn't list is a type error, and the field would be dropped from
          the body anyway.
        </li>
        <li>
          <C>params</C> are typed from the pattern too (
          <C>Context&lt;"/products/[id]", "PATCH"&gt;</C> gives <C>params.id</C>).
        </li>
        <li>
          Options the schema doesn't know stop the app at startup, so nothing is silently ignored.{" "}
          <C>unique</C> belongs to the database model (<C>@unique</C> in Prisma), not to the body.
        </li>
      </ul>
      <p>
        One <C>defineSchema</C> for the whole folder still works too (<C>POST</C> and <C>PUT</C> in
        full, <C>PATCH</C> field by field), and so does any library below.
      </p>

      <H2>Use any Standard Schema library</H2>
      <p>
        <C>defineSchema</C> is convenient, but sabit validates through the{" "}
        <Ext href="https://standardschema.dev">Standard Schema</Ext> interface. Export a Zod,
        Valibot or ArkType schema instead and it just works:
      </p>
      <Code title="src/routes/products/schema.ts" lang="ts">{`import { z } from "zod";

export default z.object({
  name: z.string().trim().min(1),
  price: z.number().min(0).optional(),
  status: z.enum(["draft", "live"]).default("draft"),
});`}</Code>
      <p>
        sabit depends on none of these libraries — you bring the one you like. For <C>PATCH</C>, a
        schema's <C>partial()</C> is used automatically when it has one.
      </p>

      <p>
        Next: <DocLink to="auth-secured-routes">protect routes with roles</DocLink>.
      </p>
    </>
  );
}

export const Route = createFileRoute("/docs/validation")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="validation">
      <Content />
    </DocPage>
  );
}
