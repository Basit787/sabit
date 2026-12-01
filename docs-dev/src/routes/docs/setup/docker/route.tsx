import { createFileRoute } from "@tanstack/react-router";

import { C, Callout, Code, DocLink, H2 } from "@/components/doc";
import { DocPage } from "@/components/doc-page";

function Content() {
  return (
    <>
      <p>
        Run <C>sabit setup docker</C> to containerize your API. It adds a multi-stage{" "}
        <C>Dockerfile</C>, a <C>.dockerignore</C>, and a <C>docker-compose.yml</C> wired to your
        project's port and any services you've added.
      </p>
      <Code lang="sh">{`npx sabit setup docker`}</Code>

      <H2>What it adds</H2>
      <p>
        A multi-stage build keeps the final image small: dependencies and the compiled output are
        built in one stage, then copied into a slim runtime image that runs <C>npm start</C>.
      </p>
      <Code title="Dockerfile" lang="dockerfile">{`FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
EXPOSE 3000
CMD ["npm", "start"]`}</Code>
      <p>
        The compose file brings up the API alongside anything you added with{" "}
        <DocLink to="cli">sabit setup database</DocLink> or{" "}
        <DocLink to="setup/queues">sabit setup queues</DocLink>, on one network:
      </p>
      <Code title="docker-compose.yml" lang="yaml">{`services:
  api:
    build: .
    ports:
      - "3000:3000"
    env_file: .env
    depends_on:
      - db
  db:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD: postgres
    volumes:
      - db-data:/var/lib/postgresql/data

volumes:
  db-data:`}</Code>

      <H2>Build and run</H2>
      <Code lang="sh">{`# single container
docker build -t my-api .
docker run -p 3000:3000 --env-file .env my-api

# or the whole stack (api + database + queue)
docker compose up --build`}</Code>

      <Callout>
        <C>sabit setup docker</C> tailors these files to the framework and services in your project,
        so the exact contents may differ from the examples above.
      </Callout>

      <Callout type="warning">
        Keep real secrets out of the image. Pass them at runtime with <C>--env-file</C> or compose's{" "}
        <C>env_file</C>, and never commit a populated <C>.env</C>.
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
