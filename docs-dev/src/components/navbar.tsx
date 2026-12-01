import { Link } from "@tanstack/react-router";
import { Coffee, Menu, Moon, Sun } from "lucide-react";

import { RouteLink } from "@/components/doc";
import { GithubIcon } from "@/components/icons";
import { useTheme } from "@/components/theme-provider";
import { Button } from "@/components/ui/button";
import { site } from "@/config/site";

function ThemeToggle() {
  const { theme, toggle } = useTheme();

  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label="Toggle theme">
      {theme === "dark" ? <Sun /> : <Moon />}
    </Button>
  );
}

export function Navbar({ onMenuClick }: { onMenuClick?: () => void }) {
  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-14 max-w-screen-2xl items-center gap-3 px-4 sm:px-6">
        {onMenuClick ? (
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={onMenuClick}
            aria-label="Open menu"
          >
            <Menu />
          </Button>
        ) : null}

        <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="grid size-6 place-items-center rounded-md bg-primary text-xs font-bold text-primary-foreground">
            s
          </span>
          <span className="text-base">{site.name}</span>
        </Link>

        <nav className="ml-4 hidden items-center gap-1 text-sm text-muted-foreground md:flex">
          <RouteLink
            to="/docs/introduction"
            className="rounded-md px-2.5 py-1.5 transition-colors hover:text-foreground"
            activeProps={{ className: "text-foreground" }}
          >
            Docs
          </RouteLink>
          <RouteLink
            to="/docs/adapters/express"
            className="rounded-md px-2.5 py-1.5 transition-colors hover:text-foreground"
          >
            Adapters
          </RouteLink>
        </nav>

        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="outline"
            size="sm"
            nativeButton={false}
            className="hidden sm:inline-flex"
            render={
              <a href={site.buyMeACoffee} target="_blank" rel="noreferrer">
                <Coffee />
                Buy me a coffee
              </a>
            }
          />
          <Button
            variant="ghost"
            size="icon"
            nativeButton={false}
            aria-label="GitHub"
            render={
              <a href={site.github} target="_blank" rel="noreferrer">
                <GithubIcon />
              </a>
            }
          />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
