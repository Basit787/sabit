// What each database, ORM, auth kind and extra service adds to a project (files, packages, .env).

export { ACCESS_ADMIN_RULES } from "./access-rules.ts";
export { databaseName, detectOrm, hasStack, planStack } from "./plan.ts";
export { REPOSITORY_PATTERN_SUFFIX, repositoryFile, repositoryPatternFile } from "./repository.ts";
export { DATABASE_ACCOUNTS_SCHEMA, ROLES_ACCESS, ROLES_FILE } from "./roles.ts";
export {
  type Database,
  type Extra,
  ORMS,
  type Orm,
  type RolesStore,
  type Stack,
  type StackContext,
  type StackPlan,
} from "./types.ts";
export { usersCollectionRoute, usersItemRoute } from "./users.ts";
