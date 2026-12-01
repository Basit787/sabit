import { REPOSITORY_PATTERN_SUFFIX, repositoryPatternFile } from "./repository.ts";
import type { Orm, StackPlan } from "./types.ts";

const COMMENT = "An example model, used by the /products routes; copy it for your own.";

/*
 * The /products example every project with a database gets: a Product model (name, price, inStock),
 * its repository, CRUD routes on it and their schema.ts. It shows the whole path from model to
 * endpoint, so another resource can be built by copying it.
 */
export function addProductsExample(plan: StackPlan, orm: Orm, ext: string): void {
  addProductModel(plan, orm);
  plan.files.push(
    [
      `src/lib/db/products${REPOSITORY_PATTERN_SUFFIX}`,
      repositoryPatternFile(
        orm,
        "products",
        { repository: "./repository", models: "./models" },
        ext,
      ),
    ],
    ["src/routes/products/api.ts", productsRoute(ext)],
    ["src/routes/products/[id]/api.ts", productRoute(ext)],
    ["src/routes/products/schema.ts", PRODUCTS_SCHEMA],
  );
}

function addProductModel(plan: StackPlan, orm: Orm): void {
  const edit = (file: string, change: (content: string) => string) => {
    plan.files.forEach((entry, index) => {
      if (entry[0] === file) plan.files[index] = [file, change(entry[1])];
    });
  };

  if (orm === "prisma") {
    edit("prisma/schema.prisma", (content) => {
      const id = content.includes('provider = "mongodb"')
        ? 'String   @id @default(auto()) @map("_id") @db.ObjectId'
        : "String   @id @default(uuid())";

      return `${content}
// ${COMMENT}
model Product {
  id        ${id}
  name      String
  price     Float    @default(0)
  inStock   Boolean  @default(true)
  createdAt DateTime @default(now())
}
`;
    });

    return;
  }

  if (orm === "drizzle") {
    edit("src/lib/db/schema.ts", (content) => {
      const imports = content.replace(
        /import \{ ([^}]*) \} from "drizzle-orm\/pg-core";/,
        (_line, names: string) => {
          const all = [...new Set([...names.split(", "), "boolean", "doublePrecision"])].sort();

          return `import { ${all.join(", ")} } from "drizzle-orm/pg-core";`;
        },
      );

      return `${imports}
// ${COMMENT}
export const products = pgTable("products", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name").notNull(),
  price: doublePrecision("price").notNull().default(0),
  inStock: boolean("in_stock").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
`;
    });

    return;
  }

  if (orm === "kysely") {
    edit("src/lib/db/index.ts", (content) =>
      content.replace(
        "\n}\n\nexport const db",
        `\n  products: {\n    id: Generated<string>;\n    name: string;\n    price: Generated<number>;\n    inStock: Generated<boolean>;\n    created_at: Generated<Date>;\n  };\n}\n\nexport const db`,
      ),
    );
    plan.files.push([
      "src/lib/db/migrations/0004_create_products.ts",
      `import { type Kysely, sql } from "kysely";

// ${COMMENT}
export async function up(db: Kysely<unknown>) {
  await db.schema
    .createTable("products")
    .addColumn("id", "text", (col) => col.primaryKey().defaultTo(sql\`gen_random_uuid()::text\`))
    .addColumn("name", "text", (col) => col.notNull())
    .addColumn("price", "double precision", (col) => col.notNull().defaultTo(0))
    .addColumn("inStock", "boolean", (col) => col.notNull().defaultTo(true))
    .addColumn("created_at", "timestamptz", (col) => col.notNull().defaultTo(sql\`now()\`))
    .execute();
}

export async function down(db: Kysely<unknown>) {
  await db.schema.dropTable("products").execute();
}
`,
    ]);

    return;
  }

  if (orm === "mongoose") {
    plan.files.push([
      "src/lib/db/models/product.ts",
      `import { type InferSchemaType, model, Schema } from "mongoose";

// ${COMMENT}
const productSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    price: { type: Number, default: 0, min: 0 },
    inStock: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type ProductDocument = InferSchemaType<typeof productSchema>;
export const ProductModel = model("Product", productSchema);
`,
    ]);

    return;
  }

  plan.files.push([
    "src/lib/db/models/product.ts",
    `import { getModelForClass, modelOptions, prop } from "@typegoose/typegoose";

// ${COMMENT}
@modelOptions({ schemaOptions: { timestamps: true } })
export class Product {
  @prop({ type: String, required: true, trim: true })
  public name!: string;

  @prop({ type: Number, default: 0, min: 0 })
  public price?: number;

  @prop({ type: Boolean, default: true })
  public inStock?: boolean;

  // Set by the timestamps option.
  public createdAt?: Date;
}

export const ProductModel = getModelForClass(Product);
`,
  ]);
}

function productsRoute(_ext: string): string {
  return `// An example of CRUD on the database: /products reads and writes the Product model through
// productRepository (src/lib/db/products.repository.pattern.ts). Copy this folder for your own
// resources. Bodies are checked against ./schema.ts before these functions run.
import { CreatedResponse } from "@sabit/router";

import { asyncHandler } from "@/lib/async-handler";
import { productRepository } from "@/lib/db/products.repository.pattern";
import type { Context } from "@/sabit.route";

// GET /products: every product.
export const GET = asyncHandler(async () => {
  return await productRepository.findAll();
});

// POST /products: a new product, answered with 201.
export const POST = asyncHandler(async ({ body }: Context<"/products", "POST">) => {
  const product = await productRepository.create(body);

  return new CreatedResponse(product);
});
`;
}

function productRoute(_ext: string): string {
  return `// One product: params.id is the :id part of the URL. A missing product answers 404.

import { asyncHandler } from "@/lib/async-handler";
import { productRepository } from "@/lib/db/products.repository.pattern";
import type { Context } from "@/sabit.route";
import { notFound } from "@/lib/http-errors";

// GET /products/:id: one product.
export const GET = asyncHandler(async ({ params }: Context<"/products/[id]">) => {
  const product = await productRepository.findById(params.id);

  return product ?? notFound("Product");
});

// PUT /products/:id: replace every field.
export const PUT = asyncHandler(async ({ params, body }: Context<"/products/[id]", "PUT">) => {
  const product = await productRepository.update(params.id, body);

  return product ?? notFound("Product");
});

// PATCH /products/:id: change the fields sent.
export const PATCH = asyncHandler(async ({ params, body }: Context<"/products/[id]", "PATCH">) => {
  const product = await productRepository.update(params.id, body);

  return product ?? notFound("Product");
});

// DELETE /products/:id: remove it (204).
export const DELETE = asyncHandler(async ({ params }: Context<"/products/[id]">) => {
  const deleted = await productRepository.delete(params.id);

  if (!deleted) notFound("Product");
});
`;
}

const PRODUCTS_SCHEMA = `import { defineSchemas } from "@sabit/schema";

// What a product is made of; PATCH takes any of these fields.
const product = {
  name: { type: String, required: true, trim: true, minLength: 1, maxLength: 200, example: "Desk lamp" },
  price: { type: Number, min: 0, example: 39.9 },
  inStock: { type: Boolean, example: true },
} as const;

/*
 * What each /products endpoint accepts, per method. A body that doesn't match answers 400 listing
 * every wrong field; unknown fields are dropped.
 */
export default defineSchemas({
  "/products": {
    POST: product,
  },
  "/products/[id]": {
    PUT: product,
    PATCH: {
      name: { type: String, trim: true, minLength: 1, maxLength: 200 },
      price: { type: Number, min: 0, example: 34.9 },
      inStock: { type: Boolean, example: false },
    },
  },
  // sabit adds new endpoints above this line.
});
`;
