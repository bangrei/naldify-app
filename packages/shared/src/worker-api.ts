import type { BuildJobStatus, DeployStatus } from "./types.js";

/** Worker → API status report (Phase 2). */
export interface WorkerJobReport {
  jobId: string;
  deployId: string;
  siteId: string;
  workerId: string;
  status: BuildJobStatus;
  deployStatus?: DeployStatus;
  artifactKey?: string | null;
  logObjectKey?: string | null;
  publishPath?: string | null;
  errorMessage?: string | null;
  /** When true and deploy becomes ready, API activates production pointer. */
  activateOnReady?: boolean;
  /** Relative file list uploaded under files/ */
  files?: string[];
  bytes?: number;
}

export interface DeployManifest {
  siteId: string;
  deployId: string;
  publishPath: string;
  files: string[];
  bytes: number;
  builtAt: string;
  buildMode: "docker" | "local-stub" | "static";
}
