import { cn } from "cn";
import { useEffect, useState } from "react";

type Heading = { id: string; text: string; level: number };

// Reads h2/h3 (with ids from rehype-slug) out of the rendered article. Re-runs
// whenever `contentKey` changes, i.e. on navigation to another doc page.
export function Toc({ contentKey }: { contentKey: string }) {
  const [headings, setHeadings] = useState<Heading[]>([]);
  const [activeId, setActiveId] = useState<string>("");

  // biome-ignore lint/correctness/useExhaustiveDependencies: contentKey re-runs this on navigation so the TOC rebuilds for the new page
  useEffect(() => {
    const article = document.getElementById("doc-article");

    if (!article) return;
    const nodes = Array.from(article.querySelectorAll<HTMLElement>("h2[id], h3[id]"));

    setHeadings(
      nodes.map((node) => ({
        id: node.id,
        text: node.textContent ?? "",
        level: node.tagName === "H2" ? 2 : 3,
      })),
    );

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveId(entry.target.id);
        }
      },
      { rootMargin: "0px 0px -70% 0px", threshold: 1 },
    );

    for (const node of nodes) observer.observe(node);

    return () => observer.disconnect();
  }, [contentKey]);

  if (headings.length === 0) return null;

  return (
    <div className="sticky top-20 flex flex-col gap-2 text-sm">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        On this page
      </p>
      <ul className="flex flex-col gap-1">
        {headings.map((heading) => (
          <li key={heading.id} className={heading.level === 3 ? "pl-3" : ""}>
            <a
              href={`#${heading.id}`}
              onClick={(event) => {
                event.preventDefault();
                const el = document.getElementById(heading.id);

                if (!el) return;
                el.scrollIntoView({ behavior: "smooth", block: "start" });
                window.history.replaceState(null, "", `#${heading.id}`);
                setActiveId(heading.id);
              }}
              className={cn(
                "inline-block transition-colors",
                heading.id === activeId
                  ? "font-medium text-primary"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {heading.text}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
