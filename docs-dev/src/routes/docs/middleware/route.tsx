import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, DocLink, H2, Table } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        Middleware is code that runs before a route's handler. In sabit, it decides who is calling,
        whether they may call this route, and what happens when something throws. This page shows
        how it runs, how users get roles, and how to lock a route down.
      </p>

      <H2>How a request passes through</H2>
      <ol>
        <li>
          <strong>
            <C>src/middleware.ts</C>
          </strong>{" "}
          runs first, for every request. It signs the caller in (<C>ctx.state.user</C>) and checks
          the access list.
        </li>
        <li>
          <strong>
            Folder <C>middleware.ts</C>
          </strong>{" "}
          files run next, outermost folder first. One in <C>src/routes/admin/</C> runs only for{" "}
          <C>/admin/…</C>.
        </li>
        <li>
          <strong>
            <C>schema.ts</C>
          </strong>{" "}
          checks the body. Wrong data answers <C>400</C> with a message per field, before your code
          runs.
        </li>
        <li>
          <strong>The handler</strong> (<C>GET</C>, <C>POST</C>, … in <C>api.ts</C>) runs, wrapped
          in <C>asyncHandler</C>.
        </li>
      </ol>
      <p>
        Middleware works like an onion: code before <C>await next()</C> runs on the way in, code
        after it on the way out. Throw an <C>HttpError</C> or return a value to answer early.
      </p>
      <Code
        title="src/routes/admin/middleware.ts"
        lang="ts"
      >{`import { defineMiddleware } from "@sabit/router";

// Logs how long every /admin request takes.
export default defineMiddleware(async (ctx, next) => {
  const started = Date.now();
  const result = await next();

  console.log(\`\${ctx.method} \${ctx.path} took \${Date.now() - started}ms\`);
  return result;
});`}</Code>

      <H2>The app middleware</H2>
      <p>
        Every new project gets <C>src/middleware.ts</C>. It has two parts: the access list, and the
        function that applies it.
      </p>
      <Code
        title="src/middleware.ts"
        lang="ts"
      >{`const middleware: Middleware = async (ctx, next) => {
  try {
    ctx.state.user = await currentUser(ctx); // who is calling (src/lib/auth/)
    checkAccess(ctx, await accessFor(ctx, access[ctx.route as RoutePattern]));

    return await next();
  } catch (error) {
    if (isHttpError(error)) throw error; // 400, 401, 403, 404 … answer as they are
    console.error(\`\${ctx.method} \${ctx.path} failed:\`, error);
    throw new HttpError(500, "Something went wrong");
  }
};`}</Code>
      <ul>
        <li>
          <C>currentUser</C> reads the <C>access_token</C> cookie or{" "}
          <C>Authorization: Bearer &lt;token&gt;</C>. No token means no user. An invalid or expired
          token answers <C>401</C>.
        </li>
        <li>
          <C>checkAccess</C> compares the user with the route's rule: <C>401</C> without a user,{" "}
          <C>403</C> without the role.
        </li>
        <li>
          <C>accessFor</C> lets rules stored in the database override the list (projects with a
          database, see below).
        </li>
      </ul>

      <H2>Make a route secure</H2>
      <p>
        Change the route's line in the <C>access</C> list. Every route is listed, and the type{" "}
        <C>RoutePattern</C> catches typos.
      </p>
      <Code
        title="src/middleware.ts"
        lang="ts"
      >{`export const access: Partial<Record<RoutePattern, AuthExport>> = {
  "/products": { GET: false, POST: true },               // anyone reads, signed-in users create
  "/products/[id]": { GET: false, DELETE: "admin" },     // only admins delete
  "/reports": ["admin", "manager"],                      // either role, every method
  "/users": "admin",                                     // admins only, every method
};`}</Code>
      <Table
        head={["Value", "Who may call it", "Otherwise"]}
        rows={[
          [<C key="a">false</C>, "anyone (public)", "—"],
          [<C key="b">true</C>, "any signed-in user", <C key="c">401</C>],
          [
            <C key="d">"admin"</C>,
            <span key="e">
              users whose <C>role</C> is <C>admin</C>
            </span>,
            <span key="f">
              <C>401</C> / <C>403</C>
            </span>,
          ],
          [
            <C key="g">["admin", "manager"]</C>,
            "users with either role",
            <span key="h">
              <C>401</C> / <C>403</C>
            </span>,
          ],
          [
            <C key="i">{'{ GET: false, DELETE: "admin" }'}</C>,
            <span key="j">
              per method; <C>HEAD</C> follows <C>GET</C>
            </span>,
            "per method",
          ],
        ]}
      />
      <Callout>
        Deny by default: a route or method missing from the list needs a signed-in user. Only an
        explicit <C>false</C> makes something public, so deleting or mistyping a line can never open
        a route to everyone.
      </Callout>
      <p>
        You can also put the rule in the route file itself with <C>export const auth</C>. It's
        checked after all middleware, before the body is validated:
      </p>
      <Code
        title="src/routes/reports/api.ts"
        lang="ts"
      >{`export const auth = { GET: true, DELETE: "admin" };`}</Code>

      <H2>Assign roles</H2>
      <p>
        A role is a string on the user (<C>ctx.state.user.role</C>). With <C>--auth jwt</C> or{" "}
        <C>--auth better-auth</C>, new accounts get <C>user</C>. On the first start in development,{" "}
        <C>admin@example.com</C> / <C>12345678</C> is created as <C>admin</C>.
      </p>
      <p>An admin changes someone's role through the API:</p>
      <Code lang="sh">{`curl -X PATCH localhost:3000/users/<id> \\
  -H 'authorization: Bearer <admin token>' \\
  -H 'content-type: application/json' -d '{"role":"admin"}'`}</Code>
      <p>
        The allowed roles are the <C>enum</C> in <C>src/routes/users/schema.ts</C>. Add one there (
        <C>["user", "manager", "admin"]</C>) and use it in the access list. Anything else is refused
        with <C>400</C>:
      </p>
      <Code lang="json">{`{ "error": { "status": 400, "message": "Validation failed", "details": { "issues": [
  { "in": "body", "path": ["role"], "message": "Invalid option: expected one of \\"user\\"|\\"admin\\"" }
] } } }`}</Code>
      <p>
        With <C>--auth jwt</C> the role is inside the access token, so a changed role takes effect
        at the next refresh (at most 15 minutes).
      </p>

      <H2>Roles and permissions</H2>
      <p>
        A rule can name a <strong>permission</strong> instead of a role: anything with a colon (
        <C>"products:delete"</C>). Each role has a list of permissions, and signed-in users get
        their role's list in <C>ctx.state.user.permissions</C>.
      </p>
      <Table
        head={["Permission", "Allows"]}
        rows={[
          [<C key="a">products:delete</C>, "that one action"],
          [<C key="b">products:*</C>, "every action on products"],
          [<C key="c">*</C>, "everything (the built-in admin role)"],
        ]}
      />
      <p>
        Generated projects use permissions, not a fixed <C>"admin"</C>: <C>/users</C> needs{" "}
        <C>users:manage</C>, deleting a product needs <C>products:delete</C>, and{" "}
        <C>/admin/roles</C> needs <C>roles:manage</C>. <C>admin</C> (every permission) and{" "}
        <C>user</C> (none) are built in. With a database, create more roles without a deploy:
      </p>
      <Code lang="sh">{`# A role that manages the catalog
curl -X POST localhost:3000/admin/roles -H 'authorization: Bearer <admin token>' \\
  -H 'content-type: application/json' \\
  -d '{"name":"editor","permissions":["products:*","orders:read"]}'

# Give it to someone (unknown roles answer 400)
curl -X PATCH localhost:3000/users/<id> -H 'authorization: Bearer <admin token>' \\
  -H 'content-type: application/json' -d '{"role":"editor"}'`}</Code>
      <ul>
        <li>
          Roles live in <C>src/lib/auth/roles.ts</C>: the built-in ones, and with a database the{" "}
          <C>roles</C> table (cached 30 seconds; a change through <C>/admin/roles</C> applies at
          once). Without a database, edit <C>DEFAULT_ROLES</C> there.
        </li>
        <li>
          <C>admin</C> can't be changed or deleted, so nobody gets locked out.
        </li>
        <li>
          With Better Auth, its own admin endpoints behind <C>/users</C> still require the{" "}
          <C>admin</C> role.
        </li>
      </ul>

      <H2>Change rules without a deploy</H2>
      <p>
        Projects with auth and a database also store rules in an <C>access_rules</C> table. A rule
        there overrides the list for its route and method. Admins manage the rules through{" "}
        <C>/admin/access</C>:
      </p>
      <Code lang="sh">{`# Make DELETE /products admin-only
curl -X PUT localhost:3000/admin/access -H 'authorization: Bearer <admin token>' \\
  -H 'content-type: application/json' \\
  -d '{"route":"/products","method":"DELETE","rule":"admin"}'

# List the stored rules; DELETE /admin/access/<id> removes one (back to src/middleware.ts)
curl localhost:3000/admin/access -H 'authorization: Bearer <admin token>'`}</Code>
      <Table
        head={["rule", "Means"]}
        rows={[
          [<C key="a">public</C>, <C key="b">false</C>],
          [<C key="c">signed-in</C>, <C key="d">true</C>],
          [<C key="e">admin</C>, "that role"],
          [<C key="f">admin,manager</C>, "any of those roles"],
        ]}
      />
      <ul>
        <li>
          <C>method</C> is an HTTP method, or <C>*</C> for every method of the route.
        </li>
        <li>
          Rules are cached for 30 seconds; a change through <C>/admin/access</C> applies at once.
        </li>
        <li>
          The rules of <C>/admin/access</C> itself only come from <C>src/middleware.ts</C>, so
          nobody can lock admins out through the API.
        </li>
      </ul>

      <p>
        Next: sign-in options in{" "}
        <DocLink to="auth-secured-routes">Auth &amp; secured routes</DocLink> and{" "}
        <DocLink to="setup/auth">sabit setup auth</DocLink>.
      </p>
    </>
  );
}

export const Route = createFileRoute("/docs/middleware")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="middleware">
      <Content />
    </DocPage>
  );
}
