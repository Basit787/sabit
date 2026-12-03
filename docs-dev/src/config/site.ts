// Central site metadata and external links. Update buyMeACoffee with your real
// Buy Me a Coffee username before deploying.
export const site = {
  name: "sabit",
  // The docs site's address, used in sitemap.xml, robots.txt and llms.txt (SITE_URL overrides it).
  url: "https://sabit.dev",
  tagline: "Build a backend API by creating folders.",
  description:
    "A file-based routing engine for Express, Hono, Fastify and NestJS. Each folder is a URL; the api.ts inside it is the code for that URL — and it behaves the same on every framework.",
  github: "https://github.com/Basit787/backend-file-based-routing",
  buyMeACoffee: "https://www.buymeacoffee.com/basit787",
  author: {
    name: "Basit Saleem",
    url: "https://github.com/Basit787",
  },
} as const;
