import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, DocLink, H2, Table } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        Background work — emails, webhooks, exports, fan-out — belongs on a queue, not in the
        request that triggered it. Run <C>sabit setup queues</C> and sabit wires up exactly{" "}
        <strong>one</strong> message broker for your project.
      </p>
      <Code lang="sh">{`npx sabit setup queues
# ? Which message broker?  (pick one)
#   ❯ RabbitMQ
#     Kafka
#     Redis (Streams / BullMQ)
#     Amazon SQS
#     NATS`}</Code>

      <Callout>
        You pick a <strong>single</strong> provider. A repo that installs RabbitMQ <em>and</em>{" "}
        Kafka <em>and</em> Redis ends up with three brokers, three sets of ops, and glue code to
        keep them in sync — so sabit deliberately sets up one and makes switching a re-run, not a
        merge.
      </Callout>

      <H2>Providers</H2>
      <Table
        head={["Provider", "Good fit for"]}
        rows={[
          ["RabbitMQ", "classic task queues, routing, per-message ack"],
          ["Kafka", "high-throughput event streams, replay, many consumers"],
          ["Redis (Streams / BullMQ)", "lightweight jobs when you already run Redis"],
          ["Amazon SQS", "managed queue on AWS, no broker to operate"],
          ["NATS", "low-latency pub/sub and lightweight streaming"],
        ]}
      />

      <H2>What it adds</H2>
      <p>
        The client and connection live in <C>src/lib/</C> as a single file named after the provider
        — the same place your database and other clients live:
      </p>
      <Code
        title="src/lib/queue.ts"
        lang="ts"
      >{`import { queue } from "./queue.ts"; // generated for the provider you chose

// Publish from anywhere (a route handler, a cron, a startup hook):
export async function enqueueWelcomeEmail(userId: string) {
  await queue.publish("emails", { type: "welcome", userId });
}`}</Code>

      <H2>Use it from a route</H2>
      <Code
        title="src/routes/users/api.ts"
        lang="ts"
      >{`import { CreatedResponse } from "@sabit/router";
import { enqueueWelcomeEmail } from "../../lib/queue.ts";

export const POST = async ({ body }) => {
  const user = await createUser(body);
  await enqueueWelcomeEmail(user.id); // returns immediately; work runs off-request
  return new CreatedResponse(user);
};`}</Code>

      <Callout type="warning">
        Consumers (workers) run as their own process, not inside the HTTP server. Message consumers
        are planned to get a dedicated folder that works like <C>routes/</C> — one folder per topic
        or queue.
      </Callout>

      <p>
        Need a database for the jobs' data too? See <DocLink to="cli">sabit setup database</DocLink>
        .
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
