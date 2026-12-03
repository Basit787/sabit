import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, DocLink, H2, Table } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        A project with a database gets a working example: a <C>Product</C> model and{" "}
        <C>/products</C> routes that create, read, update and delete it in the database. This page
        follows that example from model to endpoint. To build your own resource, repeat the same
        four steps.
      </p>

      <H2>Where everything lives</H2>
      <Table
        head={["What", "File"]}
        rows={[
          [
            "The model",
            <span key="a">
              <C>prisma/schema.prisma</C> (Prisma), <C>src/lib/db/schema.ts</C> (Drizzle),{" "}
              <C>src/lib/db/models/product.ts</C> (Mongoose, Typegoose), or the <C>Database</C> type
              in <C>src/lib/db/index.ts</C> plus a migration (Kysely)
            </span>,
          ],
          ["Its repository", <C key="b">src/routes/products/products.repository.ts</C>],
          [
            "The endpoints",
            <C key="c">src/routes/products/api.ts, src/routes/products/[id]/api.ts</C>,
          ],
          ["What bodies may contain", <C key="d">src/routes/products/schema.ts</C>],
          ["Tests, without a database", <C key="e">test/routes/products/, test/request.ts</C>],
        ]}
      />

      <H2>1. Change the model</H2>
      <p>Prisma: edit the model in the schema.</p>
      <Code title="prisma/schema.prisma" lang="prisma">{`model Product {
  id          String   @id @default(uuid())
  name        String
  price       Float    @default(0)
  inStock     Boolean  @default(true)
  description String?            // the new field
  createdAt   DateTime @default(now())
}`}</Code>
      <p>
        While <C>sabit dev</C> runs, saving the schema applies it for you:
      </p>
      <ul>
        <li>
          <strong>Postgres:</strong> a migration named after the change (
          <C>prisma/migrations/…_add_description_to_product</C>), applied to the database, then the
          client is regenerated. Commit the migrations folder. Without <C>sabit dev</C>, run{" "}
          <C>npm run db:migrate</C>.
        </li>
        <li>
          <strong>MongoDB (Prisma):</strong> no migrations. The schema is pushed (
          <C>prisma db push</C>) and the client regenerated.
        </li>
      </ul>
      <p>Mongoose: edit the model file. MongoDB has no migrations; new fields just appear.</p>
      <Code title="src/lib/db/models/product.ts" lang="ts">{`const productSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    price: { type: Number, default: 0, min: 0 },
    inStock: { type: Boolean, default: true },
    description: String, // the new field
  },
  { timestamps: true },
);`}</Code>
      <p>
        Drizzle works like Prisma (edit <C>src/lib/db/schema.ts</C>; <C>sabit dev</C> generates and
        applies the migration). Kysely needs a migration file in <C>src/lib/db/migrations</C> and
        the matching field in the <C>Database</C> type.
      </p>

      <H2>2. Get a repository for it</H2>
      <p>
        Routes don't call Prisma or Mongoose directly; they use a <strong>repository</strong> with
        the same methods for every database: <C>findAll</C>, <C>findById</C>, <C>findOne</C>,{" "}
        <C>create</C>, <C>update</C>, <C>delete</C> and <C>deleteMany</C>. The example already has
        one. For a new model, create an empty file while <C>sabit dev</C> runs and it's filled in:
      </p>
      <Code lang="sh">{`touch src/routes/orders/orders.repository.ts   # model Order must exist`}</Code>
      <Code
        title="src/routes/products/products.repository.ts"
        lang="ts"
      >{`import { prisma } from "@/lib/db";
import { createRepository } from "@/lib/db/repository";

export const productRepository = createRepository(prisma.product); // the Prisma model

export type Product = Awaited<ReturnType<typeof productRepository.findAll>>[number];
export type NewProduct = Parameters<typeof productRepository.create>[0];`}</Code>
      <p>
        <C>Product</C> and <C>NewProduct</C> follow the model, so a new field shows up in your
        editor as soon as the client is regenerated.
      </p>

      <H2>3. Use it in the routes</H2>
      <Code
        title="src/routes/products/api.ts"
        lang="ts"
      >{`import { CreatedResponse } from "@sabit/router";

import { asyncHandler } from "@/lib/async-handler";
import { productRepository } from "@/routes/products/products.repository";
import type { Context } from "@/sabit.route";

// GET /products: every product.
export const GET = asyncHandler(async () => {
  return await productRepository.findAll();
});

// POST /products: a new product, answered with 201.
// body is typed from ./schema.ts and already checked.
export const POST = asyncHandler(async ({ body }: Context<"/products", "POST">) => {
  const product = await productRepository.create(body);

  return new CreatedResponse(product);
});`}</Code>
      <Code
        title="src/routes/products/[id]/api.ts"
        lang="ts"
      >{`import { asyncHandler } from "@/lib/async-handler";
import { productRepository } from "@/routes/products/products.repository";
import { notFound } from "@/lib/http-errors";
import type { Context } from "@/sabit.route";

// GET /products/:id: one product, or 404.
export const GET = asyncHandler(async ({ params }: Context<"/products/[id]">) => {
  const product = await productRepository.findById(params.id);

  return product ?? notFound("Product");
});

// PATCH /products/:id: change the fields sent.
export const PATCH = asyncHandler(async ({ params, body }: Context<"/products/[id]", "PATCH">) => {
  const product = await productRepository.update(params.id, body);

  return product ?? notFound("Product");
});

// DELETE /products/:id: 204, or 404.
export const DELETE = asyncHandler(async ({ params }: Context<"/products/[id]">) => {
  const deleted = await productRepository.delete(params.id);

  if (!deleted) notFound("Product");
});`}</Code>
      <ul>
        <li>
          <C>asyncHandler</C> catches errors: a malformed id or a duplicate unique value answers{" "}
          <C>400</C> / <C>409</C> with a clear message instead of a <C>500</C>.
        </li>
        <li>
          <C>notFound("Product")</C> answers <C>404 Product not found</C> (a{" "}
          <C>NotFoundException</C> in NestJS).
        </li>
        <li>
          <C>new CreatedResponse(product)</C> answers <C>201</C>; returning nothing answers{" "}
          <C>204</C>.
        </li>
      </ul>

      <H2>4. Say what bodies may contain</H2>
      <p>
        Add the new field to the folder's <C>schema.ts</C>, so it's accepted, checked and shown in
        the API docs at <C>/docs</C>. Anything not listed is dropped from the body.
      </p>
      <Code title="src/routes/products/schema.ts" lang="ts">{`const product = {
  name: { type: String, required: true, trim: true, example: "Desk lamp" },
  price: { type: Number, min: 0, example: 39.9 },
  inStock: { type: Boolean, example: true },
  description: { type: String, maxLength: 2000 }, // the new field
} as const;

export default defineSchemas({
  "/products": { POST: product },
  "/products/[id]": { PUT: product, PATCH: { price: { type: Number, min: 0 } } },
});`}</Code>
      <p>
        More on <C>defineSchemas</C>: <DocLink to="validation">Validating bodies</DocLink>.
      </p>

      <H2>Tests run without a database</H2>
      <p>
        <C>test/request.ts</C> swaps each repository for one kept in memory. Add a line for every
        repository you create:
      </p>
      <Code
        title="test/request.ts"
        lang="ts"
      >{`vi.mock("@/routes/orders/orders.repository", async () => {
  const { memoryRepository } = await import("#test/memory.ts");
  return { orderRepository: memoryRepository() };
});`}</Code>

      <Callout>
        A new resource in short: add the model →{" "}
        <C>mkdir src/routes/orders</C> (while <C>sabit dev</C> runs; it writes the routes, schema,
        access rules and tests) → <C>touch src/routes/orders/orders.repository.ts</C> → replace the
        sample data in its <C>api.ts</C> files with <C>orderRepository</C>, as in{" "}
        <C>src/routes/products/</C>.
      </Callout>

      <p>
        Next: who may call these routes, in{" "}
        <DocLink to="middleware">Middleware &amp; roles</DocLink>.
      </p>
    </>
  );
}

export const Route = createFileRoute("/docs/database")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="database">
      <Content />
    </DocPage>
  );
}
