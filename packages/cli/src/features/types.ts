import type { AuthKind } from "../auth-files/index.ts";
import type { Framework } from "../frameworks.ts";
import type { PackageManager } from "../project.ts";
import type { Alias } from "../scaffold.ts";
import type { Database, Extra, Orm, RolesStore } from "../stack/index.ts";

export interface DockerChoice {
  readonly dockerfile: boolean;
  readonly compose: boolean;
  readonly app: boolean;
}

// What a project has: a database and its ORM, extra services, authentication and Docker.
export interface Features {
  readonly database?: Database | undefined;
  readonly orm?: Orm | undefined;
  readonly extras: readonly Extra[];
  readonly auth?: AuthKind | undefined;
  readonly roles?: RolesStore | undefined;
  readonly docker?: DockerChoice | undefined;
}

/*
 * The project sabit works in: its folder, package name, framework, package manager and code style
 * (import extension, quotes, #src/ aliases), and how dependencies are installed.
 */
export interface Project {
  readonly dir: string;
  readonly name: string;
  readonly framework: Framework;
  readonly pm: PackageManager;
  readonly ext: ".ts" | ".js";
  readonly single: boolean;
  readonly alias: Alias;
  readonly repo: boolean;
  readonly localRegistry: boolean;
}

// sabit's state (kept outside the project): the features installed and a fingerprint of every file sabit wrote.
export interface State {
  features: Features;
  files: Record<string, string>;
}
