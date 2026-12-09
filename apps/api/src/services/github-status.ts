import type { Deploy, Site } from "@naldify/shared";
import { appendLog } from "../logs/buffer.js";
import { deployPreviewUrl } from "./create-deploy.js";
import {
  commentPreviewUrl,
  createOrUpdateCheckRun,
} from "../github/client.js";
import { updateDeployGithubMeta } from "../repos/deploys.js";

function splitRepo(fullName: string): { owner: string; repo: string } {
  const [owner, repo] = fullName.split("/");
  return { owner: owner ?? "", repo: repo ?? "" };
}

/**
 * After a build finishes, complete the Checks run and refresh the PR preview
 * comment when applicable. Safe no-op in stub mode / without install metadata.
 */
export async function finalizeGithubDeployStatus(input: {
  site: Site;
  deploy: Deploy;
  success: boolean;
  errorMessage?: string | null;
}): Promise<void> {
  const { site, deploy, success, errorMessage } = input;
  if (!site.githubInstallationId || !site.repoFullName || !deploy.commitSha) {
    return;
  }

  const { owner, repo } = splitRepo(site.repoFullName);
  const detailsUrl = deployPreviewUrl(deploy.id, site.slug);

  try {
    const check = await createOrUpdateCheckRun({
      owner,
      repo,
      headSha: deploy.commitSha,
      installationId: site.githubInstallationId,
      checkRunId: deploy.githubCheckRunId ?? undefined,
      status: "completed",
      conclusion: success ? "success" : "failure",
      detailsUrl,
      title: success ? "Deploy ready" : "Deploy failed",
      summary: success
        ? `Deploy \`${deploy.id}\` is ready.\n\nPreview: ${detailsUrl}`
        : `Deploy \`${deploy.id}\` failed.\n\n${errorMessage ?? "see build logs"}`,
    });
    await updateDeployGithubMeta(deploy.id, {
      githubCheckRunId: check.id,
    });
    appendLog(
      deploy.id,
      `check_run ${check.updated ? "updated" : "created"} conclusion=${success ? "success" : "failure"}`,
    );
  } catch (err) {
    appendLog(
      deploy.id,
      `check_run finalize error: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (deploy.previewPr != null && success) {
    try {
      const comment = await commentPreviewUrl({
        owner,
        repo,
        pullNumber: deploy.previewPr,
        installationId: site.githubInstallationId,
        deployId: deploy.id,
        siteSlug: site.slug,
        commentId: deploy.githubPrCommentId,
      });
      await updateDeployGithubMeta(deploy.id, {
        githubPrCommentId: comment.commentId,
      });
      appendLog(
        deploy.id,
        `preview comment ${comment.updated ? "updated" : "created"} (ready)`,
      );
    } catch (err) {
      appendLog(
        deploy.id,
        `pr_comment finalize error: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
