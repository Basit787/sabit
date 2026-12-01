import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  // The @/ imports (tsconfig.json paths): @/lib/redis is src/lib/redis.ts.
  resolve: { alias: { "@/": fileURLToPath(new URL("./src/", import.meta.url)) } },
});
