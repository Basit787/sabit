import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { Info, Lightbulb, OctagonAlert, Pencil, TriangleAlert } from "lucide-react";
import type { ComponentProps, ComponentPropsWithoutRef, ReactNode } from "react";

import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockLine,
  CodeBlockTitle,
} from "@/components/ui/code-block";
import { useHighlightedCode } from "@/hooks/use-highlighted-code";

// Matches rehype-slug closely enough for headings that are plain text.
function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

// Headings carry an id so the "On this page" TOC and #anchors work.
export function H2({ children }: { children: string }) {
  return <h2 id={slugify(children)}>{children}</h2>;
}

export function H3({ children }: { children: string }) {
  return <h3 id={slugify(children)}>{children}</h3>;
}

// A fenced code block with optional filename header and a copy button.
export function Code({
  title,
  lang = "text",
  children,
}: {
  title?: string;
  lang?: string;
  children: string;
}) {
  const code = children.replace(/\n$/, "");
  const lines = useHighlightedCode(code, lang);

  return (
    <CodeBlock className="my-5">
      {title ? (
        <CodeBlockHeader>
          <CodeBlockTitle>{title}</CodeBlockTitle>
          <CodeBlockActions>
            <CodeBlockCopyButton value={code} />
          </CodeBlockActions>
        </CodeBlockHeader>
      ) : (
        <CodeBlockActions>
          <CodeBlockCopyButton value={code} />
        </CodeBlockActions>
      )}
      <CodeBlockContent>
        {lines.map((line, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: lines are positional and stable
          <CodeBlockLine key={index}>{line}</CodeBlockLine>
        ))}
      </CodeBlockContent>
    </CodeBlock>
  );
}

type CalloutType = "note" | "tip" | "info" | "warning" | "danger";

// Docusaurus-style admonitions: a tinted panel with a colored left border and
// an uppercase, icon-led label.
const CALLOUT: Record<
  CalloutType,
  { label: string; icon: typeof Info; accent: string; panel: string }
> = {
  note: {
    label: "Note",
    icon: Pencil,
    accent: "text-slate-500 dark:text-slate-300",
    panel: "border-l-slate-400 bg-slate-500/10 dark:border-l-slate-400",
  },
  tip: {
    label: "Tip",
    icon: Lightbulb,
    accent: "text-emerald-600 dark:text-emerald-400",
    panel: "border-l-emerald-500 bg-emerald-500/10",
  },
  info: {
    label: "Info",
    icon: Info,
    accent: "text-sky-600 dark:text-sky-400",
    panel: "border-l-sky-500 bg-sky-500/10",
  },
  warning: {
    label: "Warning",
    icon: TriangleAlert,
    accent: "text-amber-600 dark:text-amber-400",
    panel: "border-l-amber-500 bg-amber-500/10",
  },
  danger: {
    label: "Danger",
    icon: OctagonAlert,
    accent: "text-red-600 dark:text-red-400",
    panel: "border-l-red-500 bg-red-500/10",
  },
};

export function Callout({
  type = "info",
  title,
  children,
}: {
  type?: CalloutType;
  title?: string;
  children: ReactNode;
}) {
  const { label, icon: Icon, accent, panel } = CALLOUT[type];

  return (
    <div
      className={cn(
        "my-5 rounded-md border border-l-4 border-border p-4 text-sm text-foreground",
        panel,
      )}
    >
      <div className={cn("mb-2 flex items-center gap-2 font-semibold tracking-wide", accent)}>
        <Icon className="size-4 shrink-0" />
        <span className="text-xs uppercase">{title ?? label}</span>
      </div>
      <div className="[&>p]:my-0 [&>p+p]:mt-2">{children}</div>
    </div>
  );
}

// A Link that accepts a runtime path string, cast around the typed router union
// (every doc route is static, so there are no params to supply).
type RouteLinkProps = Omit<ComponentProps<typeof Link>, "to"> & { to: string };

export function RouteLink({ to, ...rest }: RouteLinkProps) {
  const props = { ...rest, to } as unknown as ComponentProps<typeof Link>;

  return <Link {...props} />;
}

// Internal link to another docs page (slug like "adapters/express").
export function DocLink({ to, children }: { to: string; children: ReactNode }) {
  return <RouteLink to={`/docs/${to}`}>{children}</RouteLink>;
}

// External link that opens in a new tab.
export function Ext({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

// A table authored from a header row and body rows; cells may be any node.
export function Table({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  return (
    <table>
      <thead>
        <tr>
          {head.map((cell, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static header cells
            <th key={index}>{cell}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, rowIndex) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static rows
          <tr key={rowIndex}>
            {row.map((cell, cellIndex) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: static cells
              <td key={cellIndex}>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

// Inline code shorthand, styled by the .prose CSS.
export function C({ children }: { children: ReactNode }) {
  return <code>{children}</code>;
}

export type ProseProps = ComponentPropsWithoutRef<"div">;
