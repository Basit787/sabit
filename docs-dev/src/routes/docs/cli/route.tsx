import { createFileRoute } from "@tanstack/react-router";
import { C, Callout, Code, H2, Table } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        The <C>sabit</C> CLI scaffolds resources, runs the dev server, and keeps the generated route
        list in sync. Run commands with <C>npx sabit &lt;command&gt;</C> (or through your package
        manager's scripts).
      </p>

      <H2>Commands</H2>
      <Table
        head={["Command", "What it does"]}
        rows={[
          [<C key="a">npm run dev</C>, "Run with reload; new folders become endpoints"],
          [<C key="b">npx sabit add &lt;name&gt;</C>, "Create a resource (--no-item skips [id])"],
          [<C key="c">npx sabit setup</C>, "Add a database, auth, services or Docker"],
          [<C key="d">npx sabit watch</C>, "Only the folder watching, without a server"],
          [<C key="e">npx sabit routes</C>, "List every endpoint"],
          [<C key="f">npx sabit generate</C>, "Rewrite src/sabit.route.ts"],
          [<C key="g">npm run build</C>, "Compile for production (npm start runs it)"],
        ]}
      />

      <H2>Scaffolding resources</H2>
      <Code lang="sh">{`npx sabit add products`}</Code>
      <p>
        Creates <C>products/api.ts</C>, <C>products/[id]/api.ts</C> and <C>products/schema.ts</C>{" "}
        with working sample data. Pass <C>--no-item</C> to skip the <C>[id]</C> detail route.
      </p>

      <H2>Databases and migrations</H2>
      <p>
        Add a database with <C>npx sabit setup database</C>. After that, <C>npm run dev</C> keeps it
        in step with your schema: change <C>prisma/schema.prisma</C> or <C>src/db/schema.ts</C> and
        sabit writes a migration named after the change (<C>init</C>, <C>create_posts</C>,{" "}
        <C>add_nickname_to_users</C>), then applies it.
      </p>

      <Callout>
        Commit the generated migration files alongside the schema change that produced them.
      </Callout>

      <H2>Growing the project</H2>
      <p>
        Keep the shape flat and add folders only when you need them. Shared connections and clients
        live in <C>src/lib/</C>, one file each:
      </p>
      <Code title="src/lib/" lang="text">{`src/
├── routes/        HTTP endpoints
├── middleware.ts  who may call what
└── lib/           connections and shared code:
    ├── db.ts          your database client
    ├── kafka.ts       Kafka producer/consumer setup
    ├── rabbitmq.ts    RabbitMQ channel
    └── s3.ts          AWS clients`}</Code>
      <p>
        Import them from <C>api.ts</C> files: <C>import {"{ db }"} from "../../lib/db.ts"</C>.
      </p>
    </>
  );
}

export const Route = createFileRoute("/docs/cli")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="cli">
      <Content />
    </DocPage>
  );
}
