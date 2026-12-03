import type { PackageManager } from "../project.ts";
import { type Database, databaseName } from "../stack/index.ts";

// Install commands and files for each package manager inside the Dockerfile.
const DOCKER_PM: Record<
  PackageManager,
  { setup: string; files: string; install: string; prod: string }
> = {
  npm: {
    setup: "",
    files: "package.json package-lock.json",
    install: "npm ci",
    prod: "npm ci --omit=dev",
  },
  pnpm: {
    setup: "RUN npm install --global pnpm\n",
    files: "package.json pnpm-lock.yaml pnpm-workspace.yaml*",
    install: "pnpm install --frozen-lockfile",
    prod: "pnpm install --frozen-lockfile --prod",
  },
  yarn: {
    setup: "",
    files: "package.json yarn.lock",
    install: "yarn install --frozen-lockfile",
    prod: "yarn install --frozen-lockfile --production",
  },
  bun: {
    setup: "COPY --from=oven/bun:1-alpine /usr/local/bin/bun /usr/local/bin/bun\n",
    files: "package.json bun.lock",
    install: "bun install --frozen-lockfile",
    prod: "bun install --frozen-lockfile --production",
  },
};

/*
 * `Dockerfile`, multi-stage: `dev` runs the dev server (docker-compose.yml uses
 * it with your source mounted); the last stage, built by default, holds only
 * dist/ and production dependencies.
 */
export function dockerfile(
  pm: PackageManager,
  main: string,
  options: { prismaEngine?: boolean; localRegistry?: boolean } = {},
): string {
  const { setup, files, install, prod } = DOCKER_PM[pm];
  const openssl = options.prismaEngine ? OPENSSL : "";
  const registry = options.localRegistry
    ? "# The registry runs on your machine, which is host.docker.internal from inside Docker.\n" +
      'RUN sed -i -e "s#//localhost#//host.docker.internal#g" -e "s#//127\\.0\\.0\\.1#//host.docker.internal#g" .npmrc\n'
    : "";
  const generate = options.prismaEngine
    ? "# Prisma's client lives in node_modules, so generate it for this image.\nCOPY prisma ./prisma\nRUN npx prisma generate\n"
    : "";

  return `# Dependencies, shared by the stages below.
FROM node:22-alpine AS deps
WORKDIR /app
${openssl}${setup}COPY ${files} .npmrc* ./
${registry}RUN ${install}

# Development: docker-compose.yml runs this stage with your source mounted over
# /app, so the server reloads on save and new route folders get their files.
FROM deps AS dev
ENV HOST=0.0.0.0 PORT=3000
COPY . .
EXPOSE 3000
CMD ["${pm}", "run", "dev"]

# Build: compile TypeScript into dist/.
FROM deps AS build
COPY . .
RUN ${pm} run build

# Production (the default when you run \`docker build .\`): dist/ and production
# dependencies only.
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
${openssl}${setup}COPY ${files} .npmrc* ./
${registry}RUN ${prod}
${generate}COPY --from=build /app/dist ./dist
# Not root: a compromised app can't change the image or install anything.
USER node
EXPOSE 3000
CMD ["node", "${main}"]
`;
}

// Prisma 6's query engine needs OpenSSL, which Alpine doesn't ship.
const OPENSSL = "RUN apk add --no-cache openssl\n";

// `.dockerignore`: keeps local installs, build output and secrets out of the image.
export function dockerignoreFile(): string {
  return `node_modules
dist
.git
.env
.env.*
*.log
`;
}

// Services the compose files can run next to the database.
export type Service = "redis" | "kafka" | "rabbitmq" | "mailpit";

/*
 * What goes in docker-compose.yml: the `app` too (from the Dockerfile's dev stage), the database, the
 * services, and `localRegistry` (the project installs from a registry on this machine).
 */
export interface ComposeServices {
  readonly app: boolean;
  readonly database?: Database | undefined;
  readonly services: readonly Service[];
  readonly localRegistry?: boolean;
  // The app also serves WebSockets on port 3001 (WS_PORT).
  readonly websocket?: boolean;
}

/*
 * A compose service: image, environment, command, `healthcheck` lines, `ports` (published to your machine),
 * a volume, and `env`: how the app reaches it from inside Docker, as `KEY: value`.
 */
interface ServiceSpec {
  readonly image: string;
  readonly environment?: readonly string[];
  readonly command?: string;
  readonly healthcheck?: readonly string[];
  readonly ports?: readonly string[];
  readonly volume?: string;
  readonly env?: string;
}

/*
 * Compose services. MongoDB runs as a one-node replica set (Prisma needs one, and it enables transactions);
 * Kafka is one broker+controller, localhost:9092 from your machine and kafka:19092 from other containers.
 */
function serviceSpecs(db: string): Record<Database | Service, ServiceSpec> {
  const password = "postgres";

  return {
    postgres: {
      image: "postgres:17-alpine",
      environment: [
        "POSTGRES_USER: postgres",
        `POSTGRES_PASSWORD: ${password}`,
        `POSTGRES_DB: ${db}`,
      ],
      healthcheck: ['test: ["CMD-SHELL", "pg_isready -U postgres"]', "interval: 2s", "retries: 30"],
      ports: ['"127.0.0.1:5432:5432"'],
      volume: "postgres-data:/var/lib/postgresql/data",
      env: `DATABASE_URL: postgres://postgres:${password}@postgres:5432/${db}`,
    },
    mongodb: {
      image: "mongo:8",
      command: '["--replSet", "rs0", "--bind_ip_all"]',
      healthcheck: [
        `test: ["CMD", "mongosh", "--quiet", "--eval", "try { rs.status() } catch { rs.initiate({ _id: 'rs0', members: [{ _id: 0, host: 'localhost:27017' }] }) }"]`,
        "interval: 5s",
      ],
      ports: ['"127.0.0.1:27017:27017"'],
      volume: "mongodb-data:/data/db",
      env: `MONGODB_URI: mongodb://mongodb:27017/${db}?directConnection=true`,
    },
    redis: {
      image: "redis:8-alpine",
      ports: ['"127.0.0.1:6379:6379"'],
      volume: "redis-data:/data",
      env: "REDIS_URL: redis://redis:6379",
    },
    kafka: {
      image: "apache/kafka:4.1.0",
      environment: [
        "KAFKA_NODE_ID: 1",
        "KAFKA_PROCESS_ROLES: broker,controller",
        "KAFKA_LISTENERS: PLAINTEXT://:19092,CONTROLLER://:9093,PLAINTEXT_HOST://:9092",
        "KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://kafka:19092,PLAINTEXT_HOST://localhost:9092",
        "KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT,PLAINTEXT_HOST:PLAINTEXT",
        "KAFKA_CONTROLLER_LISTENER_NAMES: CONTROLLER",
        "KAFKA_CONTROLLER_QUORUM_VOTERS: 1@localhost:9093",
        "KAFKA_INTER_BROKER_LISTENER_NAME: PLAINTEXT",
        "KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1",
      ],
      ports: ['"127.0.0.1:9092:9092"'],
      env: "KAFKA_BROKERS: kafka:19092",
    },
    rabbitmq: {
      image: "rabbitmq:4-management-alpine",
      ports: [
        '"127.0.0.1:5672:5672" # AMQP',
        '"127.0.0.1:15672:15672" # management UI, guest / guest',
      ],
      volume: "rabbitmq-data:/var/lib/rabbitmq",
      env: "RABBITMQ_URL: amqp://guest:guest@rabbitmq:5672",
    },
    mailpit: {
      image: "axllent/mailpit",
      ports: [
        '"127.0.0.1:1025:1025" # SMTP',
        '"127.0.0.1:8025:8025" # web UI with every email sent',
      ],
      env: "SMTP_URL: smtp://mailpit:1025",
    },
  };
}

const list = (key: string, items: readonly string[], indent = "    ") =>
  items.length > 0 ? `${indent}${key}:\n${items.map((i) => `${indent}  - ${i}\n`).join("")}` : "";
const map = (key: string, items: readonly string[], indent = "    ") =>
  items.length > 0 ? `${indent}${key}:\n${items.map((i) => `${indent}  ${i}\n`).join("")}` : "";

/*
 * docker-compose.yml: the database and services, ports on 127.0.0.1 only, plus (with `app`) the app from the
 * dev stage with your source mounted (its own node_modules kept), started once the database is healthy so
 * migrations run. With a local registry the build can reach host.docker.internal.
 */
export function composeFile(
  name: string,
  { app, database, services, localRegistry, websocket }: ComposeServices,
): string {
  const specs = serviceSpecs(databaseName(name));
  const chosen = [...(database ? [database] : []), ...services];
  const blocks = chosen.map((service) => {
    const spec = specs[service];

    return (
      `  ${service}:\n    image: ${spec.image}\n` +
      (spec.command ? `    command: ${spec.command}\n` : "") +
      map("healthcheck", spec.healthcheck ?? []) +
      map("environment", spec.environment ?? []) +
      list("ports", spec.ports ?? []) +
      list("volumes", spec.volume ? [spec.volume] : [])
    );
  });

  if (app) {
    blocks.unshift(
      "  app:\n    build:\n      context: .\n      target: dev\n" +
        (localRegistry
          ? list("extra_hosts", ['"host.docker.internal:host-gateway"'], "      ")
          : "") +
        list("ports", [
          '"127.0.0.1:3000:3000"',
          ...(websocket ? ['"127.0.0.1:3001:3001" # WebSocket'] : []),
        ]) +
        list("volumes", [".:/app", "/app/node_modules"]) +
        map(
          "environment",
          chosen.flatMap((s) => specs[s].env ?? []),
        ) +
        (chosen.length > 0
          ? `    depends_on:\n${chosen
              .map(
                (s) =>
                  `      ${s}:\n        condition: ${specs[s].healthcheck ? "service_healthy" : "service_started"}\n`,
              )
              .join("")}`
          : ""),
    );
  }

  const volumes = chosen.flatMap((s) => specs[s].volume?.split(":")[0] ?? []);

  return (
    "# `npm run docker:up` starts everything below, `npm run docker:down` stops it.\n# Data is kept in named volumes.\n" +
    `services:\n${blocks.join("\n")}` +
    (volumes.length > 0 ? `\nvolumes:\n${volumes.map((v) => `  ${v}:\n`).join("")}` : "")
  );
}
