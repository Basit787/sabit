import { resourceNames } from "../templates/index.ts";
import type { Database, Orm } from "./types.ts";

// Suffix of files the watcher fills with a repository for one model (src/routes/<route>/<name>.repository.ts).
export const REPOSITORY_PATTERN_SUFFIX = ".repository.ts";

// Where a route's <name>.repository.ts imports the generic repository and the models from.
export const REPOSITORY_PATHS = {
  repository: "@/lib/db/repository",
  models: "@/lib/db/models",
  db: "@/lib/db",
};

const REPOSITORY_INTERFACE = `/** The operations every repository has, whichever model and database it uses. */
export interface Repository<T, New> {
  findAll(): Promise<T[]>;
  findById(id: string): Promise<T | null>;
  // The first record whose fields equal these values, e.g. { email: "ada@example.com" }.
  findOne(where: Partial<T>): Promise<T | null>;
  create(data: New): Promise<T>;
  // The updated record, or null when there is none with this id.
  update(id: string, data: Partial<New>): Promise<T | null>;
  // Whether a record was deleted.
  delete(id: string): Promise<boolean>;
  // Deletes every record whose fields equal these values; returns how many.
  deleteMany(where: Partial<T>): Promise<number>;
}
`;

const REPOSITORY_HEADER = `// The repository for every model: createRepository(...) gives one model the same
// findAll / findById / create / update / delete. Each routes/<route>/<name>.repository.ts
// picks a model with it (create an empty one while \`sabit dev\` runs to get a
// starter), and routes use those repositories instead of the database client.
`;

/*
 * src/lib/db/repository.ts: the one generic repository for the project's ORM (Mongoose and Typegoose share
 * one, since Typegoose models are Mongoose models).
 */
export function repositoryFile(orm: Orm, database: Database | undefined, ext: string): string {
  if (orm === "prisma") {
    const mongo = database === "mongodb";

    return `${REPOSITORY_HEADER}
${REPOSITORY_INTERFACE}
// Any model on the Prisma client: prisma.user, prisma.post, ...
type Model = {
  findFirstOrThrow(...args: never[]): unknown;
  create(...args: never[]): unknown;
};

type Delegate = {
  findMany(): Promise<unknown[]>;
  findFirst(args: { where: unknown }): Promise<unknown>;
  findUnique(args: { where: { id: string } }): Promise<unknown>;
  create(args: { data: unknown }): Promise<unknown>;
  updateMany(args: { where: { id: string }; data: unknown }): Promise<{ count: number }>;
  deleteMany(args: { where: unknown }): Promise<{ count: number }>;
};
${mongo ? `\n// Prisma rejects ids that aren't ObjectIds; they can't match a record.\nconst isId = (id: string) => /^[a-f\\d]{24}$/i.test(id);\n` : ""}
// A repository for one Prisma model: createRepository(prisma.user).
export function createRepository<M extends Model>(model: M) {
  type Row = Awaited<ReturnType<M["findFirstOrThrow"]>>;
  type New = Parameters<M["create"]>[0] extends { data: infer D } ? D : never;
  const delegate = model as unknown as Delegate;
  const findById = async (id: string) =>
    ${mongo ? "isId(id) ? delegate.findUnique({ where: { id } }) : null" : "delegate.findUnique({ where: { id } })"};
  const repository = {
    findAll: () => delegate.findMany(),
    findById,
    findOne: (where: Partial<Row>) => delegate.findFirst({ where }),
    deleteMany: async (where: Partial<Row>) => (await delegate.deleteMany({ where })).count,
    create: (data: New) => delegate.create({ data }),
    async update(id: string, data: Partial<New>) {
${mongo ? "      if (!isId(id)) return null;\n" : ""}
      const { count } = await delegate.updateMany({ where: { id }, data });
      return count === 0 ? null : findById(id);
    },
    async delete(id: string) {
${mongo ? "      if (!isId(id)) return false;\n" : ""}
      return (await delegate.deleteMany({ where: { id } })).count > 0;
    },
  };
  // Prisma's per-model types are too generic for TypeScript to check here.
  return repository as unknown as Repository<Row, New>;
}
`;
  }

  if (orm === "drizzle") {
    return `${REPOSITORY_HEADER}import { and, eq, type InferInsertModel, type InferSelectModel, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { db } from "./index${ext}";
import * as schema from "./schema${ext}";

${REPOSITORY_INTERFACE}
type Tables = typeof schema;

// The tables in src/lib/db/schema.ts that have an id column: "users", ...
export type TableName = {
  [K in keyof Tables]: Tables[K] extends PgTable & { id: PgColumn } ? K : never;
}[keyof Tables];

// A repository for one Drizzle table: createRepository("users").
export function createRepository<N extends TableName>(name: N) {
  type Row = InferSelectModel<Tables[N]>;
  type New = InferInsertModel<Tables[N]>;
  const table = schema[name] as PgTable & { id: PgColumn };
  const byId = (id: string) => eq(table.id, id);
  const columns = table as unknown as Record<string, PgColumn>;
  const matching = (where: Partial<Row>): SQL | undefined =>
    and(...Object.entries(where).map(([key, value]) => eq(columns[key] as PgColumn, value)));
  const repository: Repository<Row, New> = {
    findAll: async () => (await db.select().from(table)) as Row[],
    async findById(id) {
      const [row] = await db.select().from(table).where(byId(id));
      return (row as Row | undefined) ?? null;
    },
    async findOne(where) {
      const [row] = await db.select().from(table).where(matching(where));
      return (row as Row | undefined) ?? null;
    },
    async create(data) {
      const [row] = await db.insert(table).values(data as never).returning();
      return row as Row;
    },
    async update(id, data) {
      const [row] = await db.update(table).set(data as never).where(byId(id)).returning();
      return (row as Row | undefined) ?? null;
    },
    async delete(id) {
      return (await db.delete(table).where(byId(id)).returning()).length > 0;
    },
    async deleteMany(where) {
      return (await db.delete(table).where(matching(where)).returning()).length;
    },
  };
  return repository;
}
`;
  }

  if (orm === "kysely") {
    return `${REPOSITORY_HEADER}import type { Insertable, Kysely, Selectable } from "kysely";
import { type Database, db } from "./index${ext}";

${REPOSITORY_INTERFACE}
// The tables in src/lib/db/index.ts (the Database interface): "users", ...
export type TableName = keyof Database & string;

// Kysely types every query per table; the generic repository runs them as one
// placeholder table with an id, and types the results per table below.
const anyTable = db as unknown as Kysely<{ table: { id: string } }>;

// A repository for one Kysely table: createRepository("users").
export function createRepository<T extends TableName>(table: T) {
  type Row = Selectable<Database[T]>;
  type New = Insertable<Database[T]>;
  const name = table as unknown as "table";
  const repository: Repository<Row, New> = {
    findAll: async () => (await anyTable.selectFrom(name).selectAll().execute()) as Row[],
    async findById(id) {
      const row = await anyTable.selectFrom(name).selectAll().where("id", "=", id).executeTakeFirst();
      return (row as Row | undefined) ?? null;
    },
    async findOne(where) {
      let query = anyTable.selectFrom(name).selectAll();
      for (const [key, value] of Object.entries(where)) {
        query = query.where(key as "id", "=", value as string);
      }
      return ((await query.executeTakeFirst()) as Row | undefined) ?? null;
    },
    async create(data) {
      return (await anyTable
        .insertInto(name)
        .values(data as never)
        .returningAll()
        .executeTakeFirstOrThrow()) as Row;
    },
    async update(id, data) {
      const row = await anyTable
        .updateTable(name)
        .set(data as never)
        .where("id", "=", id)
        .returningAll()
        .executeTakeFirst();
      return (row as Row | undefined) ?? null;
    },
    async delete(id) {
      const result = await anyTable.deleteFrom(name).where("id", "=", id).executeTakeFirst();
      return result.numDeletedRows > 0n;
    },
    async deleteMany(where) {
      let query = anyTable.deleteFrom(name);
      for (const [key, value] of Object.entries(where)) {
        query = query.where(key as "id", "=", value as string);
      }
      return Number((await query.executeTakeFirst()).numDeletedRows);
    },
  };
  return repository;
}
`;
  }

  return `${REPOSITORY_HEADER}import { isValidObjectId, type Model } from "mongoose";
import "./index${ext}";

${REPOSITORY_INTERFACE}
// Documents have _id and __v; the API sends id instead.
function toRecord<T>(doc: unknown): T {
  const entries = Object.entries(doc as object).filter(([key]) => key !== "_id" && key !== "__v");
  return { id: String((doc as { _id: unknown })._id), ...Object.fromEntries(entries) } as T;
}

// A repository for one model in src/lib/db/models: createRepository(UserModel).
export function createRepository<Doc>(model: Model<Doc>) {
  type Row = Omit<Doc, "_id" | "__v"> & { id: string };
  type New = Partial<Doc>;
  const repository: Repository<Row, New> = {
    findAll: async () => (await model.find().lean()).map((doc) => toRecord<Row>(doc)),
    async findById(id) {
      const doc = isValidObjectId(id) ? await model.findById(id).lean() : null;
      return doc ? toRecord<Row>(doc) : null;
    },
    async findOne(where) {
      const doc = await model.findOne(where as never).lean();
      return doc ? toRecord<Row>(doc) : null;
    },
    create: async (data) => toRecord<Row>((await model.create(data)).toObject()),
    async update(id, data) {
      if (!isValidObjectId(id)) return null;
      const doc = await model
        .findByIdAndUpdate(id, data, { returnDocument: "after", runValidators: true })
        .lean();
      return doc ? toRecord<Row>(doc) : null;
    },
    async delete(id) {
      return isValidObjectId(id) && (await model.findByIdAndDelete(id)) !== null;
    },
    deleteMany: async (where) => (await model.deleteMany(where as never)).deletedCount,
  };
  return repository;
}
`;
}

/*
 * A `<name>.repository.ts`: picks the model named after the file (`users` → the `user` model,
 * `users` table or UserModel) and exports its repository and types. Paths are without extension.
 */
export function repositoryPatternFile(
  orm: Orm,
  base: string,
  paths: { repository: string; models: string; db: string },
  ext: string,
): string {
  const { entity, data } = resourceNames(base);
  const variable = `${entity[0]?.toLowerCase()}${entity.slice(1)}`;
  const select =
    orm === "prisma"
      ? `createRepository(prisma.${variable})`
      : orm === "drizzle" || orm === "kysely"
        ? `createRepository("${data}")`
        : `createRepository(${entity}Model)`;
  const modelImport =
    orm === "prisma"
      ? `import { prisma } from "${paths.db}${ext}";\n`
      : orm === "mongoose" || orm === "typegoose"
        ? `import { ${entity}Model } from "${paths.models}/${variable}${ext}";\n`
        : "";
  const what =
    orm === "prisma"
      ? "a model from prisma/schema.prisma"
      : orm === "drizzle"
        ? "a table from src/lib/db/schema.ts"
        : orm === "kysely"
          ? "a table from the Database interface in src/lib/db/index.ts"
          : "a model from src/lib/db/models";

  return `${modelImport}import { createRepository } from "${paths.repository}${ext}";

// The ${entity} repository. Pick ${what} here; your editor lists them.
// Then, e.g. in a route: await ${variable}Repository.findAll(), .findById(id),
// .create(data), .update(id, data), .delete(id).
export const ${variable}Repository = ${select};

export type ${entity} = Awaited<ReturnType<typeof ${variable}Repository.findAll>>[number];
export type New${entity} = Parameters<typeof ${variable}Repository.create>[0];
`;
}

export const MEMORY_REPOSITORY = `// The repository for every model, kept in memory: this project has no database
// yet, so data is lost on restart. createRepository<User>() gives a model the same
// findAll / findById / findOne / create / update / delete a database would.

${REPOSITORY_INTERFACE}
export function createRepository<T extends { id: string }, New = Omit<T, "id" | "createdAt">>() {
  const rows = new Map<string, T>();
  const repository: Repository<T, New> = {
    findAll: async () => [...rows.values()],
    findById: async (id) => rows.get(id) ?? null,
    async findOne(where) {
      const matches = (row: T) =>
        Object.entries(where).every(([key, value]) => (row as Record<string, unknown>)[key] === value);
      return [...rows.values()].find(matches) ?? null;
    },
    async create(data) {
      const row = { id: crypto.randomUUID(), createdAt: new Date(), ...data } as unknown as T;
      rows.set(row.id, row);
      return row;
    },
    async update(id, data) {
      const row = rows.get(id);
      return row ? Object.assign(row, data) : null;
    },
    delete: async (id) => rows.delete(id),
    async deleteMany(where) {
      let count = 0;
      for (const [id, row] of rows) {
        const matches = Object.entries(where).every(
          ([key, value]) => (row as Record<string, unknown>)[key] === value,
        );
        if (matches && rows.delete(id)) count++;
      }
      return count;
    },
  };
  return repository;
}
`;
