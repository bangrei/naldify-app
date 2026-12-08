import { SignJWT, importPKCS8 } from "jose";
import { env } from "../env.js";
import { deployPreviewUrl } from "../services/create-deploy.js";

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
}

export interface PrCommentParams {
  owner: string;
  repo: string;
  pullNumber: number;
  installationId: number;
  deployId: string;
}

async function appJwt(): Promise<string> {
  const key = await importPKCS8(env.githubPrivateKey, "RS256");
  return new SignJWT({})
    .setProtectedHeader({ alg: "RS256" })
    .setIssuedAt()
    .setExpirationTime("9m")
    .setIssuer(env.githubAppId)
    .sign(key);
}

async function installationToken(installationId: number): Promise<string> {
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
  const data = (await res.json()) as { token: string };
  return data.token;
}

export async function createCheckRun(
  params: CheckRunParams,
): Promise<{ id: string | number; stub: boolean }> {
  if (env.githubStubMode || !env.githubLive) {
    console.log("[github-stub] createCheckRun", params);
    return { id: `stub-check-${params.headSha.slice(0, 7)}`, stub: true };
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

  const res = await fetch(
    `https://api.github.com/repos/${params.owner}/${params.repo}/check-runs`,
    {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "naldify-api",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`check_run_failed: ${res.status} ${text}`);
  }
  const data = (await res.json()) as { id: number };
  return { id: data.id, stub: false };
}

export async function commentPreviewUrl(
  params: PrCommentParams,
): Promise<{ stub: boolean; url: string; commentId: string | number }> {
  const url = deployPreviewUrl(params.deployId);
  const body = `🚀 **Naldify preview** ready: ${url}\n\n_Deploy \`${params.deployId}\`_`;

  if (env.githubStubMode || !env.githubLive) {
    console.log("[github-stub] PR comment", {
      ...params,
      body,
    });
    return { stub: true, url, commentId: `stub-comment-${params.pullNumber}` };
  }

  const token = await installationToken(params.installationId);
  const res = await fetch(
    `https://api.github.com/repos/${params.owner}/${params.repo}/issues/${params.pullNumber}/comments`,
    {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "naldify-api",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ body }),
    },
  );
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`pr_comment_failed: ${res.status} ${text}`);
  }
  const data = (await res.json()) as { id: number };
  return { stub: false, url, commentId: data.id };
}

export function githubAppInstallUrl(state?: string): string | null {
  if (!env.githubAppSlug) return null;
  const base = `https://github.com/apps/${env.githubAppSlug}/installations/new`;
  return state ? `${base}?state=${encodeURIComponent(state)}` : base;
}
