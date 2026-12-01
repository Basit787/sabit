// The text of every file sabit generates, grouped by what it's for.

export {
  type ComposeServices,
  composeFile,
  dockerfile,
  dockerignoreFile,
  type Service,
} from "./docker.ts";
export { ENV_FILE_MARKER, envFile } from "./env.ts";
export { libFiles } from "./lib.ts";
export {
  ACCESS_MARKER,
  appMiddlewareFile,
  folderMiddlewareFile,
  OLD_DOCS_FILES,
} from "./middleware.ts";
export { displayPath, type ResourceNames, resourceNames } from "./names.ts";
export {
  authExport,
  catchAllRoute,
  collectionRoute,
  folderSchemaFile,
  itemRoute,
  SCHEMA_MARKER,
  schemaEntry,
  standaloneItemRoute,
} from "./routes.ts";
export {
  authFlowTest,
  catchAllRouteTest,
  collectionRouteTest,
  itemRouteTest,
  MEMORY_TEST_REPOSITORY,
  requestHelperFile,
  standaloneItemRouteTest,
  type TestLocation,
} from "./tests.ts";
