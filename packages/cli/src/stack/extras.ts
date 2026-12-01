import type { Extra, StackContext, StackPlan } from "./types.ts";

/*
 * Dependencies, .env lines and client modules per extra service. BullMQ's native msgpackr-extract is
 * skipped: it's an optional speed-up.
 */
export const EXTRA_PLANS: Record<Extra, (plan: StackPlan, context: StackContext) => void> = {
  redis(plan) {
    plan.dependencies.ioredis = "^6.0.0";
    addRedisUrl(plan);
    plan.files.push([
      "src/lib/redis.ts",
      `import { ENV } from "@/lib/config/env";
import { Redis } from "ioredis";

// Connects on first command: await redis.set("key", "value").
export const redis = new Redis(ENV.REDIS_URL ?? "redis://localhost:6379", {
  lazyConnect: true,
});
`,
    ]);
  },

  bullmq(plan) {
    plan.dependencies.bullmq = "^6.7.8";
    plan.dependencies.ioredis = "^6.0.0";
    plan.builds["msgpackr-extract"] = false;
    addRedisUrl(plan);
    plan.entryImports.push("lib/queues/email");
    plan.files.push([
      "src/lib/queues/email.ts",
      `import { Queue, Worker } from "bullmq";
import { Redis } from "ioredis";

import { ENV } from "@/lib/config/env";

// BullMQ workers need maxRetriesPerRequest: null on their Redis connection.
const connection = new Redis(ENV.REDIS_URL ?? "redis://localhost:6379", {
  maxRetriesPerRequest: null,
});

// Add jobs from any route: await emailQueue.add("welcome", { to: "ada@example.com" }).
export const emailQueue = new Queue("email", { connection });

// Processes the jobs in the server process; move it to its own process when they get heavy.
export const emailWorker = new Worker(
  "email",
  async (job) => {
    console.log(\`email job \${job.id}\`, job.data);
  },
  { connection },
);

// Log Redis outages instead of letting them crash the server.
const logError = (error: Error) => console.error(\`email queue: \${error.message || error.name}\`);
emailQueue.on("error", logError);
emailWorker.on("error", logError);
`,
    ]);
  },

  kafka(plan, { name }) {
    plan.dependencies.kafkajs = "^2.2.4";
    plan.env.push("KAFKA_BROKERS=localhost:9092");
    plan.files.push([
      "src/lib/kafka.ts",
      `import { ENV } from "@/lib/config/env";
import { Kafka } from "kafkajs";

export const kafka = new Kafka({
  clientId: "${name}",
  brokers: (ENV.KAFKA_BROKERS ?? "localhost:9092").split(","),
});

// await producer.connect() once, then: await producer.send({ topic: "users", messages: [{ value: "hi" }] }).
export const producer = kafka.producer();
`,
    ]);
  },

  rabbitmq(plan) {
    plan.dependencies.amqplib = "^2.4.0";
    plan.env.push("RABBITMQ_URL=amqp://guest:guest@localhost:5672");
    plan.files.push([
      "src/lib/rabbitmq.ts",
      `import { ENV } from "@/lib/config/env";
import amqp from "amqplib";

// Open one connection per process, then channels from it:
// const channel = await (await connectRabbitMQ()).createChannel().
export const connectRabbitMQ = () =>
  amqp.connect(ENV.RABBITMQ_URL ?? "amqp://guest:guest@localhost:5672");
`,
    ]);
  },

  mailpit(plan) {
    plan.dependencies.nodemailer = "^10.6.0";
    plan.devDependencies["@types/nodemailer"] = "^8.0.2";
    plan.env.push("SMTP_URL=smtp://localhost:1025");
    plan.files.push([
      "src/lib/mailer.ts",
      `import { ENV } from "@/lib/config/env";
import nodemailer from "nodemailer";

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
