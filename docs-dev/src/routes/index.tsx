import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowRight,
  Coffee,
  FileCode,
  FolderTree,
  Layers,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { RouteLink } from "@/components/doc";
import { GithubIcon } from "@/components/icons";
import { Navbar } from "@/components/navbar";
import { Button } from "@/components/ui/button";
import { site } from "@/config/site";

export const Route = createFileRoute("/")({ component: Home });

const features = [
  {
    icon: FolderTree,
    title: "Folder = URL",
    body: "Each folder in src/routes is a URL and the api.ts inside it is the code. Create a folder, get an endpoint. Delete it, the route is gone.",
  },
  {
    icon: ShieldCheck,
    title: "Secured routes in one line",
    body: 'src/middleware.ts lists every route and who may call it: false is public, true needs a user, "admin" needs that role. 401 and 403 are handled for you.',
  },
  {
    icon: Layers,
    title: "Same on every framework",
    body: "Express, Hono, Fastify and NestJS share one routing convention and one handler contract, verified by a shared conformance suite.",
  },
  {
    icon: FileCode,
    title: "Typed from the path",
    body: "Route params are inferred from the folder name; request bodies are typed and validated from an optional schema.ts.",
  },
  {
    icon: Sparkles,
    title: "Swagger built in",
    body: "Open /docs for Swagger UI generated from your routes and schemas — no annotations, no separate spec to maintain.",
  },
  {
    icon: ArrowRight,
    title: "Escape hatches everywhere",
    body: "Every handler can reach the native request/response, and framework-native middleware keeps working.",
  },
];

const frameworks = ["Express 5", "Hono 4", "Fastify 5", "NestJS 12"];

const sample = `src/
├── index.ts          starts the server
├── middleware.ts     who may call what
└── routes/
    ├── api.ts            GET /
    └── products/
        ├── api.ts        GET, POST /products
        ├── schema.ts     checked request bodies
        └── [id]/
            └── api.ts    GET, PUT, DELETE /products/:id`;

function Home() {
  return (
    <div className="min-h-screen bg-background">
      <Navbar />

      <section className="mx-auto max-w-screen-xl px-4 py-20 sm:px-6 sm:py-28">
        <div className="mx-auto max-w-3xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-border bg-muted/50 px-3 py-1 text-xs text-muted-foreground">
            <Sparkles className="size-3" />
            Backend file-based routing
          </span>
          <h1 className="mt-6 text-balance text-4xl font-bold tracking-tight sm:text-6xl">
            Build a backend API by creating folders.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-pretty text-lg text-muted-foreground">
            {site.description}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button
              size="lg"
              nativeButton={false}
              render={
                <RouteLink to="/docs/introduction">
                  Get started
                  <ArrowRight />
                </RouteLink>
              }
            />
            <Button
              size="lg"
              variant="outline"
              nativeButton={false}
              render={
                <a href={site.github} target="_blank" rel="noreferrer">
                  <GithubIcon />
                  GitHub
                </a>
              }
            />
          </div>

          <div className="mx-auto mt-8 w-full max-w-md rounded-lg border border-border bg-muted/40 px-4 py-3 text-left font-mono text-sm">
            <span className="text-muted-foreground select-none">$ </span>
            npm create sabit@latest
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-2">
            {frameworks.map((name) => (
              <span
                key={name}
                className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground"
              >
                {name}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-screen-xl px-4 pb-8 sm:px-6">
        <div className="mx-auto max-w-2xl overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex items-center gap-1.5 border-b border-border px-4 py-3">
            <span className="size-3 rounded-full bg-muted-foreground/30" />
            <span className="size-3 rounded-full bg-muted-foreground/30" />
            <span className="size-3 rounded-full bg-muted-foreground/30" />
            <span className="ml-2 text-xs text-muted-foreground">your project</span>
          </div>
          <pre className="overflow-x-auto px-5 py-4 text-sm leading-relaxed">
            <code>{sample}</code>
          </pre>
        </div>
      </section>

      <section className="mx-auto max-w-screen-xl px-4 py-16 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((feature) => (
            <div
              key={feature.title}
              className="rounded-xl border border-border bg-card p-6 transition-colors hover:bg-muted/40"
            >
              <div className="flex items-center gap-2.5">
                <feature.icon className="size-5 shrink-0 text-foreground" />
                <h3 className="font-semibold">{feature.title}</h3>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">{feature.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-screen-xl px-4 pb-24 sm:px-6">
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-muted/40 px-6 py-12 text-center">
          <h2 className="text-2xl font-semibold tracking-tight">Ready to create some folders?</h2>
          <p className="max-w-xl text-muted-foreground">
            Read the introduction, scaffold a project, and ship an API that behaves the same on
            Express, Hono, Fastify and NestJS.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button
              nativeButton={false}
              render={
                <RouteLink to="/docs/getting-started">
                  Quick start
                  <ArrowRight />
                </RouteLink>
              }
            />
            <Button
              variant="outline"
              nativeButton={false}
              render={
                <a href={site.buyMeACoffee} target="_blank" rel="noreferrer">
                  <Coffee />
                  Buy me a coffee
                </a>
              }
            />
          </div>
        </div>
      </section>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-screen-xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:px-6">
          <p>
            MIT © {new Date().getFullYear()}{" "}
            <a
              href={site.author.url}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-foreground hover:underline"
            >
              {site.author.name}
            </a>
          </p>
          <div className="flex items-center gap-4">
            <a
              href={site.github}
              target="_blank"
              rel="noreferrer"
              className="hover:text-foreground"
            >
              GitHub
            </a>
            <a
              href={site.buyMeACoffee}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:text-foreground"
            >
              <Coffee className="size-3.5" />
              Buy me a coffee
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
