import type { BuildJob, Deploy, Site } from "@naldify/shared";
import { env } from "../env.js";
import { appendLog } from "../logs/buffer.js";
import { recordRateLimitedDeploy } from "../observability/metrics.js";
import { enqueueBuildJob } from "../queue.js";
import { createBuildJob, setBuildJobStreamMessage } from "../repos/build-jobs.js";
import { countRecentDeploys, createDeploy } from "../repos/deploys.js";
import { pool } from "../db.js";

export class RateLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RateLimitError";
  }
}

export interface CreateDeployInput {
  site: Site;
  commitSha?: string | null;
  branch?: string | null;
  previewPr?: number | null;
}

export interface CreateDeployResult {
  deploy: Deploy;
  job: BuildJob;
  streamMessageId: string | null;
  enqueueError: string | null;
}

export async function createDeployAndEnqueue(
  input: CreateDeployInput,
): Promise<CreateDeployResult> {
  const recent = await countRecentDeploys(input.site.id, 60_000);
  if (recent >= env.buildsPerSitePerMinute) {
    recordRateLimitedDeploy();
    throw new RateLimitError(
      `rate_limit: max ${env.buildsPerSitePerMinute} builds/min for this site`,
    );
  }

  const client = await pool.connect();
  let deploy: Deploy;
  let job: BuildJob;
  try {
    await client.query("BEGIN");
    deploy = await createDeploy(
      {
        siteId: input.site.id,
        commitSha: input.commitSha ?? null,
        branch: input.branch ?? input.site.defaultBranch,
        previewPr: input.previewPr ?? null,
      },
      client,
    );
    job = await createBuildJob(
      { deployId: deploy.id, siteId: input.site.id },
      client,
    );
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  appendLog(deploy.id, `deploy queued commit=${deploy.commitSha ?? "?"}`);
  appendLog(deploy.id, `build_job=${job.id} waiting for worker`);

  let streamMessageId: string | null = null;
  let enqueueError: string | null = null;
  try {
    streamMessageId = await enqueueBuildJob({
      jobId: job.id,
      deployId: deploy.id,
      siteId: input.site.id,
      repoFullName: input.site.repoFullName,
      commitSha: deploy.commitSha,
      branch: deploy.branch,
      githubInstallationId: input.site.githubInstallationId,
      enqueuedAt: new Date().toISOString(),
    });
    const updated = await setBuildJobStreamMessage(job.id, streamMessageId);
    if (updated) job = updated;
    appendLog(deploy.id, `enqueued stream_id=${streamMessageId}`);
  } catch (err) {
    enqueueError = err instanceof Error ? err.message : String(err);
    appendLog(deploy.id, `enqueue failed: ${enqueueError}`);
  }

  return { deploy, job, streamMessageId, enqueueError };
}

export function deployPreviewUrl(
  deployId: string,
  siteSlug = "site",
): string {
  return env.deployUrlTemplate
    .replace("{id}", deployId)
    .replace("{slug}", siteSlug);
}
