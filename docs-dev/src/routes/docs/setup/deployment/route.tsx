import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, DocLink, H2, Table } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        In production you run the built app, not <C>sabit dev</C>: build once, set the environment,
        apply migrations, start. The <C>sabit</C> CLI is a dev tool and refuses to run with{" "}
        <C>NODE_ENV=production</C>.
      </p>

      <H2>1. Build</H2>
      <Code lang="sh">{`npm ci
npm run build      # sabit generate, then tsc (NestJS: nest build) into dist/
npm start          # node dist/index.js (NestJS: dist/main.js)`}</Code>
      <p>
        Or build the image: <C>docker build -t my-api .</C> gives the production stage (see{" "}
        <DocLink to="setup/docker">Docker</DocLink>).
      </p>

      <H2>2. Environment</H2>
      <p>
        <C>src/lib/config/env.ts</C> lists every key the app reads; <C>.env.example</C> has them
        with placeholders. Set them in your host's secret settings, never in the image.
      </p>
      <Table
        head={["Key", "Set it to"]}
        rows={[
          [<C key="a">NODE_ENV</C>, "production (no admin seed, secure cookies)"],
          [<C key="b">PORT</C>, "the port your host gives you (default 3000)"],
          [<C key="c">DATABASE_URL</C>, "your managed PostgreSQL or MongoDB"],
          [<C key="d">ACCESS_TOKEN_SECRET</C>, "Custom JWT: a new random string of 32+ characters"],
          [
            <C key="e">REFRESH_TOKEN_SECRET</C>,
            "Custom JWT: another one, different from the first",
          ],
          [
            <C key="f">BETTER_AUTH_SECRET</C>,
            "Better Auth: a random string; BETTER_AUTH_URL: your API's URL",
          ],
          [<C key="g">REDIS_URL</C>, "managed Redis (also used by BullMQ)"],
          [<C key="h">KAFKA_BROKERS</C>, "comma-separated brokers of your cluster"],
          [<C key="i">RABBITMQ_URL</C>, "amqps://user:pass@host/vhost"],
          [<C key="j">SMTP_URL</C>, "your email provider (Mailpit is for development)"],
        ]}
      />
      <Code lang="sh">{`# a secret
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`}</Code>

      <H2>3. Migrations</H2>
      <p>
        <C>sabit dev</C> migrates on start in development. In production apply the migrations you
        committed before the new version starts:
      </p>
      <Table
        head={["ORM", "Command"]}
        rows={[
          ["Prisma (PostgreSQL)", <C key="a">npx prisma migrate deploy</C>],
          ["Prisma (MongoDB)", <C key="b">npx prisma db push</C>],
          ["Drizzle", <C key="c">npx drizzle-kit migrate</C>],
          ["Kysely", <C key="d">npm run db:migrate</C>],
          ["Mongoose / Typegoose", "nothing to run; indexes are built by the models"],
        ]}
      />
      <Callout>
        The first admin (<C>admin@example.com</C>) is only seeded outside production. Create your
        admin before deploying, or run the seed once against the production database and change its
        password right away.
      </Callout>

      <H2>4. Checklist</H2>
      <ul>
        <li>
          Secrets are new for production, not copied from <C>.env</C>.
        </li>
        <li>
          Workers: BullMQ workers run inside the server by default; with heavy jobs run{" "}
          <C>src/lib/bullmq/index.ts</C> as a separate process. Kafka and RabbitMQ consumers belong
          in their own processes too.
        </li>
        <li>
          Kafka topics exist with a production <C>replicationFactor</C> (3); see{" "}
          <DocLink to="setup/queues">Queues &amp; services</DocLink>.
        </li>
        <li>
          Serve over HTTPS: auth cookies are <C>Secure</C> in production and won't be sent over
          plain HTTP.
        </li>
        <li>
          Check <C>src/middleware.ts</C>: anything not listed needs a signed-in user, and only{" "}
          <C>false</C> is public.
        </li>
      </ul>
    </>
  );
}

export const Route = createFileRoute("/docs/setup/deployment")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="setup/deployment">
      <Content />
    </DocPage>
  );
}
