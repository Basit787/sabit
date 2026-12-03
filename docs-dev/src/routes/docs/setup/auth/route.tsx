import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, DocLink, Ext, H2, H3, Table } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        <DocLink to="auth-secured-routes">Secured routes</DocLink> decide <em>who</em> may call an
        endpoint. This page is about the other half: <em>proving who the caller is</em>. Run{" "}
        <C>sabit setup auth</C> and pick one of two strategies — both give you the same routes, so
        the rest of your app doesn't care which you chose.
      </p>
      <Code lang="sh">{`npx sabit setup auth            # choose JWT or Better Auth interactively
npx sabit setup auth --auth jwt
npx sabit setup auth --auth better-auth`}</Code>

      <H2>What you get, either way</H2>
      <p>
        Both strategies keep their code in <C>src/lib/auth/</C> and expose the same endpoints:
      </p>
      <Table
        head={["Route", "Body", "What it does"]}
        rows={[
          [<C key="a">POST /auth/register</C>, "name, email, password", "create an account"],
          [<C key="b">POST /auth/login</C>, "email, password", "start a session / issue tokens"],
          [<C key="c">POST /auth/logout</C>, "—", "end the session"],
          [<C key="d">GET /auth/me</C>, "—", "the signed-in user"],
        ]}
      />
      <ul>
        <li>
          On the first start in development they create an <C>admin@example.com</C> /{" "}
          <C>12345678</C> admin. Change its email and password after signing in — it isn't created
          again while an admin exists. With Prisma the seed is <C>prisma/seed.mjs</C>, run by{" "}
          <C>npm run db:seed</C> and by <C>sabit dev</C> after each migration.
        </li>
        <li>
          The access list resolves the caller through <C>src/lib/auth/index.ts</C>'s{" "}
          <C>currentUser</C>, so your <C>src/middleware.ts</C> rules (<C>true</C> / <C>"admin"</C>)
          work unchanged.
        </li>
        <li>
          <C>/users</C> becomes admin-only account management.
        </li>
      </ul>

      <H2>Option 1 — Custom JWT</H2>
      <p>
        <C>--auth jwt</C> writes plain, readable code you own, with no auth library to learn. Both
        tokens carry only the user's id (<C>{"{ sub: userId }"}</C>); every request loads the account
        by that id, so a changed role or a deleted account applies at once.
      </p>
      <Table
        head={["You get", "Notes"]}
        rows={[
          ["Access token", "15 minutes, signed with ACCESS_TOKEN_SECRET"],
          ["Refresh token", "7 days, signed with REFRESH_TOKEN_SECRET; rotated on every use"],
          ["HttpOnly cookies", "accessToken and refreshToken; page scripts can't read them"],
          [<C key="a">POST /auth/refresh</C>, "trades a refresh token for a new pair"],
          ["Reuse detection", "a spent refresh token used again ends every session of the account"],
          ["Passwords", "salted scrypt from node:crypto, no native dependency"],
          ["Your own code", "everything lives in src/lib/auth/, helpers in src/lib/auth/lib/"],
        ]}
      />
      <Code lang="sh">{`# log in, then call a protected route with the access token
curl -X POST localhost:3000/auth/login -H 'content-type: application/json' \\
  -d '{"email":"admin@example.com","password":"12345678"}'

curl localhost:3000/auth/me -H 'authorization: Bearer <accessToken>'`}</Code>
      <Callout>
        Choose Custom JWT when you want full control and no database requirement for auth itself, or
        you're integrating with an existing user table.
      </Callout>

      <H2>Option 2 — Better Auth</H2>
      <p>
        <C>--auth better-auth</C> wires <Ext href="https://better-auth.com/docs">Better Auth</Ext>{" "}
        behind the same routes. It keeps sessions in your <strong>database</strong> (so it needs one
        — run <DocLink to="cli">sabit setup database</DocLink> first) and also answers{" "}
        <C>Authorization: Bearer &lt;token&gt;</C> for API clients.
      </p>
      <Table
        head={["You get", "Notes"]}
        rows={[
          ["Database-backed sessions", "sessions and users live in your DB"],
          ["Bearer tokens for APIs", "the same routes serve browser and API clients"],
          ["A maintained library", "social providers, 2FA and more via Better Auth plugins"],
          ["Needs a database", "set one up first with sabit setup database"],
        ]}
      />
      <Callout>
        Choose Better Auth when you want a batteries-included, maintained auth layer — sessions,
        social login and extras — and you already have (or want) a database.
      </Callout>

      <H2>Which should I pick?</H2>
      <Table
        head={["If you…", "Pick"]}
        rows={[
          ["want zero auth dependencies and full control", <C key="a">--auth jwt</C>],
          ["are fine without a database just for auth", <C key="b">--auth jwt</C>],
          ["want sessions, social login and 2FA out of the box", <C key="c">--auth better-auth</C>],
          ["already run a database", <C key="d">--auth better-auth</C>],
        ]}
      />

      <H2>Roles: in code or in the database</H2>
      <p>
        With a database, setup also asks <strong>Where do roles live?</strong> (or pass{" "}
        <C>--roles code</C> / <C>--roles database</C>):
      </p>
      <Table
        head={["Choice", "You get"]}
        rows={[
          [
            "In code (default)",
            "a typed ROLES list in src/lib/auth/roles.ts; the access list only accepts those names",
          ],
          [
            "In the database",
            "roles with permissions (products:delete), managed through /admin/roles without a deploy",
          ],
        ]}
      />
      <p>
        Details: <DocLink to="middleware">Middleware &amp; roles</DocLink>.
      </p>

      <H3>Then protect your routes</H3>
      <p>
        With either strategy in place, securing an endpoint is still one line in{" "}
        <C>src/middleware.ts</C> — see{" "}
        <DocLink to="auth-secured-routes">Auth &amp; secured routes</DocLink>.
      </p>
    </>
  );
}

export const Route = createFileRoute("/docs/setup/auth")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="setup/auth">
      <Content />
    </DocPage>
  );
}
