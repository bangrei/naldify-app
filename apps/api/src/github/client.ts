import { SignJWT, importPKCS8 } from "jose";
import { env } from "../env.js";
import { deployPreviewUrl } from "../services/create-deploy.js";

const PREVIEW_COMMENT_MARKER = "<!-- naldify-preview -->";

export interface CheckRunParams {
  owner: string;
  repo: string;
  headSha: string;
  installationId: number;
  name?: string;
  status: "queued" | "in_progress" | "completed";
  conclusion?: "success" | "failure" | "neutral" | "cancelled" | "timed_out";
  detailsUrl?: string;
  title?: string;
  summary?: string;
  /** When set, PATCH an existing check run instead of creating a new one. */
  checkRunId?: string | number;
}

export interface PrCommentParams {
  owner: string;
  repo: string;
  pullNumber: number;
  installationId: number;
  deployId: string;
  siteSlug?: string;
  /** Optional prior comment id for direct update (idempotent synchronize). */
  commentId?: string | number | null;
}

export interface InstallationTokenResult {
  stub: boolean;
  token: string;
  expiresAt: string | null;
  installationId: number;
}

async function appJwt(): Promise<string> {
  if (!env.githubAppId || !env.githubPrivateKey) {
    throw new Error("github_app_credentials_missing");
  }
  const key = await importPKCS8(env.githubPrivateKey, "RS256");
  return new SignJWT({})
    .setProtectedHeader({ alg: "RS256" })
    .setIssuedAt()
    .setExpirationTime("9m")
    .setIssuer(env.githubAppId)
    .sign(key);
}

/** Mint a short-lived installation access token (live App only). */
export async function createInstallationToken(
  installationId: number,
): Promise<InstallationTokenResult> {
  if (env.githubStubMode || !env.githubLive) {
    console.log("[github-stub] createInstallationToken", { installationId });
    return {
      stub: true,
      token: "stub-installation-token",
      expiresAt: null,
      installationId,
    };
  }

  const jwt = await appJwt();
  const res = await fetch(
    `https://api.github.com/app/installations/${installationId}/access_tokens`,
    {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${jwt}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "naldify-api",
      },
    },
  );
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`installation_token_failed: ${res.status} ${body}`);
  }
  const data = (await res.json()) as { token: string; expires_at?: string };
  return {
    stub: false,
    token: data.token,
    expiresAt: data.expires_at ?? null,
    installationId,
  };
}

async function installationToken(installationId: number): Promise<string> {
  const result = await createInstallationToken(installationId);
  return result.token;
}

function ghHeaders(token: string, json = false): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "naldify-api",
  };
  if (json) headers["Content-Type"] = "application/json";
  return headers;
}

export async function createOrUpdateCheckRun(
  params: CheckRunParams,
): Promise<{ id: string | number; stub: boolean; updated: boolean }> {
  if (env.githubStubMode || !env.githubLive) {
    console.log("[github-stub] createOrUpdateCheckRun", params);
    return {
      id: params.checkRunId ?? `stub-check-${params.headSha.slice(0, 7)}`,
      stub: true,
      updated: Boolean(params.checkRunId),
    };
  }

  const token = await installationToken(params.installationId);
  const body: Record<string, unknown> = {
    name: params.name ?? "Naldify",
    head_sha: params.headSha,
    status: params.status,
    details_url: params.detailsUrl,
    output: {
      title: params.title ?? "Naldify deploy",
      summary: params.summary ?? "",
    },
  };
  if (params.conclusion) body.conclusion = params.conclusion;

  const checkRunId =
    params.checkRunId != null && /^\d+$/.test(String(params.checkRunId))
      ? String(params.checkRunId)
      : null;

  if (checkRunId) {
    const res = await fetch(
      `https://api.github.com/repos/${params.owner}/${params.repo}/check-runs/${checkRunId}`,
      {
        method: "PATCH",
        headers: ghHeaders(token, true),
        body: JSON.stringify(body),
      },
    );
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`check_run_update_failed: ${res.status} ${text}`);
    }
    const data = (await res.json()) as { id: number };
    return { id: data.id, stub: false, updated: true };
  }

  const res = await fetch(
    `https://api.github.com/repos/${params.owner}/${params.repo}/check-runs`,
    {
      method: "POST",
      headers: ghHeaders(token, true),
      body: JSON.stringify(body),
    },
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`check_run_failed: ${res.status} ${text}`);
  }
  const data = (await res.json()) as { id: number };
  return { id: data.id, stub: false, updated: false };
}

/** @deprecated prefer createOrUpdateCheckRun */
export async function createCheckRun(
  params: CheckRunParams,
): Promise<{ id: string | number; stub: boolean }> {
  const result = await createOrUpdateCheckRun(params);
  return { id: result.id, stub: result.stub };
}

function previewCommentBody(
  deployId: string,
  siteSlug: string,
  statusNote?: string,
): string {
  const url = deployPreviewUrl(deployId, siteSlug);
  const note = statusNote ? `\n\n_${statusNote}_` : "";
  return `${PREVIEW_COMMENT_MARKER}
🚀 **Naldify preview** ready: ${url}

_Deploy \`${deployId}\`_${note}`;
}

async function findExistingPreviewComment(
  token: string,
  owner: string,
  repo: string,
  pullNumber: number,
): Promise<number | null> {
  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/issues/${pullNumber}/comments?per_page=100`,
    { headers: ghHeaders(token) },
  );
  if (!res.ok) return null;
  const comments = (await res.json()) as { id: number; body?: string }[];
  const match = comments.find((c) => c.body?.includes(PREVIEW_COMMENT_MARKER));
  return match?.id ?? null;
}

/**
 * Post or update a single PR preview comment (idempotent across synchronize).
 */
export async function commentPreviewUrl(
  params: PrCommentParams,
): Promise<{
  stub: boolean;
  url: string;
  commentId: string | number;
  updated: boolean;
}> {
  const siteSlug = params.siteSlug ?? "site";
  const url = deployPreviewUrl(params.deployId, siteSlug);
  const body = previewCommentBody(params.deployId, siteSlug);

  if (env.githubStubMode || !env.githubLive) {
    console.log("[github-stub] PR comment", {
      ...params,
      body,
      idempotent: true,
    });
    return {
      stub: true,
      url,
      commentId: params.commentId ?? `stub-comment-${params.pullNumber}`,
      updated: Boolean(params.commentId),
    };
  }

  const token = await installationToken(params.installationId);
  let commentId =
    params.commentId != null ? Number(params.commentId) : null;
  if (!commentId || !Number.isFinite(commentId)) {
    commentId = await findExistingPreviewComment(
      token,
      params.owner,
      params.repo,
      params.pullNumber,
    );
  }

  if (commentId) {
    const res = await fetch(
      `https://api.github.com/repos/${params.owner}/${params.repo}/issues/comments/${commentId}`,
      {
        method: "PATCH",
        headers: ghHeaders(token, true),
        body: JSON.stringify({ body }),
      },
    );
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`pr_comment_update_failed: ${res.status} ${text}`);
    }
    const data = (await res.json()) as { id: number };
    return { stub: false, url, commentId: data.id, updated: true };
  }

  const res = await fetch(
    `https://api.github.com/repos/${params.owner}/${params.repo}/issues/${params.pullNumber}/comments`,
    {
      method: "POST",
      headers: ghHeaders(token, true),
      body: JSON.stringify({ body }),
    },
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`pr_comment_failed: ${res.status} ${text}`);
  }
  const data = (await res.json()) as { id: number };
  return { stub: false, url, commentId: data.id, updated: false };
}

export function githubAppInstallUrl(state?: string): string | null {
  if (!env.githubAppSlug) return null;
  const base = `https://github.com/apps/${env.githubAppSlug}/installations/new`;
  return state ? `${base}?state=${encodeURIComponent(state)}` : base;
}

export function githubAppStatus() {
  return {
    stubMode: env.githubStubMode || !env.githubLive,
    liveCredentials: env.githubLive,
    appSlugConfigured: Boolean(env.githubAppSlug),
    webhookSecretConfigured: Boolean(env.githubWebhookSecret),
    oauthConfigured: Boolean(env.githubClientId && env.githubClientSecret),
    requiredEnv: [
      "GITHUB_APP_ID",
      "GITHUB_APP_PRIVATE_KEY",
      "GITHUB_WEBHOOK_SECRET",
      "GITHUB_APP_SLUG",
      "GITHUB_CLIENT_ID",
      "GITHUB_CLIENT_SECRET",
    ],
    permissions: [
      "Contents: Read",
      "Metadata: Read",
      "Pull requests: Read & write",
      "Checks: Read & write",
    ],
    events: ["push", "pull_request", "installation", "installation_repositories"],
  };
}
