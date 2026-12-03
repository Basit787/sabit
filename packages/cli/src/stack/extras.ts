import type { Extra, StackContext, StackPlan } from "./types.ts";

/*
 * Dependencies, .env lines and modules per extra service. Each service has its own folder in src/lib/
 * (client or connection, then one folder per queue or topic with constant, publisher and consumer),
 * and an index.ts the server entry imports to start its workers and consumers. BullMQ's native
 * msgpackr-extract is skipped: it's an optional speed-up.
 */
export const EXTRA_PLANS: Record<Extra, (plan: StackPlan, context: StackContext) => void> = {
  redis(plan) {
    plan.dependencies.ioredis = "^6.0.0";
    addRedisUrl(plan);
    plan.files.push([
      "src/lib/redis/client.ts",
      `import { Redis } from "ioredis";

import { ENV } from "@/lib/config/env";

// Connects on first command: await redis.set("key", "value", "EX", 60).
export const redis = new Redis(ENV.REDIS_URL ?? "redis://localhost:6379", {
  lazyConnect: true,
});

// Log Redis outages instead of letting them crash the server.
redis.on("error", (error: Error) => console.error("redis:", error.message || error.name));
`,
    ]);
  },

  bullmq(plan) {
    plan.dependencies.bullmq = "^6.7.8";
    plan.dependencies.ioredis = "^6.0.0";
    plan.builds["msgpackr-extract"] = false;
    addRedisUrl(plan);
    // Starts every worker with the server; routes import the queues.
    plan.entryImports.push("lib/bullmq/index");
    plan.files.push(
      [
        "src/lib/bullmq/connection.ts",
        `import { Redis } from "ioredis";

import { ENV } from "@/lib/config/env";

// The Redis connection every queue and worker shares (BullMQ workers need maxRetriesPerRequest: null).
export const connection = new Redis(ENV.REDIS_URL ?? "redis://localhost:6379", {
  maxRetriesPerRequest: null,
});

/*
 * Logs a Redis outage once, with its details, instead of on every reconnect attempt (and keeps it
 * from crashing the server); logs again only after the connection came back and dropped again.
 */
let down = false;
export function logQueueError(error: Error): void {
  if (down) return;
  down = true;
  const { code, errors } = error as Error & { code?: string; errors?: Error[] };
  console.error("bullmq: Redis is unreachable, retrying in the background", {
    url: ENV.REDIS_URL ?? "redis://localhost:6379",
    name: error.name,
    code,
    message: error.message || undefined,
    causes: errors?.map((cause) => cause.message),
  });
}
connection.on("error", logQueueError);
connection.on("ready", () => {
  if (down) console.log("bullmq: Redis connected");
  down = false;
});
`,
      ],
      [
        "src/lib/bullmq/index.ts",
        `// Imported by the server entry: starts every worker. Add a line for each queue folder.
import "@/lib/bullmq/email/worker";
`,
      ],
      [
        "src/lib/bullmq/email/constant.ts",
        `// The email queue's name, shared by its queue and worker.
export const EMAIL_QUEUE = {
  NAME: "email",
} as const;
`,
      ],
      [
        "src/lib/bullmq/email/job.ts",
        `import type { Job } from "bullmq";

// What an email job carries.
export interface EmailJob {
  to: string;
  subject: string;
  text: string;
}

// Runs one email job in the worker; send the email here. Throwing retries it (see the job's attempts).
export async function processEmailJob(job: Job<EmailJob>): Promise<void> {
  console.log(\`email job \${job.id}: to \${job.data.to}\`, job.data.subject);
}
`,
      ],
      [
        "src/lib/bullmq/email/queue.ts",
        `import { Queue } from "bullmq";

import { connection, logQueueError } from "@/lib/bullmq/connection";
import { EMAIL_QUEUE } from "@/lib/bullmq/email/constant";
import type { EmailJob } from "@/lib/bullmq/email/job";

// Add jobs from any route: await emailQueue.add("welcome", { to, subject, text }).
export const emailQueue = new Queue<EmailJob>(EMAIL_QUEUE.NAME, {
  connection,
  // Failed jobs are retried 3 times, 5s, 10s, 20s apart; finished ones are cleaned up.
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: "exponential", delay: 5000 },
    removeOnComplete: 1000,
    removeOnFail: 5000,
  },
});

emailQueue.on("error", logQueueError);
`,
      ],
      [
        "src/lib/bullmq/email/worker.ts",
        `import { Worker } from "bullmq";

import { connection, logQueueError } from "@/lib/bullmq/connection";
import { EMAIL_QUEUE } from "@/lib/bullmq/email/constant";
import { type EmailJob, processEmailJob } from "@/lib/bullmq/email/job";

// Processes email jobs in the server process; move it to its own process when they get heavy.
export const emailWorker = new Worker<EmailJob>(EMAIL_QUEUE.NAME, processEmailJob, {
  connection,
  concurrency: 5,
});

emailWorker.on("error", logQueueError);
emailWorker.on("failed", (job, error) => console.error(\`email job \${job?.id} failed:\`, error.message));
`,
      ],
    );
  },

  kafka(plan, { name }) {
    plan.dependencies.kafkajs = "^2.2.4";
    plan.env.push("KAFKA_BROKERS=localhost:9092");
    // Creates the topics, connects the producer and starts the consumers with the server.
    plan.entryImports.push("lib/kafka/index");
    plan.files.push(
      [
        "src/lib/kafka/client.ts",
        `import { Kafka, logLevel } from "kafkajs";

import { ENV } from "@/lib/config/env";

/*
 * The Kafka client (brokers from KAFKA_BROKERS, comma-separated); producers, consumers and the admin
 * come from it. Its own logs are off: index.ts reports a broker that can't be reached once.
 */
export const kafka = new Kafka({
  clientId: "${name}",
  brokers: (ENV.KAFKA_BROKERS ?? "localhost:9092").split(","),
  logLevel: logLevel.NOTHING,
});
`,
      ],
      [
        "src/lib/kafka/producer.ts",
        `import { kafka } from "@/lib/kafka/client";

// The one producer of this process; index.ts connects it.
export const producer = kafka.producer();

// Sends one message as JSON. Messages with the same key go to the same partition, so they stay in order.
export async function publish(topic: string, key: string, value: unknown): Promise<void> {
  await producer.send({ topic, messages: [{ key, value: JSON.stringify(value) }] });
}
`,
      ],
      [
        "src/lib/kafka/index.ts",
        `import { ENV } from "@/lib/config/env";
import { kafka } from "@/lib/kafka/client";
import { producer } from "@/lib/kafka/producer";
import { USER_EVENTS } from "@/lib/kafka/user-events/constant";
import { startUserEventsConsumer, stopUserEventsConsumer } from "@/lib/kafka/user-events/consumer";

// Every topic the app uses; add each topic folder's constant here.
const TOPICS = [USER_EVENTS];

/*
 * Creates the topics that don't exist yet. replicationFactor 1 fits the one local broker; use 3 on
 * a cluster.
 */
async function createTopics(): Promise<void> {
  const admin = kafka.admin();
  await admin.connect();

  try {
    await admin.createTopics({
      topics: TOPICS.map(({ TOPIC, PARTITIONS }) => ({
        topic: TOPIC,
        numPartitions: PARTITIONS,
        replicationFactor: 1,
      })),
    });
  } finally {
    await admin.disconnect();
  }
}

/*
 * Imported by the server entry: creates the topics, connects the producer and starts the consumers,
 * without holding up the server. When Kafka can't be reached it logs that once, with the details.
 */
async function start(): Promise<void> {
  await createTopics();
  await producer.connect();
  await startUserEventsConsumer();
}

start().catch((error: Error) => {
  console.error("kafka: cannot connect, so messages are not sent or read", {
    brokers: ENV.KAFKA_BROKERS ?? "localhost:9092",
    name: error.name,
    message: error.message,
  });
});

process.once("SIGTERM", () => {
  void stopUserEventsConsumer();
  void producer.disconnect();
});
`,
      ],
      [
        "src/lib/kafka/user-events/constant.ts",
        `/*
 * The user-events topic: its name, partitions, and the consumer group this app reads it as. Each
 * message is handled once per group; another service reads it with its own group.
 */
export const USER_EVENTS = {
  TOPIC: "user-events",
  PARTITIONS: 3,
  GROUP_ID: "${name}-user-events",
} as const;

// What a user-events message carries.
export interface UserEvent {
  type: "user.created" | "user.updated" | "user.deleted";
  userId: string;
}
`,
      ],
      [
        "src/lib/kafka/user-events/producer.ts",
        `import { publish } from "@/lib/kafka/producer";
import { USER_EVENTS, type UserEvent } from "@/lib/kafka/user-events/constant";

// await publishUserEvent({ type: "user.created", userId: String(user.id) }). Keyed by user, so in order.
export function publishUserEvent(event: UserEvent): Promise<void> {
  return publish(USER_EVENTS.TOPIC, event.userId, event);
}
`,
      ],
      [
        "src/lib/kafka/user-events/consumer.ts",
        `import { kafka } from "@/lib/kafka/client";
import { USER_EVENTS, type UserEvent } from "@/lib/kafka/user-events/constant";

const consumer = kafka.consumer({ groupId: USER_EVENTS.GROUP_ID });

// Handles one event; throwing retries it, returning commits its offset.
async function handle(event: UserEvent): Promise<void> {
  console.log(\`user-events: \${event.type}\`, event.userId);
}

export async function startUserEventsConsumer(): Promise<void> {
  await consumer.connect();
  await consumer.subscribe({ topics: [USER_EVENTS.TOPIC], fromBeginning: false });
  await consumer.run({
    eachMessage: async ({ message }) => {
      await handle(JSON.parse(message.value?.toString() ?? "{}") as UserEvent);
    },
  });
}

// Leaves the group, so its partitions move to the other instances at once.
export const stopUserEventsConsumer = () => consumer.disconnect();
`,
      ],
    );
  },

  rabbitmq(plan) {
    plan.dependencies.amqplib = "^2.4.0";
    plan.env.push("RABBITMQ_URL=amqp://guest:guest@localhost:5672");
    // Starts the consumers with the server.
    plan.entryImports.push("lib/rabbitmq/index");
    plan.files.push(
      [
        "src/lib/rabbitmq/connection.ts",
        `import amqp from "amqplib";

import { ENV } from "@/lib/config/env";

type Connection = Awaited<ReturnType<typeof amqp.connect>>;
type Channel = Awaited<ReturnType<Connection["createChannel"]>>;

let connecting: Promise<Connection> | undefined;
let channel: Promise<Channel> | undefined;

// The process's one connection, opened on first use and again on the next call after it closes.
export function connection(): Promise<Connection> {
  connecting ??= amqp
    .connect(ENV.RABBITMQ_URL ?? "amqp://guest:guest@localhost:5672")
    .then((opened) => {
      // A connection error is followed by "close", which starts over on the next call.
      opened.on("error", () => {});
      opened.on("close", () => {
        connecting = undefined;
        channel = undefined;
      });
      return opened;
    })
    .catch((error: unknown) => {
      connecting = undefined;
      throw error;
    });

  return connecting;
}

// The channel publishers and consumers share.
export function getChannel(): Promise<Channel> {
  channel ??= connection().then((opened) => opened.createChannel());

  return channel;
}
`,
      ],
      [
        "src/lib/rabbitmq/index.ts",
        `import { ENV } from "@/lib/config/env";
import { startEmailsConsumer } from "@/lib/rabbitmq/emails/consumer";

/*
 * Imported by the server entry: starts every consumer (add one line per queue folder), without
 * holding up the server. When RabbitMQ can't be reached it logs that once, with the details.
 */
async function start(): Promise<void> {
  await startEmailsConsumer();
}

start().catch((error: Error) => {
  console.error("rabbitmq: cannot connect, so messages are not sent or read", {
    url: (ENV.RABBITMQ_URL ?? "amqp://guest:guest@localhost:5672").replace(/\\/\\/[^@]*@/, "//***@"),
    name: error.name,
    message: error.message,
  });
});
`,
      ],
      [
        "src/lib/rabbitmq/emails/constant.ts",
        `// The emails queue: its name, shared by its publisher and consumer. Durable: it survives a restart.
export const EMAILS_QUEUE = {
  NAME: "emails",
} as const;

// What an emails message carries.
export interface EmailTask {
  to: string;
  subject: string;
  text: string;
}
`,
      ],
      [
        "src/lib/rabbitmq/emails/publisher.ts",
        `import { getChannel } from "@/lib/rabbitmq/connection";
import { EMAILS_QUEUE, type EmailTask } from "@/lib/rabbitmq/emails/constant";

// await publishEmail({ to, subject, text }). Kept on disk until a consumer handles it.
export async function publishEmail(task: EmailTask): Promise<void> {
  const channel = await getChannel();

  await channel.assertQueue(EMAILS_QUEUE.NAME, { durable: true });
  channel.sendToQueue(EMAILS_QUEUE.NAME, Buffer.from(JSON.stringify(task)), { persistent: true });
}
`,
      ],
      [
        "src/lib/rabbitmq/emails/consumer.ts",
        `import { getChannel } from "@/lib/rabbitmq/connection";
import { EMAILS_QUEUE, type EmailTask } from "@/lib/rabbitmq/emails/constant";

// Handles one task; throwing nacks it.
async function handle(task: EmailTask): Promise<void> {
  console.log(\`emails: to \${task.to}\`, task.subject);
}

// Takes one message at a time: ack when handled, nack (not requeued) when it fails.
export async function startEmailsConsumer(): Promise<void> {
  const channel = await getChannel();

  await channel.assertQueue(EMAILS_QUEUE.NAME, { durable: true });
  await channel.prefetch(1);
  await channel.consume(EMAILS_QUEUE.NAME, async (message) => {
    if (!message) return;

    try {
      await handle(JSON.parse(message.content.toString()) as EmailTask);
      channel.ack(message);
    } catch (error) {
      console.error("emails: a message failed", error);
      channel.nack(message, false, false);
    }
  });
}
`,
      ],
    );
  },

  websocket(plan) {
    plan.dependencies.ws = "^8.18.3";
    plan.devDependencies["@types/ws"] = "^8.18.1";
    plan.env.push("WS_PORT=3001");
    // Starts the WebSocket server with the app.
    plan.entryImports.push("lib/websocket/index");
    plan.files.push(
      [
        "src/lib/websocket/config.ts",
        `import { ENV } from "@/lib/config/env";

// WebSocket settings: where it listens and the limits every connection gets.
export const WS = {
  PORT: Number(ENV.WS_PORT ?? 3001),
  PATH: "/ws",
  // Only signed-in users may connect; set false to allow anyone (rooms still check users).
  REQUIRE_AUTH: true,
  // Largest message accepted; bigger ones close the connection (1009).
  MAX_PAYLOAD: 64 * 1024,
  // A connection that doesn't answer a ping within this time is dropped.
  HEARTBEAT_MS: 30_000,
  // The token is checked again this often; an expired one closes the connection (4001).
  REAUTH_MS: 60_000,
  // Messages one connection may send per 10 seconds before it's closed (4008).
  MAX_MESSAGES_PER_10S: 50,
} as const;

/*
 * Whether a browser on this origin may connect: CORS_ORIGIN (comma-separated), any origin in
 * development. Stops other sites from opening a socket with your users' cookies (CSWSH). Clients
 * that aren't browsers send no Origin and pass.
 */
export function originAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  const allowed = (process.env.CORS_ORIGIN ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (allowed.length === 0) return process.env.NODE_ENV !== "production";
  return allowed.includes(origin);
}
`,
      ],
      [
        "src/lib/websocket/auth.ts",
        `import type { IncomingMessage } from "node:http";
import type { RouteContext } from "@sabit/router";

import { currentUser } from "@/lib/auth";

/*
 * The subprotocol browsers send the token in, since they can't set headers on a WebSocket:
 * new WebSocket(url, ["access_token", token]). The server answers with "access_token".
 */
export const TOKEN_PROTOCOL = "access_token";

export interface SocketUser {
  id: string;
  role?: string;
}

/*
 * The upgrade request's headers for the app's currentUser (src/lib/auth/): the session cookie and
 * Authorization as sent, plus a token from the subprotocol moved into Authorization. Tokens are never
 * read from the URL, which ends up in logs, proxies and browser history.
 */
export function authHeaders(req: IncomingMessage): Headers {
  const headers = new Headers();

  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === "string") headers.set(key, value);
    else if (Array.isArray(value)) headers.set(key, value.join(", "));
  }

  const protocols = (req.headers["sec-websocket-protocol"] ?? "").split(",").map((p) => p.trim());
  const token = protocols.includes(TOKEN_PROTOCOL) ? protocols[protocols.indexOf(TOKEN_PROTOCOL) + 1] : undefined;
  if (token) headers.set("authorization", \`Bearer \${token}\`);

  return headers;
}

// The signed-in user for these headers; undefined when nobody is, throws for a bad or expired token.
export async function userFor(headers: Headers, path: string): Promise<SocketUser | undefined> {
  const ctx = { headers, method: "GET", path, route: path, state: {} } as unknown as RouteContext;

  return (await currentUser(ctx)) as SocketUser | undefined;
}
`,
      ],
      [
        "src/lib/websocket/server.ts",
        `import { createServer, type IncomingMessage, type Server } from "node:http";
import type { Duplex } from "node:stream";
import { type WebSocket, WebSocketServer } from "ws";

import { authHeaders, type SocketUser, TOKEN_PROTOCOL, userFor } from "@/lib/websocket/auth";
import { originAllowed, WS } from "@/lib/websocket/config";

/*
 * The WebSocket engine: security, rooms and events. You write events in events.ts and send from
 * routes with emitToUser / emitToRoom / emitToAll; this file rarely needs changes.
 * Every message, both ways, is JSON: { "event": "chat", "data": { ... } }.
 */

// One connected client, as your event handlers see it.
export interface SocketClient {
  // The signed-in user (undefined only when REQUIRE_AUTH is false).
  readonly user: SocketUser | undefined;
  readonly rooms: ReadonlySet<string>;
  // Sends an event to this client only.
  emit(event: string, data?: unknown): void;
  join(room: string): void;
  leave(room: string): void;
}

type Handler = (client: SocketClient, data: never) => void | Promise<void>;

// An error to show the client: throw new SocketError("Join the room first") in a handler.
export class SocketError extends Error {}

const handlers = new Map<string, Handler>();
const rooms = new Map<string, Set<SocketClient>>();
const everyone = new Set<SocketClient>();
const ROOM = /^[\\w:-]{1,64}$/;

// Handles an event clients send: on<{ room: string }>("join", (client, data) => client.join(data.room)).
export function on<T = unknown>(event: string, handler: (client: SocketClient, data: T) => void | Promise<void>): void {
  handlers.set(event, handler as Handler);
}

// Sends an event to everyone in a room: emitToRoom("orders", "order.created", order).
export function emitToRoom(room: string, event: string, data?: unknown, except?: SocketClient): void {
  for (const client of rooms.get(room) ?? []) if (client !== except) client.emit(event, data);
}

// Sends an event to every connection of one user (each tab and device).
export function emitToUser(userId: string, event: string, data?: unknown): void {
  emitToRoom(\`user:\${userId}\`, event, data);
}

// Sends an event to every connected client.
export function emitToAll(event: string, data?: unknown): void {
  for (const client of everyone) client.emit(event, data);
}

// Wraps a socket in the client your handlers get.
function clientFor(socket: WebSocket, user: SocketUser | undefined): SocketClient {
  const joined = new Set<string>();
  const client: SocketClient = {
    user,
    rooms: joined,
    emit(event, data) {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify({ event, data }));
    },
    join(room) {
      if (!ROOM.test(String(room))) throw new SocketError("Room names are 1-64 letters, digits, - _ or :");
      joined.add(room);
      rooms.set(room, (rooms.get(room) ?? new Set()).add(client));
    },
    leave(room) {
      joined.delete(room);
      rooms.get(room)?.delete(client);
      if (rooms.get(room)?.size === 0) rooms.delete(room);
    },
  };

  return client;
}

/*
 * Runs the handler for one message. A SocketError answers the sender with
 * { "event": "error", "data": { "message": ... } }; any other error is logged and answered with a
 * generic message, so database or internal details never reach clients.
 */
async function dispatch(client: SocketClient, raw: string): Promise<void> {
  let message: { event?: unknown; data?: unknown };

  try {
    message = JSON.parse(raw) as typeof message;
  } catch {
    client.emit("error", { message: \`Send JSON: { "event": "...", "data": ... }\` });
    return;
  }

  const handler = handlers.get(String(message.event));

  if (!handler) {
    client.emit("error", { message: \`Unknown event \${String(message.event)}\` });
    return;
  }

  try {
    await handler(client, (message.data ?? {}) as never);
  } catch (error) {
    if (!(error instanceof SocketError)) console.error(\`websocket: \${String(message.event)} failed:\`, error);
    client.emit("error", {
      event: message.event,
      message: error instanceof SocketError ? error.message : "Something went wrong",
    });
  }
}

const wss = new WebSocketServer({
  noServer: true,
  maxPayload: WS.MAX_PAYLOAD,
  // Answer with the token subprotocol, so browsers that sent one accept the connection.
  handleProtocols: (protocols) => (protocols.has(TOKEN_PROTOCOL) ? TOKEN_PROTOCOL : false),
});

// Refuses an upgrade with a plain HTTP status, before any WebSocket exists.
function reject(socket: Duplex, status: number, reason: string): void {
  socket.write(\`HTTP/1.1 \${status} \${reason}\\r\\nConnection: close\\r\\nContent-Length: 0\\r\\n\\r\\n\`);
  socket.destroy();
}

/*
 * Checks the origin and the token before the handshake, so a client that isn't allowed never gets a
 * socket: 403 for another site's page, 401 for a missing, bad or expired token.
 */
async function upgrade(req: IncomingMessage, socket: Duplex, head: Buffer, only: boolean): Promise<void> {
  if (new URL(req.url ?? "/", "http://localhost").pathname !== WS.PATH) {
    // On the app's own server other upgrades (e.g. dev tools) are left alone.
    if (only) reject(socket, 404, "Not Found");
    return;
  }
  if (!originAllowed(req.headers.origin)) {
    reject(socket, 403, "Forbidden");
    return;
  }

  const headers = authHeaders(req);
  let user: SocketUser | undefined;

  try {
    user = await userFor(headers, WS.PATH);
  } catch {
    reject(socket, 401, "Unauthorized");
    return;
  }
  if (!user && WS.REQUIRE_AUTH) {
    reject(socket, 401, "Unauthorized");
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => connected(ws, headers, user));
}

// One accepted connection: its user room, heartbeat, token re-check and message limit.
function connected(socket: WebSocket, headers: Headers, user: SocketUser | undefined): void {
  const client = clientFor(socket, user);
  let alive = true;
  let messages = 0;

  everyone.add(client);
  if (user) client.join(\`user:\${user.id}\`);

  socket.on("pong", () => {
    alive = true;
  });
  const heartbeat = setInterval(() => {
    if (!alive) {
      socket.terminate();
      return;
    }
    alive = false;
    socket.ping();
  }, WS.HEARTBEAT_MS);

  // An expired token, a signed-out session or a deleted account closes the socket; the client reconnects with a new token.
  const reauth = user
    ? setInterval(() => {
        userFor(headers, WS.PATH)
          .then((current) => {
            if (current?.id !== user.id) socket.close(4001, "Session ended");
          })
          .catch(() => socket.close(4001, "Session expired"));
      }, WS.REAUTH_MS)
    : undefined;
  const window = setInterval(() => {
    messages = 0;
  }, 10_000);

  socket.on("message", (data, isBinary) => {
    if (++messages > WS.MAX_MESSAGES_PER_10S) socket.close(4008, "Too many messages");
    else if (isBinary) socket.close(1003, "Text messages only");
    else void dispatch(client, data.toString());
  });
  // "close" follows every error.
  socket.on("error", () => {});
  socket.on("close", () => {
    clearInterval(heartbeat);
    clearInterval(reauth);
    clearInterval(window);
    for (const room of [...client.rooms]) client.leave(room);
    everyone.delete(client);
  });

  client.emit("welcome", { user: user ? { id: user.id, role: user.role } : null });
}

/*
 * Serves WebSockets on an existing HTTP server, on the API's own port and origin (and TLS):
 * attachWebSocket(server) with the server your framework started.
 */
export function attachWebSocket(server: Server, only = false): void {
  server.on("upgrade", (req, socket, head) => {
    upgrade(req, socket, head, only).catch(() => reject(socket, 500, "Internal Server Error"));
  });
}

// Serves WebSockets on their own port: ws://localhost:<port>/ws.
export function listenWebSocket(port: number): Server {
  const server = createServer((_req, res) => {
    res.writeHead(426, { "content-type": "text/plain" }).end("WebSocket only: connect to /ws");
  });

  attachWebSocket(server, true);
  server.listen(port, process.env.HOST, () => {
    console.log(\`WebSocket is running on ws://localhost:\${port}\${WS.PATH}\`);
  });

  return server;
}
`,
      ],
      [
        "src/lib/websocket/events.ts",
        `import { emitToRoom, on, SocketError } from "@/lib/websocket/server";

/*
 * What clients can send. Each message is JSON: { "event": "join", "data": { "room": "orders" } }.
 * Add an on(...) per event. Throw a SocketError to answer the sender with { "event": "error" }.
 * Send from routes too: emitToUser(user.id, "notice", data), emitToRoom("orders", ...), emitToAll(...).
 */

// { "event": "join", "data": { "room": "orders" } }: start getting a room's events.
on<{ room: string }>("join", (client, { room }) => {
  // user:<id> rooms are joined automatically; admin: rooms are for admins.
  if (String(room).startsWith("user:")) throw new SocketError("You cannot join another user");
  if (String(room).startsWith("admin:") && client.user?.role !== "admin") throw new SocketError("Admins only");

  client.join(room);
  client.emit("joined", { room });
});

// { "event": "leave", "data": { "room": "orders" } }
on<{ room: string }>("leave", (client, { room }) => {
  client.leave(room);
  client.emit("left", { room });
});

// { "event": "chat", "data": { "room": "orders", "text": "hi" } }: to everyone in the room.
on<{ room: string; text: string }>("chat", (client, { room, text }) => {
  if (!client.rooms.has(room)) throw new SocketError("Join the room first");

  emitToRoom(room, "chat", { room, from: client.user?.id, text: String(text).slice(0, 2000) });
});

// { "event": "ping" }: answers "pong", to check the connection.
on("ping", (client) => client.emit("pong"));
`,
      ],
      [
        "src/lib/websocket/index.ts",
        `// Imported by the server entry: loads your events, then serves ws://localhost:3001/ws (WS_PORT).
import "@/lib/websocket/events";

import { WS } from "@/lib/websocket/config";
import { listenWebSocket } from "@/lib/websocket/server";

// To use the API's own port instead, call attachWebSocket(server) in the entry and drop this import.
listenWebSocket(WS.PORT);
`,
      ],
    );
  },

  mailpit(plan) {
    plan.dependencies.nodemailer = "^10.6.0";
    plan.devDependencies["@types/nodemailer"] = "^8.0.2";
    plan.env.push("SMTP_URL=smtp://localhost:1025");
    plan.files.push([
      "src/lib/mail/mailer.ts",
      `import nodemailer from "nodemailer";

import { ENV } from "@/lib/config/env";

// In development Mailpit catches every email; see them at http://localhost:8025.
// await mailer.sendMail({ from: "app@example.com", to: "ada@example.com", subject: "Hi", text: "Hello" }).
export const mailer = nodemailer.createTransport(ENV.SMTP_URL ?? "smtp://localhost:1025");
`,
    ]);
  },
};

function addRedisUrl(plan: StackPlan) {
  const line = "REDIS_URL=redis://localhost:6379";

  if (!plan.env.includes(line)) plan.env.push(line);
}
