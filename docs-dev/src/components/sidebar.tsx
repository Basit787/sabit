import { useLocation } from "@tanstack/react-router";
import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import { useEffect, useState } from "react";

import { RouteLink } from "@/components/doc";
import { type NavSection, nav } from "@/config/nav";

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { pathname } = useLocation();

  return (
    <nav className="flex flex-col gap-1 py-6 pr-2 text-sm">
      {nav.map((section) => (
        <Section
          key={section.title}
          section={section}
          pathname={pathname}
          onNavigate={onNavigate}
        />
      ))}
    </nav>
  );
}

function Section({
  section,
  pathname,
  onNavigate,
}: {
  section: NavSection;
  pathname: string;
  onNavigate?: () => void;
}) {
  const containsActive = section.items.some((item) => pathname === `/docs/${item.slug}`);
  const [open, setOpen] = useState(containsActive);

  // Auto-expand the section the current page lives in.
  useEffect(() => {
    if (containsActive) setOpen(true);
  }, [containsActive]);

  return (
    <div className="mb-1">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={cn(
          "flex w-full items-center justify-between rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors hover:text-foreground",
          containsActive ? "text-primary" : "text-muted-foreground",
        )}
      >
        {section.title}
        <ChevronDown className={cn("size-4 transition-transform", open ? "" : "-rotate-90")} />
      </button>
      {open ? (
        <div className="mt-1 flex flex-col gap-0.5 border-l border-border pl-2">
          {section.items.map((item) => (
            <RouteLink
              key={item.slug}
              to={`/docs/${item.slug}`}
              onClick={onNavigate}
              className="rounded-md px-3 py-1.5 text-[0.9rem] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              activeProps={{
                className: "bg-primary/10 font-medium text-primary",
              }}
            >
              {item.title}
            </RouteLink>
          ))}
        </div>
      ) : null}
    </div>
  );
}
