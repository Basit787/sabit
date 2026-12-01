import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { compileRoutes } from "@sabit/router";
import { scanRoutes } from "@sabit/router/fs";

import { SCHEMA_MARKER, schemaEntry } from "./templates/index.ts";

// The patterns each schema.ts covered at the last sync in this process, by its full path.
const coveredBefore = new Map<string, Set<string>>();

/*
 * Keeps every schema.ts made with defineSchemas (it has SCHEMA_MARKER) in step with the routes it
 * covers: an endpoint missing from it is added with a starter schema per method, and the entry of
 * an endpoint deleted since the last sync is removed. An entry that never matched a route (a typo)
 * is kept, so its schema isn't lost; the router reports it. A schema.ts with one defineSchema is left
 * alone. Returns the schema.ts files it changed, relative to `routesDir`.
 */
export async function listRoutesInSchemas(
  routesDir: string,
  quote: "double" | "single" = "double",
): Promise<string[]> {
  let compiled: ReturnType<typeof compileRoutes>;
  let schemas: readonly string[];

  try {
    const scanned = await scanRoutes(routesDir);

    compiled = compileRoutes(scanned);
    schemas = scanned.schemas;
  } catch {
    return []; // route problems are reported by the route tree
  }

  const changed: string[] = [];

  for (const schemaFile of schemas) {
    const path = join(routesDir, schemaFile);
    const source = await readFile(path, "utf8").catch(() => "");

    if (!source.includes(SCHEMA_MARKER)) continue;

    const covered = compiled.filter((route) => route.schema === schemaFile);
    const now = new Set(covered.map((route) => route.pattern));
    const before = coveredBefore.get(path) ?? new Set();

    coveredBefore.set(path, now);
    let next = removeEntries(source, (pattern) => before.has(pattern) && !now.has(pattern));

    for (const route of covered) {
      if (listedPatterns(next).includes(route.pattern)) continue;
      const methods = exportedMethods(await readFile(join(routesDir, route.file), "utf8"));
      const entry = schemaEntry(route.pattern, methods);

      next = insertBeforeMarker(next, quote === "single" ? entry.replaceAll('"', "'") : entry);
    }

    if (next !== source) {
      await writeFile(path, next);
      changed.push(schemaFile);
    }
  }

  return changed;
}

// The HTTP methods a route file exports (`export const POST`, `export async function PATCH`, ...).
function exportedMethods(source: string): string[] {
  const found = source.matchAll(
    /export\s+(?:const|(?:async\s+)?function)\s+(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)\b/g,
  );

  return [...found].map((match) => match[1] as string);
}

// The patterns a schema.ts lists: the keys at the first level of defineSchemas({ ... }).
function listedPatterns(source: string): string[] {
  return [...source.matchAll(/^ {2}(["'])(\/[^"']*)\1:/gm)].map((match) => match[2] as string);
}

function insertBeforeMarker(source: string, entry: string): string {
  const marker = source.indexOf(`  ${SCHEMA_MARKER}`);

  return marker === -1 ? source : source.slice(0, marker) + entry + source.slice(marker);
}

// Removes the entries whose pattern `drop` picks: from the key to its matching `}` and comma.
function removeEntries(source: string, drop: (pattern: string) => boolean): string {
  let result = source;

  for (const pattern of listedPatterns(source).filter(drop)) {
    const key = new RegExp(`^ {2}(["'])${escapeRegExp(pattern)}\\1:\\s*\\{`, "m").exec(result);

    if (!key) continue;
    const end = matchingBrace(result, key.index + key[0].length - 1);

    if (end === -1) continue;
    const after = result.slice(end + 1).match(/^,?[^\S\n]*\n?/)?.[0].length ?? 0;

    result = result.slice(0, key.index) + result.slice(end + 1 + after);
  }

  return result;
}

// The index of the `}` closing the `{` at `open`, skipping strings, regexes aside; -1 if none.
function matchingBrace(source: string, open: number): number {
  let depth = 0;
  let quote: string | undefined;

  for (let i = open; i < source.length; i++) {
    const char = source[i] as string;

    if (quote) {
      if (char === "\\") i++;
      else if (char === quote) quote = undefined;
    } else if (char === '"' || char === "'" || char === "`") quote = char;
    else if (char === "{") depth++;
    else if (char === "}" && --depth === 0) return i;
  }

  return -1;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
