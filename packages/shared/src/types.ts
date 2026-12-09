export type DeployStatus =
  | "queued"
  | "building"
  | "uploading"
  | "ready"
  | "failed"
  | "purged";

export type BuildJobStatus =
  | "pending"
  | "claimed"
  | "running"
  | "succeeded"
  | "failed"
  | "cancelled";

export type DomainStatus = "pending" | "verifying" | "active" | "failed";

export type DeployAliasKind = "production" | "branch" | "pr";

export interface Account {
  id: string;
  githubLogin: string | null;
  githubUserId: number | null;
  displayName: string;
  createdAt: string;
  updatedAt: string;
}

export interface Site {
  id: string;
  accountId: string;
  name: string;
  slug: string;
  repoFullName: string | null;
  defaultBranch: string;
  githubInstallationId: number | null;
  currentDeployId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Deploy {
  id: string;
  siteId: string;
  commitSha: string | null;
  branch: string | null;
  status: DeployStatus;
  publishPath: string | null;
  isCurrent: boolean;
  previewPr: number | null;
  artifactKey: string | null;
  errorMessage: string | null;
  githubCheckRunId: string | null;
  githubPrCommentId: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

export interface Domain {
  id: string;
  siteId: string;
  hostname: string;
  status: DomainStatus;
  cloudflareHostnameId: string | null;
  sslStatus: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BuildJob {
  id: string;
  deployId: string;
  siteId: string;
  status: BuildJobStatus;
  workerId: string | null;
  logObjectKey: string | null;
  streamMessageId: string | null;
  attempt: number;
  createdAt: string;
  updatedAt: string;
  claimedAt: string | null;
  finishedAt: string | null;
}

export interface DeployAlias {
  id: string;
  siteId: string;
  kind: DeployAliasKind;
  name: string;
  deployId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Payload enqueued onto Redis Streams `build.jobs`. */
export interface BuildJobMessage {
  jobId: string;
  deployId: string;
  siteId: string;
  repoFullName: string | null;
  commitSha: string | null;
  branch: string | null;
  /** GitHub App installation id for clone auth (optional). */
  githubInstallationId?: number | null;
  enqueuedAt: string;
}
