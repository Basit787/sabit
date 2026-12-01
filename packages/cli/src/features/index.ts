// Database, auth and services of a project: detecting, asking for and applying them.

export { applyFeatures } from "./apply.ts";
export { askFeatures } from "./ask.ts";
export { detectFeatures, detectProject, readState } from "./detect.ts";
export type { DockerChoice, Features, Project } from "./types.ts";
