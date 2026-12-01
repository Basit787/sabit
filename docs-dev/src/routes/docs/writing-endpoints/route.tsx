import { createFileRoute } from "@tanstack/react-router";

import { C, Code, DocLink, H2, Table } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        An <C>api.ts</C> exports one function per HTTP method. Whatever it returns is sent as JSON.
      </p>
      <Code
        title="src/routes/products/[id]/api.ts"
        lang="ts"
      >{`import { CreatedResponse, HttpError, type RouteContext } from "@sabit/router";

type Context = RouteContext<"/products/[id]">;

export const GET = ({ params }: Context) => {
  const product = products.find((p) => p.id === params.id);
  if (!product) throw new HttpError(404, "Product not found");
  return product; // 200 + JSON
};

export const DELETE = ({ params }: Context) => {
  remove(params.id); // returning nothing → 204
};

export const POST = ({ body }: Context) => new CreatedResponse(create(body)); // 201`}</Code>

      <H2>The handler context</H2>
      <p>Each handler receives one argument with everything about the request:</p>
      <Table
        head={["Field", "What it is"]}
        rows={[
          [<C key="a">params</C>, "path params, typed from the folder name ([id] → params.id)"],
          [<C key="b">query</C>, "parsed query string"],
          [<C key="c">body</C>, "the request body, already validated by schema.ts"],
          [<C key="d">headers</C>, "request headers"],
          [<C key="e">method</C>, "the HTTP method"],
          [<C key="f">path</C>, "the matched path"],
          [<C key="g">state</C>, "per-request state; state.user is the signed-in user"],
        ]}
      />
      <p>
        <C>RouteContext&lt;"/products/[id]"&gt;</C> types <C>params</C> from the path literal, so{" "}
        <C>params.id</C> is known to be a string and typos are caught at compile time.
      </p>

      <H2>Returning responses</H2>
      <ul>
        <li>
          <strong>Return a value</strong> → <C>200</C> with that value as JSON.
        </li>
        <li>
          <strong>Return nothing</strong> (<C>undefined</C>) → <C>204 No Content</C>.
        </li>
        <li>
          <strong>
            <C>return new CreatedResponse(body)</C>
          </strong>{" "}
          → <C>201</C>. Also <C>OkResponse</C> (with headers), <C>AcceptedResponse</C> (<C>202</C>),{" "}
          <C>NoContentResponse</C> (<C>204</C>, e.g. clearing cookies) and{" "}
          <C>new HttpResponse(status, body, headers)</C> for any other status, the success-side twin
          of NestJS's exceptions.
        </li>
        <li>
          <strong>
            <C>throw new HttpError(status, message)</C>
          </strong>{" "}
          → an error response. Any other thrown error becomes a safe <C>500</C>.
        </li>
      </ul>

      <H2>Reaching the native request</H2>
      <p>When you need something the context doesn't expose, drop to the framework:</p>
      <Code
        title="src/routes/products/[id]/api.ts"
        lang="ts"
      >{`import { getExpress } from "@sabit/express";

export const GET = (ctx: Context) => {
  const { req, res } = getExpress(ctx);
  // ...use Express directly
};`}</Code>
      <p>
        Each adapter has its own accessor — see the{" "}
        <DocLink to="adapters/express">adapter pages</DocLink>.
      </p>

      <p>
        Next: <DocLink to="validation">validate request bodies</DocLink>.
      </p>
    </>
  );
}

export const Route = createFileRoute("/docs/writing-endpoints")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="writing-endpoints">
      <Content />
    </DocPage>
  );
}
