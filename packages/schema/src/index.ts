import { z } from "zod";

type Constructor = StringConstructor | NumberConstructor | BooleanConstructor | DateConstructor;

/*
 * Every field: `required` (must be present), `default` (used when it's missing), and for the API docs an
 * `example` value and a `description`.
 */
interface Common<T> {
  readonly required?: boolean;
  readonly default?: T;
  readonly example?: T;
  readonly description?: string;
}

/*
 * A string field: enum, minLength, maxLength, `match` (a pattern, e.g. /^[a-z0-9-]+$/), `email` (a valid
 * email address; shown as one in the API docs), trim, lowercase, uppercase.
 */
export interface StringField extends Common<string> {
  readonly type: StringConstructor;
  readonly enum?: readonly string[];
  readonly email?: boolean;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly match?: RegExp;
  readonly trim?: boolean;
  readonly lowercase?: boolean;
  readonly uppercase?: boolean;
}

export interface NumberField extends Common<number> {
  readonly type: NumberConstructor;
  readonly min?: number;
  readonly max?: number;
  readonly enum?: readonly number[];
}

export interface BooleanField extends Common<boolean> {
  readonly type: BooleanConstructor;
}

export interface DateField extends Common<Date> {
  readonly type: DateConstructor;
  readonly min?: Date;
  readonly max?: Date;
}

/*
 * A field, Mongoose-style: `String` · `{ type: Number, min: 0 }` · `[String]`
 * (a list) · `{ street: String }` (a nested object).
 */
export type FieldDefinition =
  | Constructor
  | StringField
  | NumberField
  | BooleanField
  | DateField
  | readonly [FieldDefinition]
  | SchemaDefinition;

export interface SchemaDefinition {
  readonly [field: string]: FieldDefinition;
}

type ValueOf<C> = C extends StringConstructor
  ? string
  : C extends NumberConstructor
    ? number
    : C extends BooleanConstructor
      ? boolean
      : C extends DateConstructor
        ? Date
        : never;

type FieldValue<F> = F extends Constructor
  ? ValueOf<F>
  : F extends { readonly type: infer C; readonly enum: readonly (infer E)[] }
    ? C extends Constructor
      ? E
      : never
    : F extends { readonly type: infer C extends Constructor }
      ? ValueOf<C>
      : F extends readonly [infer Item]
        ? FieldValue<Item>[]
        : F extends SchemaDefinition
          ? InferDefinition<F>
          : never;

type IsRequired<F> = F extends { readonly required: true }
  ? true
  : F extends { readonly default: unknown }
    ? true
    : F extends Constructor | { readonly type: Constructor } | readonly unknown[]
      ? false
      : true; // nested objects are always present
type RequiredKeys<D> = { [K in keyof D]: IsRequired<D[K]> extends true ? K : never }[keyof D];
type Simplify<T> = { [K in keyof T]: T[K] } & {};

export type InferDefinition<D extends SchemaDefinition> = Simplify<
  { -readonly [K in RequiredKeys<D>]: FieldValue<D[K]> } & {
    -readonly [K in Exclude<keyof D, RequiredKeys<D>>]?: FieldValue<D[K]>;
  }
>;

/*
 * A schema made with defineSchema; also a Standard Schema. `partial()` gives the PATCH version (every field
 * optional, no defaults); `zod` is the underlying Zod schema.
 */
export interface Schema<D extends SchemaDefinition = SchemaDefinition> {
  readonly "~standard": z.ZodType<InferDefinition<D>>["~standard"];
  partial(): z.ZodType<Partial<InferDefinition<D>>>;
  readonly zod: z.ZodType<InferDefinition<D>>;
  readonly definition: D;
}

// The type a schema accepts: `type Product = Infer<typeof schema>`.
export type Infer<S> = S extends Schema<infer D> ? InferDefinition<D> : never;

/*
 * A request body described like a Mongoose model: `defineSchema({ name: { type: String, required: true },
 * tags: [String], address: { city: String } })`. Fields are optional unless required; unknown ones are
 * dropped. Validation uses Zod (`schema.zod`).
 */
export function defineSchema<const D extends SchemaDefinition>(definition: D): Schema<D> {
  const full = toObject(definition, false) as z.ZodType<InferDefinition<D>>;
  const patch = toObject(definition, true) as z.ZodType<Partial<InferDefinition<D>>>;

  return { "~standard": full["~standard"], partial: () => patch, zod: full, definition };
}

function toObject(definition: SchemaDefinition, partial: boolean): z.ZodObject {
  const shape: Record<string, z.ZodType> = {};

  for (const [key, field] of Object.entries(definition)) shape[key] = toField(field, partial);

  return z.object(shape);
}

function isConstructor(value: unknown): value is Constructor {
  return value === String || value === Number || value === Boolean || value === Date;
}

function toField(field: FieldDefinition, partial: boolean): z.ZodType {
  if (Array.isArray(field)) {
    return z.array(toField(field[0] as FieldDefinition, false)).optional();
  }

  if (isConstructor(field)) return base(field).optional();

  if ("type" in field && isConstructor(field.type)) {
    const options = field as StringField | NumberField | BooleanField | DateField;

    checkOptions(options);
    const schema = withDocs(withOptions(options), options);

    if (partial || !(options.required || options.default !== undefined)) {
      return schema.optional();
    }

    return options.default !== undefined
      ? (schema as z.ZodType<unknown>).default(options.default)
      : schema;
  }

  const nested = toObject(field as SchemaDefinition, partial);

  return partial ? nested.partial().optional() : nested;
}

function base(type: Constructor): z.ZodType {
  if (type === String) return z.string();
  if (type === Number) return z.number();
  if (type === Boolean) return z.boolean();

  return z.coerce.date();
}

const OPTIONS = new Set([
  "type",
  "required",
  "default",
  "example",
  "description",
  "enum",
  "email",
  "minLength",
  "maxLength",
  "match",
  "trim",
  "lowercase",
  "uppercase",
  "min",
  "max",
]);

// Throws for an option the schema doesn't know, so a typo or a database-only option isn't silently ignored.
function checkOptions(field: object): void {
  for (const key of Object.keys(field)) {
    if (OPTIONS.has(key)) continue;

    const hint =
      key === "unique" || key === "index"
        ? "uniqueness belongs to the database model (@unique in Prisma, unique: true in a Mongoose schema), not to body validation"
        : `use one of: ${[...OPTIONS].join(", ")}`;

    throw new TypeError(`defineSchema: unknown field option "${key}"; ${hint}`);
  }
}

// Adds the field's example and description to its JSON Schema (the API docs).
function withDocs(schema: z.ZodType, field: Common<unknown>): z.ZodType {
  const docs = {
    ...((field as StringField).email ? { format: "email" } : {}),
    ...(field.example !== undefined ? { example: field.example } : {}),
    ...(field.description !== undefined ? { description: field.description } : {}),
  };

  return Object.keys(docs).length > 0 ? schema.meta(docs) : schema;
}

function withOptions(field: StringField | NumberField | BooleanField | DateField): z.ZodType {
  if (field.type === String) {
    const f = field as StringField;

    if (f.enum) return z.enum(f.enum as [string, ...string[]]);
    let s = z.string();

    if (f.trim) s = s.trim();
    if (f.lowercase) s = s.toLowerCase();
    if (f.uppercase) s = s.toUpperCase();
    if (f.minLength !== undefined) s = s.min(f.minLength);
    if (f.maxLength !== undefined) s = s.max(f.maxLength);
    if (f.match) s = s.regex(f.match);

    return f.email ? s.pipe(z.email()) : s;
  }

  if (field.type === Number) {
    const f = field as NumberField;
    let n = z.number();

    if (f.min !== undefined) n = n.min(f.min);
    if (f.max !== undefined) n = n.max(f.max);
    const allowed = f.enum;

    return allowed
      ? n.refine((v) => allowed.includes(v), `expected one of ${allowed.join(", ")}`)
      : n;
  }

  if (field.type === Date) {
    const f = field as DateField;
    let d = z.coerce.date();

    if (f.min) d = d.min(f.min);
    if (f.max) d = d.max(f.max);

    return d;
  }

  return z.boolean();
}

// The methods a schema can check (bodies are usually sent with POST, PUT, PATCH; DELETE may have one).
export type BodyMethod = "POST" | "PUT" | "PATCH" | "DELETE" | "GET" | "HEAD" | "OPTIONS";

// A method's schema in defineSchemas: field definitions, or a schema made with defineSchema.
export type MethodSchema = SchemaDefinition | Schema;

// Per endpoint, per method: `{ "/products": { POST: { name: String } } }`.
export type RouteSchemaDefinitions = Readonly<
  Record<string, Readonly<Partial<Record<BodyMethod, MethodSchema>>>>
>;

type SchemaOf<M> = M extends Schema ? M : M extends SchemaDefinition ? Schema<M> : never;

/*
 * Schemas per endpoint and method, from a folder's schema.ts. The router checks each method's body
 * against its own schema; a method left out isn't checked. `routes` holds the made schemas.
 */
export interface RouteSchemas<D extends RouteSchemaDefinitions = RouteSchemaDefinitions> {
  readonly "~routes": {
    readonly [P in keyof D]: { readonly [M in keyof D[P]]: SchemaOf<D[P][M]> };
  };
  readonly definition: D;
}

// The body a method of an endpoint accepts: `type NewProduct = InferBody<typeof schemas, "/products", "POST">`.
export type InferBody<S, P extends string, M extends BodyMethod> =
  S extends RouteSchemas<infer D>
    ? P extends keyof D
      ? M extends keyof D[P]
        ? Infer<SchemaOf<D[P][M]>>
        : never
      : never
    : never;

/*
 * A schema per endpoint and method, for a folder's schema.ts. Keys are the route patterns of the
 * folder (and below); each method gets field definitions (as in defineSchema) or a defineSchema:
 * `defineSchemas({ "/products": { POST: { name: { type: String, required: true } } },
 * "/products/[id]": { PATCH: { name: String } } })`. Unknown routes or methods fail at startup.
 */
export function defineSchemas<const D extends RouteSchemaDefinitions>(
  definitions: D,
): RouteSchemas<D> {
  const routes: Record<string, Record<string, Schema>> = {};

  for (const [pattern, methods] of Object.entries(definitions)) {
    const made: Record<string, Schema> = {};

    for (const [method, schema] of Object.entries(methods)) {
      if (schema !== undefined) made[method] = isSchema(schema) ? schema : defineSchema(schema);
    }

    routes[pattern] = made;
  }

  return { "~routes": routes as RouteSchemas<D>["~routes"], definition: definitions };
}

function isSchema(value: MethodSchema): value is Schema {
  return typeof (value as Partial<Schema>)["~standard"] === "object";
}
