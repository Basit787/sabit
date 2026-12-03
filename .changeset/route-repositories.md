---
"sabit": minor
---

Model repositories move from `src/lib/db/<name>.repository.pattern.ts` to the route that uses them: `src/routes/<route>/<name>.repository.ts`. `sabit dev` fills any new empty `*-repository.ts`.

`sabit dev` migrates and generates the database client once when it starts, no longer on every schema save, so editing the schema doesn't create a migration per save.

Roles are one typed list again: `ROLES` in `src/lib/auth/roles.ts` (`admin`, `manager`, `user`). The access list in `src/middleware.ts` is typed with it (`{ POST: "manager", DELETE: "admin" }`), `PATCH /users/:id` takes only those roles, and `/admin/access` refuses unknown ones. Permissions (`"products:delete"`) and `/admin/roles` with its database table are removed.

Repositories are now `src/routes/<route>/<name>.repository.ts` (the router skips dotted names), Prisma repositories take the model itself (`createRepository(prisma.accessRule)`), and `sabit dev` fills them with `@/` imports only. New `--roles <code|database>` (asked after picking auth with a database): `database` adds a roles table with permissions, `/admin/roles`, and access rules that accept permissions (`"products:delete"`) as well as roles.

Custom JWT: both tokens carry only `{ sub: userId }`, signed with separate `ACCESS_TOKEN_SECRET` and `REFRESH_TOKEN_SECRET` (15 minutes / 7 days); every request loads the account by `sub`, so role changes and deleted accounts apply at once. Cookies are `accessToken` / `refreshToken`, and the helpers moved from `src/lib/auth/utils/` to `src/lib/auth/lib/`.

sabit's state (what it set up, and a fingerprint of each file it wrote) moves out of the project into `~/.sabit/projects/<id>/state.json` (`SABIT_HOME` moves it); an old `.sabit/state.json` is moved there on the next `sabit setup`.

Kafka and RabbitMQ get a full setup instead of one client file: `src/lib/kafka/` (client, topics, producer, a consumer, start) and `src/lib/rabbitmq/` (connection, queues, publisher, a consumer, start), started with the server and logging once when the broker is down. The refresh-token repository moves to `src/routes/auth/refresh/`.

Services get one folder each with one subfolder per queue or topic: `src/lib/redis/`, `src/lib/bullmq/` (connection, index, `email/` with constant, job, queue, worker), `src/lib/kafka/` (client, producer, index, `user-events/`), `src/lib/rabbitmq/` (connection, index, `emails/`), `src/lib/mail/`. New `sabit setup websocket`: `src/lib/websocket/` with token auth before the handshake (cookie, subprotocol or Authorization; never the URL), origin checks, token re-checks, heartbeat, size and rate limits, rooms, and `broadcast` / `sendToUser` for routes.
