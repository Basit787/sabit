import { ArrowLeft, ArrowRight } from "lucide-react";

import { RouteLink } from "@/components/doc";
import { siblingItems } from "@/config/nav";

export function DocsPager({ slug }: { slug: string }) {
  const { prev, next } = siblingItems(slug);

  if (!prev && !next) return null;

  return (
    <div className="mt-12 grid grid-cols-2 gap-4 border-t border-border pt-6">
      <div>
        {prev ? (
          <RouteLink
            to={`/docs/${prev.slug}`}
            className="flex flex-col gap-1 rounded-lg border border-border p-4 transition-colors hover:bg-muted"
          >
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <ArrowLeft className="size-3" /> Previous
            </span>
            <span className="font-medium">{prev.title}</span>
          </RouteLink>
        ) : null}
      </div>
      <div className="text-right">
        {next ? (
          <RouteLink
            to={`/docs/${next.slug}`}
            className="flex flex-col items-end gap-1 rounded-lg border border-border p-4 transition-colors hover:bg-muted"
          >
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              Next <ArrowRight className="size-3" />
            </span>
            <span className="font-medium">{next.title}</span>
          </RouteLink>
        ) : null}
      </div>
    </div>
  );
}
