import type { Site } from "@naldify/shared";
import { env } from "../env.js";
import { appendLog } from "../logs/buffer.js";
import { getSiteByRepo, updateSiteInstallation } from "../repos/sites.js";
import { upsertInstallation } from "../repos/installations.js";
import { updateDeployGithubMeta } from "../repos/deploys.js";
import {
  createDeployAndEnqueue,
  deployPreviewUrl,
} from "../services/create-deploy.js";
import { commentPreviewUrl, createOrUpdateCheckRun } from "./client.js";

function splitRepo(fullName: string): { owner: string; repo: string } {
  const [owner, repo] = fullName.split("/");
  return { owner: owner ?? "", repo: repo ?? "" };
}

async function maybeCheck(
  site: Site,
  commitSha: string,
  deployId: string,
): Promise<string | number | null> {
  if (!site.githubInstallationId || !site.repoFullName || !commitSha) return null;
  const { owner, repo } = splitRepo(site.repoFullName);
  try {
    const check = await createOrUpdateCheckRun({
      owner,
      repo,
      headSha: commitSha,
      installationId: site.githubInstallationId,
      status: "queued",
      detailsUrl: deployPreviewUrl(deployId, site.slug),
      title: "Build queued",
      summary: `Deploy \`${deployId}\` enqueued.`,
    });
    await updateDeployGithubMeta(deployId, {
      githubCheckRunId: check.id,
    });
    return check.id;
  } catch (err) {
    appendLog(
      deployId,
      `check_run error: ${err instanceof Error ? err.message : String(err)}`,
    );
    return null;
  }
}

export async function handlePushEvent(payload: {
  ref?: string;
  after?: string;
  deleted?: boolean;
  repository?: { full_name?: string };
  installation?: { id?: number };
}): Promise<{ handled: boolean; reason?: string; deployId?: string }> {
  if (payload.deleted) return { handled: false, reason: "deleted_ref" };
  const fullName = payload.repository?.full_name;
  if (!fullName) return { handled: false, reason: "missing_repo" };

  const site = await getSiteByRepo(fullName);
  if (!site) return { handled: false, reason: "site_not_found" };

  const ref = payload.ref ?? "";
  const branch = ref.startsWith("refs/heads/")
    ? ref.slice("refs/heads/".length)
    : null;
  if (!branch || branch !== site.defaultBranch) {
    return { handled: false, reason: "not_default_branch" };
  }

  if (
    payload.installation?.id &&
    site.githubInstallationId !== payload.installation.id
  ) {
    await updateSiteInstallation(site.id, payload.installation.id);
    site.githubInstallationId = payload.installation.id;
  }

  const result = await createDeployAndEnqueue({
    site,
    commitSha: payload.after ?? null,
    branch,
  });
  await maybeCheck(site, payload.after ?? "", result.deploy.id);
  return { handled: true, deployId: result.deploy.id };
}

export async function handlePullRequestEvent(payload: {
  action?: string;
  number?: number;
  pull_request?: {
    head?: { sha?: string; ref?: string };
    number?: number;
  };
  repository?: { full_name?: string };
  installation?: { id?: number };
}): Promise<{ handled: boolean; reason?: string; deployId?: string }> {
  const action = payload.action;
  if (action !== "opened" && action !== "synchronize" && action !== "reopened") {
    return { handled: false, reason: "ignored_action" };
  }

  const fullName = payload.repository?.full_name;
  if (!fullName) return { handled: false, reason: "missing_repo" };

  const site = await getSiteByRepo(fullName);
  if (!site) return { handled: false, reason: "site_not_found" };

  const prNumber = payload.pull_request?.number ?? payload.number;
  const commitSha = payload.pull_request?.head?.sha ?? null;
  const branch = payload.pull_request?.head?.ref ?? null;
  if (!prNumber) return { handled: false, reason: "missing_pr" };

  if (
    payload.installation?.id &&
    site.githubInstallationId !== payload.installation.id
  ) {
    await updateSiteInstallation(site.id, payload.installation.id);
    site.githubInstallationId = payload.installation.id;
  }

  const result = await createDeployAndEnqueue({
    site,
    commitSha,
    branch,
    previewPr: prNumber,
  });

  if (commitSha) {
    await maybeCheck(site, commitSha, result.deploy.id);
  }

  if (site.githubInstallationId && site.repoFullName) {
    const { owner, repo } = splitRepo(site.repoFullName);
    try {
      const comment = await commentPreviewUrl({
        owner,
        repo,
        pullNumber: prNumber,
        installationId: site.githubInstallationId,
        deployId: result.deploy.id,
        siteSlug: site.slug,
      });
      await updateDeployGithubMeta(result.deploy.id, {
        githubPrCommentId: comment.commentId,
      });
      appendLog(
        result.deploy.id,
        `preview comment ${comment.updated ? "updated" : "created"} → ${deployPreviewUrl(result.deploy.id, site.slug)}`,
      );
    } catch (err) {
      appendLog(
        result.deploy.id,
        `pr_comment error: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  return { handled: true, deployId: result.deploy.id };
}

export async function handleInstallationEvent(payload: {
  action?: string;
  installation?: {
    id?: number;
    account?: { login?: string; type?: string };
  };
}): Promise<{ handled: boolean; reason?: string }> {
  const installationId = payload.installation?.id;
  if (!installationId) return { handled: false, reason: "missing_installation" };

  if (payload.action === "deleted" || payload.action === "suspend") {
    console.log("[github] installation", payload.action, installationId);
    return { handled: true, reason: payload.action };
  }

  await upsertInstallation({
    accountId: env.defaultAccountId,
    installationId,
    accountLogin: payload.installation?.account?.login ?? null,
    accountType: payload.installation?.account?.type ?? null,
  });
  return { handled: true };
}
