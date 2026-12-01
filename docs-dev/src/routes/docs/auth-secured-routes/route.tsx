import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, DocLink, Ext, H2, Table } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        Access control in sabit is one file: <C>src/middleware.ts</C>. It lists every route and who
        may call it, and runs before every request. Securing an endpoint is a one-line change.
      </p>

      <H2>One line per route</H2>
      <p>
        sabit adds new routes to the list as public (<C>false</C>). Change the value to protect one:
      </p>
      <Code
        title="src/middleware.ts"
        lang="ts"
      >{`const access: Partial<Record<RoutePattern, AuthExport>> = {
  "/products": { GET: false, POST: true }, // reads public, writes need a signed-in user
  "/products/[id]": { GET: false, PUT: true, DELETE: "admin" }, // deletes need an admin
  "/users": "admin", // a whole route, admins only
};`}</Code>
      <Table
        head={["Value", "Who may call it"]}
        rows={[
          [<C key="a">false</C>, "anyone (public)"],
          [<C key="b">true</C>, "any signed-in user"],
          [
            <C key="c">"admin"</C>,
            <span key="d">
              users with the <C>admin</C> role
            </span>,
          ],
        ]}
      />
      <ul>
        <li>
          Set it per method (<C>{"{ GET: false, POST: true }"}</C>) or for the whole route (
          <C>"admin"</C>).
        </li>
        <li>
          A route or method left out needs a signed-in user: only <C>false</C> makes it public.
        </li>
        <li>
          No user on a protected route → <C>401</C>. Wrong role → <C>403</C>.
        </li>
        <li>Deleting a route folder removes its entry automatically.</li>
      </ul>

      <Callout>
        Because the list is generated and kept in sync, you can see your entire authorization policy
        in one place — and a new route can never be <em>accidentally</em> public without it showing
        up here as <C>false</C>.
      </Callout>

      <H2>Who is calling</H2>
      <p>
        The middleware asks <C>src/lib/auth/index.ts</C> who is making the request through a{" "}
        <C>currentUser</C> function. New projects start with a demo implementation:{" "}
        <C>Authorization: Bearer &lt;ADMIN_TOKEN&gt;</C> is an admin and{" "}
        <C>Bearer &lt;AUTH_TOKEN&gt;</C> is a user.
      </p>
      <Code lang="sh">{`AUTH_TOKEN=secret npm run dev
curl -X POST localhost:3000/products -H 'authorization: Bearer secret' \\
  -H 'content-type: application/json' -d '{"name":"Pen"}'`}</Code>

      <H2>Real sign-in: sabit setup auth</H2>
      <p>
        When you're ready for real authentication, pick one. Both keep their code in{" "}
        <C>src/lib/auth/</C> and expose the same routes — <C>POST /auth/register</C>,{" "}
        <C>/auth/login</C>, <C>/auth/logout</C> and <C>GET /auth/me</C> — so the rest of your app
        doesn't change.
      </p>
      <Table
        head={["Option", "Flag", "What you get"]}
        rows={[
          [
            "Custom JWT",
            <C key="a">--auth jwt</C>,
            "your own code; cookies, plus /auth/refresh with token rotation",
          ],
          [
            "Better Auth",
            <C key="b">--auth better-auth</C>,
            <span key="c">
              <Ext href="https://better-auth.com/docs">Better Auth</Ext> behind each route; needs a
              database
            </span>,
          ],
        ]}
      />
      <p>
        <C>register</C> takes <C>name</C>, <C>email</C> and <C>password</C>; <C>login</C> takes{" "}
        <C>email</C> and <C>password</C>. On the first start in development they create an{" "}
        <C>admin@example.com</C> / <C>12345678</C> admin — change its email and password after
        signing in. <C>/users</C> becomes admin-only account management with either option.
      </p>

      <p>
        Next: the built-in <DocLink to="api-docs">API docs</DocLink>.
      </p>
    </>
  );
}

export const Route = createFileRoute("/docs/auth-secured-routes")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="auth-secured-routes">
      <Content />
    </DocPage>
  );
}
