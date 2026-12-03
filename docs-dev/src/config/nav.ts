// The sidebar structure. Each item's `slug` maps 1:1 to a file in src/content
// (slug "adapters/express" -> src/content/adapters/express.mdx) and drives the
// page title, the sidebar, and prev/next paging.
export type NavItem = {
  title: string;
  slug: string;
  description: string;
};

export type NavSection = {
  title: string;
  items: NavItem[];
};

export const nav: NavSection[] = [
  {
    title: "Getting started",
    items: [
      {
        title: "Introduction",
        slug: "introduction",
        description: "What file-based routing is, and why sabit works the same on every framework.",
      },
      {
        title: "Quick start",
        slug: "getting-started",
        description: "Create a project with npm create sabit and run it.",
      },
      {
        title: "How it works",
        slug: "how-it-works",
        description: "The path a request takes, from folder on disk to JSON response.",
      },
    ],
  },
  {
    title: "Core concepts",
    items: [
      {
        title: "File-based routing",
        slug: "file-based-routing",
        description: "Folder = URL. The rules that turn src/routes into endpoints.",
      },
      {
        title: "Writing endpoints",
        slug: "writing-endpoints",
        description: "One function per HTTP method in api.ts; whatever you return is JSON.",
      },
      {
        title: "Validating bodies",
        slug: "validation",
        description: "schema.ts checks request bodies with a Mongoose-style schema.",
      },
      {
        title: "Database & models",
        slug: "database",
        description:
          "Change a model, migrate, and use it in routes, following the /products example.",
      },
      {
        title: "Auth & secured routes",
        slug: "auth-secured-routes",
        description: "Role-based access in one line per route with src/middleware.ts.",
      },
      {
        title: "Middleware & roles",
        slug: "middleware",
        description: "How middleware runs, how to assign roles, and how to make a route secure.",
      },
      {
        title: "API docs (/docs)",
        slug: "api-docs",
        description: "Built-in Swagger UI and OpenAPI generated from your routes.",
      },
      {
        title: "CLI commands",
        slug: "cli",
        description: "sabit add, dev, setup, routes, generate and more.",
      },
    ],
  },
  {
    title: "Setup & deployment",
    items: [
      {
        title: "Auth",
        slug: "setup/auth",
        description: "Add real sign-in with sabit setup auth — Custom JWT or Better Auth.",
      },
      {
        title: "Queues & services",
        slug: "setup/queues",
        description:
          "Redis, BullMQ jobs, Kafka topics and consumers, RabbitMQ queues and exchanges, and email.",
      },
      {
        title: "WebSocket",
        slug: "setup/websocket",
        description: "Real-time messages and rooms, signed in with the API's tokens.",
      },
      {
        title: "Docker",
        slug: "setup/docker",
        description:
          "A Dockerfile and docker-compose.yml for your project's database and services.",
      },
      {
        title: "Deploy",
        slug: "setup/deployment",
        description: "Build, set the environment, apply migrations and run in production.",
      },
    ],
  },
  {
    title: "Adapters",
    items: [
      {
        title: "Express",
        slug: "adapters/express",
        description: "File-based routing for Express 5.",
      },
      {
        title: "Hono",
        slug: "adapters/hono",
        description: "File-based routing for Hono 4.",
      },
      {
        title: "Fastify",
        slug: "adapters/fastify",
        description: "File-based routing for Fastify 5.",
      },
      {
        title: "NestJS",
        slug: "adapters/nestjs",
        description: "File-based routing for NestJS 12, as real controllers.",
      },
    ],
  },
  {
    title: "Reference",
    items: [
      {
        title: "Packages",
        slug: "packages",
        description: "Every package in the sabit monorepo and what it does.",
      },
    ],
  },
];

// Flattened, in sidebar order — used for prev/next paging and slug lookup.
export const navItems: NavItem[] = nav.flatMap((section) => section.items);

export function findNavItem(slug: string): NavItem | undefined {
  return navItems.find((item) => item.slug === slug);
}

export function findSection(slug: string): NavSection | undefined {
  return nav.find((section) => section.items.some((item) => item.slug === slug));
}

export function siblingItems(slug: string): {
  prev: NavItem | undefined;
  next: NavItem | undefined;
} {
  const index = navItems.findIndex((item) => item.slug === slug);

  return {
    prev: index > 0 ? navItems[index - 1] : undefined,
    next: index >= 0 && index < navItems.length - 1 ? navItems[index + 1] : undefined,
  };
}
