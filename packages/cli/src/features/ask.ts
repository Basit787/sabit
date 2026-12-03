import * as prompts from "@clack/prompts";

import type { AuthKind } from "../auth-files/index.ts";
import type { Output } from "../command.ts";
import type { Framework } from "../frameworks.ts";
import { type Database, type Extra, ORMS, type Orm, type RolesStore } from "../stack/index.ts";
import type { DockerChoice, Features } from "./types.ts";

const EXTRAS: ReadonlyArray<{ value: Extra; label: string; hint: string }> = [
  { value: "redis", label: "Redis", hint: "cache and sessions (ioredis)" },
  { value: "bullmq", label: "BullMQ", hint: "background jobs on Redis" },
  { value: "kafka", label: "Kafka", hint: "event streaming (kafkajs)" },
  { value: "rabbitmq", label: "RabbitMQ", hint: "message broker (amqplib)" },
  { value: "mailpit", label: "Email", hint: "nodemailer; Mailpit catches mail in development" },
  {
    value: "websocket",
    label: "WebSocket",
    hint: "real-time messages and rooms (ws), signed-in only",
  },
];

const ORM_LABELS: Record<Orm, { label: string; hint: string }> = {
  prisma: { label: "Prisma", hint: "schema file, generated client and migrations" },
  drizzle: { label: "Drizzle", hint: "tables in TypeScript, SQL-like queries" },
  kysely: { label: "Kysely", hint: "typed SQL query builder, hand-written migrations" },
  mongoose: { label: "Mongoose", hint: "schemas and models" },
  typegoose: { label: "Typegoose", hint: "Mongoose models as decorated classes" },
};

/*
 * Database, ORM, extras and auth from --db, --orm, --with and --auth. Undefined (after an error) on
 * invalid flags; Typegoose is NestJS only, since the other starters can't run decorators.
 */
function featuresFromFlags(
  flags: Readonly<Record<string, string | boolean | undefined>>,
  installed: Features,
  framework: Framework,
  out: Output,
): Features | undefined {
  const dbFlag = flags.db as string | undefined;

  if (dbFlag && !["postgres", "mongodb", "none"].includes(dbFlag)) {
    out.error(`Unknown --db "${dbFlag}". Choose: postgres, mongodb, none`);

    return undefined;
  }

  const database = installed.database ?? (dbFlag === "none" ? undefined : (dbFlag as Database));
  const ormFlag = flags.orm as string | undefined;

  if (ormFlag && !(database && ORMS[database].includes(ormFlag as Orm))) {
    const choices = database ? ORMS[database].join(", ") : "none without --db";

    out.error(`Unknown --orm "${ormFlag}" for this database. Choose: ${choices}`);

    return undefined;
  }

  const orm = installed.orm ?? (database ? ((ormFlag as Orm) ?? ORMS[database][0]) : undefined);

  if (orm === "typegoose" && framework.id !== "nest") {
    out.error(
      "Typegoose needs decorators, which only the NestJS starter compiles. Use --orm mongoose.",
    );

    return undefined;
  }

  const extras = ((flags.with as string | undefined) ?? "").split(",").filter(Boolean) as Extra[];
  const unknown = extras.find((extra) => !EXTRAS.some((e) => e.value === extra));

  if (unknown) {
    out.error(`Unknown --with "${unknown}". Choose: ${EXTRAS.map((e) => e.value).join(", ")}`);

    return undefined;
  }

  const authFlag = flags.auth as string | undefined;

  if (authFlag && !["jwt", "better-auth", "none"].includes(authFlag)) {
    out.error(`Unknown --auth "${authFlag}". Choose: jwt, better-auth, none`);

    return undefined;
  }

  const auth = installed.auth ?? (authFlag === "none" ? undefined : (authFlag as AuthKind));

  if (auth === "better-auth" && !database) {
    out.error("Better Auth keeps accounts in a database: add --db postgres or --db mongodb.");

    return undefined;
  }

  const rolesFlag = flags.roles as string | undefined;

  if (rolesFlag && !["code", "database"].includes(rolesFlag)) {
    out.error(`Unknown --roles "${rolesFlag}". Choose: code, database`);

    return undefined;
  }

  if (rolesFlag === "database" && !(auth && database)) {
    out.error("Roles in the database need authentication and a database: add --auth and --db.");

    return undefined;
  }

  const roles =
    installed.roles ?? (auth ? ((rolesFlag as RolesStore | undefined) ?? "code") : undefined);

  return {
    ...installed,
    database,
    orm,
    extras: [...new Set([...installed.extras, ...extras])],
    auth,
    roles,
  };
}

/*
 * Asks what to add, offering only what isn't installed (Docker stays, to regenerate it). `gate`
 * first asks whether to add anything now (sabit init); `preselected` skips the menu (sabit setup auth).
 * Returns the features the project should have, or undefined when cancelled or on bad flags.
 */
export async function askFeatures(options: {
  installed: Features;
  framework: Framework;
  flags: Readonly<Record<string, string | boolean | undefined>>;
  ask: boolean;
  gate: boolean;
  preselected?: readonly string[];
  out: Output;
  cancelled: (value: unknown) => value is symbol;
}): Promise<Features | undefined> {
  const { installed, framework, flags, ask, out, cancelled } = options;
  const fromFlags = featuresFromFlags(flags, installed, framework, out);

  if (!fromFlags) return undefined;
  const flagged = ["db", "orm", "with", "auth", "roles"].some((f) => flags[f] !== undefined);

  if (!ask || (flagged && !options.preselected?.length)) return fromFlags;

  let picked = [...(options.preselected ?? [])];

  if (picked.length === 0) {
    if (options.gate) {
      const now = await prompts.confirm({
        message: "Add a database, auth, Redis, queues, email or Docker now?",
        initialValue: false,
      });

      if (cancelled(now)) return undefined;
      if (!now) return fromFlags;
    }

    const choices = [
      ...(installed.database
        ? []
        : [{ value: "database", label: "Database", hint: "PostgreSQL or MongoDB, with an ORM" }]),
      ...(installed.auth
        ? []
        : [{ value: "auth", label: "Authentication", hint: "sign-up, login, sessions" }]),
      ...EXTRAS.filter((e) => !installed.extras.includes(e.value)),
      {
        value: "docker",
        label: "Docker",
        hint: installed.docker
          ? "regenerate for what's installed"
          : "Dockerfile + docker-compose.yml",
      },
    ];
    const answer = await prompts.multiselect<string>({
      message: "What do you want to set up? (space to select, enter to continue)",
      options: choices,
      required: false,
    });

    if (cancelled(answer)) return undefined;
    picked = answer;
  }

  if (picked.length === 0) return fromFlags;

  let { database, orm } = fromFlags;
  const askDatabase = async (message: string): Promise<boolean> => {
    const db = await prompts.select<Database>({
      message,
      options: [
        { value: "postgres", label: "PostgreSQL" },
        { value: "mongodb", label: "MongoDB" },
      ],
      initialValue: "postgres",
    });

    if (cancelled(db)) return false;
    database = db;
    const choice = await prompts.select<Orm>({
      message: "Which ORM?",
      options: ORMS[db].map((value) => {
        const nestOnly = value === "typegoose" && framework.id !== "nest";

        return {
          value,
          label: ORM_LABELS[value].label,
          hint: nestOnly
            ? "NestJS only: needs decorators"
            : value === "prisma" && db === "mongodb"
              ? "Prisma 6: Prisma 7 can't connect to MongoDB yet"
              : ORM_LABELS[value].hint,
          disabled: nestOnly,
        };
      }),
      initialValue: ORMS[db][0] as Orm,
    });

    if (cancelled(choice)) return false;
    orm = choice;

    return true;
  };

  if (picked.includes("database") && !database && !(await askDatabase("Which database?"))) {
    return undefined;
  }

  let auth = fromFlags.auth;

  if (picked.includes("auth") && !auth) {
    const answer = await prompts.select<AuthKind>({
      message: "Which authentication?",
      options: [
        {
          value: "jwt",
          label: "Custom JWT",
          hint: "tokens in HttpOnly cookies, refresh tokens rotated in the database",
        },
        {
          value: "better-auth",
          label: "Better Auth",
          hint: "email sign-in, database sessions, admin roles; needs a database",
        },
      ],
      initialValue: "jwt",
    });

    if (cancelled(answer)) return undefined;
    auth = answer;

    if (auth === "better-auth" && !database) {
      const asked = await askDatabase("Better Auth keeps accounts in a database. Which database?");

      if (!asked) return undefined;
    }
  }

  let roles = fromFlags.roles;

  if (
    picked.includes("auth") &&
    auth &&
    database &&
    !installed.roles &&
    flags.roles === undefined
  ) {
    const answer = await prompts.select<RolesStore>({
      message: "Where do roles live?",
      options: [
        { value: "code", label: "In code", hint: "a typed ROLES list in src/lib/auth/roles.ts" },
        {
          value: "database",
          label: "In the database",
          hint: "roles with permissions, managed through /admin/roles",
        },
      ],
      initialValue: "code",
    });

    if (cancelled(answer)) return undefined;
    roles = answer;
  }

  let docker = fromFlags.docker;

  if (picked.includes("docker")) {
    const answer = await askDocker(cancelled);

    if (!answer) return undefined;
    docker = answer;
  }

  const extras = [
    ...new Set([...fromFlags.extras, ...picked.filter((p) => EXTRAS.some((e) => e.value === p))]),
  ] as Extra[];

  return { database, orm, extras, auth, roles: auth ? (roles ?? "code") : undefined, docker };
}

// The Docker questions; each follow-up only when it applies. Undefined when cancelled.
async function askDocker(
  cancelled: (value: unknown) => value is symbol,
): Promise<DockerChoice | undefined> {
  const dockerfileWanted = await prompts.confirm({
    message: "Add a Dockerfile (a dev stage for docker-compose, a lean production stage)?",
    initialValue: true,
  });

  if (cancelled(dockerfileWanted)) return undefined;
  const compose = await prompts.confirm({
    message: "Add docker-compose.yml for the database and services?",
    initialValue: true,
  });

  if (cancelled(compose)) return undefined;
  if (!compose || !dockerfileWanted) return { dockerfile: dockerfileWanted, compose, app: false };
  const app = await prompts.confirm({
    message: "Run the app in docker-compose.yml too, reloading on save?",
    initialValue: true,
  });

  if (cancelled(app)) return undefined;

  return { dockerfile: dockerfileWanted, compose, app };
}
