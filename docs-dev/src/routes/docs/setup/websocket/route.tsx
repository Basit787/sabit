import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, DocLink, H2, H3, Table } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        <C>sabit setup websocket</C> adds a WebSocket server for real-time updates: notifications,
        live dashboards, chat. Connections are signed in with the same tokens as the API, checked
        before the connection opens and again while it stays open.
      </p>
      <Code lang="sh">{`npx sabit setup websocket
npm run dev     # API on :3000, WebSocket on ws://localhost:3001/ws`}</Code>

      <H2>What it adds</H2>
      <Code lang="text">{`src/lib/websocket/
  events.ts      your events: on("chat", (client, data) => ...)   ← you write here
  server.ts      the engine: security, rooms, emitToUser / emitToRoom / emitToAll
  auth.ts        reads the token from the connection, signs it in with src/lib/auth
  config.ts      port, path and limits; which origins may connect
  index.ts       loads events.ts and starts the server (imported by the server entry)`}</Code>
      <p>
        Every message, both ways, is JSON with an <C>event</C> name and its <C>data</C>:
      </p>
      <Code lang="json">{`{ "event": "chat", "data": { "room": "orders", "text": "hi" } }`}</Code>

      <H2>Connect with a token</H2>
      <p>
        The token is never put in the URL: URLs end up in server logs, proxies and browser history.
        Use whichever fits the client:
      </p>
      <Table
        head={["Client", "How it sends the token"]}
        rows={[
          ["Browser on your site", "the accessToken cookie, sent automatically (same site)"],
          [
            "Browser on another origin",
            'the subprotocol: new WebSocket(url, ["access_token", token])',
          ],
          ["Node, mobile, server", "an Authorization: Bearer <token> header"],
        ]}
      />
      <H3>Browser</H3>
      <Code lang="ts">{`// Same site: the HttpOnly cookie from /auth/login is sent with the upgrade.
const socket = new WebSocket("wss://api.example.com/ws");

// Another origin: send the token as a subprotocol (browsers can't set headers on a WebSocket).
const socket = new WebSocket("wss://api.example.com/ws", ["access_token", accessToken]);

socket.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.event === "welcome") socket.send(JSON.stringify({ event: "join", data: { room: "orders" } }));
  if (message.event === "order.created") showOrder(message.data);
};

socket.onclose = (event) => {
  // 4001: the token expired or the session ended. Refresh it, then reconnect.
  if (event.code === 4001) refreshThenReconnect();
};`}</Code>
      <H3>Node</H3>
      <Code lang="ts">{`import WebSocket from "ws";

const socket = new WebSocket("ws://localhost:3001/ws", {
  headers: { authorization: \`Bearer \${accessToken}\` },
});`}</Code>

      <H2>How a connection is secured</H2>
      <Table
        head={["Check", "When", "Result"]}
        rows={[
          [
            "Origin in CORS_ORIGIN",
            "before the handshake",
            "403: other sites can't use your users' cookies",
          ],
          ["Valid token", "before the handshake", "401: no socket is ever opened"],
          ["Token still valid", "every 60 seconds", "close 4001: expired, signed out or deleted"],
          ["Heartbeat", "every 30 seconds", "dead connections are dropped"],
          ["Message size", "each message", "close 1009 over 64 KB"],
          ["Rate limit", "each message", "close 4008 over 50 per 10 seconds"],
          ["Room access", "on join (events.ts)", "user:<id> only that user, admin:* only admins"],
        ]}
      />
      <p>
        <C>REQUIRE_AUTH</C> in <C>config.ts</C> is <C>true</C>: only signed-in users connect. Set it
        to <C>false</C> for public sockets; room checks still apply. In production use <C>wss://</C>{" "}
        and set <C>CORS_ORIGIN</C>: without it, browsers from any origin are refused.
      </p>

      <H2>Handle events</H2>
      <p>
        Add an <C>on(...)</C> per event in <C>events.ts</C>. The handler gets the client and the
        message's data; throw a <C>SocketError</C> to answer the sender with an error.
      </p>
      <Code
        title="src/lib/websocket/events.ts"
        lang="ts"
      >{`import { emitToRoom, on, SocketError } from "@/lib/websocket/server";

// { "event": "join", "data": { "room": "orders" } }
on<{ room: string }>("join", (client, { room }) => {
  if (room.startsWith("admin:") && client.user?.role !== "admin") throw new SocketError("Admins only");
  client.join(room);
  client.emit("joined", { room });
});

// { "event": "typing", "data": { "room": "orders" } }: tell the others in the room.
on<{ room: string }>("typing", (client, { room }) => {
  if (!client.rooms.has(room)) throw new SocketError("Join the room first");
  emitToRoom(room, "typing", { from: client.user?.id }, client); // client: everyone but the sender
});`}</Code>
      <Table
        head={["In a handler", "Does"]}
        rows={[
          [<C key="a">client.user</C>, "the signed-in user: { id, role }"],
          [<C key="b">client.emit(event, data)</C>, "sends to this client only"],
          [<C key="c">client.join(room)</C>, "starts getting the room's events"],
          [<C key="d">client.leave(room)</C>, "stops"],
          [<C key="e">client.rooms</C>, "the rooms it's in"],
          [
            <C key="f">throw new SocketError(msg)</C>,
            'answers { event: "error", data: { message } }',
          ],
        ]}
      />
      <p>
        Built in: <C>join</C>, <C>leave</C>, <C>chat</C> and <C>ping</C>. Every signed-in client is
        in its own <C>user:&lt;id&gt;</C> room automatically, so all of a user's tabs and devices
        get what's sent to them. Errors other than <C>SocketError</C> are logged and answered with
        "Something went wrong", so internal details never reach clients.
      </p>

      <H2>Send from a route</H2>
      <Code
        title="src/routes/orders/api.ts"
        lang="ts"
      >{`import { emitToAll, emitToRoom, emitToUser } from "@/lib/websocket/server";

export const POST = asyncHandler(async ({ body, state }) => {
  const order = await orderRepository.create(body);

  emitToRoom("orders", "order.created", order);                // everyone who joined "orders"
  emitToUser(state.user.id, "notice", { text: "Order placed" }); // every tab of this user
  emitToAll("stats", { orders: await orderRepository.count() }); // everyone connected

  return new CreatedResponse(order);
});`}</Code>

      <H2>Same port as the API</H2>
      <p>
        By default WebSockets get their own port (<C>WS_PORT</C>, 3001). To serve them on the API's
        port, call <C>attachWebSocket</C> with the HTTP server and remove{" "}
        <C>import "./lib/websocket/index"</C> from the entry:
      </p>
      <Table
        head={["Framework", "In the entry"]}
        rows={[
          ["Express", <C key="a">attachWebSocket(app.listen(port))</C>],
          ["Hono", <C key="b">attachWebSocket(serve({"{ fetch: app.fetch, port }"}) as Server)</C>],
          ["Fastify", <C key="c">await app.listen(...); attachWebSocket(app.server)</C>],
          ["NestJS", <C key="d">await app.listen(port); attachWebSocket(app.getHttpServer())</C>],
        ]}
      />
      <Callout>
        Several instances behind a load balancer each hold their own connections, so a{" "}
        <C>emitToRoom</C> only reaches clients on that instance. To reach all of them, publish the
        event through Redis or Kafka and call <C>emitToRoom</C> from each instance's consumer (see{" "}
        <DocLink to="setup/queues">Queues &amp; services</DocLink>).
      </Callout>
    </>
  );
}

export const Route = createFileRoute("/docs/setup/websocket")({
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <DocPage slug="setup/websocket">
      <Content />
    </DocPage>
  );
}
