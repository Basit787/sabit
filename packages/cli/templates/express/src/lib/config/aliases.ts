import { registerHooks } from "node:module";

/*
 * Lets Node resolve the `@/` imports (`import { redis } from "@/lib/redis"`), the same paths
 * tsconfig.json gives TypeScript: `@/x` is src/x.ts (or src/x/index.ts). `sabit dev` loads it
 * with `node --import`; the build (tsup) resolves them itself, so production doesn't need it.
 */
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith("@/")) return nextResolve(specifier, context);

    const path = specifier.slice(2);

    for (const candidate of [`#src/${path}.ts`, `#src/${path}/index.ts`]) {
      try {
        return nextResolve(candidate, context);
      } catch {
        // Not this one; try the next.
      }
    }

    return nextResolve(specifier, context);
  },
});
