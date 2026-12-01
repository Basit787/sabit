import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, H2, Table } from "@/components/doc";
import { DocPage } from "@/components/doc-page";
import { ProjectGuide } from "@/components/project-guide";

function Content() {
  return (
    <>
      <p>
        <C>@sabit/nest</C> brings file-based routing to <strong>NestJS 12</strong> on{" "}
        <C>@nestjs/platform-express</C>. Each route file becomes a{" "}
        <strong>real Nest controller</strong>, generated at startup with Nest's own decorators.
      </p>
      <Code lang="sh">{`npm install @sabit/router @sabit/nest @nestjs/common @nestjs/core`}</Code>
      <Code title="src/app.module.ts" lang="ts">{`import { Module } from "@nestjs/common";
import { loadRoutes } from "@sabit/router/fs";
import { FileRoutesModule } from "@sabit/nest";

@Module({
  imports: [
    FileRoutesModule.forRoot({
      routes: loadRoutes(new URL("./routes", import.meta.url)), // a promise is fine
      path: "api",
      guards: [AuthGuard],
      providers: [UsersService],
    }),
  ],
})
export class AppModule {}`}</Code>

      <H2>How it fits Nest</H2>
      <p>Routes appear in Nest's route log, and Nest's lifecycle applies as usual.</p>
      <Table
        head={["Nest feature", "File routes"]}
        rows={[
          [
            "Guards",
            <span key="a">
              Global, <C>forRoot({"{ guards }"})</C>, or <C>export const guards = [...]</C> in a
              route file
            </span>,
          ],
          [
            "Interceptors",
            <span key="b">
              Global, <C>forRoot({"{ interceptors }"})</C>, or{" "}
              <C>export const interceptors = [...]</C>
            </span>,
          ],
          [
            "Reflector metadata",
            <span key="c">
              <C>export const metadata = {'{ roles: ["admin"] }'}</C> (applied with{" "}
              <C>SetMetadata</C>)
            </span>,
          ],
          ["Dependency injection", <C key="d">getNest(ctx).resolve(UsersService)</C>],
          [
            "Exception filters",
            "Receive every error except HttpError (including guard rejections)",
          ],
          ["Pipes", "Not applicable (no decorated parameters); use schema validation instead"],
        ]}
      />
      <Code
        title="routes/users/api.ts"
        lang="ts"
      >{`import type { RouteContext } from "@sabit/router";
import { getNest } from "@sabit/nest";
import { UsersService } from "../../lib/users.service.ts";

export const metadata = { roles: ["admin"] };

export function GET(ctx: RouteContext) {
  return getNest(ctx).resolve(UsersService).findAll();
}`}</Code>

      <H2>Trade-off: interceptors can't replace the response body</H2>
      <p>
        sabit writes responses itself (Nest's library-specific <C>@Res()</C> mode). That's required
        for <C>new CreatedResponse(…)</C>, <C>204</C> for <C>undefined</C>, and web <C>Response</C>{" "}
        passthrough. As a result, interceptors run before and after file-route handlers (logging,
        timing, headers) but can't transform the returned value — use sabit middleware to transform
        results.
      </p>

      <Callout type="warning">
        Only <C>@nestjs/platform-express</C> is supported. Fastify-platform apps can use{" "}
        <C>@sabit/fastify</C> directly. <C>getNest(ctx)</C> returns{" "}
        <C>{"{ request, response, moduleRef, resolve }"}</C>.
      </Callout>

      <ProjectGuide framework="nest" />
    </>
  );
}

export const Route = createFileRoute("/docs/adapters/nestjs")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="adapters/nestjs">
      <Content />
    </DocPage>
  );
}
