import type { Plugin } from "vite";

import { nav } from "./src/config/nav.ts";
import { site } from "./src/config/site.ts";

/*
 * robots.txt, sitemap.xml and llms.txt, built from the sidebar (src/config/nav.ts) so every docs page is
 * listed without keeping a second list. The site's address comes from SITE_URL, else Vercel's
 * production domain, else site.url. Served by `vite dev` too.
 */
export function seoFiles(): Plugin {
  const base = () =>
    (
      process.env.SITE_URL ??
      (process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : site.url)
    ).replace(/\/$/, "");

  const files = (): Record<string, string> => ({
    "robots.txt": robots(base()),
    "sitemap.xml": sitemap(base()),
    "llms.txt": llms(base()),
  });

  return {
    name: "sabit-seo-files",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const content = files()[(req.url ?? "").replace(/^\//, "")];
        if (!content) return next();
        res.setHeader(
          "content-type",
          req.url?.endsWith(".xml") ? "application/xml" : "text/plain; charset=utf-8",
        );
        res.end(content);
      });
    },
    generateBundle() {
      for (const [fileName, source] of Object.entries(files())) {
        this.emitFile({ type: "asset", fileName, source });
      }
    },
  };
}

// Every page: the home page, then each docs page in sidebar order.
function pages(base: string): Array<{ url: string; title: string; description: string }> {
  return [
    { url: `${base}/`, title: site.name, description: site.tagline },
    ...nav.flatMap((section) =>
      section.items.map((item) => ({
        url: `${base}/docs/${item.slug}`,
        title: item.title,
        description: item.description,
      })),
    ),
  ];
}

function robots(base: string): string {
  return `User-agent: *
Allow: /

Sitemap: ${base}/sitemap.xml
`;
}

function sitemap(base: string): string {
  const today = new Date().toISOString().slice(0, 10);
  const urls = pages(base)
    .map(
      (page) =>
        `  <url>\n    <loc>${escapeXml(page.url)}</loc>\n    <lastmod>${today}</lastmod>\n  </url>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`;
}

// The llms.txt format (llmstxt.org): a title, a summary, then links grouped by section.
function llms(base: string): string {
  const sections = nav
    .map(
      (section) =>
        `## ${section.title}\n\n${section.items
          .map((item) => `- [${item.title}](${base}/docs/${item.slug}): ${item.description}`)
          .join("\n")}`,
    )
    .join("\n\n");

  return `# ${site.name}

> ${site.description}

Create a project with \`npm create sabit@latest\`. Each folder in src/routes is a URL, its api.ts exports one function per HTTP method, and schema.ts validates request bodies. The \`sabit\` CLI adds databases, auth, queues, WebSockets and Docker with \`sabit setup\`.

${sections}

## Optional

- [Source code](${site.github}): the sabit monorepo on GitHub
`;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
