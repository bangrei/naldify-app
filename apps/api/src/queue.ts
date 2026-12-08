import type { BuildJobMessage } from "@naldify/shared";
import { env } from "./env.js";
import { ensureRedis } from "./redis.js";

/** Ensure the consumer group exists (idempotent). */
export async function ensureBuildJobsGroup(): Promise<void> {
  const client = await ensureRedis();
  try {
    await client.xgroup(
      "CREATE",
      env.buildJobsStream,
      env.buildJobsGroup,
      "0",
      "MKSTREAM",
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!message.includes("BUSYGROUP")) {
      throw err;
    }
  }
}

/** Enqueue a build job onto Redis Streams (stub control-plane path). */
export async function enqueueBuildJob(
  message: BuildJobMessage,
): Promise<string> {
  await ensureBuildJobsGroup();
  const client = await ensureRedis();
  const id = await client.xadd(
    env.buildJobsStream,
    "*",
    "jobId",
    message.jobId,
    "deployId",
    message.deployId,
    "siteId",
    message.siteId,
    "repoFullName",
    message.repoFullName ?? "",
    "commitSha",
    message.commitSha ?? "",
    "branch",
    message.branch ?? "",
    "enqueuedAt",
    message.enqueuedAt,
  );
  if (!id) {
    throw new Error("failed to enqueue build job");
  }
  return id;
}
