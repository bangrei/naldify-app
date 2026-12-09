import type {
  Account,
  BuildJob,
  BuildJobStatus,
  Deploy,
  DeployStatus,
  Site,
} from "@naldify/shared";

function iso(value: Date | string | null | undefined): string | null {
  if (value == null) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

function isoRequired(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

export interface SiteRow {
  id: string;
  account_id: string;
  name: string;
  slug: string;
  repo_full_name: string | null;
  default_branch: string;
  github_installation_id: string | number | null;
  current_deploy_id: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface DeployRow {
  id: string;
  site_id: string;
  commit_sha: string | null;
  branch: string | null;
  status: DeployStatus;
  publish_path: string | null;
  is_current: boolean;
  preview_pr: number | null;
  artifact_key: string | null;
  error_message: string | null;
  github_check_run_id?: string | number | null;
  github_pr_comment_id?: string | number | null;
  created_at: Date | string;
  updated_at: Date | string;
  finished_at: Date | string | null;
}

export interface BuildJobRow {
  id: string;
  deploy_id: string;
  site_id: string;
  status: BuildJobStatus;
  worker_id: string | null;
  log_object_key: string | null;
  stream_message_id: string | null;
  attempt: number;
  created_at: Date | string;
  updated_at: Date | string;
  claimed_at: Date | string | null;
  finished_at: Date | string | null;
}

export interface AccountRow {
  id: string;
  github_login: string | null;
  github_user_id: string | number | null;
  display_name: string;
  created_at: Date | string;
  updated_at: Date | string;
}

export function mapSite(row: SiteRow): Site {
  return {
    id: row.id,
    accountId: row.account_id,
    name: row.name,
    slug: row.slug,
    repoFullName: row.repo_full_name,
    defaultBranch: row.default_branch,
    githubInstallationId:
      row.github_installation_id == null
        ? null
        : Number(row.github_installation_id),
    currentDeployId: row.current_deploy_id,
    createdAt: isoRequired(row.created_at),
    updatedAt: isoRequired(row.updated_at),
  };
}

export function mapDeploy(row: DeployRow): Deploy {
  return {
    id: row.id,
    siteId: row.site_id,
    commitSha: row.commit_sha,
    branch: row.branch,
    status: row.status,
    publishPath: row.publish_path,
    isCurrent: row.is_current,
    previewPr: row.preview_pr,
    artifactKey: row.artifact_key,
    errorMessage: row.error_message,
    githubCheckRunId:
      row.github_check_run_id == null
        ? null
        : String(row.github_check_run_id),
    githubPrCommentId:
      row.github_pr_comment_id == null
        ? null
        : String(row.github_pr_comment_id),
    createdAt: isoRequired(row.created_at),
    updatedAt: isoRequired(row.updated_at),
    finishedAt: iso(row.finished_at),
  };
}

export function mapBuildJob(row: BuildJobRow): BuildJob {
  return {
    id: row.id,
    deployId: row.deploy_id,
    siteId: row.site_id,
    status: row.status,
    workerId: row.worker_id,
    logObjectKey: row.log_object_key,
    streamMessageId: row.stream_message_id,
    attempt: row.attempt,
    createdAt: isoRequired(row.created_at),
    updatedAt: isoRequired(row.updated_at),
    claimedAt: iso(row.claimed_at),
    finishedAt: iso(row.finished_at),
  };
}

export function mapAccount(row: AccountRow): Account {
  return {
    id: row.id,
    githubLogin: row.github_login,
    githubUserId:
      row.github_user_id == null ? null : Number(row.github_user_id),
    displayName: row.display_name,
    createdAt: isoRequired(row.created_at),
    updatedAt: isoRequired(row.updated_at),
  };
}
