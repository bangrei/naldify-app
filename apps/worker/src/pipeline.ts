import type { BuildJobMessage } from "@naldify/shared";

/**
 * Placeholder build pipeline.
 * Real impl: clone via GitHub installation token → read naldify.toml →
 * Docker build → upload artifact+logs to R2/S3 → report status.
 */
export async function runPlaceholderBuild(
  job: BuildJobMessage,
  workerId: string,
): Promise<void> {
  console.log(`[${workerId}] claim job=${job.jobId} deploy=${job.deployId}`);

  console.log(`[${workerId}] stub: clone ${job.repoFullName ?? "(no repo)"}@${job.commitSha ?? "unknown"}`);
  await sleep(200);

  console.log(`[${workerId}] stub: docker build (placeholder)`);
  await sleep(200);

  console.log(`[${workerId}] stub: upload artifact + logs to object storage`);
  await sleep(100);

  console.log(`[${workerId}] stub: mark deploy ready (not persisted yet)`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
