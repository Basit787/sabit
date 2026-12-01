import { ChevronRight, House } from "lucide-react";
import { type ReactNode, useEffect } from "react";

import { RouteLink } from "@/components/doc";
import { DocsPager } from "@/components/docs-pager";
import { Toc } from "@/components/toc";
import { findNavItem, findSection } from "@/config/nav";
import { site } from "@/config/site";

// Shared frame for a docs page: the title/subtitle header (from nav config),
// the page body, prev/next paging, and the "On this page" TOC.
export function DocPage({ slug, children }: { slug: string; children: ReactNode }) {
  const meta = findNavItem(slug);
  const section = findSection(slug);

  useEffect(() => {
    document.title = meta ? `${meta.title} · ${site.name}` : `${site.name} docs`;
  }, [meta]);

  return (
    <div className="flex gap-10">
      <article id="doc-article" className="prose min-w-0 flex-1">
        {meta ? (
          <nav className="mb-5 flex items-center gap-1.5 text-sm text-muted-foreground not-prose">
            <RouteLink to="/" className="transition-colors hover:text-foreground">
              <House className="size-4" />
            </RouteLink>
            {section ? (
              <>
                <ChevronRight className="size-3.5" />
                <span>{section.title}</span>
              </>
            ) : null}
            <ChevronRight className="size-3.5" />
            <span className="text-foreground">{meta.title}</span>
          </nav>
        ) : null}
        {meta ? (
          <header className="mb-10 not-prose border-b border-border pb-6">
            {section ? (
              <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-primary">
                {section.title}
              </p>
            ) : null}
            <h1 className="text-4xl font-bold tracking-tight text-foreground">{meta.title}</h1>
            <p className="mt-3 text-base leading-relaxed text-muted-foreground">
              {meta.description}
            </p>
          </header>
        ) : null}
        {children}
        <DocsPager slug={slug} />
      </article>

      <aside className="hidden w-56 shrink-0 xl:block">
        <Toc contentKey={slug} />
      </aside>
    </div>
  );
}
