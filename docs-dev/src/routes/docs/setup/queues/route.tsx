import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, DocLink, H2, H3, Table } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        Background work (emails, webhooks, exports, events for other services) belongs off the
        request that triggered it. <C>sabit setup</C> adds each service you pick with its own folder
        in <C>src/lib/</C>, its <C>.env</C> key, and its container in <C>docker-compose.yml</C>.
      </p>
      <Code lang="sh">{`npx sabit setup                    # pick from a menu
npx sabit setup bullmq kafka       # or name them
npx sabit init my-api --with bullmq,kafka,rabbitmq,mailpit`}</Code>

      <H2>The layout</H2>
      <p>
        Every service follows the same shape: a client or connection, one folder per queue or topic
        (its <C>constant.ts</C>, the code that sends, the code that handles), and an <C>index.ts</C>{" "}
        the server entry imports to start the workers and consumers.
      </p>
      <Code lang="text">{`src/lib/
  redis/client.ts
  bullmq/
    connection.ts        shared Redis connection, logs an outage once
    index.ts             starts every worker (imported by the server entry)
    email/               one folder per queue
      constant.ts        EMAIL_QUEUE.NAME
      job.ts             EmailJob type + processEmailJob (the work)
      queue.ts           emailQueue: routes add jobs
      worker.ts          emailWorker: runs processEmailJob
  kafka/
    client.ts            Kafka client, brokers from KAFKA_BROKERS
    producer.ts          the producer + publish(topic, key, value)
    index.ts             creates topics, connects, starts consumers
    user-events/         one folder per topic
      constant.ts        TOPIC, PARTITIONS, GROUP_ID, UserEvent type
      producer.ts        publishUserEvent(event)
      consumer.ts        reads the topic as GROUP_ID
  rabbitmq/
    connection.ts        one connection + shared channel, reopens after a drop
    index.ts             starts every consumer
    emails/              one folder per queue
      constant.ts        EMAILS_QUEUE.NAME, EmailTask type
      publisher.ts       publishEmail(task)
      consumer.ts        one message at a time, ack or nack
  mail/mailer.ts`}</Code>
      <Callout>
        Clients read their URL from <C>src/lib/config/env.ts</C> (<C>REDIS_URL</C>,{" "}
        <C>KAFKA_BROKERS</C>, <C>RABBITMQ_URL</C>, <C>SMTP_URL</C>). If a broker is down, its{" "}
        <C>index.ts</C> logs that once, with the details, and the API keeps running.
      </Callout>

      <H2>Redis</H2>
      <Code
        title="src/routes/products/[id]/api.ts"
        lang="ts"
      >{`import { redis } from "@/lib/redis/client";

// Cache a product for 60 seconds.
const key = \`product:\${params.id}\`;
const cached = await redis.get(key);
if (cached) return JSON.parse(cached);

const product = await productRepository.findById(params.id);
await redis.set(key, JSON.stringify(product), "EX", 60);
return product;`}</Code>

      <H2>BullMQ jobs</H2>
      <H3>Add a job from a route</H3>
      <Code
        title="src/routes/users/api.ts"
        lang="ts"
      >{`import { emailQueue } from "@/lib/bullmq/email/queue";

export const POST = asyncHandler(async ({ body }) => {
  const user = await userRepository.create(body);

  // Returns at once; the worker sends it (retried 3 times on failure).
  await emailQueue.add("welcome", { to: user.email, subject: "Welcome", text: \`Hi \${user.name}\` });

  // Or later: in 24 hours, never twice for the same user.
  await emailQueue.add(
    "reminder",
    { to: user.email, subject: "Still there?", text: "..." },
    { delay: 24 * 60 * 60 * 1000, jobId: \`reminder:\${user.id}\` },
  );

  return new CreatedResponse(user);
});`}</Code>
      <H3>Add your own queue</H3>
      <p>
        A <C>reports</C> queue that builds a report every night: copy <C>bullmq/email/</C> to{" "}
        <C>bullmq/reports/</C>, then change its four files:
      </p>
      <Code title="src/lib/bullmq/reports/constant.ts" lang="ts">{`export const REPORTS_QUEUE = {
  NAME: "reports",
  NIGHTLY: "nightly-report",
} as const;`}</Code>
      <Code title="src/lib/bullmq/reports/job.ts" lang="ts">{`import type { Job } from "bullmq";

export interface ReportJob {
  day: string;
}

export async function processReportJob(job: Job<ReportJob>): Promise<void> {
  // build and store the report for job.data.day
}`}</Code>
      <Code title="src/lib/bullmq/reports/queue.ts" lang="ts">{`import { Queue } from "bullmq";
import { connection, logQueueError } from "@/lib/bullmq/connection";
import { REPORTS_QUEUE } from "@/lib/bullmq/reports/constant";
import type { ReportJob } from "@/lib/bullmq/reports/job";

export const reportsQueue = new Queue<ReportJob>(REPORTS_QUEUE.NAME, { connection });
reportsQueue.on("error", logQueueError);

// Repeats every night at 02:00; calling it again updates the schedule instead of adding a second one.
export function scheduleNightlyReport() {
  return reportsQueue.upsertJobScheduler(
    REPORTS_QUEUE.NIGHTLY,
    { pattern: "0 2 * * *" },
    { name: REPORTS_QUEUE.NIGHTLY, data: { day: "yesterday" } },
  );
}`}</Code>
      <Code title="src/lib/bullmq/index.ts" lang="ts">{`import "@/lib/bullmq/email/worker";
import "@/lib/bullmq/reports/worker";
import { scheduleNightlyReport } from "@/lib/bullmq/reports/queue";

await scheduleNightlyReport();`}</Code>
      <Callout type="warning">
        Workers run inside the API process, which is fine to start with. When jobs get heavy, run{" "}
        <C>src/lib/bullmq/index.ts</C> as its own process and drop its import from the server entry.
      </Callout>

      <H2>Kafka</H2>
      <p>
        Locally, compose runs one broker at <C>localhost:9092</C> (<C>kafka:19092</C> from other
        containers).
      </p>
      <Table
        head={["Term", "Meaning"]}
        rows={[
          ["topic", "a named stream of messages (user-events)"],
          ["partition", "an ordered slice of a topic; more partitions, more parallel readers"],
          ["key", "picks the partition: messages with the same key stay in order"],
          ["consumer group", "consumers sharing the work; each message once per group"],
          ["offset", "a group's position in a partition, committed after each message"],
        ]}
      />
      <H3>Publish from a route</H3>
      <Code
        title="src/routes/users/api.ts"
        lang="ts"
      >{`import { publishUserEvent } from "@/lib/kafka/user-events/producer";

await publishUserEvent({ type: "user.created", userId: String(user.id) });`}</Code>
      <H3>Add your own topic</H3>
      <p>
        An <C>order-events</C> topic: copy <C>kafka/user-events/</C> to <C>kafka/order-events/</C>:
      </p>
      <Code title="src/lib/kafka/order-events/constant.ts" lang="ts">{`export const ORDER_EVENTS = {
  TOPIC: "order-events",
  PARTITIONS: 6,
  GROUP_ID: "my-api-order-events",
} as const;

export interface OrderEvent {
  type: "order.created" | "order.paid" | "order.shipped";
  orderId: string;
  total: number;
}`}</Code>
      <Code
        title="src/lib/kafka/order-events/producer.ts"
        lang="ts"
      >{`import { publish } from "@/lib/kafka/producer";
import { ORDER_EVENTS, type OrderEvent } from "@/lib/kafka/order-events/constant";

// Keyed by order: every event of one order is read in order.
export function publishOrderEvent(event: OrderEvent) {
  return publish(ORDER_EVENTS.TOPIC, event.orderId, event);
}`}</Code>
      <Code
        title="src/lib/kafka/order-events/consumer.ts"
        lang="ts"
      >{`import { kafka } from "@/lib/kafka/client";
import { ORDER_EVENTS, type OrderEvent } from "@/lib/kafka/order-events/constant";

const consumer = kafka.consumer({ groupId: ORDER_EVENTS.GROUP_ID });

async function handle(event: OrderEvent) {
  if (event.type === "order.paid") {
    // e.g. emailQueue.add("receipt", ...)
  }
}

export async function startOrderEventsConsumer() {
  await consumer.connect();
  await consumer.subscribe({ topics: [ORDER_EVENTS.TOPIC], fromBeginning: false });
  await consumer.run({
    // Throwing retries the message; returning commits its offset.
    eachMessage: async ({ message }) => handle(JSON.parse(message.value?.toString() ?? "{}")),
  });
}

export const stopOrderEventsConsumer = () => consumer.disconnect();`}</Code>
      <p>
        Then register it in <C>kafka/index.ts</C>: add <C>ORDER_EVENTS</C> to <C>TOPICS</C> (so the
        topic is created), call <C>startOrderEventsConsumer()</C> in <C>start()</C>, and{" "}
        <C>stopOrderEventsConsumer()</C> on <C>SIGTERM</C>.
      </p>
      <Callout>
        Two services reading the same topic use different <C>GROUP_ID</C>s and each get every
        message. Several instances of one service share a <C>GROUP_ID</C> and split the partitions.
        Topics are created with <C>replicationFactor: 1</C> for the local broker; use 3 in
        production.
      </Callout>

      <H2>RabbitMQ</H2>
      <p>
        The management UI is at <C>http://localhost:15672</C> (guest / guest).
      </p>
      <H3>Publish from a route</H3>
      <Code
        title="src/routes/users/api.ts"
        lang="ts"
      >{`import { publishEmail } from "@/lib/rabbitmq/emails/publisher";

await publishEmail({ to: user.email, subject: "Welcome", text: \`Hi \${user.name}\` });`}</Code>
      <H3>Add your own queue</H3>
      <p>
        An <C>invoices</C> queue: copy <C>rabbitmq/emails/</C> to <C>rabbitmq/invoices/</C>:
      </p>
      <Code
        title="src/lib/rabbitmq/invoices/constant.ts"
        lang="ts"
      >{`export const INVOICES_QUEUE = {
  NAME: "invoices",
} as const;

export interface InvoiceTask {
  orderId: string;
}`}</Code>
      <Code
        title="src/lib/rabbitmq/invoices/consumer.ts"
        lang="ts"
      >{`import { getChannel } from "@/lib/rabbitmq/connection";
import { INVOICES_QUEUE, type InvoiceTask } from "@/lib/rabbitmq/invoices/constant";

async function handle(task: InvoiceTask) {
  // create the PDF for task.orderId
}

export async function startInvoicesConsumer() {
  const channel = await getChannel();
  await channel.assertQueue(INVOICES_QUEUE.NAME, { durable: true });
  await channel.prefetch(1);
  await channel.consume(INVOICES_QUEUE.NAME, async (message) => {
    if (!message) return;
    try {
      await handle(JSON.parse(message.content.toString()));
      channel.ack(message);
    } catch {
      channel.nack(message, false, false); // not requeued
    }
  });
}`}</Code>
      <p>
        Add <C>await startInvoicesConsumer()</C> to <C>start()</C> in <C>rabbitmq/index.ts</C>.
      </p>
      <H3>Fan out with a topic exchange</H3>
      <p>
        To send one message to several queues, publish to an exchange; each queue bound with a
        matching pattern gets a copy (<C>*</C> is one word, <C>#</C> any number):
      </p>
      <Code lang="ts">{`import { getChannel } from "@/lib/rabbitmq/connection";

const channel = await getChannel();
await channel.assertExchange("events", "topic", { durable: true });
await channel.assertQueue("audit", { durable: true });
await channel.bindQueue("audit", "events", "order.*"); // order.created, order.paid

channel.publish("events", "order.created", Buffer.from(JSON.stringify(order)), {
  persistent: true,
});`}</Code>
      <H3>Keep failed messages: a dead-letter queue</H3>
      <Code lang="ts">{`await channel.assertQueue("invoices.failed", { durable: true });
await channel.assertQueue("invoices", {
  durable: true,
  deadLetterExchange: "",
  deadLetterRoutingKey: "invoices.failed", // nacked messages land here
});`}</Code>
      <Callout type="warning">
        A queue's options can't change once it exists: delete it in the management UI before adding{" "}
        <C>deadLetterExchange</C> to an existing one.
      </Callout>

      <H2>Email</H2>
      <p>
        Locally Mailpit catches every email instead of delivering it; read them at{" "}
        <C>http://localhost:8025</C>. Send from a job, so a slow mail server never holds up a
        request:
      </p>
      <Code title="src/lib/bullmq/email/job.ts" lang="ts">{`import type { Job } from "bullmq";
import { mailer } from "@/lib/mail/mailer";

export async function processEmailJob(job: Job<EmailJob>): Promise<void> {
  await mailer.sendMail({ from: "app@example.com", ...job.data });
}`}</Code>
      <p>
        In production set <C>SMTP_URL</C> to your provider, e.g.{" "}
        <C>smtps://user:pass@smtp.example.com:465</C>.
      </p>

      <p>
        Real-time updates to browsers: <DocLink to="setup/websocket">WebSocket</DocLink>. Running it
        all: <DocLink to="setup/docker">Docker</DocLink> and{" "}
        <DocLink to="setup/deployment">Deploy</DocLink>.
      </p>
    </>
  );
}

export const Route = createFileRoute("/docs/setup/queues")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="setup/queues">
      <Content />
    </DocPage>
  );
}
