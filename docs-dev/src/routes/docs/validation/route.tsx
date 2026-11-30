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
        Create an empty <C>schema.ts</C> while <C>sabit dev</C> is running and sabit fills it with a
        starter schema for that resource.
      </Callout>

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
