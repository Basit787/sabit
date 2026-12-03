import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, DocLink, H2, Table } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        <C>sabit setup docker</C> (or Docker in the <C>npm create sabit</C> menu) writes the Docker
        files for what your project has: its package manager, database and services. It asks three
        questions:
      </p>
      <Table
        head={["Question", "Adds"]}
        rows={[
          [
            "Add a Dockerfile?",
            "Dockerfile and .dockerignore: a dev stage and a lean production stage",
          ],
          [
            "Add docker-compose.yml?",
            "the database and services (Redis, Kafka, RabbitMQ, Mailpit)",
          ],
          ["Run the app in compose too?", "an app service that reloads on save"],
        ]}
      />
      <Code lang="sh">{`npx sabit setup docker
npm run docker:up     # start everything in docker-compose.yml
npm run docker:down   # stop it (data stays in named volumes)`}</Code>
      <p>
        Run it again after adding a database or a service: the compose file is regenerated with the
        new service. Files you changed are kept and sabit's version goes next to them as{" "}
        <C>&lt;file&gt;.sabit-new</C>.
      </p>

      <H2>The Dockerfile</H2>
      <Table
        head={["Stage", "What it's for"]}
        rows={[
          [<C key="a">deps</C>, "installs dependencies once, shared by the others"],
          [<C key="b">dev</C>, "runs npm run dev; compose mounts your source over it"],
          [<C key="c">build</C>, "compiles TypeScript into dist/"],
          ["last (default)", "dist/ and production dependencies only, runs as the node user"],
        ]}
      />
      <p>
        <C>docker build .</C> builds the production stage. It uses your package manager's lockfile (
        <C>npm ci</C>, <C>pnpm install --frozen-lockfile</C>, ...), and with Prisma it generates the
        client inside the image.
      </p>

      <H2>The compose file</H2>
      <Table
        head={["Service", "From your machine", "From the app container"]}
        rows={[
          ["PostgreSQL", "localhost:5432", "postgres:5432"],
          ["MongoDB", "localhost:27017", "mongodb:27017"],
          ["Redis", "localhost:6379", "redis:6379"],
          ["Kafka", "localhost:9092", "kafka:19092"],
          ["RabbitMQ", "localhost:5672, UI at localhost:15672", "rabbitmq:5672"],
          ["Mailpit", "SMTP localhost:1025, UI at localhost:8025", "mailpit:1025"],
          ["WebSocket (the app)", "ws://localhost:3001/ws", "app:3001"],
        ]}
      />
      <ul>
        <li>
          Ports are published on <C>127.0.0.1</C> only, so nothing is reachable from your network.
        </li>
        <li>
          Your <C>.env</C> points at <C>localhost</C>; the app service gets the in-network URLs
          above instead, and starts once the database is healthy so migrations run.
        </li>
        <li>
          The app service mounts your source and keeps its own <C>node_modules</C>, so saves reload
          the server and new route folders still get their files.
        </li>
      </ul>

      <Callout type="warning">
        The compose file is for development. Never put real secrets in the image: <C>.env</C> is in{" "}
        <C>.dockerignore</C>; pass them at runtime. See{" "}
        <DocLink to="setup/deployment">Deploy</DocLink>.
      </Callout>
    </>
  );
}

export const Route = createFileRoute("/docs/setup/docker")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="setup/docker">
      <Content />
    </DocPage>
  );
}
